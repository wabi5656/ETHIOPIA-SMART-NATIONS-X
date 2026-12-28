import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, CROSS_SCHOOL_ROLES, type AuthRequest } from '../auth.ts';
import {
  appendAudit,
  appendStudentProtectionAudit,
  computeStudentIntegrityHash,
  encryptSensitiveField,
  ensureStudentProtectionState,
  ETHIOPIAN_BANKS,
  hashSecret,
  hmacLookupKey,
  makeId,
  maskIdentifier,
  nextUniqueStudentCode,
  readDb,
  resetDbCacheForTests,
  writeDb,
  type NationalIdentityRecord,
} from '../db.ts';
import { createEncryptedStudentBackup } from './studentProtection.ts';
import type {
  InstitutionTier,
  RegistrationPayment,
  School,
  Student,
  Teacher,
} from '../../../src/types/uems.ts';

export const registrationRouter = express.Router();

const VALID_TIERS: InstitutionTier[] = [
  'kindergarten',
  'primary',
  'secondary',
  'preparatory',
  'tvet',
  'college',
  'university',
  'masters',
  'phd',
  'continuing_education',
];

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function generateTempPassword(): string {
  // High-entropy readable temporary password returned once for activation slip
  return `UEMS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function assertSchoolScope(req: AuthRequest, targetSchoolId: string): boolean {
  if (!req.user) return false;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === targetSchoolId;
}

registrationRouter.post(
  '/schools',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolCode = sanitizeText(req.body?.schoolCode, 30).toUpperCase();
    const name = sanitizeText(req.body?.name, 200);
    const institutionTier = (
      VALID_TIERS.includes(req.body?.institutionTier) ? req.body.institutionTier : 'secondary'
    ) as InstitutionTier;
    const region = sanitizeText(req.body?.region, 100);
    const zone = sanitizeText(req.body?.zone, 100);
    const woreda = sanitizeText(req.body?.woreda, 100);
    const city = sanitizeText(req.body?.city, 100);
    const address = sanitizeText(req.body?.address, 240);
    const contactPhone = sanitizeText(req.body?.contactPhone, 40) || undefined;
    const contactEmail = sanitizeText(req.body?.contactEmail, 160) || undefined;

    if (!schoolCode || !name || !region || !zone) {
      res.status(400).json({ error: 'School code, institution name, region, and zone are required.' });
      return;
    }
    if (db.schools.some((s) => s.schoolCode.toLowerCase() === schoolCode.toLowerCase())) {
      res.status(409).json({ error: `Institution code ${schoolCode} is already registered.` });
      return;
    }

    const school: School = {
      id: makeId('sch'),
      schoolCode,
      name,
      institutionTier,
      region,
      zone,
      woreda: woreda || 'Central',
      city: city || undefined,
      address: address || `${zone}, ${region}`,
      contactPhone,
      contactEmail,
      status: 'active',
    };

    db.schools.push(school);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'school.registered',
      'school',
      school.id,
      `${school.name} (${school.schoolCode} · ${school.institutionTier})`,
      school.id,
    );
    writeDb(db);
    res.status(201).json({ school });
  },
);

registrationRouter.patch(
  '/schools/:id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.schools.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'School or institution not found.' });
      return;
    }
    const existing = db.schools[idx];
    if (!assertSchoolScope(req, existing.id)) {
      res.status(403).json({ error: 'Cannot edit an institution outside your administrative scope.' });
      return;
    }
    const updated: School = {
      ...existing,
      name: sanitizeText(req.body?.name, 200) || existing.name,
      address: sanitizeText(req.body?.address, 240) || existing.address,
      contactPhone: sanitizeText(req.body?.contactPhone, 40) || existing.contactPhone,
      contactEmail: sanitizeText(req.body?.contactEmail, 160) || existing.contactEmail,
      status: req.body?.status === 'inactive' ? 'inactive' : req.body?.status === 'active' ? 'active' : existing.status,
    };
    db.schools[idx] = updated;
    appendAudit(db, req.user!.name, req.user!.role, 'school.updated', 'school', updated.id, updated.name, updated.id);
    writeDb(db);
    res.json({ school: updated });
  },
);

registrationRouter.get('/banks', (_req, res) => {
  res.json({ banks: ETHIOPIAN_BANKS });
});

registrationRouter.get('/payment-settings', (_req, res) => {
  const db = readDb();
  res.json({ paymentSettings: db.paymentSettings });
});

registrationRouter.patch(
  '/payment-settings',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const bankName = sanitizeText(req.body?.bankName, 120);
    const accountNumber = sanitizeText(req.body?.accountNumber, 60);
    const studentFee = Number(req.body?.studentFee);
    const teacherFee = Number(req.body?.teacherFee);

    if (!bankName || !ETHIOPIAN_BANKS.includes(bankName)) {
      res.status(400).json({ error: 'Please select a valid Ethiopian bank.' });
      return;
    }
    if (!accountNumber || accountNumber.length < 6) {
      res.status(400).json({ error: 'Account number must be at least 6 characters.' });
      return;
    }
    if (!Number.isFinite(studentFee) || studentFee <= 0 || !Number.isFinite(teacherFee) || teacherFee <= 0) {
      res.status(400).json({ error: 'Student and teacher registration fees must be positive.' });
      return;
    }

    const updatedAt = new Date().toISOString().slice(0, 10);
    db.paymentSettings = {
      bankName,
      accountNumber,
      studentFee,
      teacherFee,
      updatedBy: req.user!.name,
      updatedAt,
    };

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'payment_settings.updated',
      'payment_settings',
      'national',
      `${bankName} (${accountNumber}) · Student ${studentFee} ETB / Teacher ${teacherFee} ETB`,
    );
    writeDb(db);
    res.json({ paymentSettings: db.paymentSettings });
  },
);

registrationRouter.post('/student/register', (req, res) => {
  const db = readDb();
  const schoolId = sanitizeText(req.body?.schoolId, 40);
  const firstName = sanitizeText(req.body?.firstName, 60);
  const middleName = sanitizeText(req.body?.middleName, 60);
  const lastName = sanitizeText(req.body?.lastName, 60);
  const fullName = sanitizeText(req.body?.fullName, 120) || [firstName, middleName, lastName].filter(Boolean).join(' ');
  const dateOfBirth = sanitizeText(req.body?.dateOfBirth, 20) || undefined;
  const gender = req.body?.gender === 'Female' ? 'Female' : 'Male';
  const gradeLevel = sanitizeText(req.body?.gradeLevel, 40);
  const section = sanitizeText(req.body?.section, 20) || 'A';
  const academicYear = sanitizeText(req.body?.academicYear, 20) || db.academicYear;
  const guardianName = sanitizeText(req.body?.guardianName, 120);
  const guardianPhone = sanitizeText(req.body?.guardianPhone, 40);
  const email = sanitizeText(req.body?.email, 160);
  const bankName = sanitizeText(req.body?.bankName, 120);
  const paymentReference = sanitizeText(req.body?.paymentReference, 120);
  const nationalIdNumber = sanitizeText(req.body?.nationalIdNumber, 64);
  const consentRecorded = Boolean(req.body?.consentRecorded);

  const school = db.schools.find((s) => s.id === schoolId && s.status === 'active');
  if (!school) {
    res.status(404).json({ error: 'Selected active school not found.' });
    return;
  }
  if (!fullName || !gradeLevel || !guardianName || !bankName || !paymentReference) {
    res.status(400).json({
      error: 'School, student name, grade level, guardian name, bank name, and payment reference are required.',
    });
    return;
  }
  if (!ETHIOPIAN_BANKS.includes(bankName)) {
    res.status(400).json({ error: 'Selected bank is not in the supported bank directory.' });
    return;
  }
  if (
    db.registrationPayments.some(
      (p) => p.paymentReference.toLowerCase() === paymentReference.toLowerCase(),
    )
  ) {
    res.status(409).json({ error: 'This bank payment reference has already been submitted.' });
    return;
  }

  let identityType: 'national_id' | 'temporary_edu_id' = 'temporary_edu_id';
  let nationalIdMasked: string | undefined;
  let nationalIdHmac: string | undefined;
  let nationalIdEncrypted: string | undefined;
  let temporaryEduId: string | undefined;

  if (nationalIdNumber) {
    if (nationalIdNumber.length < 6) {
      res.status(400).json({ error: 'National ID reference must be at least 6 characters.' });
      return;
    }
    nationalIdHmac = hmacLookupKey(nationalIdNumber);
    const duplicateNid = db.nationalIdentities.find((n) => n.nationalIdHmac === nationalIdHmac);
    if (duplicateNid) {
      res.status(409).json({
        error: `A student profile already exists with this National ID (UUID ${duplicateNid.studentUuid}). Duplicate registrations are blocked.`,
      });
      return;
    }
    identityType = 'national_id';
    nationalIdMasked = maskIdentifier(nationalIdNumber);
    nationalIdEncrypted = encryptSensitiveField(nationalIdNumber);
  } else {
    temporaryEduId = `TMP-ET-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
  }

  const requestId =
    typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
      ? sanitizeText(req.headers['x-request-id'], 80)
      : crypto.randomUUID();
  res.setHeader('x-request-id', requestId);

  const fee = db.paymentSettings.studentFee;
  const generated = nextUniqueStudentCode(db.students);
  const seq = generated.seq;
  const studentUuid = crypto.randomUUID();
  const username = `ST${seq}${crypto.randomInt(10, 99)}`;
  const tempPassword = generateTempPassword();
  const { salt, hash } = hashSecret(tempPassword);
  const today = new Date().toISOString().slice(0, 10);

  const student: Student = {
    id: makeId('stu'),
    studentUuid,
    schoolId: school.id,
    studentCode: generated.studentCode,
    username,
    fullName,
    firstName: firstName || fullName.split(' ')[0],
    middleName: middleName || undefined,
    lastName: lastName || undefined,
    dateOfBirth,
    gender,
    gradeLevel,
    section,
    academicYear,
    parentUserId: `parent-${seq}`,
    guardianName,
    guardianPhone: guardianPhone || 'Not provided',
    email: email || `${username.toLowerCase()}@uems.edu`,
    enrollmentDate: today,
    status: 'pending_payment',
    identityType,
    nationalIdMasked,
    temporaryEduId,
    educationHistory: [],
    protectedFieldsLocked: true,
  };
  student.integrityHash = computeStudentIntegrityHash(student);

  const identityRecord: NationalIdentityRecord = {
    studentUuid,
    studentId: student.id,
    identityType,
    nationalIdMasked,
    nationalIdHmac,
    nationalIdEncrypted,
    temporaryEduId,
    nidVerificationStatus:
      identityType === 'national_id' ? 'pending_authorized_gateway' : 'temporary_exempt',
    consentRecorded,
    guardianConsentRef: consentRecorded ? `CONSENT-${student.studentCode}` : undefined,
    createdAt: today,
    updatedAt: today,
  };

  const payment: RegistrationPayment = {
    id: makeId('pay'),
    schoolId: school.id,
    personType: 'student',
    personId: student.id,
    personName: student.fullName,
    username,
    amount: fee,
    currency: 'ETB',
    bankName,
    paymentReference,
    status: 'pending',
    createdAt: today,
  };

  db.students.unshift(student);
  db.nationalIdentities.unshift(identityRecord);
  db.registrationPayments.unshift(payment);
  db.personCredentials.push({
    personType: 'student',
    personId: student.id,
    username,
    salt,
    hash,
    createdAt: new Date().toISOString(),
  });
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId: school.id,
    recipientRole: 'finance',
    title: 'Student registration payment submitted',
    message: `${student.fullName} submitted ${paymentReference} (${fee} ETB · ${bankName}) for Finance verification.`,
    relatedStudentId: student.id,
    read: false,
    createdAt: today,
  });

  appendAudit(
    db,
    fullName,
    'student',
    'student.registered_pending_payment',
    'student',
    student.id,
    `${school.name} · Ref ${paymentReference} (${fee} ETB) · UUID ${studentUuid}`,
    school.id,
  );
  appendStudentProtectionAudit(db, {
    action: 'STUDENT_REGISTERED',
    studentId: student.id,
    studentUuid: student.studentUuid,
    studentCode: student.studentCode,
    studentName: student.fullName,
    schoolId: school.id,
    actorId: student.id,
    actorName: fullName,
    actorRole: 'student',
    reason: 'Permanent self-registration saved to main database',
    severity: 'info',
  });
  if (ensureStudentProtectionState(db).autoBackupEnabled) {
    createEncryptedStudentBackup(db, {
      trigger: 'auto_registration',
      label: `Auto-Backup on Registration: ${student.studentCode}`,
      actorId: 'system',
      actorName: 'Automated Vault Backup',
      actorRole: 'system',
    });
  }
  try {
    writeDb(db);
  } catch (err) {
    resetDbCacheForTests();
    console.error(`[${requestId}] Failed to persist self-registration:`, err);
    res.status(500).json({
      error: 'Unable to permanently save student registration right now. Please retry.',
      requestId,
    });
    return;
  }

  res.status(201).json({
    success: true,
    savedToServer: true,
    requestId,
    student,
    payment,
    activationSlip: {
      personType: 'student',
      schoolName: school.name,
      fullName: student.fullName,
      studentUuid: student.studentUuid,
      identityType,
      temporaryEduId,
      nationalIdMasked,
      code: student.studentCode,
      username,
      temporaryPassword: tempPassword,
      amountEtb: fee,
      bankName,
      paymentReference,
      status: student.status,
    },
  });
});

