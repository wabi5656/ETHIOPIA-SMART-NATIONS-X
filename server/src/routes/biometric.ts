import crypto from 'crypto';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { allow, authenticate, CROSS_SCHOOL_ROLES, type AuthRequest } from '../auth.ts';
import {
  appendAudit,
  makeId,
  readDb,
  sha256Hex,
  writeDb,
  type BiometricDeviceRecord,
} from '../db.ts';
import type {
  AttendanceRecord,
  AttendanceStatus,
  BiometricConsent,
  IdentityCorrectionAppeal,
  IdentityFraudIncident,
  StudentBiometric,
} from '../../../src/types/uems.ts';

export const biometricRouter = express.Router();

const VENDOR_REF_PATTERN = /^[A-Za-z0-9_.:-]{4,120}$/;

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function assertSchoolScope(req: AuthRequest, targetSchoolId: string): boolean {
  if (!req.user) return false;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === targetSchoolId;
}

function safeTimingEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

// 1. Provision biometric device (returns raw device token ONCE, persists SHA-256 hash only)
biometricRouter.post(
  '/biometric/devices',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id;
    const deviceCode = sanitizeText(req.body?.deviceCode, 60).toUpperCase();
    const deviceName = sanitizeText(req.body?.deviceName, 160);
    const deviceType = (
      ['fingerprint', 'face', 'multi'].includes(req.body?.deviceType)
        ? req.body.deviceType
        : 'multi'
    ) as BiometricDeviceRecord['deviceType'];

    if (!assertSchoolScope(req, schoolId)) {
      res.status(403).json({ error: 'Cannot provision biometric devices for another school.' });
      return;
    }
    if (!db.schools.some((s) => s.id === schoolId)) {
      res.status(404).json({ error: 'Target school not found.' });
      return;
    }
    if (!deviceCode || !deviceName) {
      res.status(400).json({ error: 'Device code and device name are required.' });
      return;
    }
    if (db.biometricDevices.some((d) => d.deviceCode === deviceCode)) {
      res.status(409).json({ error: 'Device code is already provisioned.' });
      return;
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const now = new Date().toISOString().slice(0, 10);

    const record: BiometricDeviceRecord = {
      id: makeId('dev'),
      schoolId,
      deviceCode,
      deviceName,
      deviceType,
      status: 'active',
      tokenHash,
      createdAt: now,
    };

    db.biometricDevices.unshift(record);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'biometric_device.provisioned',
      'biometric_device',
      record.id,
      `${deviceCode} (${deviceType})`,
      schoolId,
    );
    writeDb(db);

    const { tokenHash: _omit, ...publicDevice } = record;
    res.status(201).json({
      device: publicDevice,
      deviceTokenOnce: rawToken,
    });
  },
);

// 2. Grant guardian consent before biometric enrollment
biometricRouter.post(
  '/biometric/consents',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 40);
    const guardianName = sanitizeText(req.body?.guardianName, 160);
    const guardianRelationship = sanitizeText(req.body?.guardianRelationship, 60) || 'Parent / Guardian';
    const consentMethod = (
      ['signed_form', 'in_person', 'verified_digital'].includes(req.body?.consentMethod)
        ? req.body.consentMethod
        : 'signed_form'
    ) as BiometricConsent['consentMethod'];

    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!assertSchoolScope(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot record consent for a student in another school.' });
      return;
    }

    const now = new Date().toISOString().slice(0, 10);
    // Replace any previous consent record or append fresh granted consent
    db.biometricConsents = db.biometricConsents.map((c) =>
      c.studentId === student.id && c.consentStatus === 'granted'
        ? { ...c, consentStatus: 'withdrawn', withdrawnAt: now }
        : c,
    );

    const consent: BiometricConsent = {
      id: makeId('con'),
      schoolId: student.schoolId,
      studentId: student.id,
      guardianName: guardianName || student.guardianName,
      guardianRelationship,
      consentStatus: 'granted',
      consentMethod,
      recordedBy: req.user!.name,
      consentedAt: now,
    };

    db.biometricConsents.unshift(consent);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'biometric_consent.granted',
      'biometric_consent',
      consent.id,
      `${student.fullName} · ${consentMethod}`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ consent });
  },
);

// 3. Withdraw guardian consent (atomically revokes active student_biometrics)
biometricRouter.post(
  '/biometric/consents/:id/withdraw',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'parent', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.biometricConsents.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Consent record not found.' });
      return;
    }

    const consent = db.biometricConsents[idx];
    const student = db.students.find((s) => s.id === consent.studentId);
    if (!assertSchoolScope(req, consent.schoolId)) {
      res.status(403).json({ error: 'Cannot modify consent for another school.' });
      return;
    }
    if (req.user!.role === 'parent' && student?.parentUserId !== req.user!.parentUserId) {
      res.status(403).json({ error: 'Parents can only withdraw consent for their linked children.' });
      return;
    }

    const now = new Date().toISOString().slice(0, 10);
    db.biometricConsents[idx] = {
      ...consent,
      consentStatus: 'withdrawn',
      withdrawnAt: now,
    };

    let revokedCount = 0;
    db.studentBiometrics = db.studentBiometrics.map((bio) => {
      if (bio.studentId === consent.studentId && bio.status === 'active') {
        revokedCount += 1;
        return { ...bio, status: 'revoked' };
      }
      return bio;
    });

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'biometric_consent.withdrawn',
      'biometric_consent',
      consent.id,
      `${student?.fullName || consent.studentId} · revoked ${revokedCount} enrollment(s)`,
      consent.schoolId,
    );
    writeDb(db);
    res.json({ consent: db.biometricConsents[idx], revokedEnrollments: revokedCount });
  },
);

