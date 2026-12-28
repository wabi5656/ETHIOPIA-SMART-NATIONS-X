import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { makeId, readDb, sha256Hex, writeDb, type PersistedDatabase } from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { broadcastSmartAttendanceEvent } from '../ws/signaling.ts';
import type {
  QrAlertType,
  QrAttendanceRecord,
  QrAttendanceSecurityAlert,
  QrAttendanceSession,
  QrAttendanceStatus,
  QrClassroomAttendanceState,
  StudentDeviceBinding,
} from '../../../src/types/qrClassroomAttendance.ts';

export const qrClassroomAttendanceRouter = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'qr-att-write' });
const checkinLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'qr-att-checkin' });

const TEACHER_ROLES = [
  'teacher',
  'director',
  'school_admin',
  'registrar',
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'university_admin',
] as const;

const TEACHER_SET = new Set<string>([...TEACHER_ROLES]);

function nowIso(): string {
  return new Date().toISOString();
}

function clean(val: unknown, max = 180): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function ensureState(db: PersistedDatabase): QrClassroomAttendanceState {
  if (!db.qrClassroomAttendanceState) {
    db.qrClassroomAttendanceState = {
      devices: [],
      sessions: [],
      records: [],
      alerts: [],
      corrections: [],
      auditLogs: [],
    };
  }
  const s = db.qrClassroomAttendanceState;
  s.devices ||= [];
  s.sessions ||= [];
  s.records ||= [];
  s.alerts ||= [];
  s.corrections ||= [];
  s.auditLogs ||= [];
  return s;
}

function logAudit(
  s: QrClassroomAttendanceState,
  req: AuthRequest,
  action: string,
  details: string,
  sessionId?: string,
) {
  s.auditLogs.unshift({
    id: makeId('qra-aud'),
    sessionId,
    actorAccountId: req.user?.sub || 'system',
    actorRole: req.user?.role || 'system',
    action,
    details: details.slice(0, 280),
    createdAt: nowIso(),
  });
  if (s.auditLogs.length > 400) s.auditLogs.length = 400;
}

function issueRotatingToken(session: QrAttendanceSession): void {
  const raw = crypto.randomBytes(18).toString('base64url');
  session.currentTokenValue = raw;
  session.currentTokenHash = sha256Hex(raw);
  session.currentTokenExpiresAt = new Date(Date.now() + session.qrRotationSeconds * 1000).toISOString();
}

// ---------------------------------------------------------------------------
// PURE TESTABLE HELPERS
// ---------------------------------------------------------------------------
export function evaluateAttendanceStatus(params: {
  nowMs: number;
  opensAtMs: number;
  lateAfterMinutes: number;
  closesAtMs: number;
  gracePeriodMinutes: number;
  sessionStatus: QrAttendanceSession['sessionStatus'];
}): 'PRESENT' | 'LATE' | 'PAUSED' | 'CLOSED' | 'OUTSIDE_WINDOW' {
  if (params.sessionStatus === 'paused') return 'PAUSED';
  if (params.sessionStatus === 'closed') return 'CLOSED';
  const graceEndMs = params.closesAtMs + params.gracePeriodMinutes * 60_000;
  if (params.nowMs < params.opensAtMs || params.nowMs > graceEndMs) return 'OUTSIDE_WINDOW';
  const lateThresholdMs = params.opensAtMs + params.lateAfterMinutes * 60_000;
  return params.nowMs > lateThresholdMs ? 'LATE' : 'PRESENT';
}

export function detectTokenIssue(params: {
  expectedHash?: string;
  receivedToken: string;
  expiresAtMs?: number;
  nowMs: number;
}): 'ok' | 'invalid' | 'expired' {
  if (!params.expectedHash || !params.receivedToken) return 'invalid';
  const receivedHash = sha256Hex(params.receivedToken);
  if (receivedHash !== params.expectedHash) return 'invalid';
  if (params.expiresAtMs && params.nowMs > params.expiresAtMs) return 'expired';
  return 'ok';
}