registrationRouter.post('/teacher/register', (req, res) => {
  const db = readDb();
  const schoolId = sanitizeText(req.body?.schoolId, 40);
  const fullName = sanitizeText(req.body?.fullName, 120);
  const department = sanitizeText(req.body?.department, 80) || 'General Sciences';
  const qualification = sanitizeText(req.body?.qualification, 120) || 'B.Ed.';
  const email = sanitizeText(req.body?.email, 160);
  const phone = sanitizeText(req.body?.phone, 40);
  const subjectsRaw = sanitizeText(req.body?.subjects, 200);
  const bankName = sanitizeText(req.body?.bankName, 120);
  const paymentReference = sanitizeText(req.body?.paymentReference, 120);

  const school = db.schools.find((s) => s.id === schoolId && s.status === 'active');
  if (!school) {
    res.status(404).json({ error: 'Selected active school not found.' });
    return;
  }
  if (!fullName || !email || !bankName || !paymentReference) {
    res.status(400).json({
      error: 'School, teacher name, email, bank name, and payment reference are required.',
    });
    return;
  }
  if (!ETHIOPIAN_BANKS.includes(bankName)) {
    res.status(400).json({ error: 'Selected bank is not in the supported bank directory.' });
    return;
  }
  if (
    db.teachers.some(
      (t) => t.schoolId === school.id && t.email.toLowerCase() === email.toLowerCase(),
    )
  ) {
    res.status(409).json({ error: 'A teacher with this email is already registered at this school.' });
    return;
  }
  if (
    db.registrationPayments.some(
      (p) => p.paymentReference.toLowerCase() === paymentReference.toLowerCase(),
    )
  ) {
    res.status(409).json({ error: 'This bank payment reference has already been submitted.' });
    return;
  }

  const fee = db.paymentSettings.teacherFee;
  const seq = 1001 + db.teachers.length;
  const username = `TC${seq}${crypto.randomInt(10, 99)}`;
  const tempPassword = generateTempPassword();
  const { salt, hash } = hashSecret(tempPassword);
  const today = new Date().toISOString().slice(0, 10);
  const subjects = subjectsRaw
    ? subjectsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : ['General Studies'];

  const teacher: Teacher = {
    id: makeId('tch'),
    schoolId: school.id,
    staffCode: `FAC-${seq}`,
    username,
    fullName,
    department,
    subjects,
    assignedClasses: ['Unassigned'],
    qualification,
    email,
    phone: phone || 'Not provided',
    weeklyHours: 18,
    status: 'pending_payment',
  };

  const payment: RegistrationPayment = {
    id: makeId('pay'),
    schoolId: school.id,
    personType: 'teacher',
    personId: teacher.id,
    personName: teacher.fullName,
    username,
    amount: fee,
    currency: 'ETB',
    bankName,
    paymentReference,
    status: 'pending',
    createdAt: today,
  };

  db.teachers.unshift(teacher);
  db.registrationPayments.unshift(payment);
  db.personCredentials.push({
    personType: 'teacher',
    personId: teacher.id,
    username,
    salt,
    hash,
    createdAt: new Date().toISOString(),
  });
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId: school.id,
    recipientRole: 'finance',
    title: 'Teacher registration payment submitted',
    message: `${teacher.fullName} submitted ${paymentReference} (${fee} ETB · ${bankName}) for Finance verification.`,
    read: false,
    createdAt: today,
  });

  appendAudit(
    db,
    fullName,
    'teacher',
    'teacher.registered_pending_payment',
    'teacher',
    teacher.id,
    `${school.name} · Ref ${paymentReference} (${fee} ETB)`,
    school.id,
  );
  writeDb(db);

  res.status(201).json({
    teacher,
    payment,
    activationSlip: {
      personType: 'teacher',
      schoolName: school.name,
      fullName: teacher.fullName,
      code: teacher.staffCode,
      username,
      temporaryPassword: tempPassword,
      amountEtb: fee,
      bankName,
      paymentReference,
      status: teacher.status,
    },
  });
});