// 4. Enroll opaque vendorReference ONLY (never raw templates or images)
biometricRouter.post(
  '/biometric/enrollments',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 40);
    const method = req.body?.method === 'face' ? 'face' : 'fingerprint';
    const vendorReference = sanitizeText(req.body?.vendorReference, 120);

    // Reject any raw media payloads
    if (req.body?.image || req.body?.template || req.body?.photo || req.body?.rawTemplate) {
      res.status(400).json({
        error: 'Raw biometric images or templates are prohibited. Supply only an opaque vendorReference.',
      });
      return;
    }

    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!assertSchoolScope(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot enroll biometric identifiers for another school.' });
      return;
    }
    if (!VENDOR_REF_PATTERN.test(vendorReference)) {
      res.status(400).json({
        error: 'vendorReference must be 4–120 alphanumeric/hyphen/colon/underscore characters.',
      });
      return;
    }

    const hasGrantedConsent = db.biometricConsents.some(
      (c) => c.studentId === student.id && c.consentStatus === 'granted',
    );
    if (!hasGrantedConsent) {
      res.status(403).json({
        error: 'Active guardian biometric consent is required before enrolling a device reference.',
      });
      return;
    }

    if (
      db.studentBiometrics.some(
        (b) =>
          b.schoolId === student.schoolId &&
          b.method === method &&
          b.vendorReference === vendorReference &&
          b.status === 'active' &&
          b.studentId !== student.id,
      )
    ) {
      res.status(409).json({ error: 'This vendorReference is already bound to another active student.' });
      return;
    }

    const existingIdx = db.studentBiometrics.findIndex(
      (b) => b.studentId === student.id && b.method === method && b.status === 'active',
    );
    const today = new Date().toISOString().slice(0, 10);

    let enrollment: StudentBiometric;
    if (existingIdx >= 0) {
      enrollment = {
        ...db.studentBiometrics[existingIdx],
        vendorReference,
      };
      db.studentBiometrics[existingIdx] = enrollment;
    } else {
      enrollment = {
        id: makeId('bio'),
        schoolId: student.schoolId,
        studentId: student.id,
        method,
        vendorReference,
        status: 'active',
        createdAt: today,
      };
      db.studentBiometrics.unshift(enrollment);
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'biometric_enrollment.saved',
      'student_biometric',
      enrollment.id,
      `${student.fullName} · ${method} (${vendorReference})`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ enrollment });
  },
);

// 5. Signed hardware adapter check-in event (HMAC-SHA256 + 5-min timestamp + replay prevention)
biometricRouter.post('/biometric/events', (req, res) => {
  const db = readDb();
  const deviceCode = sanitizeText(req.header('x-device-code'), 60).toUpperCase();
  const deviceToken = sanitizeText(req.header('x-device-token'), 200);
  const tsHeader = sanitizeText(req.header('x-device-timestamp'), 64);
  const sigHeader = sanitizeText(req.header('x-device-signature'), 128).toLowerCase();

  if (!deviceCode || !deviceToken || !tsHeader || !sigHeader) {
    res.status(401).json({
      error: 'Missing device authentication headers (X-Device-Code, X-Device-Token, X-Device-Timestamp, X-Device-Signature).',
    });
    return;
  }

  // Validate 5-minute replay window
  const numericTs = Number(tsHeader);
  const eventSeconds = Number.isFinite(numericTs)
    ? numericTs > 1e12
      ? Math.floor(numericTs / 1000)
      : Math.floor(numericTs)
    : Math.floor(Date.parse(tsHeader) / 1000);
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (!Number.isFinite(eventSeconds) || Math.abs(nowSeconds - eventSeconds) > 300) {
    res.status(401).json({ error: 'Device event timestamp outside allowed 5-minute replay window.' });
    return;
  }

  const deviceIdx = db.biometricDevices.findIndex(
    (d) => d.deviceCode === deviceCode && d.status === 'active',
  );
  if (deviceIdx === -1) {
    res.status(401).json({ error: 'Unknown or disabled biometric terminal.' });
    return;
  }
  const device = db.biometricDevices[deviceIdx];

  const presentedTokenHash = sha256Hex(deviceToken);
  if (!safeTimingEqualHex(presentedTokenHash, device.tokenHash)) {
    res.status(401).json({ error: 'Invalid biometric terminal credential.' });
    return;
  }

  const rawBodyBuf = (req as express.Request & { rawBody?: Buffer }).rawBody;
  const rawBodyText = rawBodyBuf ? rawBodyBuf.toString('utf-8') : JSON.stringify(req.body || {});
  const expectedSig = crypto
    .createHmac('sha256', deviceToken)
    .update(`${tsHeader}.${rawBodyText}`)
    .digest('hex');

  if (!safeTimingEqualHex(sigHeader, expectedSig)) {
    res.status(401).json({ error: 'Invalid HMAC-SHA256 device payload signature.' });
    return;
  }

  const eventId = sanitizeText(req.body?.eventId, 120);
  const method = (req.body?.method === 'face' ? 'face' : 'fingerprint') as 'fingerprint' | 'face';
  const vendorReference = sanitizeText(req.body?.vendorReference, 120);
  const checkInIso = sanitizeText(req.body?.checkInAt, 40) || new Date().toISOString();
  const status: AttendanceStatus = ['Present', 'Late'].includes(req.body?.status)
    ? req.body.status
    : 'Present';

  if (!eventId || !vendorReference) {
    res.status(400).json({ error: 'eventId and vendorReference are required.' });
    return;
  }

  // Replay guard
  if (db.biometricEventLogs.some((log) => log.deviceId === device.id && log.eventId === eventId)) {
    res.status(409).json({ error: 'Duplicate biometric event rejected (replay protection).' });
    return;
  }

  if (device.deviceType !== 'multi' && device.deviceType !== method) {
    db.biometricEventLogs.unshift({
      id: makeId('bel'),
      deviceId: device.id,
      eventId,
      method,
      status: 'rejected',
      reason: `Device configured for ${device.deviceType} only.`,
      receivedAt: new Date().toISOString(),
    });
    writeDb(db);
    res.status(400).json({ error: `Terminal ${device.deviceCode} does not support ${method}.` });
    return;
  }

  const enrollment = db.studentBiometrics.find(
    (b) =>
      b.schoolId === device.schoolId &&
      b.method === method &&
      b.vendorReference === vendorReference &&
      b.status === 'active',
  );
  if (!enrollment) {
    db.biometricEventLogs.unshift({
      id: makeId('bel'),
      deviceId: device.id,
      eventId,
      method,
      status: 'rejected',
      reason: 'Unrecognized or revoked vendorReference.',
      receivedAt: new Date().toISOString(),
    });
    writeDb(db);
    res.status(404).json({ error: 'No active biometric enrollment matches this vendorReference.' });
    return;
  }

  const hasConsent = db.biometricConsents.some(
    (c) => c.studentId === enrollment.studentId && c.consentStatus === 'granted',
  );
  if (!hasConsent) {
    db.biometricEventLogs.unshift({
      id: makeId('bel'),
      deviceId: device.id,
      eventId,
      studentId: enrollment.studentId,
      method,
      status: 'rejected',
      reason: 'Guardian consent not granted or withdrawn.',
      receivedAt: new Date().toISOString(),
    });
    writeDb(db);
    res.status(403).json({ error: 'Guardian consent is withdrawn; biometric attendance blocked.' });
    return;
  }

  const todayDate = checkInIso.slice(0, 10);
  db.biometricDevices[deviceIdx] = { ...device, lastSeenAt: todayDate };

  db.biometricEventLogs.unshift({
    id: makeId('bel'),
    deviceId: device.id,
    eventId,
    studentId: enrollment.studentId,
    method,
    status: 'accepted',
    receivedAt: new Date().toISOString(),
  });
  if (db.biometricEventLogs.length > 500) {
    db.biometricEventLogs = db.biometricEventLogs.slice(0, 500);
  }

  const existingAttendance = db.attendance.find(
    (a) => a.studentId === enrollment.studentId && a.date === todayDate,
  );
  if (existingAttendance) {
    writeDb(db);
    res.json({
      ok: true,
      deduplicated: true,
      record: existingAttendance,
    });
    return;
  }

  const record: AttendanceRecord = {
    id: makeId('att'),
    schoolId: device.schoolId,
    studentId: enrollment.studentId,
    date: todayDate,
    checkIn: checkInIso,
    method,
    deviceId: device.id,
    status,
  };
  db.attendance.unshift(record);
  appendAudit(
    db,
    device.deviceCode,
    'school_admin',
    'attendance.biometric_recorded',
    'attendance',
    enrollment.studentId,
    `${method} check-in via ${device.deviceCode}`,
    device.schoolId,
  );
  writeDb(db);

  res.status(201).json({
    ok: true,
    deduplicated: false,
    record,
  });
});

