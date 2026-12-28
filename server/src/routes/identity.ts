import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, CROSS_SCHOOL_ROLES, type AuthRequest } from '../auth.ts';
import {
  appendAudit,
  encryptSensitiveField,
  getExternalIntegrationsStatus,
  hmacLookupKey,
  makeId,
  maskIdentifier,
  readDb,
  writeDb,
  type NationalIdentityRecord,
} from '../db.ts';
import { verifyFaydaReference } from '../services/faydaAdapter.ts';
import type { EducationTransferRecord, Student } from '../../../src/types/uems.ts';

export const identityRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function assertSchoolScope(req: AuthRequest, targetSchoolId: string): boolean {
  if (!req.user) return false;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === targetSchoolId;
}

// 1. Get role-scoped National Student Identity profiles (never returns encrypted ciphertexts)
identityRouter.get('/identity/profiles', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const visibleStudents = new Set(
    db.students
      .filter((s) => {
        if (CROSS_SCHOOL_ROLES.has(req.user!.role)) return true;
        if (req.user!.role === 'parent') return s.parentUserId === req.user!.parentUserId;
        if (req.user!.role === 'student') return s.id === req.user!.studentId;
        return !req.user!.schoolId || s.schoolId === req.user!.schoolId;
      })
      .map((s) => s.studentUuid),
  );

  const profiles = db.nationalIdentities
    .filter((idRec) => visibleStudents.has(idRec.studentUuid))
    .map(({ nationalIdEncrypted: _enc, nationalIdHmac: _hmac, ...safe }) => safe);

  res.json({ profiles });
});

// 2. Register or link One-Student-One-Profile (enforces National ID duplicate prevention + Temporary Education ID)
identityRouter.post(
  '/identity/profiles',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ),
  async (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id;
    const firstName = sanitizeText(req.body?.firstName, 60);
    const middleName = sanitizeText(req.body?.middleName, 60);
    const lastName = sanitizeText(req.body?.lastName, 60);
    const composedName = [firstName, middleName, lastName].filter(Boolean).join(' ');
    const fullName = sanitizeText(req.body?.fullName, 140) || composedName;
    const dateOfBirth = sanitizeText(req.body?.dateOfBirth, 20) || undefined;
    const gender = req.body?.gender === 'Female' ? 'Female' : 'Male';
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 40);
    const section = sanitizeText(req.body?.section, 20) || 'A';
    const guardianName = sanitizeText(req.body?.guardianName, 120);
    const guardianPhone = sanitizeText(req.body?.guardianPhone, 40) || 'Not provided';
    const email = sanitizeText(req.body?.email, 160);
    const nationalIdNumber = sanitizeText(req.body?.nationalIdNumber, 64);
    const consentRecorded = Boolean(req.body?.consentRecorded);

    if (!assertSchoolScope(req, schoolId)) {
      res.status(403).json({ error: 'Cannot register identities for an institution outside your scope.' });
      return;
    }
    const school = db.schools.find((s) => s.id === schoolId && s.status === 'active');
    if (!school) {
      res.status(404).json({ error: 'Target active institution not found.' });
      return;
    }
    if (!fullName || !gradeLevel || !guardianName) {
      res.status(400).json({ error: 'Full name, grade/program level, and guardian/contact name are required.' });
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
      const duplicate = db.nationalIdentities.find((n) => n.nationalIdHmac === nationalIdHmac);
      if (duplicate) {
        const existingStu = db.students.find((s) => s.studentUuid === duplicate.studentUuid);
        res.status(409).json({
          error: `Duplicate National ID detected. Existing profile UUID ${duplicate.studentUuid} (${existingStu?.fullName || 'registered student'}) cannot be duplicated.`,
        });
        return;
      }
      identityType = 'national_id';
      nationalIdMasked = maskIdentifier(nationalIdNumber);
      nationalIdEncrypted = encryptSensitiveField(nationalIdNumber);
    } else {
      const year = new Date().getFullYear();
      const rand = crypto.randomInt(100000, 999999);
      temporaryEduId = `TMP-ET-${year}-${rand}`;
    }

    const studentUuid = crypto.randomUUID();
    const seq = 101 + db.students.length;
    const today = new Date().toISOString().slice(0, 10);
    const username = `ST${seq}${crypto.randomInt(10, 99)}`;

    const faydaCheck = nationalIdNumber
      ? await verifyFaydaReference(nationalIdNumber)
      : null;

    const student: Student = {
      id: makeId('stu'),
      studentUuid,
      schoolId: school.id,
      studentCode: `UEMS-${new Date().getFullYear()}-0${seq}`,
      username,
      fullName,
      firstName: firstName || fullName.split(' ')[0],
      middleName: middleName || undefined,
      lastName: lastName || undefined,
      dateOfBirth,
      gender,
      gradeLevel,
      section,
      academicYear: db.academicYear,
      parentUserId: `parent-${seq}`,
      guardianName,
      guardianPhone,
      email: email || `${username.toLowerCase()}@uems.edu`,
      enrollmentDate: today,
      status: 'Active',
      identityType,
      nationalIdMasked,
      temporaryEduId,
      educationHistory: [],
      approvedBy: req.user!.name,
      approvedAt: today,
    };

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
      faydaAdapterStatus:
        identityType === 'national_id'
          ? faydaCheck?.adapterStatus || 'not_configured'
          : 'temporary_exempt',
      consentRecorded,
      guardianConsentRef: consentRecorded ? `CONSENT-${student.studentCode}` : undefined,
      createdAt: today,
      updatedAt: today,
    };

    db.students.unshift(student);
    db.nationalIdentities.unshift(identityRecord);

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'identity.profile_created',
      'national_student_identity',
      student.id,
      `${fullName} · UUID ${studentUuid} (${identityType})`,
      school.id,
    );
    writeDb(db);

    const { nationalIdEncrypted: _e, nationalIdHmac: _h, ...safeIdentity } = identityRecord;
    res.status(201).json({ student, identity: safeIdentity });
  },
);

