import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, CROSS_SCHOOL_ROLES, type AuthRequest } from '../auth.ts';
import { appendAudit, buildDefaultSuperEcosystem, makeId, readDb, sha256Hex, writeDb, type StudentBleTokenRecord } from '../db.ts';
import { broadcastSmartAttendanceEvent } from '../ws/signaling.ts';
import type {
  AttendanceAudioAlertEvent,
  AttendanceSensorConfig,
  AttendanceSensorEvent,
  AttendanceStatus,
  BleSchoolCalibration,
  GpsAttendanceCheckin,
  SmartAttendanceEntry,
  SmartAttendanceSession,
} from '../../../src/types/uems.ts';

export const smartAttendanceRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function assertSchoolScope(req: AuthRequest, targetSchoolId: string): boolean {
  if (!req.user) return false;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === targetSchoolId;
}

function recomputeSessionCounts(
  session: SmartAttendanceSession,
  allEntries: SmartAttendanceEntry[],
): SmartAttendanceSession {
  const sessionEntries = allEntries.filter((e) => e.sessionId === session.id);
  const presentCount = sessionEntries.filter((e) => e.status === 'Present').length;
  const lateCount = sessionEntries.filter((e) => e.status === 'Late').length;
  const excusedCount = sessionEntries.filter((e) => e.status === 'Excused').length;
  const explicitAbsent = sessionEntries.filter((e) => e.status === 'Absent').length;
  const unverifiedCount = sessionEntries.filter(
    (e) => e.requiresTeacherConfirmation || !e.verifiedIdentity,
  ).length;
  const accounted = presentCount + lateCount + excusedCount + explicitAbsent;
  const absentCount =
    explicitAbsent + Math.max(0, session.totalRegistered - accounted);

  return {
    ...session,
    presentCount,
    lateCount,
    excusedCount,
    absentCount,
    unverifiedCount,
  };
}

// 1. Calibration Profiles per School / Zone (RSSI -> nominal 20m boundary heuristic)
smartAttendanceRouter.get('/smart-attendance/calibrations', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolId = CROSS_SCHOOL_ROLES.has(req.user!.role)
    ? sanitizeText(req.query.school_id, 40)
    : req.user!.schoolId || '';
  const list = (db.bleCalibrations || []).filter(
    (c) => !schoolId || schoolId === 'all' || c.schoolId === schoolId,
  );
  res.json({ calibrations: list });
});

smartAttendanceRouter.post(
  '/smart-attendance/calibrations',
  authenticate,
  allow(
    'teacher',
    'director',
    'school_admin',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId =
      sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
    if (!assertSchoolScope(req, schoolId)) {
      res.status(403).json({ error: 'Cannot calibrate BLE zone for another school.' });
      return;
    }
    const roomOrZoneName = sanitizeText(req.body?.roomOrZoneName, 120) || 'Main Classroom Block (20m Zone)';
    const nominalRadiusMeters = Math.max(5, Math.min(50, Number(req.body?.nominalRadiusMeters) || 20));
    const txPowerDbm = Math.max(-90, Math.min(-20, Number(req.body?.txPowerDbm) || -59));
    const rssiThresholdPresentDbm = Math.max(-95, Math.min(-35, Number(req.body?.rssiThresholdPresentDbm) || -76));
    const rssiThresholdUncertainDbm = Math.max(
      -105,
      Math.min(rssiThresholdPresentDbm - 4, Number(req.body?.rssiThresholdUncertainDbm) || -88),
    );
    const pathLossExponent = Math.max(1.5, Math.min(4.5, Number(req.body?.pathLossExponent) || 2.4));

    const list = db.bleCalibrations || [];
    const existingIdx = list.findIndex(
      (c) => c.schoolId === schoolId && c.roomOrZoneName.toLowerCase() === roomOrZoneName.toLowerCase(),
    );
    const record: BleSchoolCalibration = {
      id: existingIdx >= 0 ? list[existingIdx].id : makeId('blecal'),
      schoolId,
      roomOrZoneName,
      nominalRadiusMeters,
      txPowerDbm,
      rssiThresholdPresentDbm,
      rssiThresholdUncertainDbm,
      pathLossExponent,
      updatedBy: req.user!.name,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    if (existingIdx >= 0) {
      list[existingIdx] = record;
    } else {
      list.unshift(record);
    }
    db.bleCalibrations = list;
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'ble_calibration.updated',
      'ble_calibration',
      record.id,
      `${roomOrZoneName} · ${nominalRadiusMeters}m (Present >= ${rssiThresholdPresentDbm} dBm)`,
      schoolId,
    );
    writeDb(db);
    res.json({ calibration: record });
  },
);