// 6. Query attendance with school scope
biometricRouter.get('/biometric/attendance', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolParam = sanitizeText(req.query.school_id, 40);
  const scopedSchoolId = CROSS_SCHOOL_ROLES.has(req.user!.role)
    ? schoolParam || ''
    : req.user!.schoolId || '';

  const records = scopedSchoolId
    ? db.attendance.filter((a) => a.schoolId === scopedSchoolId)
    : db.attendance;
  res.json({ attendance: records });
});

// 7. Proactive Duplicate Student ID / National ID / Card Code / Suspicious Registration Guard
biometricRouter.post(
  '/students/check-duplicate-id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentCode = sanitizeText(req.body?.studentCode, 64).toUpperCase();
    const cardNumber = sanitizeText(req.body?.cardNumber, 64).toUpperCase();
    const verificationCode = sanitizeText(req.body?.verificationCode, 64).toUpperCase();
    const fullName = sanitizeText(req.body?.fullName, 120).toLowerCase();
    const email = sanitizeText(req.body?.email, 160).toLowerCase();
    const guardianName = sanitizeText(req.body?.guardianName, 120).toLowerCase();
    const excludeStudentId = sanitizeText(req.body?.excludeStudentId, 48);

    const dupStudent = studentCode
      ? db.students.find((s) => s.studentCode.toUpperCase() === studentCode && s.id !== excludeStudentId)
      : undefined;
    const dupCard =
      cardNumber || verificationCode
        ? (db.idCards || []).find(
            (c) =>
              ((cardNumber && c.cardNumber.toUpperCase() === cardNumber) ||
                (verificationCode && c.verificationCode.toUpperCase() === verificationCode)) &&
              c.studentId !== excludeStudentId,
          )
        : undefined;

    const suspiciousMatches = db.students
      .filter((s) => {
        if (s.id === excludeStudentId) return false;
        const emailMatch = email && s.email && s.email.toLowerCase() === email;
        const nameGuardianMatch =
          fullName &&
          guardianName &&
          s.fullName.toLowerCase() === fullName &&
          s.guardianName.toLowerCase() === guardianName;
        return Boolean(emailMatch || nameGuardianMatch);
      })
      .map((s) => ({
        studentId: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        schoolId: s.schoolId,
        gradeLevel: s.gradeLevel,
      }));

    const duplicate = Boolean(dupStudent || dupCard);
    res.json({
      duplicate,
      suspiciousDuplicate: suspiciousMatches.length > 0,
      suspiciousMatches,
      conflictStudentCode: dupStudent?.studentCode || null,
      conflictStudentName: dupStudent?.fullName || dupCard?.studentName || null,
    });
  },
);

function recordFraudIncident(
  db: ReturnType<typeof readDb>,
  params: Omit<IdentityFraudIncident, 'id' | 'detectedAt' | 'status'>,
): IdentityFraudIncident {
  const incident: IdentityFraudIncident = {
    id: makeId('frd'),
    ...params,
    detectedAt: new Date().toISOString(),
    status: 'pending_human_review',
  };
  db.identityFraudIncidents = [incident, ...(db.identityFraudIncidents || [])].slice(0, 300);
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId: params.schoolId,
    recipientRole: 'director',
    title: `ID Fraud Alert (${params.incidentType}) · Human Review Required`,
    message: `${params.description} [Station: ${params.stationCode}]`,
    relatedStudentId: params.studentId,
    read: false,
    createdAt: new Date().toISOString().slice(0, 10),
  });
  appendAudit(
    db,
    params.detectedBy,
    'director',
    `fraud_alert.${params.incidentType}`,
    'identity_fraud_incident',
    incident.id,
    params.description,
    params.schoolId,
  );
  return incident;
}