// 3. Upgrade a Temporary Education ID to National ID (preserves immutable studentUuid & life history)
identityRouter.post(
  '/identity/profiles/:studentUuid/upgrade-nid',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const { studentUuid } = req.params;
    const nationalIdNumber = sanitizeText(req.body?.nationalIdNumber, 64);
    if (!nationalIdNumber || nationalIdNumber.length < 6) {
      res.status(400).json({ error: 'National ID number must be at least 6 characters.' });
      return;
    }

    const idIdx = db.nationalIdentities.findIndex((n) => n.studentUuid === studentUuid);
    const stuIdx = db.students.findIndex((s) => s.studentUuid === studentUuid);
    if (idIdx === -1 || stuIdx === -1) {
      res.status(404).json({ error: 'Student National Identity profile not found.' });
      return;
    }
    if (!assertSchoolScope(req, db.students[stuIdx].schoolId)) {
      res.status(403).json({ error: 'Cannot update identity profiles outside your institution scope.' });
      return;
    }

    const nidHmac = hmacLookupKey(nationalIdNumber);
    const conflict = db.nationalIdentities.find(
      (n) => n.nationalIdHmac === nidHmac && n.studentUuid !== studentUuid,
    );
    if (conflict) {
      res.status(409).json({
        error: `National ID is already bound to another Student UUID (${conflict.studentUuid}).`,
      });
      return;
    }

    const masked = maskIdentifier(nationalIdNumber);
    const today = new Date().toISOString().slice(0, 10);

    db.nationalIdentities[idIdx] = {
      ...db.nationalIdentities[idIdx],
      identityType: 'national_id',
      nationalIdMasked: masked,
      nationalIdHmac: nidHmac,
      nationalIdEncrypted: encryptSensitiveField(nationalIdNumber),
      nidVerificationStatus: 'pending_authorized_gateway',
      updatedAt: today,
    };

    db.students[stuIdx] = {
      ...db.students[stuIdx],
      identityType: 'national_id',
      nationalIdMasked: masked,
    };

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'identity.nid_linked',
      'national_student_identity',
      db.students[stuIdx].id,
      `Linked masked NID ${masked} to UUID ${studentUuid}`,
      db.students[stuIdx].schoolId,
    );
    writeDb(db);

    const { nationalIdEncrypted: _e, nationalIdHmac: _h, ...safeIdentity } = db.nationalIdentities[idIdx];
    res.json({ identity: safeIdentity, student: db.students[stuIdx] });
  },
);