// 2. Rotating Student BLE Identity Tokens (Blocks multi-account binding & enforces anti-spoofing)
smartAttendanceRouter.post(
  '/smart-attendance/tokens/rotate',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'teacher',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 48);
    const boundDeviceLabel = sanitizeText(req.body?.boundDeviceLabel, 120);
    const student = db.students.find((s) => s.id === studentId || s.studentUuid === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!assertSchoolScope(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot issue BLE identity tokens for another school.' });
      return;
    }

    const tokens = db.studentBleTokens || [];
    // Prevent same device label from being actively bound to multiple student accounts
    if (
      boundDeviceLabel &&
      tokens.some(
        (t) =>
          t.status === 'active' &&
          t.studentId !== student.id &&
          t.boundDeviceLabel &&
          t.boundDeviceLabel.toLowerCase() === boundDeviceLabel.toLowerCase(),
      )
    ) {
      db.identityFraudIncidents = [
        {
          id: makeId('frd'),
          schoolId: student.schoolId,
          stationCode: 'BLE-TOKEN-REGISTRY',
          scannedCode: boundDeviceLabel,
          studentId: student.id,
          studentUuid: student.studentUuid,
          registeredStudentName: student.fullName,
          incidentType: 'duplicate_id',
          severity: 'critical',
          description: `Blocked attempt to bind BLE token/device "${boundDeviceLabel}" already assigned to another active student.`,
          detectedBy: req.user!.name,
          detectedAt: new Date().toISOString(),
          status: 'pending_human_review',
        },
        ...(db.identityFraudIncidents || []),
      ];
      writeDb(db);
      res.status(409).json({
        error: 'Identity token/device is already registered to another active student account. Incident escalated for review.',
      });
      return;
    }

    const existing = tokens.find((t) => t.studentId === student.id);
    const nextEpoch = existing ? existing.keyEpoch + 1 : 1;
    const rawSecret = crypto.randomBytes(16).toString('hex');
    const tokenPublicId = `BLE-${student.studentCode}-E${nextEpoch}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const year = new Date().getFullYear();

    const updatedRecord: StudentBleTokenRecord = {
      id: existing?.id || makeId('bletok'),
      studentId: student.id,
      studentUuid: student.studentUuid,
      schoolId: student.schoolId,
      tokenPublicId,
      tokenSecretHash: sha256Hex(rawSecret),
      keyEpoch: nextEpoch,
      status: 'active',
      boundDeviceLabel: boundDeviceLabel || existing?.boundDeviceLabel || `Android BLE Pass · ${student.studentCode}`,
      rotatedAt: new Date().toISOString(),
      expiresAt: `${year + 1}-08-31T23:59:59.000Z`,
    };

    db.studentBleTokens = [
      updatedRecord,
      ...tokens.filter((t) => t.studentId !== student.id),
    ];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'ble_token.rotated',
      'student_ble_token',
      updatedRecord.id,
      `${student.fullName} · ${tokenPublicId} (Epoch ${nextEpoch})`,
      student.schoolId,
    );
    writeDb(db);

    const { tokenSecretHash: _omit, ...publicToken } = updatedRecord;
    res.status(201).json({ token: publicToken, rotatingNonceOnce: rawSecret });
  },
);

// 3. Teacher-Authorized Attendance Session Creation (OFF / 'idle' by default)
smartAttendanceRouter.post(
  '/smart-attendance/sessions',
  authenticate,
  allow(
    'teacher',
    'director',
    'school_admin',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId =
      sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
    if (!assertSchoolScope(req, schoolId)) {
      res.status(403).json({ error: 'Cannot create smart attendance session for another school.' });
      return;
    }
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 32);
    const section = sanitizeText(req.body?.section, 16) || 'A';
    const subjectId = sanitizeText(req.body?.subjectId, 48);
    const zoneName = sanitizeText(req.body?.zoneName, 120) || 'Main Classroom Block (20m Zone)';

    if (!gradeLevel || !subjectId) {
      res.status(400).json({ error: 'Grade level and subject are required to open a session.' });
      return;
    }

    const subject = db.subjects.find((s) => s.id === subjectId);
    const matchingStudents = db.students.filter(
      (s) =>
        s.schoolId === schoolId &&
        s.gradeLevel === gradeLevel &&
        (section === 'ALL' || s.section === section) &&
        s.status === 'Active',
    );

    const session: SmartAttendanceSession = {
      id: makeId('smatt'),
      schoolId,
      teacherId: req.user!.sub,
      teacherName: req.user!.name,
      gradeLevel,
      section,
      subjectId,
      subjectName: subject?.name || subjectId,
      zoneName,
      status: 'idle', // Privacy mandate: Attendance MUST remain OFF by default until teacher turns it ON
      nominalZoneMeters: 20,
      createdAt: new Date().toISOString(),
      totalRegistered: matchingStudents.length,
      presentCount: 0,
      absentCount: matchingStudents.length,
      lateCount: 0,
      excusedCount: 0,
      unverifiedCount: 0,
    };

    db.smartAttendanceSessions = [session, ...(db.smartAttendanceSessions || [])];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'smart_attendance.session_created',
      'smart_attendance_session',
      session.id,
      `${gradeLevel}-${section} · ${session.subjectName} (OFF by default)`,
      schoolId,
    );
    writeDb(db);
    broadcastSmartAttendanceEvent(schoolId, {
      type: 'smart_attendance:session_updated',
      session,
    });
    res.status(201).json({ session });
  },
);

// 4. Teacher Manual Session Control (ON / Pause / Stop)
smartAttendanceRouter.post(
  '/smart-attendance/sessions/:id/control',
  authenticate,
  allow(
    'teacher',
    'director',
    'school_admin',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const sessions = db.smartAttendanceSessions || [];
    const idx = sessions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Smart attendance session not found.' });
      return;
    }
    const session = sessions[idx];
    if (!assertSchoolScope(req, session.schoolId)) {
      res.status(403).json({ error: 'Cannot control attendance session for another school.' });
      return;
    }
    const action = sanitizeText(req.body?.action, 20);
    if (!['start', 'pause', 'stop'].includes(action)) {
      res.status(400).json({ error: 'Action must be start, pause, or stop.' });
      return;
    }

    const nowIso = new Date().toISOString();
    let updated: SmartAttendanceSession = { ...session };
    if (action === 'start') {
      updated.status = 'active';
      updated.startedAt = updated.startedAt || nowIso;
    } else if (action === 'pause') {
      updated.status = 'paused';
      updated.pausedAt = nowIso;
    } else {
      updated.status = 'stopped';
      updated.stoppedAt = nowIso;
    }
    updated = recomputeSessionCounts(updated, db.smartAttendanceEntries || []);
    sessions[idx] = updated;
    db.smartAttendanceSessions = sessions;

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `smart_attendance.session_${action}`,
      'smart_attendance_session',
      session.id,
      `Status -> ${updated.status}`,
      session.schoolId,
    );
    writeDb(db);
    broadcastSmartAttendanceEvent(session.schoolId, {
      type: 'smart_attendance:session_updated',
      session: updated,
    });
    res.json({ session: updated });
  },
);

// 5. BLE 20m Proximity Check-In (Only works when session === 'active'; verifies rotating token & RSSI calibration)
smartAttendanceRouter.post(
  '/smart-attendance/sessions/:id/ble-detect',
  authenticate,
  allow(
    'teacher',
    'director',
    'school_admin',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const sessions = db.smartAttendanceSessions || [];
    const sIdx = sessions.findIndex((s) => s.id === req.params.id);
    if (sIdx === -1) {
      res.status(404).json({ error: 'Smart attendance session not found.' });
      return;
    }
    const session = sessions[sIdx];
    if (!assertSchoolScope(req, session.schoolId)) {
      res.status(403).json({ error: 'Cannot submit BLE proximity scan for another school.' });
      return;
    }
    if (session.status !== 'active') {
      res.status(409).json({
        error: `Privacy guard: Smart attendance session is "${session.status}". Turn attendance ON before collecting BLE tokens.`,
      });
      return;
    }

    const tokenPublicId = sanitizeText(req.body?.tokenPublicId, 96).toUpperCase();
    const rssiDbm = Number(req.body?.rssiDbm);
    const simulatedStatus: AttendanceStatus = req.body?.markAsLate === true ? 'Late' : 'Present';

    if (!tokenPublicId || !Number.isFinite(rssiDbm)) {
      res.status(400).json({ error: 'Valid BLE tokenPublicId and RSSI signal strength (dBm) are required.' });
      return;
    }

    const calibration = (db.bleCalibrations || []).find(
      (c) => c.schoolId === session.schoolId,
    ) || {
      rssiThresholdPresentDbm: -76,
      rssiThresholdUncertainDbm: -88,
      nominalRadiusMeters: 20,
    };

    const matchingTokens = (db.studentBleTokens || []).filter(
      (t) => t.tokenPublicId.toUpperCase() === tokenPublicId,
    );

    const emitAudioAlert = (
      alertType: AttendanceAudioAlertEvent['alertType'],
      message: string,
    ): AttendanceAudioAlertEvent => {
      const cueCode = `CUE-${crypto.randomInt(100, 999)}`;
      const alert: AttendanceAudioAlertEvent = {
        id: makeId('aud'),
        sessionId: session.id,
        schoolId: session.schoolId,
        alertType,
        // Privacy rule: Audio cue avoids broadcasting student identity over public speakers
        message: `${cueCode}: ${message}`,
        anonymousCueCode: cueCode,
        acknowledged: false,
        createdAt: new Date().toISOString(),
      };
      db.attendanceAudioAlerts = [alert, ...(db.attendanceAudioAlerts || [])].slice(0, 200);
      return alert;
    };

    // Conflict / unknown token detection
    if (matchingTokens.length === 0) {
      const alert = emitAudioAlert(
        'uncertain_identity',
        'Unregistered BLE identity token detected inside classroom zone.',
      );
      db.identityFraudIncidents = [
        {
          id: makeId('frd'),
          schoolId: session.schoolId,
          stationCode: session.zoneName,
          scannedCode: tokenPublicId,
          incidentType: 'invalid_qr',
          severity: 'high',
          description: `Unregistered BLE identity token ${tokenPublicId} scanned during ${session.subjectName}.`,
          detectedBy: req.user!.name,
          detectedAt: new Date().toISOString(),
          status: 'pending_human_review',
        },
        ...(db.identityFraudIncidents || []),
      ];
      writeDb(db);
      broadcastSmartAttendanceEvent(session.schoolId, {
        type: 'smart_attendance:audio_alert',
        alert,
      });
      res.status(404).json({
        error: 'Unregistered BLE identity token. Teacher review & manual confirmation required.',
        audioAlert: alert,
      });
      return;
    }

    if (matchingTokens.length > 1 || matchingTokens[0].status !== 'active') {
      const alert = emitAudioAlert(
        'duplicate_id',
        'Duplicate or suspended BLE identity token detected. Teacher review required.',
      );
      db.identityFraudIncidents = [
        {
          id: makeId('frd'),
          schoolId: session.schoolId,
          stationCode: session.zoneName,
          scannedCode: tokenPublicId,
          studentId: matchingTokens[0].studentId,
          incidentType: 'duplicate_id',
          severity: 'critical',
          description: `Duplicate or suspended BLE token (${tokenPublicId}) flagged during active attendance session.`,
          detectedBy: req.user!.name,
          detectedAt: new Date().toISOString(),
          status: 'pending_human_review',
        },
        ...(db.identityFraudIncidents || []),
      ];
      writeDb(db);
      broadcastSmartAttendanceEvent(session.schoolId, {
        type: 'smart_attendance:audio_alert',
        alert,
      });
      res.status(409).json({
        error: 'Duplicate or suspended BLE identity token blocked. Review required.',
        audioAlert: alert,
      });
      return;
    }

    const tokenRec = matchingTokens[0];
    const student = db.students.find((s) => s.id === tokenRec.studentId);
    if (!student || student.schoolId !== session.schoolId) {
      const alert = emitAudioAlert(
        'uncertain_identity',
        'Cross-school BLE token detected inside classroom zone.',
      );
      writeDb(db);
      broadcastSmartAttendanceEvent(session.schoolId, {
        type: 'smart_attendance:audio_alert',
        alert,
      });
      res.status(403).json({
        error: 'BLE token belongs to a student outside this school.',
        audioAlert: alert,
      });
      return;
    }

    // Out of nominal 20m classroom signal envelope -> do NOT log attendance or location trace
    if (rssiDbm < calibration.rssiThresholdUncertainDbm) {
      res.status(202).json({
        ignoredOutOfZone: true,
        message: `Signal (${rssiDbm} dBm) below uncertain boundary (${calibration.rssiThresholdUncertainDbm} dBm); outside nominal 20m zone.`,
      });
      return;
    }

    // Prevent duplicate entries in same session
    const entries = db.smartAttendanceEntries || [];
    const existingEntry = entries.find(
      (e) => e.sessionId === session.id && e.studentId === student.id,
    );
    if (existingEntry) {
      res.json({
        ok: true,
        deduplicated: true,
        entry: existingEntry,
        session: sessions[sIdx],
      });
      return;
    }

    const isStrongInZone = rssiDbm >= calibration.rssiThresholdPresentDbm;
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);

    let audioAlert: AttendanceAudioAlertEvent | undefined;
    if (!isStrongInZone) {
      audioAlert = emitAudioAlert(
        'manual_confirmation',
        'Boundary RSSI signal strength detected; teacher manual confirmation required.',
      );
    }

    const entry: SmartAttendanceEntry = {
      id: makeId('sment'),
      sessionId: session.id,
      schoolId: session.schoolId,
      studentId: student.id,
      studentCode: student.studentCode,
      studentName: student.fullName,
      gradeLevel: student.gradeLevel,
      section: student.section,
      status: simulatedStatus,
      detectionMethod: 'ble_proximity',
      bleSignalRssiDbm: rssiDbm,
      signalConfidence: isStrongInZone ? 'strong_in_zone' : 'uncertain_boundary',
      requiresTeacherConfirmation: !isStrongInZone,
      verifiedIdentity: isStrongInZone,
      alertType: isStrongInZone ? undefined : 'manual_confirmation',
      teacherConfirmedBy: isStrongInZone ? req.user!.name : undefined,
      timestamp: nowIso,
      auditHistory: [
        {
          id: makeId('smah'),
          previousStatus: null,
          nextStatus: simulatedStatus,
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: isStrongInZone
            ? `BLE in-zone (${rssiDbm} dBm >= ${calibration.rssiThresholdPresentDbm} dBm)`
            : `BLE uncertain boundary (${rssiDbm} dBm) — pending teacher confirmation`,
          timestamp: nowIso,
        },
      ],
    };

    db.smartAttendanceEntries = [entry, ...entries];

    // Sync strong verified detections into main attendance table without overwriting existing entries
    if (isStrongInZone && !db.attendance.some((a) => a.studentId === student.id && a.date === todayDate)) {
      db.attendance.unshift({
        id: makeId('att'),
        schoolId: student.schoolId,
        studentId: student.id,
        date: todayDate,
        checkIn: nowIso,
        method: 'offline_sync',
        status: simulatedStatus,
      });
    }

    const updatedSession = recomputeSessionCounts(session, db.smartAttendanceEntries);
    sessions[sIdx] = updatedSession;
    db.smartAttendanceSessions = sessions;

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'smart_attendance.ble_detected',
      'smart_attendance_entry',
      entry.id,
      `${student.fullName} · ${rssiDbm} dBm (${entry.signalConfidence})`,
      session.schoolId,
    );
    writeDb(db);

    broadcastSmartAttendanceEvent(session.schoolId, {
      type: 'smart_attendance:entry_recorded',
      entry,
      session: updatedSession,
      audioAlert,
    });
    res.status(201).json({
      ok: true,
      deduplicated: false,
      entry,
      session: updatedSession,
      audioAlert: audioAlert || null,
    });
  },
);

// 6. Teacher Manual Confirmation / Fallback / Correction (with Audit History)
smartAttendanceRouter.post(
  '/smart-attendance/sessions/:id/entries',
  authenticate,
  allow(
    'teacher',
    'director',
    'school_admin',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const sessions = db.smartAttendanceSessions || [];
    const sIdx = sessions.findIndex((s) => s.id === req.params.id);
    if (sIdx === -1) {
      res.status(404).json({ error: 'Smart attendance session not found.' });
      return;
    }
    const session = sessions[sIdx];
    if (!assertSchoolScope(req, session.schoolId)) {
      res.status(403).json({ error: 'Cannot record attendance outside your school.' });
      return;
    }

    const studentId = sanitizeText(req.body?.studentId, 48);
    const status = req.body?.status as AttendanceStatus;
    const reason = sanitizeText(req.body?.reason, 200) || 'Confirmed by class teacher';
    if (!['Present', 'Absent', 'Late', 'Excused'].includes(status)) {
      res.status(400).json({ error: 'Status must be Present, Absent, Late, or Excused.' });
      return;
    }
    const student = db.students.find((s) => s.id === studentId);
    if (!student || student.schoolId !== session.schoolId) {
      res.status(404).json({ error: 'Student not found in this school.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);
    const entries = db.smartAttendanceEntries || [];
    const existingIdx = entries.findIndex(
      (e) => e.sessionId === session.id && e.studentId === student.id,
    );

    let savedEntry: SmartAttendanceEntry;
    if (existingIdx >= 0) {
      const prev = entries[existingIdx];
      savedEntry = {
        ...prev,
        status,
        requiresTeacherConfirmation: false,
        verifiedIdentity: true,
        teacherConfirmedBy: req.user!.name,
        timestamp: nowIso,
        auditHistory: [
          {
            id: makeId('smah'),
            previousStatus: prev.status,
            nextStatus: status,
            actorName: req.user!.name,
            actorRole: req.user!.role,
            reason,
            timestamp: nowIso,
          },
          ...prev.auditHistory,
        ],
      };
      entries[existingIdx] = savedEntry;
    } else {
      savedEntry = {
        id: makeId('sment'),
        sessionId: session.id,
        schoolId: session.schoolId,
        studentId: student.id,
        studentCode: student.studentCode,
        studentName: student.fullName,
        gradeLevel: student.gradeLevel,
        section: student.section,
        status,
        detectionMethod: 'manual_teacher',
        signalConfidence: 'manual_override',
        requiresTeacherConfirmation: false,
        verifiedIdentity: true,
        teacherConfirmedBy: req.user!.name,
        timestamp: nowIso,
        auditHistory: [
          {
            id: makeId('smah'),
            previousStatus: null,
            nextStatus: status,
            actorName: req.user!.name,
            actorRole: req.user!.role,
            reason,
            timestamp: nowIso,
          },
        ],
      };
      entries.unshift(savedEntry);
    }
    db.smartAttendanceEntries = entries;

    // Sync into main attendance ledger
    const attIdx = db.attendance.findIndex((a) => a.studentId === student.id && a.date === todayDate);
    if (attIdx >= 0) {
      db.attendance[attIdx] = { ...db.attendance[attIdx], status, method: 'manual' };
    } else {
      db.attendance.unshift({
        id: makeId('att'),
        schoolId: student.schoolId,
        studentId: student.id,
        date: todayDate,
        checkIn: nowIso,
        method: 'manual',
        status,
      });
    }

    const updatedSession = recomputeSessionCounts(session, entries);
    sessions[sIdx] = updatedSession;
    db.smartAttendanceSessions = sessions;

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'smart_attendance.teacher_confirmed',
      'smart_attendance_entry',
      savedEntry.id,
      `${student.fullName}: ${status} (${reason})`,
      session.schoolId,
    );
    writeDb(db);

    broadcastSmartAttendanceEvent(session.schoolId, {
      type: 'smart_attendance:entry_recorded',
      entry: savedEntry,
      session: updatedSession,
    });
    res.json({ entry: savedEntry, session: updatedSession });
  },
);

// 7. Acknowledge Teacher Audio Alert
smartAttendanceRouter.post('/smart-attendance/audio-alerts/:id/ack', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const list = db.attendanceAudioAlerts || [];
  const idx = list.findIndex((a) => a.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Audio alert not found.' });
    return;
  }
  list[idx] = { ...list[idx], acknowledged: true };
  db.attendanceAudioAlerts = list;
  writeDb(db);
  res.json({ alert: list[idx] });
});

// 8. Export Session Attendance CSV / Excel Sheet
smartAttendanceRouter.get('/smart-attendance/sessions/:id/export', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const session = (db.smartAttendanceSessions || []).find((s) => s.id === req.params.id);
  if (!session) {
    res.status(404).json({ error: 'Smart attendance session not found.' });
    return;
  }
  if (!assertSchoolScope(req, session.schoolId)) {
    res.status(403).json({ error: 'Forbidden for another school.' });
    return;
  }
  const entries = (db.smartAttendanceEntries || []).filter((e) => e.sessionId === session.id);
  const header = ['Session ID', 'Grade', 'Section', 'Subject', 'Teacher', 'Student Code', 'Student Name', 'Status', 'Method', 'Signal (dBm)', 'Confidence', 'Confirmed By', 'Timestamp'];
  const rows = entries.map((e) => [
    session.id,
    e.gradeLevel,
    e.section,
    session.subjectName,
    session.teacherName,
    e.studentCode,
    `"${e.studentName.replace(/"/g, '""')}"`,
    e.status,
    e.detectionMethod,
    e.bleSignalRssiDbm ?? 'N/A',
    e.signalConfidence,
    e.teacherConfirmedBy || 'Pending',
    e.timestamp,
  ]);
  const csvContent = `\uFEFF${[header.join(','), ...rows.map((r) => r.join(','))].join('\n')}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="smart-attendance-${session.gradeLevel}-${session.section}.csv"`);
  res.send(csvContent);
});