// 8. Student ID Card & Intelligent QR Attendance + Fraud Detection
biometricRouter.post(
  '/biometric/qr-attendance',
  authenticate,
  allow(
    'teacher',
    'exam_officer',
    'school_admin',
    'director',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const scannedCode = sanitizeText(req.body?.scannedCode, 96).toUpperCase();
    const stationCode = sanitizeText(req.body?.stationCode, 40).toUpperCase() || 'MAIN-GATE-01';
    const mode = req.body?.mode === 'verify_only' ? 'verify_only' : 'check_in';
    const status: AttendanceStatus = req.body?.status === 'Late' ? 'Late' : 'Present';
    const confirmPhotoMatch = req.body?.confirmPhotoMatch;
    const requestedSchoolId = sanitizeText(req.body?.schoolId, 40);

    if (!scannedCode) {
      res.status(400).json({ error: 'QR verification code, card number, or student ID is required.' });
      return;
    }

    const cards = db.idCards || [];
    const matchedCards = cards.filter(
      (c) =>
        c.verificationCode.toUpperCase() === scannedCode ||
        c.cardNumber.toUpperCase() === scannedCode ||
        c.studentUuid.toUpperCase() === scannedCode,
    );
    const matchedStudents = db.students.filter(
      (s) =>
        s.studentCode.toUpperCase() === scannedCode ||
        s.studentUuid.toUpperCase() === scannedCode ||
        matchedCards.some((mc) => mc.studentId === s.id),
    );

    const activeSchoolId =
      requestedSchoolId || req.user!.schoolId || matchedStudents[0]?.schoolId || db.schools[0]?.id || 'sch-001';

    // Check 1: Invalid / Unregistered QR
    if (matchedStudents.length === 0) {
      const fraudIncident = recordFraudIncident(db, {
        schoolId: activeSchoolId,
        stationCode,
        scannedCode,
        incidentType: 'invalid_qr',
        severity: 'high',
        description: `Unrecognized QR or Student ID code scanned: ${scannedCode}.`,
        detectedBy: req.user!.name,
      });
      writeDb(db);
      res.status(404).json({
        error: 'Invalid or unregistered Student ID QR code. Incident logged for human review.',
        fraudIncident,
      });
      return;
    }

    // Check 2: Duplicate ID collision across multiple students
    if (matchedStudents.length > 1) {
      const fraudIncident = recordFraudIncident(db, {
        schoolId: matchedStudents[0].schoolId,
        stationCode,
        scannedCode,
        studentId: matchedStudents[0].id,
        studentUuid: matchedStudents[0].studentUuid,
        registeredStudentName: matchedStudents.map((s) => s.fullName).join(' / '),
        incidentType: 'duplicate_id',
        severity: 'critical',
        description: `Duplicate ID collision detected for code ${scannedCode} across ${matchedStudents.length} student records.`,
        detectedBy: req.user!.name,
      });
      writeDb(db);
      res.status(409).json({
        error: 'Duplicate Student ID conflict detected. Blocked pending human verification.',
        fraudIncident,
      });
      return;
    }

    const student = matchedStudents[0];
    const card =
      matchedCards[0] ||
      cards.find((c) => c.studentId === student.id && c.status === 'valid') ||
      cards.find((c) => c.studentId === student.id);

    const today = new Date().toISOString().slice(0, 10);

    // Check 3: Revoked or Expired ID Card
    if (card && (card.status !== 'valid' || (card.expiresAt && card.expiresAt < today))) {
      const fraudIncident = recordFraudIncident(db, {
        schoolId: student.schoolId,
        stationCode,
        scannedCode,
        studentId: student.id,
        studentUuid: student.studentUuid,
        registeredStudentName: student.fullName,
        incidentType: 'expired_card',
        severity: 'high',
        description: `Blocked ${card.status !== 'valid' ? 'revoked' : 'expired'} ID card (${card.cardNumber}) for ${student.fullName}.`,
        detectedBy: req.user!.name,
      });
      writeDb(db);
      res.status(403).json({
        error: `Student ID card (${card.cardNumber}) is ${card.status !== 'valid' ? 'revoked' : 'expired'}. Logged for human review.`,
        fraudIncident,
      });
      return;
    }

    // Check 4: Cross-school registration mismatch without approved transfer
    const targetSchoolScope =
      requestedSchoolId && requestedSchoolId !== 'all'
        ? requestedSchoolId
        : !CROSS_SCHOOL_ROLES.has(req.user!.role)
          ? req.user!.schoolId
          : '';
    if (targetSchoolScope && student.schoolId !== targetSchoolScope) {
      const fraudIncident = recordFraudIncident(db, {
        schoolId: student.schoolId,
        stationCode,
        scannedCode,
        studentId: student.id,
        studentUuid: student.studentUuid,
        registeredStudentName: student.fullName,
        incidentType: 'unauthorized_transfer',
        severity: 'high',
        description: `Student ${student.fullName} belongs to ${student.schoolId}, attempted scan at ${targetSchoolScope}.`,
        detectedBy: req.user!.name,
      });
      writeDb(db);
      res.status(403).json({
        error: 'Student is not enrolled at this school and has no active transfer clearance.',
        fraudIncident,
      });
      return;
    }

    if (mode === 'verify_only') {
      res.json({
        verified: true,
        student: {
          id: student.id,
          studentUuid: student.studentUuid,
          studentCode: student.studentCode,
          fullName: student.fullName,
          gradeLevel: student.gradeLevel,
          section: student.section,
          schoolId: student.schoolId,
          photoDataUrl: card?.photoDataUrl || student.photoDataUrl || null,
          status: student.status,
        },
        card: card || null,
      });
      return;
    }

    // Check 5: Visual Photo Match Rejection (Human officer sees photo and flags mismatch)
    if (confirmPhotoMatch === false) {
      const fraudIncident = recordFraudIncident(db, {
        schoolId: student.schoolId,
        stationCode,
        scannedCode,
        studentId: student.id,
        studentUuid: student.studentUuid,
        registeredStudentName: student.fullName,
        incidentType: 'photo_mismatch',
        severity: 'critical',
        description: `Visual photograph mismatch flagged by ${req.user!.name} for ${student.fullName} (${student.studentCode}). Attendance blocked.`,
        detectedBy: req.user!.name,
      });
      writeDb(db);
      res.status(409).json({
        error: 'Photo mismatch detected. Check-in blocked and escalated for human personnel review.',
        fraudIncident,
        studentPhoto: card?.photoDataUrl || student.photoDataUrl || null,
      });
      return;
    }

    // Check 6: Impossible Multi-Station Scan within 5 minutes at a different station
    const nowMs = Date.now();
    const recentDifferentStation = db.attendance.find((a) => {
      if (a.studentId !== student.id || a.date !== today || !a.checkIn) return false;
      const loggedStation = (a as AttendanceRecord & { stationCode?: string }).stationCode;
      if (!loggedStation || loggedStation === stationCode) return false;
      const checkInMs = Date.parse(a.checkIn);
      return Number.isFinite(checkInMs) && Math.abs(nowMs - checkInMs) <= 5 * 60 * 1000;
    });

    if (recentDifferentStation) {
      const otherStation = (recentDifferentStation as AttendanceRecord & { stationCode?: string }).stationCode || 'ANOTHER-STATION';
      const fraudIncident = recordFraudIncident(db, {
        schoolId: student.schoolId,
        stationCode,
        scannedCode,
        studentId: student.id,
        studentUuid: student.studentUuid,
        registeredStudentName: student.fullName,
        incidentType: 'impossible_multi_station',
        severity: 'critical',
        description: `Impossible multi-station scan for ${student.fullName}: scanned at ${otherStation} and ${stationCode} within 5 minutes.`,
        detectedBy: req.user!.name,
      });
      writeDb(db);
      res.status(409).json({
        error: `Impossible multi-station scan detected (${otherStation} vs ${stationCode}). Escalated for human review.`,
        fraudIncident,
      });
      return;
    }

    // Deduplicate same-day check-in at same station
    const existingToday = db.attendance.find((a) => a.studentId === student.id && a.date === today);
    if (existingToday) {
      res.json({
        ok: true,
        deduplicated: true,
        record: existingToday,
        student: {
          id: student.id,
          fullName: student.fullName,
          studentCode: student.studentCode,
          gradeLevel: student.gradeLevel,
          section: student.section,
          photoDataUrl: card?.photoDataUrl || student.photoDataUrl || null,
        },
      });
      return;
    }

    const record: AttendanceRecord & { stationCode?: string } = {
      id: makeId('att'),
      schoolId: student.schoolId,
      studentId: student.id,
      date: today,
      checkIn: new Date().toISOString(),
      method: 'manual',
      stationCode,
      status,
    };
    db.attendance.unshift(record);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'attendance.qr_id_recorded',
      'attendance',
      student.id,
      `QR ID Card scan verified for ${student.fullName} at ${stationCode} (${status})`,
      student.schoolId,
    );
    writeDb(db);

    res.status(201).json({
      ok: true,
      deduplicated: false,
      record,
      student: {
        id: student.id,
        fullName: student.fullName,
        studentCode: student.studentCode,
        gradeLevel: student.gradeLevel,
        section: student.section,
        photoDataUrl: card?.photoDataUrl || student.photoDataUrl || null,
      },
    });
  },
);