// 4. Request cross-tier or cross-school transfer preserving Student UUID and full education history
identityRouter.post(
  '/identity/transfers',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentUuid = sanitizeText(req.body?.studentUuid, 64);
    const toSchoolId = sanitizeText(req.body?.toSchoolId, 40);
    const targetGrade = sanitizeText(req.body?.targetGrade, 60);
    const transferReason = sanitizeText(req.body?.transferReason, 240);

    const student = db.students.find((s) => s.studentUuid === studentUuid);
    const toSchool = db.schools.find((s) => s.id === toSchoolId && s.status === 'active');
    if (!student || !toSchool) {
      res.status(404).json({ error: 'Student or destination institution not found.' });
      return;
    }
    if (student.schoolId === toSchool.id) {
      res.status(400).json({ error: 'Destination institution must differ from current institution.' });
      return;
    }
    const fromSchool = db.schools.find((s) => s.id === student.schoolId);
    if (!assertSchoolScope(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot initiate transfer for a student outside your scope.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const transfer: EducationTransferRecord = {
      id: makeId('trn'),
      studentUuid: student.studentUuid,
      studentId: student.id,
      studentName: student.fullName,
      fromSchoolId: student.schoolId,
      fromSchoolName: fromSchool?.name || student.schoolId,
      toSchoolId: toSchool.id,
      toSchoolName: toSchool.name,
      fromTier: fromSchool?.institutionTier || 'secondary',
      toTier: toSchool.institutionTier,
      gradeCompleted: student.gradeLevel,
      targetGrade: targetGrade || student.gradeLevel,
      transferReason: transferReason || 'Academic progression / institutional transfer',
      status: 'requested',
      requestedBy: req.user!.name,
      requestedAt: today,
    };

    db.transfers.unshift(transfer);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'transfer.requested',
      'student_transfer',
      transfer.id,
      `${student.fullName} (${fromSchool?.name} -> ${toSchool.name})`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ transfer });
  },
);

// 5. Approve/Reject Transfer (moves student to new school while appending educationHistory on same UUID)
identityRouter.post(
  '/identity/transfers/:id/review',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.transfers.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Transfer request not found.' });
      return;
    }
    const transfer = db.transfers[idx];
    if (transfer.status !== 'requested') {
      res.status(400).json({ error: `Transfer is already ${transfer.status}.` });
      return;
    }

    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const today = new Date().toISOString().slice(0, 10);

    db.transfers[idx] = {
      ...transfer,
      status: decision,
      approvedBy: req.user!.name,
      approvedAt: today,
    };

    if (decision === 'approved') {
      const sIdx = db.students.findIndex((s) => s.studentUuid === transfer.studentUuid);
      if (sIdx >= 0) {
        const stu = db.students[sIdx];
        const history = stu.educationHistory ? [...stu.educationHistory] : [];
        history.push({
          schoolId: transfer.fromSchoolId,
          schoolName: transfer.fromSchoolName,
          institutionTier: transfer.fromTier,
          academicYear: stu.academicYear,
          gradeLevel: transfer.gradeCompleted,
          status: 'Transferred',
        });
        db.students[sIdx] = {
          ...stu,
          schoolId: transfer.toSchoolId,
          gradeLevel: transfer.targetGrade,
          educationHistory: history,
        };
      }
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `transfer.${decision}`,
      'student_transfer',
      transfer.id,
      `${transfer.studentName} -> ${transfer.toSchoolName}`,
      transfer.toSchoolId,
    );
    writeDb(db);
    res.json({ transfer: db.transfers[idx] });
  },
);