// =========================================================================
// 9. AUTOMATIC UWB 5-METER SENSOR CONFIGURATION, EVENT INGESTION & ROLLUPS
// =========================================================================

function buildDefaultSensorConfig(schoolId: string, updatedBy = 'System Administrator'): AttendanceSensorConfig {
  return {
    id: `uwb-cfg-${schoolId}`,
    schoolId,
    mode: 'automatic',
    enabled: true,
    sensor: {
      type: 'UWB',
      enabled: true,
      radiusMeters: 10,
      distanceUnit: 'meters',
    },
    verification: {
      requireRegisteredStudent: true,
      requireRegisteredDevice: true,
      requireAuthenticatedSensor: true,
      duplicatePrevention: true,
    },
    recording: {
      daily: true,
      weekly: true,
      monthly: true,
      annual: true,
      storeEntryTime: true,
      storeExitTime: true,
    },
    fallback: {
      enabled: true,
      methods: ['QR', 'TEACHER_ENTRY'],
    },
    updatedBy,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

smartAttendanceRouter.get('/smart-attendance/sensor-config', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const requestedSchool = CROSS_SCHOOL_ROLES.has(req.user!.role)
    ? sanitizeText(req.query.school_id, 40)
    : req.user!.schoolId || db.schools[0]?.id || 'sch-001';

  const configs = (db.attendanceSensorConfigs || []).filter(
    (c) => !requestedSchool || requestedSchool === 'all' || c.schoolId === requestedSchool,
  );
  const fallbackSchoolId =
    requestedSchool && requestedSchool !== 'all' ? requestedSchool : db.schools[0]?.id || 'sch-001';
  const primary = configs[0] || buildDefaultSensorConfig(fallbackSchoolId);

  res.json({
    config: primary,
    configs: configs.length ? configs : [primary],
  });
});

function upsertSensorConfigHandler(req: AuthRequest, res: express.Response) {
  const db = readDb();
  const schoolId =
    sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
  if (!assertSchoolScope(req, schoolId)) {
    res.status(403).json({ error: 'Cannot configure attendance sensor for another school.' });
    return;
  }

  const list = db.attendanceSensorConfigs || [];
  const existingIdx = list.findIndex((c) => c.schoolId === schoolId);
  const base = existingIdx >= 0 ? list[existingIdx] : buildDefaultSensorConfig(schoolId, req.user!.name);
  const body = (req.body || {}) as Record<string, unknown>;
  const sensorInput = (body.sensor || {}) as Record<string, unknown>;
  const verificationInput = (body.verification || {}) as Record<string, unknown>;
  const recordingInput = (body.recording || {}) as Record<string, unknown>;
  const fallbackInput = (body.fallback || {}) as Record<string, unknown>;

  const rawRadius = Number(
    sensorInput.radiusMeters ?? sensorInput.radius_meters ?? base.sensor.radiusMeters,
  );
  const clampedRadius = Number.isFinite(rawRadius) ? Math.max(1, Math.min(50, Number(rawRadius.toFixed(2)))) : 10;
  const sensorType = sensorInput.type === 'BLE' || sensorInput.type === 'UWB' ? sensorInput.type : base.sensor.type;
  const rawMethods = Array.isArray(fallbackInput.methods) ? fallbackInput.methods : base.fallback.methods;
  const methods = rawMethods.filter(
    (m): m is 'QR' | 'TEACHER_ENTRY' => m === 'QR' || m === 'TEACHER_ENTRY',
  );

  const updated: AttendanceSensorConfig = {
    ...base,
    mode: body.mode === 'manual' ? 'manual' : body.mode === 'automatic' ? 'automatic' : base.mode,
    enabled: typeof body.enabled === 'boolean' ? body.enabled : base.enabled,
    sensor: {
      type: sensorType,
      enabled: typeof sensorInput.enabled === 'boolean' ? sensorInput.enabled : base.sensor.enabled,
      radiusMeters: clampedRadius,
      distanceUnit: 'meters',
    },
    verification: {
      requireRegisteredStudent:
        typeof (verificationInput.requireRegisteredStudent ?? verificationInput.require_registered_student) === 'boolean'
          ? Boolean(verificationInput.requireRegisteredStudent ?? verificationInput.require_registered_student)
          : base.verification.requireRegisteredStudent,
      requireRegisteredDevice:
        typeof (verificationInput.requireRegisteredDevice ?? verificationInput.require_registered_device) === 'boolean'
          ? Boolean(verificationInput.requireRegisteredDevice ?? verificationInput.require_registered_device)
          : base.verification.requireRegisteredDevice,
      requireAuthenticatedSensor:
        typeof (verificationInput.requireAuthenticatedSensor ?? verificationInput.require_authenticated_sensor) === 'boolean'
          ? Boolean(verificationInput.requireAuthenticatedSensor ?? verificationInput.require_authenticated_sensor)
          : base.verification.requireAuthenticatedSensor,
      duplicatePrevention:
        typeof (verificationInput.duplicatePrevention ?? verificationInput.duplicate_prevention) === 'boolean'
          ? Boolean(verificationInput.duplicatePrevention ?? verificationInput.duplicate_prevention)
          : base.verification.duplicatePrevention,
    },
    recording: {
      daily: typeof recordingInput.daily === 'boolean' ? recordingInput.daily : base.recording.daily,
      weekly: typeof recordingInput.weekly === 'boolean' ? recordingInput.weekly : base.recording.weekly,
      monthly: typeof recordingInput.monthly === 'boolean' ? recordingInput.monthly : base.recording.monthly,
      annual: typeof recordingInput.annual === 'boolean' ? recordingInput.annual : base.recording.annual,
      storeEntryTime:
        typeof (recordingInput.storeEntryTime ?? recordingInput.store_entry_time) === 'boolean'
          ? Boolean(recordingInput.storeEntryTime ?? recordingInput.store_entry_time)
          : base.recording.storeEntryTime,
      storeExitTime:
        typeof (recordingInput.storeExitTime ?? recordingInput.store_exit_time) === 'boolean'
          ? Boolean(recordingInput.storeExitTime ?? recordingInput.store_exit_time)
          : base.recording.storeExitTime,
    },
    fallback: {
      enabled: typeof fallbackInput.enabled === 'boolean' ? fallbackInput.enabled : base.fallback.enabled,
      methods: methods.length > 0 ? Array.from(new Set(methods)) : ['QR', 'TEACHER_ENTRY'],
    },
    updatedBy: req.user!.name,
    updatedAt: new Date().toISOString().slice(0, 10),
  };

  if (existingIdx >= 0) {
    list[existingIdx] = updated;
  } else {
    list.unshift(updated);
  }
  db.attendanceSensorConfigs = list;
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'attendance_sensor_config.updated',
    'attendance_sensor_config',
    updated.id,
    `${updated.sensor.type} · ${updated.sensor.radiusMeters}m (${updated.mode}, enabled=${updated.enabled})`,
    schoolId,
  );
  writeDb(db);
  broadcastSmartAttendanceEvent(schoolId, {
    type: 'smart_attendance:sensor_config_updated',
    config: updated,
  });
  res.json({ config: updated });
}