registrationRouter.post(
  '/payments/:id/verify',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'finance'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.registrationPayments.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Registration payment record not found.' });
      return;
    }
    const payment = db.registrationPayments[idx];
    if (!assertSchoolScope(req, payment.schoolId)) {
      res.status(403).json({ error: 'Cannot verify payments belonging to another school.' });
      return;
    }
    if (payment.status !== 'pending') {
      res.status(400).json({ error: `Payment has already been marked ${payment.status}.` });
      return;
    }

    const decision = req.body?.decision === 'reject' ? 'rejected' : 'verified';
    const today = new Date().toISOString().slice(0, 10);

    db.registrationPayments[idx] = {
      ...payment,
      status: decision,
      verifiedBy: req.user!.name,
      verifiedAt: today,
    };

    if (decision === 'verified') {
      if (payment.personType === 'student') {
        const sIdx = db.students.findIndex((s) => s.id === payment.personId);
        if (sIdx >= 0 && db.students[sIdx].status === 'pending_payment') {
          db.students[sIdx] = { ...db.students[sIdx], status: 'pending_school_approval' };
        }
      } else {
        const tIdx = db.teachers.findIndex((t) => t.id === payment.personId);
        if (tIdx >= 0 && db.teachers[tIdx].status === 'pending_payment') {
          db.teachers[tIdx] = { ...db.teachers[tIdx], status: 'pending_school_approval' };
        }
      }

      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId: payment.schoolId,
        recipientRole: 'director',
        title: 'School Activation Pending',
        message: `${payment.personName} (${payment.amount} ETB verified) is ready for Director school approval.`,
        relatedStudentId: payment.personType === 'student' ? payment.personId : undefined,
        read: false,
        createdAt: today,
      });
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `payment.${decision}`,
      'registration_payment',
      payment.id,
      `${payment.paymentReference} · ${payment.personName} (${payment.amount} ETB)`,
      payment.schoolId,
    );
    writeDb(db);
    res.json({ payment: db.registrationPayments[idx] });
  },
);