// 9. Fraud Incidents List & Mandatory Human Review Resolution
biometricRouter.get(
  '/biometric/fraud-incidents',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'exam_officer',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = CROSS_SCHOOL_ROLES.has(req.user!.role)
      ? sanitizeText(req.query.school_id, 40)
      : req.user!.schoolId || '';
    const list = (db.identityFraudIncidents || []).filter(
      (inc) => !schoolId || schoolId === 'all' || inc.schoolId === schoolId,
    );
    res.json({ incidents: list });
  },
);

biometricRouter.post(
  '/biometric/fraud-incidents/:id/review',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.identityFraudIncidents || [];
    const idx = list.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Identity fraud incident not found.' });
      return;
    }
    const decision = req.body?.status === 'confirmed_fraud' ? 'confirmed_fraud' : 'cleared';
    const resolutionNote = sanitizeText(req.body?.resolutionNote, 300);
    if (resolutionNote.length < 4) {
      res.status(400).json({ error: 'Human review resolution note is required.' });
      return;
    }
    list[idx] = {
      ...list[idx],
      status: decision,
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString(),
      resolutionNote,
    };
    db.identityFraudIncidents = list;
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `fraud_incident.${decision}`,
      'identity_fraud_incident',
      list[idx].id,
      resolutionNote,
      list[idx].schoolId,
    );
    writeDb(db);
    res.json({ incident: list[idx] });
  },
);

// 10. Identity Correction & Appeal Process
biometricRouter.get('/identity/appeals', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolId = CROSS_SCHOOL_ROLES.has(req.user!.role)
    ? sanitizeText(req.query.school_id, 40)
    : req.user!.schoolId || '';
  const all = db.identityAppeals || [];
  const filtered = all.filter((a) => {
    if (req.user!.role === 'student') {
      return a.studentId === req.user!.studentId || a.submittedBy === req.user!.name;
    }
    if (req.user!.role === 'parent') {
      const childIds = new Set(
        db.students.filter((s) => s.parentUserId === req.user!.parentUserId).map((s) => s.id),
      );
      return (a.studentId && childIds.has(a.studentId)) || a.submittedBy === req.user!.name;
    }
    return !schoolId || schoolId === 'all' || a.schoolId === schoolId;
  });
  res.json({ appeals: filtered });
});