// 5b. Full National Student Digital Passport Lookup
identityRouter.get('/identity/passport/:studentUuid', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const student = db.students.find((s) => s.studentUuid === req.params.studentUuid);
  if (!student) {
    res.status(404).json({ error: 'Student Digital Passport not found.' });
    return;
  }
  if (req.user!.role === 'parent' && student.parentUserId !== req.user!.parentUserId) {
    res.status(403).json({ error: 'Parents may only view Digital Passports of linked children.' });
    return;
  }
  if (req.user!.role === 'student' && student.id !== req.user!.studentId) {
    res.status(403).json({ error: 'Students may only view their own Digital Passport.' });
    return;
  }

  const rawIdentity = db.nationalIdentities.find((n) => n.studentUuid === student.studentUuid);
  const safeIdentity = rawIdentity
    ? (({ nationalIdEncrypted: _e, nationalIdHmac: _h, ...safe }) => safe)(rawIdentity)
    : null;
  const school = db.schools.find((s) => s.id === student.schoolId) || null;
  const marks = db.marks.filter((m) => m.studentId === student.id);
  const certificates = db.certificates.filter((c) => c.studentUuid === student.studentUuid);
  const transfers = db.transfers.filter((t) => t.studentUuid === student.studentUuid);

  res.json({
    passport: {
      student,
      identity: safeIdentity,
      currentSchool: school,
      marks,
      certificates,
      transfers,
    },
  });
});

// 6. Honest External Integration & API Documentation endpoints
identityRouter.get('/system/integrations', (_req, res) => {
  res.json({ integrations: getExternalIntegrationsStatus() });
});