registrationRouter.post(
  '/registrations/:type/:id/approve',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const personType = req.params.type;
    if (personType !== 'student' && personType !== 'teacher') {
      res.status(400).json({ error: 'Registration type must be student or teacher.' });
      return;
    }

    const personId = req.params.id;
    const today = new Date().toISOString().slice(0, 10);

    const verifiedPayment = db.registrationPayments.find(
      (p) => p.personType === personType && p.personId === personId && p.status === 'verified',
    );
    if (!verifiedPayment) {
      res.status(400).json({
        error: 'Finance Officer payment verification is required before school approval.',
      });
      return;
    }

    if (personType === 'student') {
      const idx = db.students.findIndex((s) => s.id === personId);
      if (idx === -1) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const student = db.students[idx];
      if (!assertSchoolScope(req, student.schoolId)) {
        res.status(403).json({ error: 'Cannot approve registrations belonging to another school.' });
        return;
      }
      if (student.status !== 'pending_school_approval') {
        res.status(400).json({ error: 'Student registration must be in pending_school_approval state.' });
        return;
      }
      db.students[idx] = {
        ...student,
        status: 'Active',
        approvedBy: req.user!.name,
        approvedAt: today,
      };
      appendAudit(
        db,
        req.user!.name,
        req.user!.role,
        'student.school_approved',
        'student',
        student.id,
        `Activated ${student.fullName} (${student.studentCode})`,
        student.schoolId,
      );
      writeDb(db);
      res.json({ student: db.students[idx] });
      return;
    }

    const idx = db.teachers.findIndex((t) => t.id === personId);
    if (idx === -1) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    const teacher = db.teachers[idx];
    if (!assertSchoolScope(req, teacher.schoolId)) {
      res.status(403).json({ error: 'Cannot approve registrations belonging to another school.' });
      return;
    }
    if (teacher.status !== 'pending_school_approval') {
      res.status(400).json({ error: 'Teacher registration must be in pending_school_approval state.' });
      return;
    }
    db.teachers[idx] = {
      ...teacher,
      status: 'Active',
      approvedBy: req.user!.name,
      approvedAt: today,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'teacher.school_approved',
      'teacher',
      teacher.id,
      `Activated ${teacher.fullName} (${teacher.staffCode})`,
      teacher.schoolId,
    );
    writeDb(db);
    res.json({ teacher: db.teachers[idx] });
  },
);