const SENSOR_STAFF_ROLES = [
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

smartAttendanceRouter.put(
  '/smart-attendance/sensor-config',
  authenticate,
  allow(...SENSOR_STAFF_ROLES),
  upsertSensorConfigHandler,
);

smartAttendanceRouter.post(
  '/smart-attendance/sensor-config',
  authenticate,
  allow(...SENSOR_STAFF_ROLES),
  upsertSensorConfigHandler,
);

smartAttendanceRouter.post(
  '/smart-attendance/sensor-events',
  authenticate,
  allow(...SENSOR_STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const rawEventType = sanitizeText(req.body?.eventType || req.body?.event_type, 24).toUpperCase();
    const eventType = (['ENTRY', 'EXIT', 'QR_FALLBACK', 'TEACHER_ENTRY'].includes(rawEventType)
      ? rawEventType
      : 'ENTRY') as AttendanceSensorEvent['eventType'];

    const studentRef = sanitizeText(req.body?.studentId || req.body?.student_id, 64);
    const deviceId = sanitizeText(req.body?.deviceId || req.body?.device_id, 120);
    const sensorId = sanitizeText(req.body?.sensorId || req.body?.sensor_id, 80);
    const rawEventId = sanitizeText(req.body?.eventId || req.body?.event_id, 80);
    const eventId = rawEventId || crypto.randomUUID();
    const note = sanitizeText(req.body?.note, 200);
    const rawDistance = req.body?.distanceMeters ?? req.body?.distance_meters;
    const distanceMeters = rawDistance === undefined || rawDistance === null ? 0 : Number(rawDistance);

    const requestedSchoolId = sanitizeText(req.body?.schoolId || req.body?.school_id, 40);
    const student = db.students.find(
      (s) => s.id === studentRef || s.studentUuid === studentRef || s.studentCode === studentRef,
    );
    const schoolId = requestedSchoolId || student?.schoolId || req.user!.schoolId || db.schools[0]?.id || 'sch-001';

    if (!assertSchoolScope(req, schoolId)) {
      res.status(403).json({ error: 'Cannot record sensor attendance events for another school.' });
      return;
    }

    const config =
      (db.attendanceSensorConfigs || []).find((c) => c.schoolId === schoolId) ||
      buildDefaultSensorConfig(schoolId);

    const isFallback = eventType === 'QR_FALLBACK' || eventType === 'TEACHER_ENTRY';
    if (isFallback) {
      const requiredMethod = eventType === 'QR_FALLBACK' ? 'QR' : 'TEACHER_ENTRY';
      if (!config.fallback.enabled || !config.fallback.methods.includes(requiredMethod)) {
        res.status(403).json({
          error: `Fallback method ${requiredMethod} is disabled by school attendance sensor policy.`,
        });
        return;
      }
    } else {
      if (!config.enabled || !config.sensor.enabled || config.mode !== 'automatic') {
        res.status(409).json({
          error: 'Automatic UWB/BLE sensor capture is currently disabled. Use QR or Teacher fallback.',
        });
        return;
      }
      if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
        res.status(400).json({ error: 'Valid non-negative distanceMeters measurement is required.' });
        return;
      }
      if (config.verification.requireAuthenticatedSensor) {
        const matchedSensor = sensorId
          ? db.biometricDevices.find(
              (d) =>
                d.schoolId === schoolId &&
                d.status === 'active' &&
                (d.id === sensorId || d.deviceCode.toUpperCase() === sensorId.toUpperCase()),
            )
          : undefined;
        if (!matchedSensor) {
          res.status(403).json({
            error: 'Unauthenticated or unregistered UWB sensor hardware rejected.',
          });
          return;
        }
      }
    }

    if (config.verification.requireRegisteredStudent && (!student || student.schoolId !== schoolId)) {
      res.status(student ? 403 : 404).json({
        error: student
          ? 'Student belongs to a different school.'
          : 'Unregistered student rejected by attendance verification policy.',
      });
      return;
    }

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    if (!isFallback && config.verification.requireRegisteredDevice) {
      const tokens = db.studentBleTokens || [];
      const activeStudentToken = tokens.find(
        (t) =>
          t.studentId === student.id &&
          t.status === 'active' &&
          deviceId &&
          (t.tokenPublicId.toUpperCase() === deviceId.toUpperCase() ||
            t.id === deviceId ||
            (t.boundDeviceLabel || '').toLowerCase() === deviceId.toLowerCase()),
      );
      if (!activeStudentToken) {
        const foreignToken = deviceId
          ? tokens.find(
              (t) =>
                t.studentId !== student.id &&
                (t.tokenPublicId.toUpperCase() === deviceId.toUpperCase() ||
                  t.id === deviceId ||
                  (t.boundDeviceLabel || '').toLowerCase() === deviceId.toLowerCase()),
            )
          : undefined;
        if (foreignToken) {
          const holderStudent = db.students.find((s) => s.id === foreignToken.studentId);
          const holderName = holderStudent?.fullName || foreignToken.studentId;
          const holderCode = holderStudent?.studentCode || foreignToken.tokenPublicId;
          const holderGrade = holderStudent
            ? `${holderStudent.gradeLevel}-${holderStudent.section}`
            : 'Unknown';
          const directAlert = `Mismatch detected: ID/attempt submitted for ${student.fullName} (${student.studentCode}), but device "${deviceId}" is registered to ${holderName} (${holderCode}, ${holderGrade}).`;
          db.identityFraudIncidents = [
            {
              id: makeId('frd'),
              schoolId,
              stationCode: sensorId || 'UWB-10M-GATE',
              scannedCode: deviceId,
              studentId: student.id,
              studentUuid: student.studentUuid,
              registeredStudentName: student.fullName,
              suspectedHolderStudentId: holderStudent?.id || foreignToken.studentId,
              suspectedHolderName: holderName,
              suspectedHolderCode: holderCode,
              suspectedHolderGradeSection: holderGrade,
              incidentType: 'proxy_id_holder',
              severity: 'critical',
              description: directAlert,
              detectedBy: req.user!.name,
              detectedAt: new Date().toISOString(),
              status: 'pending_human_review',
            },
            ...(db.identityFraudIncidents || []),
          ];
          db.notifications.unshift({
            id: makeId('ntf'),
            schoolId,
            recipientRole: 'director',
            title: `Proxy ID / Device Holder Identified: ${holderName}`,
            message: directAlert,
            relatedStudentId: student.id,
            read: false,
            createdAt: new Date().toISOString().slice(0, 10),
          });
          writeDb(db);
          res.status(403).json({
            error: directAlert,
            cardOwner: {
              id: student.id,
              fullName: student.fullName,
              studentCode: student.studentCode,
              gradeSection: `${student.gradeLevel}-${student.section}`,
            },
            detectedHolder: {
              id: holderStudent?.id || foreignToken.studentId,
              fullName: holderName,
              studentCode: holderCode,
              gradeSection: holderGrade,
            },
          });
          return;
        }
        res.status(403).json({
          error: 'Unregistered or inactive student device rejected.',
        });
        return;
      }
    }

    const existingEvents = db.attendanceSensorEvents || [];
    if (
      config.verification.duplicatePrevention &&
      rawEventId &&
      existingEvents.some((ev) => ev.eventId === eventId)
    ) {
      res.status(409).json({
        error: `Duplicate sensor event UUID "${eventId}" rejected.`,
        duplicatePrevented: true,
      });
      return;
    }

    // Outside configured UWB radius (default 5 meters) -> do NOT mark Present
    if (!isFallback && distanceMeters > config.sensor.radiusMeters) {
      res.status(202).json({
        ok: true,
        ignoredOutOfZone: true,
        verified: false,
        distanceMeters,
        radiusMeters: config.sensor.radiusMeters,
        message: `Measurement ${distanceMeters.toFixed(2)}m exceeds ${config.sensor.radiusMeters}m ${config.sensor.type} zone.`,
      });
      return;
    }

    const suppliedTime = sanitizeText(req.body?.timestamp, 40);
    const parsedTime = suppliedTime ? Date.parse(suppliedTime) : NaN;
    const nowIso = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);

    const entryTime =
      eventType !== 'EXIT' && config.recording.storeEntryTime ? nowIso : undefined;
    const exitTime =
      eventType === 'EXIT' && config.recording.storeExitTime ? nowIso : undefined;

    const savedEvent: AttendanceSensorEvent = {
      id: makeId('uwbev'),
      eventId,
      schoolId,
      studentId: student.id,
      studentCode: student.studentCode,
      studentName: student.fullName,
      deviceId: deviceId || (eventType === 'QR_FALLBACK' ? 'QR-CARD-SCAN' : 'TEACHER-MANUAL'),
      sensorId: sensorId || (isFallback ? eventType : 'UWB-GATE-01'),
      distanceMeters: Number.isFinite(distanceMeters) ? Number(distanceMeters.toFixed(2)) : 0,
      eventType,
      verified: true,
      entryTime,
      exitTime,
      note: note || undefined,
      recordedAt: nowIso,
    };

    db.attendanceSensorEvents = [savedEvent, ...existingEvents].slice(0, 1000);

    // Sync into daily attendance ledger with entry/exit timestamps
    const attMethod =
      eventType === 'QR_FALLBACK'
        ? 'qr_fallback'
        : eventType === 'TEACHER_ENTRY'
          ? 'manual'
          : 'uwb_sensor';

    const existingAttIdx = db.attendance.findIndex(
      (a) => a.studentId === student.id && a.date === todayDate,
    );
    if (existingAttIdx >= 0) {
      const prev = db.attendance[existingAttIdx];
      db.attendance[existingAttIdx] = {
        ...prev,
        checkIn: prev.checkIn || entryTime,
        checkOut: exitTime || prev.checkOut,
        status: prev.status || 'Present',
        method: prev.method || attMethod,
      };
    } else {
      db.attendance.unshift({
        id: makeId('att'),
        schoolId,
        studentId: student.id,
        date: todayDate,
        checkIn: entryTime || (eventType === 'EXIT' ? undefined : nowIso),
        checkOut: exitTime,
        method: attMethod,
        status: 'Present',
      });
    }

    const parentNotification = {
      id: makeId('ntf'),
      schoolId,
      recipientRole: 'parent' as const,
      recipientParentId: student.parentUserId,
      title: `Attendance ${eventType}: ${student.fullName}`,
      message: `${student.fullName} (${student.studentCode}) recorded ${eventType} via ${savedEvent.sensorId} (${savedEvent.distanceMeters}m).`,
      relatedStudentId: student.id,
      read: false,
      createdAt: todayDate,
    };
    db.notifications.unshift(parentNotification);

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `attendance_sensor.${eventType.toLowerCase()}`,
      'attendance_sensor_event',
      savedEvent.id,
      `${student.fullName} · ${eventType} · ${savedEvent.distanceMeters}m (${savedEvent.sensorId})`,
      schoolId,
    );
    writeDb(db);
    broadcastSmartAttendanceEvent(schoolId, {
      type: 'smart_attendance:sensor_event_recorded',
      event: savedEvent,
    });

    res.status(201).json({
      ok: true,
      verified: true,
      event: savedEvent,
      attendanceUpdated: true,
      parentNotification,
    });
  },
);