biometricRouter.post('/identity/appeals', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const studentId = sanitizeText(req.body?.studentId, 48);
  const incidentId = sanitizeText(req.body?.incidentId, 48) || undefined;
  const student = studentId ? db.students.find((s) => s.id === studentId || s.studentUuid === studentId) : undefined;
  const studentName = sanitizeText(req.body?.studentName, 140) || student?.fullName || '';
  const studentCode = sanitizeText(req.body?.studentCode, 64) || student?.studentCode || 'PENDING-ID';
  const appealType = (
    ['duplicate_id_conflict', 'photo_mismatch', 'paused_registration', 'certificate_correction'].includes(
      req.body?.appealType,
    )
      ? req.body.appealType
      : 'duplicate_id_conflict'
  ) as IdentityCorrectionAppeal['appealType'];
  const requestedChange = sanitizeText(req.body?.requestedChange, 240);
  const evidenceNote = sanitizeText(req.body?.evidenceNote, 400);
  const schoolId = student?.schoolId || sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';

  if (!studentName || requestedChange.length < 4 || evidenceNote.length < 4) {
    res.status(400).json({ error: 'Student name, requested correction, and supporting evidence note are required.' });
    return;
  }

  const appeal: IdentityCorrectionAppeal = {
    id: makeId('apl'),
    incidentId,
    studentId: student?.id,
    schoolId,
    studentName,
    studentCode,
    appealType,
    requestedChange,
    evidenceNote,
    submittedBy: req.user!.name,
    submittedRole: req.user!.role,
    submittedAt: new Date().toISOString(),
    status: 'pending',
  };

  db.identityAppeals = [appeal, ...(db.identityAppeals || [])];
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId,
    recipientRole: 'school_admin',
    title: `Identity Appeal Submitted (${appealType})`,
    message: `${studentName} (${studentCode}) — ${requestedChange}`,
    relatedStudentId: student?.id,
    read: false,
    createdAt: new Date().toISOString().slice(0, 10),
  });
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'identity_appeal.submitted',
    'identity_appeal',
    appeal.id,
    `${appealType} · ${studentName}: ${requestedChange}`,
    schoolId,
  );
  writeDb(db);
  res.status(201).json({ appeal });
});