export function computeSessionDashboardStats(
  registeredCount: number,
  records: QrAttendanceRecord[],
  alertsCount: number,
) {
  const present = records.filter((r) => r.status === 'PRESENT').length;
  const late = records.filter((r) => r.status === 'LATE').length;
  const excused = records.filter((r) => r.status === 'EXCUSED').length;
  const pendingReview = records.filter((r) => r.status === 'PENDING_REVIEW').length;
  const explicitAbsent = records.filter((r) => r.status === 'ABSENT').length;
  const accounted = present + late + excused + pendingReview + explicitAbsent;
  const absent = explicitAbsent + Math.max(0, registeredCount - accounted);
  const denom = Math.max(registeredCount, accounted, 1);
  const attendancePct = Number((((present + late + excused) / denom) * 100).toFixed(1));
  return {
    registered: registeredCount,
    present,
    late,
    absent,
    excused,
    pendingReview,
    alertsCount,
    attendancePct,
  };
}

function recordPrivateAlert(
  s: QrClassroomAttendanceState,
  params: {
    sessionId: string;
    studentAccountId?: string;
    studentId?: string;
    studentNamePrivate?: string;
    alertType: QrAlertType;
    severity: 'low' | 'medium' | 'high';
    details: string;
  },
): QrAttendanceSecurityAlert {
  const alert: QrAttendanceSecurityAlert = {
    id: makeId('qra-alt'),
    ...params,
    reviewed: false,
    createdAt: nowIso(),
  };
  s.alerts.unshift(alert);
  if (s.alerts.length > 300) s.alerts.length = 300;
  return alert;
}

// ---------------------------------------------------------------------------
// STUDENT DEVICE REGISTRATION (SAFE, HASHED FINGERPRINT)
// ---------------------------------------------------------------------------
qrClassroomAttendanceRouter.post('/qr-attendance/devices/register', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const rawFingerprint = clean(req.body?.deviceFingerprint, 180);
  const studentId = clean(req.body?.studentId, 60) || req.user!.sub;
  if (!rawFingerprint || rawFingerprint.length < 6) {
    res.status(400).json({ error: 'A valid device fingerprint identifier is required.' });
    return;
  }
  const fpHash = sha256Hex(`${req.user!.sub}:${rawFingerprint}`);
  const existing = s.devices.find((d) => d.studentAccountId === req.user!.sub && d.deviceFingerprintHash === fpHash);
  if (existing) {
    existing.lastSeenAt = nowIso();
    writeDb(db);
    res.json({ device: { ...existing, deviceFingerprintHash: existing.deviceFingerprintHash.slice(0, 12) } });
    return;
  }
  const hasActiveOther = s.devices.some((d) => d.studentAccountId === req.user!.sub && d.status === 'active');
  const device: StudentDeviceBinding = {
    id: makeId('dev'),
    studentAccountId: req.user!.sub,
    studentId,
    deviceFingerprintHash: fpHash,
    deviceLabel: clean(req.body?.deviceLabel, 80) || 'Student Smartphone',
    platform: clean(req.body?.platform, 40) || 'Android/Web',
    status: hasActiveOther ? 'pending_change_approval' : 'active',
    registeredAt: nowIso(),
    lastSeenAt: nowIso(),
  };
  s.devices.unshift(device);
  logAudit(s, req, 'qr_att.device_registered', `status=${device.status}, label=${device.deviceLabel}`);
  writeDb(db);
  res.status(201).json({
    device: { ...device, deviceFingerprintHash: device.deviceFingerprintHash.slice(0, 12) },
    note: hasActiveOther
      ? 'An existing active device is already registered. New device marked pending_change_approval to prevent proxy sharing.'
      : 'Device registered and verified for your account.',
  });
});