smartAttendanceRouter.get('/smart-attendance/reports/summary', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const rawPeriod = sanitizeText(req.query.period, 16).toLowerCase();
  const period = (['daily', 'weekly', 'monthly', 'annual'].includes(rawPeriod)
    ? rawPeriod
    : 'daily') as 'daily' | 'weekly' | 'monthly' | 'annual';

  const schoolId = CROSS_SCHOOL_ROLES.has(req.user!.role)
    ? sanitizeText(req.query.school_id, 40) || 'all'
    : req.user!.schoolId || db.schools[0]?.id || 'sch-001';

  const selfStudentId =
    req.user!.role === 'student'
      ? db.userAccounts.find((u) => u.id === req.user!.sub)?.studentId || req.user!.sub
      : null;

  const config =
    (db.attendanceSensorConfigs || []).find(
      (c) => schoolId === 'all' || c.schoolId === schoolId,
    ) || buildDefaultSensorConfig(schoolId === 'all' ? db.schools[0]?.id || 'sch-001' : schoolId);

  const computeWindow = (days: number) => {
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
    const cutoffDate = new Date(cutoffMs).toISOString().slice(0, 10);
    const todayDate = new Date().toISOString().slice(0, 10);

    const attList = db.attendance.filter((a) => {
      if (schoolId !== 'all' && a.schoolId !== schoolId) return false;
      if (selfStudentId && a.studentId !== selfStudentId) return false;
      return days === 0 ? a.date === todayDate : a.date >= cutoffDate;
    });
    const evList = (db.attendanceSensorEvents || []).filter((e) => {
      if (schoolId !== 'all' && e.schoolId !== schoolId) return false;
      if (selfStudentId && e.studentId !== selfStudentId) return false;
      if (days === 0) return e.recordedAt.slice(0, 10) === todayDate;
      return Date.parse(e.recordedAt) >= cutoffMs;
    });

    const present = attList.filter((a) => a.status === 'Present').length;
    const late = attList.filter((a) => a.status === 'Late').length;
    const absent = attList.filter((a) => a.status === 'Absent').length;
    const excused = attList.filter((a) => a.status === 'Excused').length;
    const totalRecords = attList.length;
    const attendanceRatePct =
      totalRecords > 0 ? Math.round(((present + late) / totalRecords) * 100) : 0;

    return {
      totalRecords,
      present,
      late,
      absent,
      excused,
      attendanceRatePct,
      totalEvents: evList.length,
      verifiedSensorEvents: evList.filter((e) => e.verified).length,
      entryCount: evList.filter((e) => e.eventType === 'ENTRY').length,
      exitCount: evList.filter((e) => e.eventType === 'EXIT').length,
      fallbackCount: evList.filter(
        (e) => e.eventType === 'QR_FALLBACK' || e.eventType === 'TEACHER_ENTRY',
      ).length,
      events: evList,
    };
  };

  const daily = computeWindow(0);
  const weekly = computeWindow(7);
  const monthly = computeWindow(30);
  const annual = computeWindow(365);

  const selected =
    period === 'daily'
      ? daily
      : period === 'weekly'
        ? weekly
        : period === 'monthly'
          ? monthly
          : annual;

  const { events: recentEvents, ...totals } = selected;
  const { events: _d, ...dailyTotals } = daily;
  const { events: _w, ...weeklyTotals } = weekly;
  const { events: _m, ...monthlyTotals } = monthly;
  const { events: _y, ...annualTotals } = annual;

  res.json({
    period,
    schoolId,
    recordingEnabled: config.recording[period],
    config,
    totals,
    periodBreakdown: {
      daily: dailyTotals,
      weekly: weeklyTotals,
      monthly: monthlyTotals,
      annual: annualTotals,
    },
    recentSensorEvents: recentEvents.slice(0, 25),
  });
});