identityRouter.get('/system/api-docs', (_req, res) => {
  res.json({
    service: 'Ethiopia Smart Nation X (ESN-X) + UEMS X Interoperable API',
    version: '2.1.0',
    phases: [
      { phase: 1, name: 'ESN-X Core Services, Security, Auth, Privacy & UEMS X Interoperability', status: 'active' },
      { phase: 2, name: 'National Student Digital Passport, Fayda Adapter & Transfers', status: 'active' },
      { phase: 3, name: '19-Level Academic Structure, Sections & Teacher Assignments', status: 'active' },
      { phase: 4, name: 'Attendance, Examinations, Smart Agriculture & Employment Prototypes', status: 'active' },
      { phase: 5, name: 'Ethiopian Multilingual AI Assistant (EN / OM / AM with Human Oversight)', status: 'active_if_key_configured' },
      { phase: 6, name: 'Digital Certificates, QR Verification, Notifications & Audit Transparency', status: 'active' },
    ],
    endpoints: [
      { method: 'POST', path: '/api/auth/register', auth: 'Public / Admin', description: 'Register account with duplicate username/email prevention' },
      { method: 'POST', path: '/api/auth/login', auth: 'Username/Password or Passcode', description: 'Sign in with session expiration and optional TOTP MFA' },
      { method: 'POST', path: '/api/auth/logout', auth: 'Bearer Token', description: 'Server-side session token revocation' },
      { method: 'POST', path: '/api/auth/password-reset/request', auth: 'Public', description: 'Issue single-use expiring password reset token' },
      { method: 'POST', path: '/api/auth/password-reset/confirm', auth: 'Reset Token', description: 'Update scrypt password hash using valid reset token' },
      { method: 'GET', path: '/api/esnx/services', auth: 'Public / Bearer', description: 'Search & filter ESN-X 15-sector National Public Service Directory' },
      { method: 'POST', path: '/api/esnx/services/:id/request', auth: 'Public / Bearer', description: 'Submit service request with Temporary Service ID & human oversight' },
      { method: 'POST', path: '/api/esnx/service-requests/:id/review', auth: 'Bearer (Officer/Admin)', description: 'Review service request (automated denial strictly prohibited)' },
      { method: 'POST', path: '/api/esnx/agriculture/prices', auth: 'Bearer (Officer/Admin)', description: 'Update or publish regional agricultural commodity prices (DEMO DATA)' },
      { method: 'POST', path: '/api/esnx/agriculture/advisories', auth: 'Bearer (Officer/Admin)', description: 'Publish regional agronomy & climate advisories (DEMO DATA)' },
      { method: 'POST', path: '/api/esnx/employment/opportunities', auth: 'Bearer (Officer/Admin)', description: 'Post employment, training, or TVET apprenticeship opportunities' },
      { method: 'POST', path: '/api/esnx/employment/:id/apply', auth: 'Public / Bearer', description: 'Submit employment or training application' },
      { method: 'POST', path: '/api/esnx/employment/applications/:id/review', auth: 'Bearer (Officer/Admin)', description: 'Shortlist, accept, or request clarification on application' },
      { method: 'POST', path: '/api/esnx/notifications', auth: 'Bearer (Officer/Admin)', description: 'Broadcast national/sectoral/disaster notification alert' },
      { method: 'GET', path: '/api/identity/passport/:studentUuid', auth: 'Bearer (Scoped)', description: 'Retrieve lifelong UEMS X Digital Passport across institutions' },
      { method: 'POST', path: '/api/students/:id/promote', auth: 'Bearer (Admin/Director/Registrar)', description: 'Assign grade/section or promote across 19 education levels preserving history' },
      { method: 'POST', path: '/api/examinations', auth: 'Bearer (Exam Officer/Teacher/Director)', description: 'Create examination and record marks with automatic letter grade' },
      { method: 'POST', path: '/api/examinations/:id/publish', auth: 'Bearer (Director/Exam Officer)', description: 'Publish approved exam results to students and parents' },
      { method: 'POST', path: '/api/certificates/issue', auth: 'Bearer (Authorized Officials Only)', description: 'Issue HMAC-signed digital certificate with QR verification code' },
      { method: 'GET', path: '/api/certificates/verify/:code', auth: 'Public', description: 'Verify QR certificate authenticity and revocation status' },
      { method: 'POST', path: '/api/ai/assist', auth: 'Bearer (Requires GEMINI_API_KEY)', description: 'Multilingual Gemini ESN-X & UEMS X assistant with uncertainty & human oversight' },
      { method: 'POST', path: '/api/sync/batch', auth: 'Bearer (Staff)', description: 'Batch synchronize encrypted offline records with conflict detection' },
      { method: 'GET', path: '/api/esnx/app-link', auth: 'Public', description: 'Retrieve configured Application Link & server reachability status' },
      { method: 'PATCH', path: '/api/esnx/app-link', auth: 'Bearer (National/Regional Admin)', description: 'Update & SSRF-safely validate external application URL reachability' },
      { method: 'POST', path: '/api/esnx/app-link/validate', auth: 'Bearer (National/Regional Admin)', description: 'Run live HTTP reachability validation on application link' },
      { method: 'GET', path: '/api/esnx/profiles', auth: 'Scoped / Consent-Gated', description: 'Retrieve user profiles honoring consent and role boundaries' },
      { method: 'POST', path: '/api/esnx/profiles/me', auth: 'Bearer', description: 'Update own multi-role profile, bio, skills, and sharing consent' },
      { method: 'POST', path: '/api/esnx/skills-passport/consent', auth: 'Bearer', description: 'Update consent-gated National Skills Passport bridged with UEMS X' },
      { method: 'POST', path: '/api/esnx/innovations', auth: 'Bearer', description: 'Submit Innovation Marketplace, Research Hub, or Investment proposal' },
      { method: 'POST', path: '/api/esnx/projects', auth: 'Bearer (Officer/Admin)', description: 'Register or track public infrastructure project in Project Tracker' },
      { method: 'POST', path: '/api/esnx/water-reports', auth: 'Public / Bearer', description: 'Submit Smart Water Monitor observation or maintenance alert' },
      { method: 'POST', path: '/api/esnx/feedback', auth: 'Public / Bearer', description: 'Submit citizen suggestion, issue, or compliment to Feedback Center' },
      { method: 'POST', path: '/api/esnx/feedback/:id/respond', auth: 'Bearer (Officer/Admin)', description: 'Respond to & resolve Citizen Feedback Center ticket' },
      { method: 'POST', path: '/api/esnx/products', auth: 'Bearer (Entrepreneur/Farmer/Org/Admin)', description: 'List Ethiopian local producer goods in Marketplace' },
    ],
  });
});