// ---------------------------------------------------------------------------
// TEACHER: CREATE & MANAGE ROTATING QR CLASSROOM SESSIONS
// ---------------------------------------------------------------------------
qrClassroomAttendanceRouter.post(
  '/qr-attendance/sessions',
  authenticate,
  allow(...TEACHER_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const gradeLabel = clean(req.body?.gradeLabel, 40) || 'Grade 9';
    const sectionLabel = clean(req.body?.sectionLabel, 20) || 'A';
    const subjectName = clean(req.body?.subjectName, 80);
    if (!subjectName) {
      res.status(400).json({ error: 'Subject name is required.' });
      return;
    }
    const durationMin = Math.min(240, Math.max(5, Math.round(Number(req.body?.durationMinutes) || 45)));
    const lateAfterMinutes = Math.min(60, Math.max(1, Math.round(Number(req.body?.lateAfterMinutes) || 10)));
    const gracePeriodMinutes = Math.min(30, Math.max(0, Math.round(Number(req.body?.gracePeriodMinutes) || 5)));
    const qrRotationSeconds = Math.min(120, Math.max(10, Math.round(Number(req.body?.qrRotationSeconds) || 25)));
    const registeredStudentCount = Math.max(1, Math.round(Number(req.body?.registeredStudentCount) || 35));
    const opensAtMs = Date.now();

    const session: QrAttendanceSession = {
      id: makeId('qrs'),
      sessionCode: `CLS-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
      gradeLabel,
      sectionLabel,
      subjectName,
      classTitle: clean(req.body?.classTitle, 140) || `${gradeLabel}${sectionLabel} · ${subjectName}`,
      teacherAccountId: req.user!.sub,
      teacherName: req.user!.name,
      registeredStudentCount,
      opensAt: new Date(opensAtMs).toISOString(),
      lateAfterMinutes,
      gracePeriodMinutes,
      closesAt: new Date(opensAtMs + durationMin * 60_000).toISOString(),
      qrRotationSeconds,
      sessionStatus: 'active',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    issueRotatingToken(session);
    s.sessions.unshift(session);
    logAudit(s, req, 'qr_att.session_started', `${session.classTitle} (${registeredStudentCount} registered)`, session.id);
    writeDb(db);
    res.status(201).json({ session });
  },
);

qrClassroomAttendanceRouter.post(
  '/qr-attendance/sessions/:id/rotate',
  authenticate,
  allow(...TEACHER_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const ses = s.sessions.find((x) => x.id === req.params.id);
    if (!ses) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }
    if (ses.sessionStatus !== 'active') {
      res.status(409).json({ error: 'Cannot rotate QR token when session is paused or closed.' });
      return;
    }
    issueRotatingToken(ses);
    ses.updatedAt = nowIso();
    writeDb(db);
    res.json({
      sessionId: ses.id,
      sessionCode: ses.sessionCode,
      tokenValue: ses.currentTokenValue,
      expiresAt: ses.currentTokenExpiresAt,
      rotationSeconds: ses.qrRotationSeconds,
    });
  },
);

qrClassroomAttendanceRouter.patch(
  '/qr-attendance/sessions/:id/status',
  authenticate,
  allow(...TEACHER_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const ses = s.sessions.find((x) => x.id === req.params.id);
    if (!ses) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }
    const next = clean(req.body?.sessionStatus, 20);
    if (!['active', 'paused', 'closed'].includes(next)) {
      res.status(400).json({ error: 'Status must be active, paused, or closed.' });
      return;
    }
    ses.sessionStatus = next as QrAttendanceSession['sessionStatus'];
    if (next === 'active') issueRotatingToken(ses);
    if (next === 'closed') {
      ses.currentTokenValue = undefined;
      ses.currentTokenHash = undefined;
    }
    ses.updatedAt = nowIso();
    logAudit(s, req, `qr_att.session_${next}`, ses.classTitle, ses.id);
    writeDb(db);
    res.json({ session: ses });
  },
);

// ---------------------------------------------------------------------------
// STUDENT: NO-NAME-CALL QR CHECK-IN (DUPLICATE & PROXY DETECTION)
// ---------------------------------------------------------------------------
qrClassroomAttendanceRouter.post(
  '/qr-attendance/sessions/:id/checkin',
  authenticate,
  checkinLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const ses = s.sessions.find((x) => x.id === req.params.id || x.sessionCode === req.params.id);
    if (!ses) {
      res.status(404).json({ error: 'Attendance session not found.' });
      return;
    }

    const tokenValue = clean(req.body?.qrToken, 120);
    const rawDevice = clean(req.body?.deviceFingerprint, 180) || req.user!.sub;
    const deviceHash = sha256Hex(`${req.user!.sub}:${rawDevice}`);
    const submittedStudentId = clean(req.body?.studentId, 60) || req.user!.sub;
    const clientSubmissionId = clean(req.body?.clientSubmissionId, 80) || undefined;
    const nowMs = Date.now();

    // 1. Validate session time window & pause/close state
    const evalStatus = evaluateAttendanceStatus({
      nowMs,
      opensAtMs: new Date(ses.opensAt).getTime(),
      lateAfterMinutes: ses.lateAfterMinutes,
      closesAtMs: new Date(ses.closesAt).getTime(),
      gracePeriodMinutes: ses.gracePeriodMinutes,
      sessionStatus: ses.sessionStatus,
    });
    if (evalStatus === 'PAUSED' || evalStatus === 'CLOSED' || evalStatus === 'OUTSIDE_WINDOW') {
      recordPrivateAlert(s, {
        sessionId: ses.id,
        studentAccountId: req.user!.sub,
        studentId: submittedStudentId,
        studentNamePrivate: req.user!.name,
        alertType: 'outside_session_window',
        severity: 'low',
        details: `Check-in attempted when session status evaluated to ${evalStatus}.`,
      });
      writeDb(db);
      res.status(409).json({
        error: `Attendance submission unavailable (${evalStatus}). Ask your teacher for an approved manual correction if you had a technical or network issue.`,
      });
      return;
    }

    // 2. Duplicate submission check (blocks second record for same account in same session)
    const duplicate = s.records.find((r) => r.sessionId === ses.id && r.studentAccountId === req.user!.sub);
    if (duplicate) {
      recordPrivateAlert(s, {
        sessionId: ses.id,
        studentAccountId: req.user!.sub,
        studentId: duplicate.studentId,
        studentNamePrivate: duplicate.studentName,
        alertType: 'duplicate_submission',
        severity: 'medium',
        details: 'Duplicate check-in attempt blocked for the same student account and session.',
      });
      logAudit(s, req, 'qr_att.duplicate_blocked', `session=${ses.sessionCode}`, ses.id);
      writeDb(db);
      res.status(409).json({
        error: 'Attendance already recorded for your account in this session.',
        existingStatus: duplicate.status,
        recordedAt: duplicate.recordedAt,
      });
      return;
    }

    // 3. Rotating QR token validation & expiry check
    const tokenIssue = detectTokenIssue({
      expectedHash: ses.currentTokenHash,
      receivedToken: tokenValue,
      expiresAtMs: ses.currentTokenExpiresAt ? new Date(ses.currentTokenExpiresAt).getTime() : undefined,
      nowMs,
    });
    if (tokenIssue !== 'ok') {
      const alertType: QrAlertType = tokenIssue === 'expired' ? 'expired_qr_token' : 'invalid_qr_token';
      recordPrivateAlert(s, {
        sessionId: ses.id,
        studentAccountId: req.user!.sub,
        studentId: submittedStudentId,
        studentNamePrivate: req.user!.name,
        alertType,
        severity: 'medium',
        details: tokenIssue === 'expired' ? 'Expired rotating QR token used.' : 'Invalid/unmatched QR token submitted.',
      });
      writeDb(db);
      res.status(400).json({
        error: tokenIssue === 'expired' ? 'QR code expired. Scan the current rotating QR code on the board.' : 'Invalid QR code for this classroom session.',
        code: tokenIssue === 'expired' ? 'QR_EXPIRED' : 'QR_INVALID',
      });
      return;
    }

    // 4. Multi-device / proxy detection (NEVER silently approves suspicious activity)
    const deviceUsedByOther = s.records.some((r) => r.sessionId === ses.id && r.deviceHash === deviceHash);
    const activeRegistered = s.devices.find((d) => d.studentAccountId === req.user!.sub && d.status === 'active');
    const mismatchedDevice = Boolean(activeRegistered && activeRegistered.deviceFingerprintHash !== deviceHash);
    const suspicious = deviceUsedByOther || mismatchedDevice;

    let finalStatus: QrAttendanceStatus = evalStatus;
    let verificationNote = 'Verified via authenticated account and active rotating QR token.';
    if (suspicious) {
      finalStatus = 'PENDING_REVIEW';
      verificationNote = 'IDENTITY VERIFICATION REQUIRED — flagged privately for teacher review.';
      recordPrivateAlert(s, {
        sessionId: ses.id,
        studentAccountId: req.user!.sub,
        studentId: submittedStudentId,
        studentNamePrivate: req.user!.name,
        alertType: 'multi_device_attempt',
        severity: 'high',
        details: deviceUsedByOther
          ? 'Same device fingerprint used by more than one student account in this session.'
          : 'Check-in attempted from an unregistered device.',
      });
    }

    const record: QrAttendanceRecord = {
      id: makeId('qrr'),
      sessionId: ses.id,
      sessionTitle: ses.classTitle,
      gradeLabel: ses.gradeLabel,
      sectionLabel: ses.sectionLabel,
      subjectName: ses.subjectName,
      studentAccountId: req.user!.sub,
      studentId: submittedStudentId,
      studentName: req.user!.name,
      deviceHash,
      status: finalStatus,
      verificationNote,
      clientSubmissionId,
      recordedAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.records.unshift(record);
    logAudit(s, req, 'qr_att.checkin_recorded', `${ses.sessionCode} status=${finalStatus}`, ses.id);
    writeDb(db);

    broadcastSmartAttendanceEvent(ses.schoolId, {
      type: 'qr_attendance_checkin',
      sessionId: ses.id,
      sessionCode: ses.sessionCode,
      status: finalStatus,
      recordedAt: record.recordedAt,
    });

    res.status(201).json({
      confirmed: true,
      record: {
        id: record.id,
        sessionTitle: record.sessionTitle,
        status: record.status,
        verificationNote: record.verificationNote,
        recordedAt: record.recordedAt,
      },
    });
  },
);

// ---------------------------------------------------------------------------
// TEACHER DASHBOARD (PRIVATE TO AUTHORIZED TEACHERS & ADMINS)
// ---------------------------------------------------------------------------
qrClassroomAttendanceRouter.get(
  '/qr-attendance/teacher/dashboard',
  authenticate,
  allow(...TEACHER_ROLES),
  (_req, res) => {
    const db = readDb();
    const s = ensureState(db);
    const sessions = s.sessions.map((ses) => {
      const sesRecords = s.records.filter((r) => r.sessionId === ses.id);
      const sesAlerts = s.alerts.filter((a) => a.sessionId === ses.id);
      return {
        ...ses,
        currentTokenHash: undefined,
        stats: computeSessionDashboardStats(ses.registeredStudentCount, sesRecords, sesAlerts.length),
      };
    });
    res.json({
      sessions,
      records: s.records.slice(0, 200).map((r) => ({ ...r, deviceHash: r.deviceHash.slice(0, 10) })),
      alerts: s.alerts.slice(0, 100),
      corrections: s.corrections.slice(0, 100),
      auditLogs: s.auditLogs.slice(0, 80),
    });
  },
);

// ---------------------------------------------------------------------------
// TEACHER CORRECTION WITH REASON & AUDIT TRAIL
// ---------------------------------------------------------------------------
qrClassroomAttendanceRouter.patch(
  '/qr-attendance/records/:id/correct',
  authenticate,
  allow(...TEACHER_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const rec = s.records.find((r) => r.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    const newStatus = clean(req.body?.status, 20) as QrAttendanceStatus;
    const reason = clean(req.body?.reason, 240);
    if (!['PRESENT', 'LATE', 'ABSENT', 'PENDING_REVIEW', 'EXCUSED'].includes(newStatus) || !reason) {
      res.status(400).json({ error: 'Valid new status and documented correction reason are required.' });
      return;
    }
    const previousStatus = rec.status;
    rec.status = newStatus;
    rec.verificationNote = `Teacher correction: ${reason}`;
    rec.updatedAt = nowIso();
    s.corrections.unshift({
      id: makeId('cor'),
      recordId: rec.id,
      sessionId: rec.sessionId,
      previousStatus,
      newStatus,
      reason,
      requestedByRole: req.user!.role,
      changedByName: req.user!.name,
      createdAt: nowIso(),
    });
    logAudit(s, req, 'qr_att.record_corrected', `${previousStatus} -> ${newStatus} (${reason})`, rec.sessionId);
    writeDb(db);
    res.json({ record: { ...rec, deviceHash: rec.deviceHash.slice(0, 10) } });
  },
);

// ---------------------------------------------------------------------------
// STUDENT DASHBOARD (STRICT PRIVACY — ONLY OWN RECORDS!)
// ---------------------------------------------------------------------------
qrClassroomAttendanceRouter.get('/qr-attendance/my-history', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const myRecords = s.records
    .filter((r) => r.studentAccountId === req.user!.sub)
    .map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      sessionTitle: r.sessionTitle,
      gradeLabel: r.gradeLabel,
      sectionLabel: r.sectionLabel,
      subjectName: r.subjectName,
      status: r.status,
      verificationNote: r.verificationNote,
      recordedAt: r.recordedAt,
    }));
  const myDevices = s.devices
    .filter((d) => d.studentAccountId === req.user!.sub)
    .map((d) => ({
      id: d.id,
      deviceLabel: d.deviceLabel,
      platform: d.platform,
      status: d.status,
      registeredAt: d.registeredAt,
    }));
  const openSessions = s.sessions
    .filter((ses) => ses.sessionStatus === 'active')
    .map((ses) => ({
      id: ses.id,
      sessionCode: ses.sessionCode,
      classTitle: ses.classTitle,
      gradeLabel: ses.gradeLabel,
      sectionLabel: ses.sectionLabel,
      subjectName: ses.subjectName,
      closesAt: ses.closesAt,
    }));

  res.json({ records: myRecords, devices: myDevices, openSessions });
});