// =========================================================================
// 10. AUTHORIZED GPS GEOFENCE CHECK-IN & OFFLINE QUEUE BATCH SYNC
// =========================================================================

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

smartAttendanceRouter.post(
  '/smart-attendance/gps-checkin',
  authenticate,
  allow(...SENSOR_STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    if (!db.superEcosystem) {
      db.superEcosystem = buildDefaultSuperEcosystem(db.schools, db.students);
    }
    const studentRef = sanitizeText(req.body?.studentId, 64);
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const rawEventId = sanitizeText(req.body?.eventId, 80);
    const eventId = rawEventId || crypto.randomUUID();
    const source: GpsAttendanceCheckin['source'] =
      req.body?.source === 'offline_queue' ? 'offline_queue' : 'gps_live';

    if (!studentRef || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      res.status(400).json({ error: 'studentId, valid latitude, and longitude are required.' });
      return;
    }
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      res.status(400).json({ error: 'Coordinates out of valid geographic bounds.' });
      return;
    }

    const student = db.students.find(
      (s) => s.id === studentRef || s.studentCode === studentRef || s.studentUuid === studentRef,
    );
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!assertSchoolScope(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot record GPS attendance for another school.' });
      return;
    }

    if (rawEventId && db.superEcosystem.gpsCheckins.some((c) => c.eventId === eventId)) {
      res.status(409).json({
        error: `Duplicate GPS check-in eventId "${eventId}" rejected.`,
        duplicatePrevented: true,
      });
      return;
    }

    const geofence = db.superEcosystem.campusGeofences.find((g) => g.schoolId === student.schoolId) || {
      schoolId: student.schoolId,
      campusName: 'Default Campus',
      latitude: 9.0192,
      longitude: 38.7525,
      radiusMeters: 250,
    };

    const distanceMeters = haversineMeters(latitude, longitude, geofence.latitude, geofence.longitude);
    const withinCampus = distanceMeters <= geofence.radiusMeters;
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);

    const checkin: GpsAttendanceCheckin = {
      id: makeId('gps'),
      eventId,
      schoolId: student.schoolId,
      studentId: student.id,
      studentName: student.fullName,
      latitude,
      longitude,
      distanceMeters,
      campusRadiusMeters: geofence.radiusMeters,
      verified: withinCampus,
      source,
      recordedBy: req.user!.name,
      recordedAt: nowIso,
    };

    db.superEcosystem.gpsCheckins.unshift(checkin);
    db.superEcosystem.gpsCheckins = db.superEcosystem.gpsCheckins.slice(0, 500);

    if (!withinCampus) {
      writeDb(db);
      res.status(202).json({
        ok: true,
        ignoredOutOfGeofence: true,
        verified: false,
        checkin,
        message: `GPS location is ${distanceMeters}m from campus center (allowed radius ${geofence.radiusMeters}m).`,
      });
      return;
    }

    const existingAttIdx = db.attendance.findIndex(
      (a) => a.studentId === student.id && a.date === todayDate,
    );
    if (existingAttIdx >= 0) {
      db.attendance[existingAttIdx] = {
        ...db.attendance[existingAttIdx],
        checkIn: db.attendance[existingAttIdx].checkIn || nowIso,
        status: 'Present',
        method: 'gps_verified',
      };
    } else {
      db.attendance.unshift({
        id: makeId('att'),
        schoolId: student.schoolId,
        studentId: student.id,
        date: todayDate,
        checkIn: nowIso,
        method: 'gps_verified',
        status: 'Present',
      });
    }

    const parentNotification = {
      id: makeId('ntf'),
      schoolId: student.schoolId,
      recipientRole: 'parent' as const,
      recipientParentId: student.parentUserId,
      title: `GPS Attendance Confirmed: ${student.fullName}`,
      message: `${student.fullName} checked in within ${distanceMeters}m of ${geofence.campusName}.`,
      relatedStudentId: student.id,
      read: false,
      createdAt: todayDate,
    };
    db.notifications.unshift(parentNotification);

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'smart_attendance.gps_checkin',
      'gps_attendance_checkin',
      checkin.id,
      `${student.fullName} · ${distanceMeters}m (${source})`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({
      ok: true,
      verified: true,
      checkin,
      parentNotification,
    });
  },
);