biometricRouter.post(
  '/identity/appeals/:id/review',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.identityAppeals || [];
    const idx = list.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Identity appeal not found.' });
      return;
    }
    const existing = list[idx];
    if (!assertSchoolScope(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot review an appeal outside your institution scope.' });
      return;
    }
    const status = req.body?.status === 'rejected' ? 'rejected' : 'approved';
    const decisionNote = sanitizeText(req.body?.decisionNote, 300);
    if (decisionNote.length < 4) {
      res.status(400).json({ error: 'Decision note is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    list[idx] = {
      ...existing,
      status,
      reviewedBy: req.user!.name,
      reviewedRole: req.user!.role,
      reviewedAt: nowIso,
      decisionNote,
    };
    db.identityAppeals = list;

    if (status === 'approved') {
      if (existing.incidentId && db.identityFraudIncidents) {
        db.identityFraudIncidents = db.identityFraudIncidents.map((inc) =>
          inc.id === existing.incidentId
            ? {
                ...inc,
                status: 'cleared' as const,
                reviewedBy: req.user!.name,
                reviewedAt: nowIso,
                resolutionNote: `Cleared via approved appeal ${existing.id}: ${decisionNote}`,
              }
            : inc,
        );
      }
      if (existing.studentId) {
        db.students = db.students.map((stu) =>
          stu.id === existing.studentId && stu.status === 'Probation'
            ? { ...stu, status: 'Active' as const }
            : stu,
        );
      }
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `identity_appeal.${status}`,
      'identity_appeal',
      existing.id,
      decisionNote,
      existing.schoolId,
    );
    writeDb(db);
    res.json({ appeal: list[idx] });
  },
);

// 11. AI-Powered Proxy / Borrowed Student ID Card Holder Identification
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrlImage(dataUrl: unknown): { mimeType: string; base64: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64 = match[2];
  if (base64.length > 6_000_000) return null;
  return { mimeType, base64 };
}

biometricRouter.post(
  '/biometric/ai-detect-id-holder',
  authenticate,
  allow(
    'teacher',
    'exam_officer',
    'director',
    'school_admin',
    'registrar',
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ),
  async (req: AuthRequest, res) => {
    const db = readDb();
    const scannedCode = sanitizeText(req.body?.scannedCode, 80).toUpperCase();
    const holderStudentIdInput = sanitizeText(req.body?.holderStudentId, 64);
    const holderDeviceId = sanitizeText(req.body?.holderDeviceId, 120);
    const holderDescription = sanitizeText(req.body?.holderDescription, 400);
    const stationCode = sanitizeText(req.body?.stationCode, 60).toUpperCase() || 'MAIN-GATE-01';
    const rawLang = sanitizeText(req.body?.lang, 8).toLowerCase();
    const lang: 'en' | 'om' | 'am' = rawLang === 'om' ? 'om' : rawLang === 'am' ? 'am' : 'en';
    const capturedPhoto = parseDataUrlImage(req.body?.capturedHolderPhotoDataUrl);

    if (!scannedCode) {
      res.status(400).json({ error: 'Scanned ID Card QR code, card number, or Student ID is required.' });
      return;
    }

    const cards = db.idCards || [];
    const matchedCards = cards.filter(
      (c) =>
        c.verificationCode.toUpperCase() === scannedCode ||
        c.cardNumber.toUpperCase() === scannedCode ||
        c.studentUuid.toUpperCase() === scannedCode,
    );
    const cardOwner = db.students.find(
      (s) =>
        s.studentCode.toUpperCase() === scannedCode ||
        s.studentUuid.toUpperCase() === scannedCode ||
        matchedCards.some((mc) => mc.studentId === s.id),
    );
    if (!cardOwner) {
      res.status(404).json({ error: `No registered student found matching ID code "${scannedCode}".` });
      return;
    }
    if (!assertSchoolScope(req, cardOwner.schoolId)) {
      res.status(403).json({ error: 'Cannot run AI identity holder check for another school.' });
      return;
    }

    const ownerCard =
      matchedCards.find((c) => c.studentId === cardOwner.id) ||
      cards.find((c) => c.studentId === cardOwner.id && c.status === 'valid') ||
      cards.find((c) => c.studentId === cardOwner.id);

    // Resolve the actual person holding the card deterministically via registered device OR officer selection
    let detectedHolder = holderStudentIdInput
      ? db.students.find(
          (s) =>
            s.id === holderStudentIdInput ||
            s.studentCode.toUpperCase() === holderStudentIdInput.toUpperCase() ||
            s.studentUuid === holderStudentIdInput,
        )
      : undefined;
    let holderMatchSource: 'officer_verified' | 'registered_device_token' | 'none' = detectedHolder
      ? 'officer_verified'
      : 'none';

    if (!detectedHolder && holderDeviceId) {
      const matchedToken = (db.studentBleTokens || []).find(
        (tk) =>
          tk.status === 'active' &&
          (tk.tokenPublicId.toUpperCase() === holderDeviceId.toUpperCase() ||
            tk.id === holderDeviceId ||
            (tk.boundDeviceLabel || '').toLowerCase() === holderDeviceId.toLowerCase()),
      );
      if (matchedToken) {
        const tokenOwner = db.students.find((s) => s.id === matchedToken.studentId);
        if (tokenOwner) {
          detectedHolder = tokenOwner;
          holderMatchSource = 'registered_device_token';
        }
      }
    }

    // Check if the card and the holder match the same student (no mismatch)
    const deterministicMismatch = Boolean(detectedHolder && detectedHolder.id !== cardOwner.id);

    // Same student verified (no mismatch and no photo inspection requested)
    if (detectedHolder && detectedHolder.id === cardOwner.id && !capturedPhoto && !holderDescription) {
      res.json({
        mismatchDetected: false,
        aiStatus: 'not_needed',
        holderMatchSource,
        cardOwner: {
          id: cardOwner.id,
          fullName: cardOwner.fullName,
          studentCode: cardOwner.studentCode,
          gradeSection: `${cardOwner.gradeLevel}-${cardOwner.section}`,
        },
        detectedHolder: {
          id: detectedHolder.id,
          fullName: detectedHolder.fullName,
          studentCode: detectedHolder.studentCode,
          gradeSection: `${detectedHolder.gradeLevel}-${detectedHolder.section}`,
        },
        message: 'Verified match: the ID card and detected holder/device belong to the same student.',
      });
      return;
    }

    const schoolStudentsWithSummary = db.students
      .filter((s) => s.schoolId === cardOwner.schoolId)
      .slice(0, 25)
      .map((s) => ({
        id: s.id,
        fullName: s.fullName,
        studentCode: s.studentCode,
        gradeSection: `${s.gradeLevel}-${s.section}`,
        gender: s.gender,
      }));

    const languageName = lang === 'om' ? 'Afaan Oromoo' : lang === 'am' ? 'Amharic (አማርኛ)' : 'English';
    const baseMismatchMessage = deterministicMismatch && detectedHolder
      ? lang === 'om'
        ? `Akeekkachiisa Eenyummaa: Waraqaan eenyummaa kun kan ${cardOwner.fullName} (${cardOwner.studentCode}) ti, garuu amma nama ${detectedHolder.fullName} (${detectedHolder.studentCode}, ${detectedHolder.gradeLevel}-${detectedHolder.section}) jedhamu bira jira.`
        : lang === 'am'
          ? `የመታወቂያ ማስጠንቀቂያ፡ ይህ መታወቂያ የ${cardOwner.fullName} (${cardOwner.studentCode}) ነው፣ ነገር ግን አሁን በ${detectedHolder.fullName} (${detectedHolder.studentCode}, ${detectedHolder.gradeLevel}-${detectedHolder.section}) እጅ ተገኝቷል።`
          : `ID Mismatch Alert: This ID card belongs to ${cardOwner.fullName} (${cardOwner.studentCode}), but it is currently being carried by ${detectedHolder.fullName} (${detectedHolder.studentCode}, ${detectedHolder.gradeLevel}-${detectedHolder.section}).`
      : '';

    const ai = getGeminiClient();
    let aiStatus: 'completed' | 'key_not_configured' | 'error' = 'key_not_configured';
    let aiError: string | undefined;
    let aiResult: {
      isProxySuspected: boolean;
      identifiedHolderName: string;
      identifiedHolderCode: string;
      confidence: 'high' | 'medium' | 'low';
      directAlertMessage: string;
      recommendedAction: string;
      reasoning: string;
    } | null = null;

    if (ai) {
      try {
        const contentBlocks: Array<
          | { type: 'text'; text: string }
          | { type: 'image'; mime_type: string; data: string }
        > = [];

        if (capturedPhoto) {
          contentBlocks.push({
            type: 'text',
            text: 'Image 1: Live photo of the person currently carrying/presenting the ID card at the gate.',
          });
          contentBlocks.push({
            type: 'image',
            mime_type: capturedPhoto.mimeType,
            data: capturedPhoto.base64,
          });
        }

        const ownerPhotoParsed = parseDataUrlImage(ownerCard?.photoDataUrl || cardOwner.photoDataUrl);
        if (ownerPhotoParsed && capturedPhoto) {
          contentBlocks.push({
            type: 'text',
            text: `Image 2: Official registered photo of the ID Card Owner (${cardOwner.fullName}, ${cardOwner.studentCode}).`,
          });
          contentBlocks.push({
            type: 'image',
            mime_type: ownerPhotoParsed.mimeType,
            data: ownerPhotoParsed.base64,
          });
        }

        // Attach up to 4 candidate student photos from the same school for visual identification when a gate photo is provided
        if (capturedPhoto) {
          const candidatesWithPhotos = db.students
            .filter((s) => s.schoolId === cardOwner.schoolId && s.id !== cardOwner.id && Boolean(s.photoDataUrl))
            .slice(0, 4);
          for (const cand of candidatesWithPhotos) {
            const parsedCand = parseDataUrlImage(cand.photoDataUrl);
            if (parsedCand) {
              contentBlocks.push({
                type: 'text',
                text: `Candidate Photo: ${cand.fullName} (${cand.studentCode}, ${cand.gradeLevel}-${cand.section})`,
              });
              contentBlocks.push({
                type: 'image',
                mime_type: parsedCand.mimeType,
                data: parsedCand.base64,
              });
            }
          }
        }

        contentBlocks.push({
          type: 'text',
          text: JSON.stringify({
            stationCode,
            cardOwner: {
              fullName: cardOwner.fullName,
              studentCode: cardOwner.studentCode,
              gradeSection: `${cardOwner.gradeLevel}-${cardOwner.section}`,
              gender: cardOwner.gender,
            },
            verifiedHolderFromSystemOrDevice: detectedHolder
              ? {
                  fullName: detectedHolder.fullName,
                  studentCode: detectedHolder.studentCode,
                  gradeSection: `${detectedHolder.gradeLevel}-${detectedHolder.section}`,
                  matchSource: holderMatchSource,
                }
              : null,
            officerNote: holderDescription || null,
            schoolRosterReference: schoolStudentsWithSummary,
            instruction: `Respond strictly in ${languageName}. Determine whether another student is carrying the card owner's ID card. If a verified holder is present from the registered device/system or matches a candidate photo, directly state BOTH who owns the card and who is carrying it in directAlertMessage. Never fabricate a student name if there is no evidence — state "Unknown / Requires Human Check" if uncertain.`,
          }),
        });

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'You are a school identity verification AI assistant inside UEMS. Compare the ID card owner against the detected holder, registered device owner, officer description, and any provided photos. Never invent identities without evidence, and always recommend mandatory human officer verification before taking disciplinary action.',
          input: contentBlocks,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                isProxySuspected: { type: 'boolean' },
                identifiedHolderName: { type: 'string' },
                identifiedHolderCode: { type: 'string' },
                confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
                directAlertMessage: { type: 'string' },
                recommendedAction: { type: 'string' },
                reasoning: { type: 'string' },
              },
              required: [
                'isProxySuspected',
                'identifiedHolderName',
                'identifiedHolderCode',
                'confidence',
                'directAlertMessage',
                'recommendedAction',
                'reasoning',
              ],
            },
          },
        });

        const jsonStr = interaction.output_text?.trim();
        if (jsonStr) {
          aiResult = JSON.parse(jsonStr);
          aiStatus = 'completed';
        } else {
          aiStatus = 'error';
          aiError = 'Gemini API returned an empty structured response.';
        }
      } catch (err) {
        aiStatus = 'error';
        aiError =
          err instanceof Error
            ? `Gemini AI check failed: ${err.message.slice(0, 180)}`
            : 'Gemini AI request failed.';
      }
    } else {
      aiError =
        'Server GEMINI_API_KEY is not configured in Settings > Secrets. Deterministic device/database holder identification is still active.';
    }

    const finalMismatch = deterministicMismatch || Boolean(aiResult?.isProxySuspected);
    let recordedIncident: IdentityFraudIncident | null = null;

    if (finalMismatch) {
      const holderNameResolved =
        detectedHolder?.fullName || aiResult?.identifiedHolderName || 'Unknown Holder';
      const holderCodeResolved =
        detectedHolder?.studentCode || aiResult?.identifiedHolderCode || 'UNVERIFIED';
      const holderGradeResolved = detectedHolder
        ? `${detectedHolder.gradeLevel}-${detectedHolder.section}`
        : undefined;
      const summaryDescription =
        aiResult?.directAlertMessage ||
        baseMismatchMessage ||
        `Potential borrowed/proxy ID card use detected for ${cardOwner.fullName} (${cardOwner.studentCode}) at ${stationCode}.`;

      recordedIncident = recordFraudIncident(db, {
        schoolId: cardOwner.schoolId,
        stationCode,
        scannedCode,
        studentId: cardOwner.id,
        studentUuid: cardOwner.studentUuid,
        registeredStudentName: cardOwner.fullName,
        suspectedHolderStudentId: detectedHolder?.id,
        suspectedHolderName: holderNameResolved,
        suspectedHolderCode: holderCodeResolved,
        suspectedHolderGradeSection: holderGradeResolved,
        aiHolderAnalysis: aiResult
          ? `${aiResult.directAlertMessage} — ${aiResult.recommendedAction} (${aiResult.confidence} confidence)`
          : undefined,
        aiModel: aiStatus === 'completed' ? 'gemini-helium' : undefined,
        incidentType: 'proxy_id_holder',
        severity: 'critical',
        description: summaryDescription,
        detectedBy: req.user!.name,
      });
      writeDb(db);
    }

    res.json({
      mismatchDetected: finalMismatch,
      holderMatchSource,
      aiStatus,
      aiModel: aiStatus === 'completed' ? 'gemini-helium' : null,
      aiError: aiError || null,
      aiResult,
      directAlertMessage: aiResult?.directAlertMessage || baseMismatchMessage || null,
      cardOwner: {
        id: cardOwner.id,
        fullName: cardOwner.fullName,
        studentCode: cardOwner.studentCode,
        gradeSection: `${cardOwner.gradeLevel}-${cardOwner.section}`,
        photoDataUrl: ownerCard?.photoDataUrl || cardOwner.photoDataUrl || null,
      },
      detectedHolder: detectedHolder
        ? {
            id: detectedHolder.id,
            fullName: detectedHolder.fullName,
            studentCode: detectedHolder.studentCode,
            gradeSection: `${detectedHolder.gradeLevel}-${detectedHolder.section}`,
            photoDataUrl: detectedHolder.photoDataUrl || null,
          }
        : null,
      fraudIncident: recordedIncident,
    });
  },
);