smartAttendanceRouter.post(
  '/smart-attendance/offline-sync',
  authenticate,
  allow(...SENSOR_STAFF_ROLES),
  (req: AuthRequest, res) => {
    const rawEvents = Array.isArray(req.body?.events) ? req.body.events : [];
    if (!rawEvents.length) {
      res.status(400).json({ error: 'Provide a non-empty events array to synchronize.' });
      return;
    }

    const db = readDb();
    if (!db.superEcosystem) {
      db.superEcosystem = buildDefaultSuperEcosystem(db.schools, db.students);
    }

    let synced = 0;
    let deduplicated = 0;
    let rejected = 0;
    const results: Array<{ eventId: string; status: 'synced' | 'deduplicated' | 'rejected'; reason?: string }> = [];

    for (const raw of rawEvents.slice(0, 100)) {
      const ev = (raw || {}) as Record<string, unknown>;
      const eventId = sanitizeText(ev.eventId, 80);
      const studentRef = sanitizeText(ev.studentId, 64);
      const status = (['Present', 'Absent', 'Late', 'Excused'].includes(String(ev.status))
        ? String(ev.status)
        : 'Present') as AttendanceStatus;
      const recordedDate = sanitizeText(ev.date, 12) || new Date().toISOString().slice(0, 10);

      if (!eventId || !studentRef) {
        rejected += 1;
        results.push({ eventId: eventId || 'missing', status: 'rejected', reason: 'Missing eventId or studentId' });
        continue;
      }

      const alreadySynced =
        (db.attendanceSensorEvents || []).some((e) => e.eventId === eventId) ||
        db.superEcosystem.gpsCheckins.some((g) => g.eventId === eventId);
      if (alreadySynced) {
        deduplicated += 1;
        results.push({ eventId, status: 'deduplicated' });
        continue;
      }

      const student = db.students.find(
        (s) => s.id === studentRef || s.studentCode === studentRef || s.studentUuid === studentRef,
      );
      if (!student || !assertSchoolScope(req, student.schoolId)) {
        rejected += 1;
        results.push({ eventId, status: 'rejected', reason: 'Student not found or out of school scope' });
        continue;
      }

      const nowIso = new Date().toISOString();
      const sensorEv: AttendanceSensorEvent = {
        id: makeId('uwbev'),
        eventId,
        schoolId: student.schoolId,
        studentId: student.id,
        studentCode: student.studentCode,
        studentName: student.fullName,
        deviceId: sanitizeText(ev.deviceId, 80) || 'OFFLINE-QUEUE',
        sensorId: 'OFFLINE-SYNC',
        distanceMeters: Number.isFinite(Number(ev.distanceMeters)) ? Number(ev.distanceMeters) : 0,
        eventType: 'TEACHER_ENTRY',
        verified: true,
        entryTime: nowIso,
        note: 'Synced from offline queue',
        recordedAt: nowIso,
      };
      db.attendanceSensorEvents = [sensorEv, ...(db.attendanceSensorEvents || [])].slice(0, 1000);

      const attIdx = db.attendance.findIndex((a) => a.studentId === student.id && a.date === recordedDate);
      if (attIdx >= 0) {
        db.attendance[attIdx] = { ...db.attendance[attIdx], status, method: 'offline_sync' };
      } else {
        db.attendance.unshift({
          id: makeId('att'),
          schoolId: student.schoolId,
          studentId: student.id,
          date: recordedDate,
          checkIn: nowIso,
          method: 'offline_sync',
          status,
        });
      }

      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId: student.schoolId,
        recipientRole: 'parent',
        recipientParentId: student.parentUserId,
        title: `Offline Attendance Synced: ${student.fullName}`,
        message: `${student.fullName} marked ${status} for ${recordedDate} via offline queue synchronization.`,
        relatedStudentId: student.id,
        read: false,
        createdAt: nowIso.slice(0, 10),
      });

      synced += 1;
      results.push({ eventId, status: 'synced' });
    }

    db.syncLogs.unshift({
      id: makeId('sync'),
      syncedAt: new Date().toISOString(),
      actor: req.user!.name,
      syncedCount: synced,
      conflictCount: deduplicated + rejected,
      summary: `Offline attendance queue sync: ${synced} synced, ${deduplicated} deduplicated, ${rejected} rejected.`,
    });

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'smart_attendance.offline_sync',
      'attendance_sync',
      undefined,
      `synced=${synced}, dedup=${deduplicated}, rejected=${rejected}`,
      req.user!.schoolId || 'national',
    );
    writeDb(db);

    res.json({
      ok: true,
      synced,
      deduplicated,
      rejected,
      results,
    });
  },
);


