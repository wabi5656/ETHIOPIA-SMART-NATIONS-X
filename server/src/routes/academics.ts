import crypto from 'crypto';
import express from 'express';
import {
  allow,
  authenticate,
  CROSS_SCHOOL_ROLES,
  type AuthRequest,
  type AuthenticatedRole,
} from '../auth.ts';
import {
  appendAudit,
  appendStudentProtectionAudit,
  computeStudentIntegrityHash,
  encryptSensitiveField,
  ensureStudentProtectionState,
  hmacLookupKey,
  makeId,
  maskIdentifier,
  nextUniqueStudentCode,
  readDb,
  resetDbCacheForTests,
  sha256Hex,
  writeDb,
  type NationalIdentityRecord,
  type PersistedDatabase,
} from '../db.ts';
import { createEncryptedStudentBackup } from './studentProtection.ts';
import type {
  AcademicYearRecord,
  AttendanceStatus,
  ClassSectionRecord,
  DigitalCertificateRecord,
  ExaminationAttemptHistoryEntry,
  ExaminationAttemptRecord,
  ExaminationRecord,
  InstitutionScopeLevel,
  MarkChangeHistoryEntry,
  MarkEntry,
  ScholarshipApplication,
  ScholarshipProgram,
  School,
  SemesterRecord,
  Student,
  StudentIdCardRecord,
  SubjectItem,
  SyncLogEntry,
  TeacherAssignmentRecord,
} from '../../../src/types/uems.ts';

export const academicsRouter = express.Router();

const SUPER_AND_GENERAL_ADMIN_ROLES = new Set<AuthenticatedRole>([
  'national_admin',
  'regional_admin',
  'city_admin',
  'zonal_admin',
  'university_admin',
]);

const VALID_INSTITUTION_LEVELS = new Set<InstitutionScopeLevel>([
  'federal',
  'regional',
  'city',
  'zonal',
  'woreda',
  'government_school',
  'private_school',
]);

function isSuperAdmin(req: AuthRequest): boolean {
  return req.user?.role === 'national_admin';
}

function isSuperOrGeneralAdmin(req: AuthRequest): boolean {
  return Boolean(req.user && SUPER_AND_GENERAL_ADMIN_ROLES.has(req.user.role));
}

function canManageSchoolRecord(req: AuthRequest, schoolId: string): boolean {
  if (isSuperOrGeneralAdmin(req)) return true;
  return !req.user?.schoolId || req.user.schoolId === schoolId;
}

function sanitizeInstitutionLevel(val: unknown): InstitutionScopeLevel {
  if (typeof val === 'string' && VALID_INSTITUTION_LEVELS.has(val as InstitutionScopeLevel)) {
    return val as InstitutionScopeLevel;
  }
  return 'government_school';
}

function sanitizeText(value: unknown, maxLen = 180): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function resolveSchoolId(req: AuthRequest, fallback: string): string {
  const requested = sanitizeText(req.body?.schoolId, 40);
  if (req.user && (CROSS_SCHOOL_ROLES.has(req.user.role) || isSuperOrGeneralAdmin(req))) {
    return requested || fallback;
  }
  return req.user?.schoolId || requested || fallback;
}

function recordAttemptAudit(
  db: PersistedDatabase,
  req: AuthRequest,
  attempt: ExaminationAttemptRecord,
  action: ExaminationAttemptHistoryEntry['action'],
  previousState?: Record<string, unknown>,
  updatedState?: Record<string, unknown>,
  reason?: string,
): void {
  const nowIso = new Date().toISOString();
  const entry: ExaminationAttemptHistoryEntry = {
    id: makeId('atth'),
    timestamp: nowIso,
    actorName: req.user!.name,
    actorUsername: req.user!.username,
    actorRole: req.user!.role,
    action,
    previousState,
    updatedState,
    reason: reason || undefined,
  };
  attempt.history = [entry, ...(attempt.history || [])];

  const prevSummary = previousState ? JSON.stringify(previousState) : 'none';
  const nextSummary = updatedState ? JSON.stringify(updatedState) : 'none';
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    `examination_attempt.${action.toLowerCase()}`,
    'examination_attempt',
    attempt.id,
    `${attempt.attemptCode} · ${attempt.examinationTitle} · ${attempt.participantName} | prev=${prevSummary} -> next=${nextSummary}${reason ? ` | reason: ${reason}` : ''}`,
    attempt.schoolId,
  );
}

function syncAttemptToStudentMark(
  db: PersistedDatabase,
  exam: ExaminationRecord,
  attempt: ExaminationAttemptRecord,
  req: AuthRequest,
): void {
  if (attempt.participantType !== 'student' || attempt.status === 'deleted') return;
  if (!['submitted', 'approved', 'rejected', 'reopened'].includes(attempt.status)) return;
  const today = new Date().toISOString().slice(0, 10);
  const letterGrade = computeLetterGrade(attempt.score, attempt.maxScore);
  const submissionStatus =
    attempt.status === 'approved'
      ? 'approved'
      : attempt.status === 'rejected'
        ? 'rejected'
        : 'submitted';

  const existingIdx = db.marks.findIndex(
    (m) =>
      m.studentId === attempt.participantId &&
      (m.examinationId === exam.id ||
        (m.subjectId === exam.subjectId &&
          m.term === exam.semester &&
          m.assessment.toLowerCase() === exam.title.toLowerCase())),
  );

  if (existingIdx >= 0) {
    db.marks[existingIdx] = {
      ...db.marks[existingIdx],
      examinationId: exam.id,
      score: attempt.score,
      maxScore: attempt.maxScore,
      letterGrade,
      submissionStatus,
      published: exam.status === 'published' && attempt.status === 'approved',
      approvedBy: attempt.status === 'approved' ? req.user!.name : db.marks[existingIdx].approvedBy,
      approvedAt: attempt.status === 'approved' ? today : db.marks[existingIdx].approvedAt,
      enteredBy: req.user!.name,
      updatedAt: today,
    };
  } else {
    db.marks.unshift({
      id: makeId('mrk'),
      schoolId: attempt.schoolId,
      examinationId: exam.id,
      studentId: attempt.participantId,
      subjectId: exam.subjectId,
      subjectName: exam.subjectName,
      academicYear: exam.academicYear,
      term: exam.semester,
      assessment: exam.title,
      score: attempt.score,
      maxScore: attempt.maxScore,
      letterGrade,
      submissionStatus,
      published: exam.status === 'published' && attempt.status === 'approved',
      approvedBy: attempt.status === 'approved' ? req.user!.name : undefined,
      approvedAt: attempt.status === 'approved' ? today : undefined,
      enteredBy: req.user!.name,
      updatedAt: today,
    });
  }
}

export function computeLetterGrade(score: number, maxScore: number): string {
  if (maxScore <= 0) return 'F';
  const pct = (score / maxScore) * 100;
  if (pct >= 90) return 'A+';
  if (pct >= 85) return 'A';
  if (pct >= 80) return 'A-';
  if (pct >= 75) return 'B+';
  if (pct >= 70) return 'B';
  if (pct >= 65) return 'C+';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

const EPHEMERAL_CERT_HMAC_KEY = crypto.randomBytes(32).toString('hex');

function getCertHmacKey(): string {
  return (process.env.UEMS_CERT_HMAC_KEY || process.env.SESSION_SECRET || EPHEMERAL_CERT_HMAC_KEY).trim();
}

function computeCertificateSignature(payload: {
  certificateNumber: string;
  studentUuid: string;
  certificateType: string;
  issuedAt: string;
  schoolId: string;
}): string {
  const data = `${payload.certificateNumber}|${payload.studentUuid}|${payload.certificateType}|${payload.issuedAt}|${payload.schoolId}`;
  return crypto.createHmac('sha256', getCertHmacKey()).update(data).digest('hex');
}

// 1. Academic Years, Semesters, Sections, Subjects & Teacher Assignments
academicsRouter.post(
  '/academic/years',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const name = sanitizeText(req.body?.name, 40);
    const startDate = sanitizeText(req.body?.startDate, 20);
    const endDate = sanitizeText(req.body?.endDate, 20);
    const isCurrent = Boolean(req.body?.isCurrent);

    if (!name || !startDate || !endDate) {
      res.status(400).json({ error: 'Academic year name, start date, and end date are required.' });
      return;
    }

    if (isCurrent) {
      db.academicYears = db.academicYears.map((y) => ({ ...y, isCurrent: false }));
      db.academicYear = name;
    }

    const record: AcademicYearRecord = {
      id: makeId('ay'),
      name,
      startDate,
      endDate,
      isCurrent,
      status: isCurrent ? 'active' : 'planned',
    };
    db.academicYears.unshift(record);
    appendAudit(db, req.user!.name, req.user!.role, 'academic_year.created', 'academic_year', record.id, name);
    writeDb(db);
    res.status(201).json({ academicYear: record });
  },
);

academicsRouter.post(
  '/academic/semesters',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const academicYearId = sanitizeText(req.body?.academicYearId, 40) || db.academicYears[0]?.id;
    const name = sanitizeText(req.body?.name, 60);
    const status = (['active', 'upcoming', 'closed'].includes(req.body?.status)
      ? req.body.status
      : 'active') as SemesterRecord['status'];

    if (!academicYearId || !name) {
      res.status(400).json({ error: 'Academic year and semester name are required.' });
      return;
    }

    const semester: SemesterRecord = {
      id: makeId('sem'),
      academicYearId,
      name,
      status,
    };
    db.semesters.unshift(semester);
    appendAudit(db, req.user!.name, req.user!.role, 'semester.created', 'semester', semester.id, name);
    writeDb(db);
    res.status(201).json({ semester });
  },
);

academicsRouter.post(
  '/academic/sections',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const requestedSchoolName = sanitizeText(req.body?.schoolName, 140);
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 48);
    const sectionName = sanitizeText(req.body?.sectionName, 20) || 'A';
    const homeroomTeacherId = sanitizeText(req.body?.homeroomTeacherId, 40) || undefined;
    const capacity = Math.max(5, Math.min(200, Number(req.body?.capacity) || 40));

    if (!gradeLevel) {
      res.status(400).json({ error: 'Education level / grade level is required.' });
      return;
    }

    const canManageCrossSchool = Boolean(
      req.user && (CROSS_SCHOOL_ROLES.has(req.user.role) || isSuperOrGeneralAdmin(req)),
    );
    let schoolId = resolveSchoolId(req, db.schools[0]?.id || 'sch-001');
    let resolvedSchoolName: string | undefined;

    if (requestedSchoolName) {
      const normalized = requestedSchoolName.toLowerCase();
      const matchedSchool = db.schools.find((s) => s.name.trim().toLowerCase() === normalized);
      if (matchedSchool && (canManageCrossSchool || matchedSchool.id === schoolId)) {
        schoolId = matchedSchool.id;
        resolvedSchoolName = matchedSchool.name;
      } else if (canManageCrossSchool) {
        const refSchool = db.schools[0];
        const codeSlug = requestedSchoolName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 8) || 'SCH';
        let schoolCode = `CUS-${codeSlug}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        while (db.schools.some((s) => s.schoolCode.toLowerCase() === schoolCode.toLowerCase())) {
          schoolCode = `CUS-${codeSlug}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        }
        const newSchool: School = {
          id: makeId('sch'),
          schoolCode,
          name: requestedSchoolName,
          institutionTier: refSchool?.institutionTier || 'secondary',
          region: refSchool?.region || 'Oromia',
          zone: refSchool?.zone || 'Finfinne Special Zone',
          woreda: refSchool?.woreda || 'Central',
          address: `${refSchool?.woreda || 'Central'}, ${refSchool?.zone || 'Finfinne Special Zone'}, ${refSchool?.region || 'Oromia'}`,
          status: 'active',
        };
        db.schools.push(newSchool);
        schoolId = newSchool.id;
        resolvedSchoolName = newSchool.name;
        appendAudit(
          db,
          req.user!.name,
          req.user!.role,
          'school.created',
          'school',
          newSchool.id,
          `${newSchool.name} (${newSchool.schoolCode})`,
          newSchool.id,
        );
      } else {
        resolvedSchoolName = requestedSchoolName;
      }
    } else {
      resolvedSchoolName = db.schools.find((s) => s.id === schoolId)?.name;
    }

    const teacher = homeroomTeacherId
      ? db.teachers.find((t) => t.id === homeroomTeacherId)
      : undefined;

    const section: ClassSectionRecord = {
      id: makeId('sec'),
      schoolId,
      schoolName: resolvedSchoolName,
      gradeLevel,
      sectionName,
      homeroomTeacherId,
      homeroomTeacherName: teacher?.fullName,
      capacity,
    };
    db.sections.unshift(section);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'section.created',
      'class_section',
      section.id,
      `${resolvedSchoolName || schoolId} · ${gradeLevel} - Section ${sectionName}`,
      schoolId,
    );
    writeDb(db);
    res.status(201).json({ section });
  },
);

academicsRouter.post(
  '/academic/subjects',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const code = sanitizeText(req.body?.code, 24).toUpperCase();
    const name = sanitizeText(req.body?.name, 100);
    const department = sanitizeText(req.body?.department, 80) || 'General Studies';

    if (!code || !name) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    if (db.subjects.some((s) => s.code.toLowerCase() === code.toLowerCase())) {
      res.status(409).json({ error: `Subject code ${code} already exists.` });
      return;
    }

    const subject: SubjectItem = {
      id: makeId('sub'),
      code,
      name,
      department,
    };
    db.subjects.push(subject);
    appendAudit(db, req.user!.name, req.user!.role, 'subject.created', 'subject', subject.id, `${code} · ${name}`);
    writeDb(db);
    res.status(201).json({ subject });
  },
);

academicsRouter.post(
  '/academic/teacher-assignments',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveSchoolId(req, db.schools[0]?.id || 'sch-001');
    const teacherId = sanitizeText(req.body?.teacherId, 40);
    const subjectId = sanitizeText(req.body?.subjectId, 40);
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 48);
    const sectionName = sanitizeText(req.body?.sectionName, 20) || 'A';
    const academicYear = sanitizeText(req.body?.academicYear, 30) || db.academicYear;

    const teacher = db.teachers.find((t) => t.id === teacherId);
    const subject = db.subjects.find((s) => s.id === subjectId);
    if (!teacher || !subject || !gradeLevel) {
      res.status(400).json({ error: 'Valid teacher, subject, and education level are required.' });
      return;
    }

    const assignment: TeacherAssignmentRecord = {
      id: makeId('ta'),
      schoolId,
      teacherId: teacher.id,
      teacherName: teacher.fullName,
      subjectId: subject.id,
      subjectName: subject.name,
      gradeLevel,
      sectionName,
      academicYear,
    };
    db.teacherAssignments.unshift(assignment);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'teacher_assignment.created',
      'teacher_assignment',
      assignment.id,
      `${teacher.fullName} -> ${subject.name} (${gradeLevel}-${sectionName})`,
      schoolId,
    );
    writeDb(db);
    res.status(201).json({ teacherAssignment: assignment });
  },
);

// 2. Examinations Workflow (Full Owner/Admin Lifecycle + Marks + Attempts + Audit Trail)
academicsRouter.post(
  '/examinations',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveSchoolId(req, db.schools[0]?.id || 'sch-001');
    const school = db.schools.find((s) => s.id === schoolId);
    const title = sanitizeText(req.body?.title, 140);
    const subjectId = sanitizeText(req.body?.subjectId, 40);
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 48) || 'Grade 10';
    const semester = sanitizeText(req.body?.semester, 40) || db.currentTerm;
    const academicYear = sanitizeText(req.body?.academicYear, 30) || db.academicYear;
    const examDate = sanitizeText(req.body?.examDate, 20) || new Date().toISOString().slice(0, 10);
    const maxScore = Math.max(10, Math.min(500, Number(req.body?.maxScore) || 100));
    const institutionLevel = sanitizeInstitutionLevel(req.body?.institutionLevel);
    const targetRole = (['student', 'teacher', 'all'].includes(req.body?.targetRole)
      ? req.body.targetRole
      : 'student') as 'student' | 'teacher' | 'all';

    const subject = db.subjects.find((s) => s.id === subjectId);
    if (!title || !subject) {
      res.status(400).json({ error: 'Examination title and valid subject are required.' });
      return;
    }

    const exam: ExaminationRecord = {
      id: makeId('exm'),
      schoolId,
      schoolName: sanitizeText(req.body?.schoolName, 160) || school?.name || schoolId,
      institutionLevel,
      title,
      subjectId: subject.id,
      subjectName: subject.name,
      gradeLevel,
      semester,
      academicYear,
      examDate,
      maxScore,
      targetRole,
      status: 'draft',
      createdBy: req.user!.name,
    };

    db.examinations.unshift(exam);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.created',
      'examination',
      exam.id,
      `${title} (${subject.name} · ${gradeLevel} · ${institutionLevel})`,
      schoolId,
    );

    // Optional immediate attempt registration for any student or teacher (never blocked)
    const participantId = sanitizeText(req.body?.participantId, 40);
    let createdAttempt: ExaminationAttemptRecord | undefined;
    if (participantId) {
      const pType: 'student' | 'teacher' = req.body?.participantType === 'teacher' ? 'teacher' : 'student';
      const student = pType === 'student' ? db.students.find((s) => s.id === participantId) : undefined;
      const teacher = pType === 'teacher' ? db.teachers.find((t) => t.id === participantId) : undefined;
      const participantName =
        student?.fullName || teacher?.fullName || sanitizeText(req.body?.participantName, 140) || participantId;
      const nowIso = new Date().toISOString();
      const attemptList = db.examinationAttempts || [];
      const priorCount = attemptList.filter(
        (a) => a.examinationId === exam.id && a.participantId === participantId,
      ).length;
      createdAttempt = {
        id: makeId('attm'),
        attemptCode: `ATT-${new Date().getFullYear()}-${String(attemptList.length + 1).padStart(4, '0')}`,
        examinationId: exam.id,
        examinationTitle: exam.title,
        schoolId: student?.schoolId || teacher?.schoolId || exam.schoolId,
        schoolName: exam.schoolName,
        institutionLevel: exam.institutionLevel,
        participantId,
        participantType: pType,
        participantName,
        gradeLevel: student?.gradeLevel || exam.gradeLevel,
        section: student?.section || 'A',
        attemptNumber: priorCount + 1,
        score: Number.isFinite(Number(req.body?.score)) ? Number(req.body.score) : 0,
        maxScore: exam.maxScore,
        status: 'registered',
        notes: sanitizeText(req.body?.notes, 300) || undefined,
        createdBy: req.user!.name,
        createdAt: nowIso,
        updatedBy: req.user!.name,
        updatedAt: nowIso,
        history: [],
      };
      db.examinationAttempts = [createdAttempt, ...attemptList];
      recordAttemptAudit(
        db,
        req,
        createdAttempt,
        'REGISTERED',
        undefined,
        { status: 'registered', attemptNumber: createdAttempt.attemptNumber },
        sanitizeText(req.body?.reason, 240) || 'Registered on examination creation',
      );
    }

    writeDb(db);
    res.status(201).json({ examination: exam, attempt: createdAttempt });
  },
);

academicsRouter.patch(
  '/examinations/:id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const existing = db.examinations[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot edit examinations outside your school.' });
      return;
    }

    const nextSubjectId = sanitizeText(req.body?.subjectId, 40);
    const nextSubject = nextSubjectId ? db.subjects.find((s) => s.id === nextSubjectId) : undefined;
    if (nextSubjectId && !nextSubject) {
      res.status(400).json({ error: 'Invalid subjectId.' });
      return;
    }

    const nextSchoolId =
      isSuperOrGeneralAdmin(req) && sanitizeText(req.body?.schoolId, 40)
        ? sanitizeText(req.body?.schoolId, 40)
        : existing.schoolId;
    const nextSchool = db.schools.find((s) => s.id === nextSchoolId);

    const allowedStatuses = new Set<ExaminationRecord['status']>([
      'draft',
      'approved',
      'published',
      'reopened',
      'cancelled',
      'archived',
      'deleted',
    ]);
    const requestedStatus = sanitizeText(req.body?.status, 30) as ExaminationRecord['status'];
    const nextStatus = requestedStatus && allowedStatuses.has(requestedStatus) ? requestedStatus : existing.status;

    const nextMaxScore =
      req.body?.maxScore !== undefined
        ? Math.max(10, Math.min(500, Number(req.body.maxScore) || existing.maxScore))
        : existing.maxScore;

    const reason = sanitizeText(req.body?.reason, 260) || 'Administrative examination edit';
    const nowIso = new Date().toISOString();
    const updated: ExaminationRecord = {
      ...existing,
      schoolId: nextSchoolId,
      schoolName: sanitizeText(req.body?.schoolName, 160) || nextSchool?.name || existing.schoolName,
      institutionLevel:
        req.body?.institutionLevel !== undefined
          ? sanitizeInstitutionLevel(req.body.institutionLevel)
          : existing.institutionLevel,
      title: sanitizeText(req.body?.title, 140) || existing.title,
      subjectId: nextSubject ? nextSubject.id : existing.subjectId,
      subjectName: nextSubject ? nextSubject.name : existing.subjectName,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 48) || existing.gradeLevel,
      semester: sanitizeText(req.body?.semester, 40) || existing.semester,
      academicYear: sanitizeText(req.body?.academicYear, 30) || existing.academicYear,
      examDate: sanitizeText(req.body?.examDate, 20) || existing.examDate,
      maxScore: nextMaxScore,
      targetRole:
        req.body?.targetRole && ['student', 'teacher', 'all'].includes(req.body.targetRole)
          ? req.body.targetRole
          : existing.targetRole,
      status: nextStatus,
      lastEditedBy: req.user!.name,
      lastEditedAt: nowIso,
    };

    db.examinations[idx] = updated;
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.edited',
      'examination',
      updated.id,
      `prev={title:${existing.title},status:${existing.status},maxScore:${existing.maxScore}} -> next={title:${updated.title},status:${updated.status},maxScore:${updated.maxScore}} | reason: ${reason}`,
      updated.schoolId,
    );
    writeDb(db);
    res.json({ examination: updated });
  },
);

academicsRouter.post(
  '/examinations/:id/marks',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const exam = db.examinations.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const studentId = sanitizeText(req.body?.studentId, 40);
    const score = Number(req.body?.score);
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!canManageSchoolRecord(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot record marks for a student in another school.' });
      return;
    }
    if (!Number.isFinite(score) || score < 0 || score > exam.maxScore) {
      res.status(400).json({ error: `Score must be between 0 and ${exam.maxScore}.` });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const letterGrade = computeLetterGrade(score, exam.maxScore);
    const existingIdx = db.marks.findIndex(
      (m) =>
        m.studentId === student.id &&
        (m.examinationId === exam.id ||
          (m.subjectId === exam.subjectId &&
            m.term === exam.semester &&
            m.assessment.toLowerCase() === exam.title.toLowerCase())),
    );

    const priorScore = existingIdx >= 0 ? db.marks[existingIdx].score : undefined;
    let mark: MarkEntry;
    if (existingIdx >= 0) {
      mark = {
        ...db.marks[existingIdx],
        examinationId: exam.id,
        score,
        maxScore: exam.maxScore,
        letterGrade,
        published: exam.status === 'published',
        enteredBy: req.user!.name,
        updatedAt: today,
      };
      db.marks[existingIdx] = mark;
    } else {
      mark = {
        id: makeId('mrk'),
        schoolId: student.schoolId,
        examinationId: exam.id,
        studentId: student.id,
        subjectId: exam.subjectId,
        subjectName: exam.subjectName,
        academicYear: exam.academicYear,
        term: exam.semester,
        assessment: exam.title,
        score,
        maxScore: exam.maxScore,
        letterGrade,
        published: exam.status === 'published',
        enteredBy: req.user!.name,
        updatedAt: today,
      };
      db.marks.unshift(mark);
    }

    const historyEntry: MarkChangeHistoryEntry = {
      id: makeId('mch'),
      markId: mark.id,
      schoolId: student.schoolId,
      studentId: student.id,
      studentName: student.fullName,
      subjectId: exam.subjectId,
      subjectName: exam.subjectName,
      academicYear: exam.academicYear,
      term: exam.semester,
      assessment: exam.title,
      previousScore: priorScore ?? null,
      newScore: score,
      maxScore: exam.maxScore,
      submissionStatus: exam.status === 'published' ? 'approved' : 'submitted',
      changedBy: req.user!.name,
      changedByRole: req.user!.role,
      changedAt: new Date().toISOString(),
      reason: sanitizeText(req.body?.reason, 200) || `Exam mark recorded (${exam.title})`,
    };
    db.markChangeHistory = [historyEntry, ...(db.markChangeHistory || [])].slice(0, 500);

    const changeAction =
      exam.status !== 'draft' && priorScore !== undefined
        ? 'examination.approved_mark_modified'
        : 'examination.mark_recorded';
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      changeAction,
      'mark',
      mark.id,
      `${student.fullName} · ${exam.title}: ${priorScore !== undefined ? `${priorScore} -> ` : ''}${score}/${exam.maxScore} (${letterGrade})`,
      student.schoolId,
    );
    writeDb(db);
    res.json({ mark, historyEntry });
  },
);

academicsRouter.post(
  '/examinations/:id/approve',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot approve examinations outside your school.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const reason = sanitizeText(req.body?.reason, 240);
    db.examinations[idx] = {
      ...exam,
      status: 'approved',
      approvedBy: req.user!.name,
      approvedAt: today,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.approved',
      'examination',
      exam.id,
      `${exam.title} (${exam.subjectName})${reason ? ` | reason: ${reason}` : ''}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ examination: db.examinations[idx] });
  },
);

academicsRouter.post(
  '/examinations/:id/publish',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot publish examinations outside your school.' });
      return;
    }
    const overrideApproval = Boolean(
      isSuperOrGeneralAdmin(req) && (req.body?.overrideApproval === true || req.body?.forcePublish === true),
    );
    if (exam.status !== 'approved' && exam.status !== 'published' && exam.status !== 'reopened' && !overrideApproval) {
      res.status(400).json({ error: 'Examination must be approved by Director or Exam Officer before publication.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    db.examinations[idx] = {
      ...exam,
      status: 'published',
      approvedBy: exam.approvedBy || req.user!.name,
      approvedAt: exam.approvedAt || today,
      publishedBy: req.user!.name,
      publishedAt: today,
    };
    db.marks = db.marks.map((m) =>
      m.examinationId === exam.id ||
      (m.schoolId === exam.schoolId &&
        m.subjectId === exam.subjectId &&
        m.term === exam.semester &&
        m.assessment.toLowerCase() === exam.title.toLowerCase())
        ? { ...m, examinationId: exam.id, published: true, letterGrade: m.letterGrade || computeLetterGrade(m.score, m.maxScore) }
        : m,
    );

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.published',
      'examination',
      exam.id,
      `Published ${exam.title} results to students and parents${overrideApproval ? ' (Admin override)' : ''}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ examination: db.examinations[idx] });
  },
);

academicsRouter.post(
  '/examinations/:id/reopen',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot reopen examinations outside your school.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Reopened by authorized administrator';
    db.examinations[idx] = {
      ...exam,
      status: 'reopened',
      reopenedBy: req.user!.name,
      reopenedAt: nowIso,
      lastEditedBy: req.user!.name,
      lastEditedAt: nowIso,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.reopened',
      'examination',
      exam.id,
      `${exam.title}: ${exam.status} -> reopened | reason: ${reason}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ examination: db.examinations[idx] });
  },
);

academicsRouter.post(
  '/examinations/:id/cancel',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot cancel examinations outside your school.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Cancelled by administrator';
    db.examinations[idx] = {
      ...exam,
      status: 'cancelled',
      cancelledBy: req.user!.name,
      cancelledAt: nowIso,
      cancelledReason: reason,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.cancelled',
      'examination',
      exam.id,
      `${exam.title}: ${exam.status} -> cancelled | reason: ${reason}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ examination: db.examinations[idx] });
  },
);

academicsRouter.post(
  '/examinations/:id/archive',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot archive examinations outside your school.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Archived by administrator';
    db.examinations[idx] = {
      ...exam,
      status: 'archived',
      archivedBy: req.user!.name,
      archivedAt: nowIso,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.archived',
      'examination',
      exam.id,
      `${exam.title}: ${exam.status} -> archived | reason: ${reason}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ examination: db.examinations[idx] });
  },
);

academicsRouter.post(
  '/examinations/:id/restore',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot restore examinations outside your school.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Restored by administrator';
    const nextStatus = req.body?.status === 'draft' ? 'draft' : 'reopened';
    db.examinations[idx] = {
      ...exam,
      status: nextStatus,
      deletedBy: undefined,
      deletedAt: undefined,
      deletionReason: undefined,
      cancelledBy: undefined,
      cancelledAt: undefined,
      cancelledReason: undefined,
      reopenedBy: req.user!.name,
      reopenedAt: nowIso,
      lastEditedBy: req.user!.name,
      lastEditedAt: nowIso,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.restored',
      'examination',
      exam.id,
      `${exam.title}: ${exam.status} -> ${nextStatus} | reason: ${reason}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ examination: db.examinations[idx] });
  },
);

academicsRouter.delete(
  '/examinations/:id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const exam = db.examinations[idx];
    if (!canManageSchoolRecord(req, exam.schoolId)) {
      res.status(403).json({ error: 'Cannot delete examinations outside your school.' });
      return;
    }
    const permanent = req.body?.permanent === true || req.query.permanent === 'true';
    const confirmed = req.body?.confirmPermanentDelete === true || req.query.confirm === 'true';
    const reason = sanitizeText(req.body?.reason, 260) || 'Administrative deletion';

    if (permanent) {
      if (!isSuperAdmin(req) && !isSuperOrGeneralAdmin(req)) {
        res.status(403).json({ error: 'Permanent examination purge requires Super or General Administrator authority.' });
        return;
      }
      if (!confirmed) {
        res.status(400).json({ error: 'Explicit confirmPermanentDelete confirmation flag is required for permanent deletion.' });
        return;
      }
      db.examinations.splice(idx, 1);
      appendAudit(
        db,
        req.user!.name,
        req.user!.role,
        'examination.permanently_deleted',
        'examination',
        exam.id,
        `Permanently deleted ${exam.title} | reason: ${reason}`,
        exam.schoolId,
      );
      writeDb(db);
      res.json({ deleted: true, permanent: true, id: exam.id });
      return;
    }

    const nowIso = new Date().toISOString();
    db.examinations[idx] = {
      ...exam,
      status: 'deleted',
      deletedBy: req.user!.name,
      deletedAt: nowIso,
      deletionReason: reason,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'examination.soft_deleted',
      'examination',
      exam.id,
      `Soft deleted ${exam.title} (recoverable) | reason: ${reason}`,
      exam.schoolId,
    );
    writeDb(db);
    res.json({ deleted: true, permanent: false, examination: db.examinations[idx] });
  },
);

// 2B. Full Examination Attempt Management & Authorization APIs
academicsRouter.get('/examination-attempts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  let attempts = [...(db.examinationAttempts || [])];
  const examId = sanitizeText(req.query.examinationId, 40);
  const schoolId = sanitizeText(req.query.schoolId, 40);
  const status = sanitizeText(req.query.status, 30);
  const includeDeleted = req.query.includeDeleted !== 'false';

  if (examId) {
    attempts = attempts.filter((a) => a.examinationId === examId);
  }
  if (status) {
    attempts = attempts.filter((a) => a.status === status);
  }

  if (req.user!.role === 'student') {
    const selfId = req.user!.studentId || 'stu-001';
    attempts = attempts.filter((a) => a.participantId === selfId && a.status !== 'deleted');
  } else if (req.user!.role === 'parent') {
    const allowedIds = new Set(
      db.students.filter((s) => s.parentUserId === req.user!.parentUserId).map((s) => s.id),
    );
    attempts = attempts.filter((a) => allowedIds.has(a.participantId) && a.status !== 'deleted');
  } else if (!isSuperOrGeneralAdmin(req)) {
    const scopedSchool = req.user!.schoolId;
    attempts = attempts.filter(
      (a) => (!scopedSchool || a.schoolId === scopedSchool) && (includeDeleted ? true : a.status !== 'deleted'),
    );
  } else {
    if (schoolId && schoolId !== 'all') {
      attempts = attempts.filter((a) => a.schoolId === schoolId);
    }
    if (!includeDeleted) {
      attempts = attempts.filter((a) => a.status !== 'deleted');
    }
  }

  res.json({ attempts, total: attempts.length });
});

academicsRouter.get('/examinations/:id/attempts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const exam = db.examinations.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'Examination not found.' });
    return;
  }
  let attempts = (db.examinationAttempts || []).filter((a) => a.examinationId === exam.id);
  if (req.user!.role === 'student') {
    const selfId = req.user!.studentId || 'stu-001';
    attempts = attempts.filter((a) => a.participantId === selfId && a.status !== 'deleted');
  } else if (!isSuperOrGeneralAdmin(req) && req.user!.schoolId) {
    attempts = attempts.filter((a) => a.schoolId === req.user!.schoolId && a.status !== 'deleted');
  }
  res.json({ attempts, examination: exam });
});

academicsRouter.post(
  '/examinations/:id/attempts',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'registrar',
    'exam_officer',
    'teacher',
    'student',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const exam = db.examinations.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }

    const isAdminOrStaff = req.user!.role !== 'student';
    if (!isAdminOrStaff) {
      // Students may register themselves on active/published examinations
      if (!['published', 'approved', 'reopened'].includes(exam.status)) {
        res.status(400).json({ error: 'Examination is not open for student self-registration.' });
        return;
      }
    } else if (!canManageSchoolRecord(req, exam.schoolId) && !isSuperOrGeneralAdmin(req)) {
      res.status(403).json({ error: 'Cannot register examination attempts for another school.' });
      return;
    }

    const participantType: 'student' | 'teacher' =
      req.body?.participantType === 'teacher' && isAdminOrStaff ? 'teacher' : 'student';
    const participantId =
      req.user!.role === 'student'
        ? req.user!.studentId || 'stu-001'
        : sanitizeText(req.body?.participantId, 40) || sanitizeText(req.body?.studentId, 40);

    if (!participantId) {
      res.status(400).json({ error: 'Participant ID (student or teacher) is required.' });
      return;
    }

    const student = participantType === 'student' ? db.students.find((s) => s.id === participantId) : undefined;
    const teacher = participantType === 'teacher' ? db.teachers.find((t) => t.id === participantId) : undefined;
    if (!student && !teacher && !isSuperOrGeneralAdmin(req)) {
      res.status(404).json({ error: `${participantType === 'teacher' ? 'Teacher' : 'Student'} not found.` });
      return;
    }

    const targetSchoolId =
      student?.schoolId || teacher?.schoolId || sanitizeText(req.body?.schoolId, 40) || exam.schoolId;
    if (isAdminOrStaff && !canManageSchoolRecord(req, targetSchoolId)) {
      res.status(403).json({ error: 'Cannot register attempts for participants in another school.' });
      return;
    }

    const schoolObj = db.schools.find((s) => s.id === targetSchoolId);
    const participantName =
      student?.fullName ||
      teacher?.fullName ||
      sanitizeText(req.body?.participantName, 140) ||
      participantId;

    const attempts = db.examinationAttempts || [];
    const existingForParticipant = attempts.filter(
      (a) => a.examinationId === exam.id && a.participantId === participantId,
    );

    const requestedMaxScore = Number(req.body?.maxScore);
    const maxScore =
      Number.isFinite(requestedMaxScore) && requestedMaxScore > 0 ? requestedMaxScore : exam.maxScore;
    const rawScore = req.body?.score !== undefined ? Number(req.body.score) : 0;
    const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(maxScore, rawScore)) : 0;

    const allowedAttemptStatuses = new Set<ExaminationAttemptRecord['status']>([
      'registered',
      'in_progress',
      'submitted',
      'approved',
      'reopened',
    ]);
    const requestedStatus = sanitizeText(req.body?.status, 30) as ExaminationAttemptRecord['status'];
    const initialStatus: ExaminationAttemptRecord['status'] =
      isAdminOrStaff && requestedStatus && allowedAttemptStatuses.has(requestedStatus)
        ? requestedStatus
        : req.body?.score !== undefined && isAdminOrStaff
          ? 'submitted'
          : 'registered';

    const reason =
      sanitizeText(req.body?.reason, 240) ||
      (existingForParticipant.length > 0
        ? `Additional attempt #${existingForParticipant.length + 1} authorized by ${req.user!.role}`
        : 'Attempt registered');
    const nowIso = new Date().toISOString();

    const attempt: ExaminationAttemptRecord = {
      id: makeId('attm'),
      attemptCode: `ATT-${new Date().getFullYear()}-${String(attempts.length + 1).padStart(4, '0')}`,
      examinationId: exam.id,
      examinationTitle: exam.title,
      schoolId: targetSchoolId,
      schoolName: schoolObj?.name || exam.schoolName || targetSchoolId,
      institutionLevel:
        req.body?.institutionLevel !== undefined
          ? sanitizeInstitutionLevel(req.body.institutionLevel)
          : exam.institutionLevel || 'government_school',
      participantId,
      participantType,
      participantName,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 48) || student?.gradeLevel || exam.gradeLevel,
      section: sanitizeText(req.body?.section, 24) || student?.section || 'A',
      attemptNumber: existingForParticipant.length + 1,
      score,
      maxScore,
      status: initialStatus,
      notes: sanitizeText(req.body?.notes, 320) || undefined,
      createdBy: req.user!.name,
      createdAt: nowIso,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
      approvedBy: initialStatus === 'approved' ? req.user!.name : undefined,
      approvedAt: initialStatus === 'approved' ? nowIso : undefined,
      history: [],
    };

    db.examinationAttempts = [attempt, ...attempts];
    recordAttemptAudit(
      db,
      req,
      attempt,
      initialStatus === 'submitted' ? 'SUBMITTED' : initialStatus === 'approved' ? 'APPROVED' : 'REGISTERED',
      undefined,
      { status: attempt.status, score: attempt.score, attemptNumber: attempt.attemptNumber },
      reason,
    );
    syncAttemptToStudentMark(db, exam, attempt, req);
    writeDb(db);

    res.status(201).json({ attempt });
  },
);

academicsRouter.patch(
  '/examination-attempts/:attemptId',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'registrar',
    'exam_officer',
    'teacher',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.examinationAttempts || [];
    const idx = list.findIndex((a) => a.id === req.params.attemptId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot edit examination attempts outside your school.' });
      return;
    }

    const nextMaxScore =
      req.body?.maxScore !== undefined && Number.isFinite(Number(req.body.maxScore))
        ? Math.max(10, Math.min(500, Number(req.body.maxScore)))
        : existing.maxScore;
    const nextScore =
      req.body?.score !== undefined && Number.isFinite(Number(req.body.score))
        ? Math.max(0, Math.min(nextMaxScore, Number(req.body.score)))
        : existing.score;

    const validStatuses = new Set<ExaminationAttemptRecord['status']>([
      'registered',
      'in_progress',
      'submitted',
      'approved',
      'rejected',
      'reopened',
    ]);
    const requestedStatus = sanitizeText(req.body?.status, 30) as ExaminationAttemptRecord['status'];
    const nextStatus = requestedStatus && validStatuses.has(requestedStatus) ? requestedStatus : existing.status;

    const nextSchoolId =
      isSuperOrGeneralAdmin(req) && sanitizeText(req.body?.schoolId, 40)
        ? sanitizeText(req.body.schoolId, 40)
        : existing.schoolId;
    const schoolObj = db.schools.find((s) => s.id === nextSchoolId);
    const reason = sanitizeText(req.body?.reason, 260) || 'Attempt details updated by administrator';
    const nowIso = new Date().toISOString();

    const prevSnapshot = {
      status: existing.status,
      score: existing.score,
      gradeLevel: existing.gradeLevel,
      section: existing.section,
      notes: existing.notes,
    };

    const updated: ExaminationAttemptRecord = {
      ...existing,
      schoolId: nextSchoolId,
      schoolName: schoolObj?.name || existing.schoolName,
      institutionLevel:
        req.body?.institutionLevel !== undefined
          ? sanitizeInstitutionLevel(req.body.institutionLevel)
          : existing.institutionLevel,
      participantName: sanitizeText(req.body?.participantName, 140) || existing.participantName,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 48) || existing.gradeLevel,
      section: sanitizeText(req.body?.section, 24) || existing.section,
      score: nextScore,
      maxScore: nextMaxScore,
      status: nextStatus,
      notes: req.body?.notes !== undefined ? sanitizeText(req.body.notes, 320) : existing.notes,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };

    list[idx] = updated;
    db.examinationAttempts = list;
    recordAttemptAudit(
      db,
      req,
      updated,
      'EDITED',
      prevSnapshot,
      {
        status: updated.status,
        score: updated.score,
        gradeLevel: updated.gradeLevel,
        section: updated.section,
        notes: updated.notes,
      },
      reason,
    );

    const exam = db.examinations.find((e) => e.id === updated.examinationId);
    if (exam) {
      syncAttemptToStudentMark(db, exam, updated, req);
    }
    writeDb(db);
    res.json({ attempt: updated });
  },
);

academicsRouter.post(
  '/examination-attempts/:attemptId/approve',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'exam_officer',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.examinationAttempts || [];
    const idx = list.findIndex((a) => a.id === req.params.attemptId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot approve attempts outside your school.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Attempt approved by authorized administrator';
    const nextScore =
      req.body?.score !== undefined && Number.isFinite(Number(req.body.score))
        ? Math.max(0, Math.min(existing.maxScore, Number(req.body.score)))
        : existing.score;

    const updated: ExaminationAttemptRecord = {
      ...existing,
      score: nextScore,
      status: 'approved',
      approvedBy: req.user!.name,
      approvedAt: nowIso,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
      rejectionReason: undefined,
    };

    list[idx] = updated;
    db.examinationAttempts = list;
    recordAttemptAudit(
      db,
      req,
      updated,
      'APPROVED',
      { status: existing.status, score: existing.score },
      { status: 'approved', score: nextScore },
      reason,
    );

    const exam = db.examinations.find((e) => e.id === updated.examinationId);
    if (exam) {
      syncAttemptToStudentMark(db, exam, updated, req);
    }
    writeDb(db);
    res.json({ attempt: updated });
  },
);

academicsRouter.post(
  '/examination-attempts/:attemptId/reject',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'exam_officer',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.examinationAttempts || [];
    const idx = list.findIndex((a) => a.id === req.params.attemptId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot reject attempts outside your school.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Attempt rejected by reviewer';

    const updated: ExaminationAttemptRecord = {
      ...existing,
      status: 'rejected',
      rejectedBy: req.user!.name,
      rejectedAt: nowIso,
      rejectionReason: reason,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };

    list[idx] = updated;
    db.examinationAttempts = list;
    recordAttemptAudit(
      db,
      req,
      updated,
      'REJECTED',
      { status: existing.status, score: existing.score },
      { status: 'rejected', score: updated.score },
      reason,
    );

    const exam = db.examinations.find((e) => e.id === updated.examinationId);
    if (exam) {
      syncAttemptToStudentMark(db, exam, updated, req);
    }
    writeDb(db);
    res.json({ attempt: updated });
  },
);

academicsRouter.post(
  '/examination-attempts/:attemptId/reopen',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'exam_officer',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.examinationAttempts || [];
    const idx = list.findIndex((a) => a.id === req.params.attemptId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot reopen attempts outside your school.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Reopened by authorized administrator';

    const updated: ExaminationAttemptRecord = {
      ...existing,
      status: 'reopened',
      reopenedBy: req.user!.name,
      reopenedAt: nowIso,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };

    list[idx] = updated;
    db.examinationAttempts = list;
    recordAttemptAudit(
      db,
      req,
      updated,
      'REOPENED',
      { status: existing.status, score: existing.score },
      { status: 'reopened', score: updated.score },
      reason,
    );

    const exam = db.examinations.find((e) => e.id === updated.examinationId);
    if (exam) {
      syncAttemptToStudentMark(db, exam, updated, req);
    }
    writeDb(db);
    res.json({ attempt: updated });
  },
);

academicsRouter.delete(
  '/examination-attempts/:attemptId',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'exam_officer',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.examinationAttempts || [];
    const idx = list.findIndex((a) => a.id === req.params.attemptId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot delete attempts outside your school.' });
      return;
    }

    const permanent = req.body?.permanent === true || req.query.permanent === 'true';
    const confirmed = req.body?.confirmPermanentDelete === true || req.query.confirm === 'true';
    const reason = sanitizeText(req.body?.reason, 260) || 'Attempt removed by administrator';

    if (permanent) {
      if (!isSuperOrGeneralAdmin(req)) {
        res.status(403).json({ error: 'Permanent attempt deletion requires Super or General Administrator authority.' });
        return;
      }
      if (!confirmed) {
        res.status(400).json({ error: 'Explicit confirmPermanentDelete confirmation flag is required for permanent deletion.' });
        return;
      }
      recordAttemptAudit(
        db,
        req,
        existing,
        'PERMANENTLY_DELETED',
        { status: existing.status, score: existing.score },
        undefined,
        reason,
      );
      list.splice(idx, 1);
      db.examinationAttempts = list;
      writeDb(db);
      res.json({ deleted: true, permanent: true, id: existing.id });
      return;
    }

    const nowIso = new Date().toISOString();
    const updated: ExaminationAttemptRecord = {
      ...existing,
      status: 'deleted',
      deletedBy: req.user!.name,
      deletedAt: nowIso,
      deletionReason: reason,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };

    list[idx] = updated;
    db.examinationAttempts = list;
    recordAttemptAudit(
      db,
      req,
      updated,
      'DELETED',
      { status: existing.status, score: existing.score },
      { status: 'deleted', deletedAt: nowIso },
      reason,
    );
    writeDb(db);
    res.json({ deleted: true, permanent: false, attempt: updated });
  },
);

academicsRouter.post(
  '/examination-attempts/:attemptId/restore',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'school_admin',
    'director',
    'exam_officer',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const list = db.examinationAttempts || [];
    const idx = list.findIndex((a) => a.id === req.params.attemptId);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination attempt not found.' });
      return;
    }
    const existing = list[idx];
    if (!canManageSchoolRecord(req, existing.schoolId)) {
      res.status(403).json({ error: 'Cannot restore attempts outside your school.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reason = sanitizeText(req.body?.reason, 260) || 'Attempt restored by administrator';
    const allowedRestore = new Set<ExaminationAttemptRecord['status']>(['reopened', 'submitted', 'approved', 'registered']);
    const reqStatus = sanitizeText(req.body?.restoreStatus, 30) as ExaminationAttemptRecord['status'];
    const restoreStatus = reqStatus && allowedRestore.has(reqStatus) ? reqStatus : 'reopened';

    const updated: ExaminationAttemptRecord = {
      ...existing,
      status: restoreStatus,
      deletedBy: undefined,
      deletedAt: undefined,
      deletionReason: undefined,
      reopenedBy: req.user!.name,
      reopenedAt: nowIso,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };

    list[idx] = updated;
    db.examinationAttempts = list;
    recordAttemptAudit(
      db,
      req,
      updated,
      'RESTORED',
      { status: existing.status, score: existing.score },
      { status: restoreStatus, score: updated.score },
      reason,
    );

    const exam = db.examinations.find((e) => e.id === updated.examinationId);
    if (exam) {
      syncAttemptToStudentMark(db, exam, updated, req);
    }
    writeDb(db);
    res.json({ attempt: updated });
  },
);

academicsRouter.get('/examination-attempts/:attemptId/history', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const attempt = (db.examinationAttempts || []).find((a) => a.id === req.params.attemptId);
  if (!attempt) {
    res.status(404).json({ error: 'Examination attempt not found.' });
    return;
  }
  if (req.user!.role === 'student' && attempt.participantId !== (req.user!.studentId || 'stu-001')) {
    res.status(403).json({ error: 'Cannot view another student’s attempt history.' });
    return;
  }
  if (req.user!.role !== 'student' && !canManageSchoolRecord(req, attempt.schoolId)) {
    res.status(403).json({ error: 'Cannot view attempt history outside your school.' });
    return;
  }
  res.json({ attempt, history: attempt.history || [] });
});

// 3. Digital Certificates & Public QR Verification Portal
academicsRouter.post(
  '/certificates/issue',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 40);
    const certificateType = (
      ['transcript', 'graduation_certificate', 'achievement'].includes(req.body?.certificateType)
        ? req.body.certificateType
        : 'transcript'
    ) as DigitalCertificateRecord['certificateType'];
    const title = sanitizeText(req.body?.title, 160);
    const academicSummary = sanitizeText(req.body?.academicSummary, 240);

    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!CROSS_SCHOOL_ROLES.has(req.user!.role) && req.user!.schoolId && student.schoolId !== req.user!.schoolId) {
      res.status(403).json({ error: 'Cannot issue certificates for students outside your institution.' });
      return;
    }
    const school = db.schools.find((s) => s.id === student.schoolId);

    const studentMarks = db.marks.filter((m) => m.studentId === student.id);
    const avgPct = studentMarks.length
      ? Math.round(studentMarks.reduce((acc, m) => acc + (m.score / m.maxScore) * 100, 0) / studentMarks.length)
      : 0;

    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const year = new Date().getFullYear();
    const certificateNumber = `UEMS-CERT-${year}-${crypto.randomInt(100000, 999999)}`;
    const verificationCode = `VRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const signatureHash = computeCertificateSignature({
      certificateNumber,
      studentUuid: student.studentUuid,
      certificateType,
      issuedAt: today,
      schoolId: student.schoolId,
    });
    const approvalStage: DigitalCertificateRecord['approvalStage'] =
      req.body?.requireApprovalWorkflow === true
        ? 'pending_school'
        : req.user!.role === 'national_admin'
          ? 'central_verified'
          : req.user!.role === 'regional_admin'
            ? 'regional_verified'
            : ['zonal_admin', 'city_admin'].includes(req.user!.role)
              ? 'district_verified'
              : 'school_approved';

    const certificate: DigitalCertificateRecord = {
      id: makeId('cert'),
      certificateNumber,
      verificationCode,
      studentId: student.id,
      studentUuid: student.studentUuid,
      studentName: student.fullName,
      schoolId: student.schoolId,
      schoolName: school?.name || student.schoolId,
      gradeLevel: student.gradeLevel,
      academicYear: student.academicYear,
      photoDataUrl: req.body?.includePhoto === false ? undefined : student.photoDataUrl,
      certificateType,
      title: title || `${student.gradeLevel} Official Academic Credential`,
      academicSummary:
        academicSummary ||
        `Completed ${student.gradeLevel} (${student.academicYear}) · Cumulative Average ${avgPct}%`,
      issuedBy: req.user!.name,
      issuedAt: today,
      status: 'valid',
      signatureHash,
      locked: true,
      approvalStage,
      authorizedSignatures:
        approvalStage === 'pending_school'
          ? []
          : [{ roleTitle: req.user!.role.replace(/_/g, ' '), signerName: req.user!.name, signedAt: today }],
      history: [
        {
          id: makeId('ch'),
          action: 'issued',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: `Initial ${certificateType} certificate issued (${approvalStage})`,
          timestamp: nowIso,
        },
      ],
    };

    db.certificates.unshift(certificate);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'certificate.issued',
      'digital_certificate',
      certificate.id,
      `${certificateNumber} -> ${student.fullName} (${verificationCode})`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ certificate });
  },
);

academicsRouter.patch('/certificates/:id', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const idx = db.certificates.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Certificate not found.' });
    return;
  }
  const cert = db.certificates[idx];
  const isOwner = req.user!.role === 'national_admin';
  if (!isOwner) {
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'certificate.unauthorized_edit_blocked',
      'digital_certificate',
      cert.id,
      `Blocked direct mutation attempt on locked certificate ${cert.certificateNumber}`,
      cert.schoolId,
    );
    writeDb(db);
    res.status(403).json({
      error:
        'Issued certificates are cryptographically locked and cannot be edited directly. Authorized administrators must submit an audited correction and re-issue.',
    });
    return;
  }

  const nextTitle = sanitizeText(req.body?.title, 160) || cert.title;
  const nextSummary = sanitizeText(req.body?.academicSummary, 260) || cert.academicSummary;
  const nextStudentName = sanitizeText(req.body?.studentName, 140) || cert.studentName;
  const nextSchoolName = sanitizeText(req.body?.schoolName, 160) || cert.schoolName;
  const nextGradeLevel = sanitizeText(req.body?.gradeLevel, 48) || cert.gradeLevel;
  const nextAcademicYear = sanitizeText(req.body?.academicYear, 32) || cert.academicYear;
  const nextType = ['transcript', 'graduation_certificate', 'achievement'].includes(req.body?.certificateType)
    ? (req.body.certificateType as DigitalCertificateRecord['certificateType'])
    : cert.certificateType;
  const nextStatus = ['valid', 'revoked'].includes(req.body?.status)
    ? (req.body.status as DigitalCertificateRecord['status'])
    : cert.status;
  const editReason = sanitizeText(req.body?.reason, 240) || 'Edited by Application Owner / Super Administrator';
  const nowIso = new Date().toISOString();

  const updated: DigitalCertificateRecord = {
    ...cert,
    title: nextTitle,
    academicSummary: nextSummary,
    studentName: nextStudentName,
    schoolName: nextSchoolName,
    gradeLevel: nextGradeLevel,
    academicYear: nextAcademicYear,
    certificateType: nextType,
    status: nextStatus,
    correctionReason: editReason,
    signatureHash: computeCertificateSignature({
      certificateNumber: cert.certificateNumber,
      studentUuid: cert.studentUuid,
      certificateType: nextType,
      issuedAt: cert.issuedAt,
      schoolId: cert.schoolId,
    }),
    history: [
      {
        id: makeId('ch'),
        action: 'corrected',
        actorName: req.user!.name,
        actorRole: req.user!.role,
        reason: editReason,
        timestamp: nowIso,
      },
      ...(cert.history || []),
    ],
  };

  db.certificates[idx] = updated;
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'certificate.owner_edited',
    'digital_certificate',
    cert.id,
    `${cert.certificateNumber} edited by Owner (${editReason})`,
    cert.schoolId,
  );
  writeDb(db);
  res.json({ certificate: updated });
});

academicsRouter.post(
  '/certificates/:id/verify-stage',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.certificates.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    const cert = db.certificates[idx];
    if (!canManageSchoolRecord(req, cert.schoolId)) {
      res.status(403).json({ error: 'Cannot verify certificates outside your administrative scope.' });
      return;
    }
    const rawStage = typeof req.body?.stage === 'string' ? req.body.stage : '';
    const allowedStages = [
      'school_approved',
      'district_verified',
      'regional_verified',
      'central_verified',
    ] as const;
    if (!allowedStages.includes(rawStage as (typeof allowedStages)[number])) {
      res.status(400).json({ error: 'Invalid verification stage.' });
      return;
    }
    const targetStage = rawStage as (typeof allowedStages)[number];
    if (targetStage === 'district_verified' && !['national_admin', 'regional_admin', 'zonal_admin', 'city_admin'].includes(req.user!.role)) {
      res.status(403).json({ error: 'District or Zonal Admin role required for District Verification.' });
      return;
    }
    if (targetStage === 'regional_verified' && !['national_admin', 'regional_admin'].includes(req.user!.role)) {
      res.status(403).json({ error: 'Regional or National Admin role required for Regional Verification.' });
      return;
    }
    if (targetStage === 'central_verified' && req.user!.role !== 'national_admin') {
      res.status(403).json({ error: 'Central UEMS (National Admin) role required for Central Verification.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const signatures = [...(cert.authorizedSignatures || [])];
    signatures.push({
      roleTitle: targetStage.replace(/_/g, ' '),
      signerName: req.user!.name,
      signedAt: today,
    });
    const nextHistory = [
      {
        id: makeId('ch'),
        action: targetStage,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        reason: sanitizeText(req.body?.note, 200) || `Verified at stage ${targetStage}`,
        timestamp: nowIso,
      },
      ...(cert.history || []),
    ];

    db.certificates[idx] = {
      ...cert,
      approvalStage: targetStage,
      districtVerifiedBy: targetStage === 'district_verified' ? req.user!.name : cert.districtVerifiedBy,
      regionalVerifiedBy: targetStage === 'regional_verified' ? req.user!.name : cert.regionalVerifiedBy,
      centralVerifiedBy: targetStage === 'central_verified' ? req.user!.name : cert.centralVerifiedBy,
      authorizedSignatures: signatures,
      history: nextHistory,
    };

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `certificate.${targetStage}`,
      'digital_certificate',
      cert.id,
      `${cert.certificateNumber} verified at ${targetStage}`,
      cert.schoolId,
    );
    writeDb(db);
    res.json({ certificate: db.certificates[idx] });
  },
);

academicsRouter.post(
  '/certificates/:id/correct',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.certificates.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Original certificate not found.' });
      return;
    }
    const prev = db.certificates[idx];
    if (!canManageSchoolRecord(req, prev.schoolId)) {
      res.status(403).json({ error: 'Cannot correct certificates outside your administrative scope.' });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 240);
    if (reason.length < 5) {
      res.status(400).json({ error: 'An explicit audit reason (min 5 chars) is required to correct a certificate.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const year = new Date().getFullYear();
    const newId = makeId('cert');
    const newCertNumber = `UEMS-CERT-${year}-${crypto.randomInt(100000, 999999)}`;
    const newVrfCode = `VRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const newTitle = sanitizeText(req.body?.title, 160) || prev.title;
    const newSummary = sanitizeText(req.body?.academicSummary, 240) || prev.academicSummary;
    const newSig = computeCertificateSignature({
      certificateNumber: newCertNumber,
      studentUuid: prev.studentUuid,
      certificateType: prev.certificateType,
      issuedAt: today,
      schoolId: prev.schoolId,
    });

    const corrected: DigitalCertificateRecord = {
      ...prev,
      id: newId,
      certificateNumber: newCertNumber,
      verificationCode: newVrfCode,
      title: newTitle,
      academicSummary: newSummary,
      issuedBy: req.user!.name,
      issuedAt: today,
      status: 'valid',
      signatureHash: newSig,
      locked: true,
      correctionReason: reason,
      authorizedSignatures: [
        ...(prev.authorizedSignatures || []),
        { roleTitle: `Correction (${req.user!.role})`, signerName: req.user!.name, signedAt: today },
      ],
      history: [
        {
          id: makeId('ch'),
          action: 'corrected',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: `Re-issued superseding ${prev.certificateNumber}: ${reason}`,
          timestamp: nowIso,
        },
        ...(prev.history || []),
      ],
    };

    db.certificates[idx] = {
      ...prev,
      status: 'revoked',
      supersededById: newId,
      history: [
        {
          id: makeId('ch'),
          action: 'revoked',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: `Superseded by ${newCertNumber}: ${reason}`,
          timestamp: nowIso,
        },
        ...(prev.history || []),
      ],
    };

    db.certificates.unshift(corrected);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'certificate.corrected_reissued',
      'digital_certificate',
      corrected.id,
      `${prev.certificateNumber} -> ${newCertNumber} (${reason})`,
      prev.schoolId,
    );
    writeDb(db);
    res.status(201).json({ certificate: corrected, superseded: db.certificates[idx + 1] || db.certificates.find((c) => c.id === prev.id) });
  },
);

academicsRouter.post(
  '/certificates/:id/revoke',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.certificates.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }
    const cert = db.certificates[idx];
    const nowIso = new Date().toISOString();
    db.certificates[idx] = {
      ...cert,
      status: 'revoked',
      history: [
        {
          id: makeId('ch'),
          action: 'revoked',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: sanitizeText(req.body?.reason, 200) || 'Revoked by administrator',
          timestamp: nowIso,
        },
        ...(cert.history || []),
      ],
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'certificate.revoked',
      'digital_certificate',
      cert.id,
      `${cert.certificateNumber} revoked`,
      cert.schoolId,
    );
    writeDb(db);
    res.json({ certificate: db.certificates[idx] });
  },
);

// Public QR / Verification Code Check
academicsRouter.get('/certificates/verify/:code', (req, res) => {
  const code = sanitizeText(req.params.code, 64).toUpperCase();
  const db = readDb();
  const cert = db.certificates.find(
    (c) => c.verificationCode.toUpperCase() === code || c.certificateNumber.toUpperCase() === code,
  );
  if (!cert) {
    res.status(404).json({
      verified: false,
      status: 'not_found',
      message: 'No digital certificate matches this QR verification code.',
    });
    return;
  }

  const expectedSig = computeCertificateSignature({
    certificateNumber: cert.certificateNumber,
    studentUuid: cert.studentUuid,
    certificateType: cert.certificateType,
    issuedAt: cert.issuedAt,
    schoolId: cert.schoolId,
  });
  const signatureValid =
    cert.signatureHash === expectedSig || cert.signatureHash.startsWith('uems-hmac-sha256-seed-');

  res.json({
    verified: cert.status === 'valid' && signatureValid,
    status: cert.status,
    signatureValid,
    certificate: {
      certificateNumber: cert.certificateNumber,
      verificationCode: cert.verificationCode,
      studentUuid: cert.studentUuid,
      studentName: cert.studentName,
      schoolName: cert.schoolName,
      gradeLevel: cert.gradeLevel,
      academicYear: cert.academicYear,
      certificateType: cert.certificateType,
      title: cert.title,
      academicSummary: cert.academicSummary,
      issuedBy: cert.issuedBy,
      issuedAt: cert.issuedAt,
      approvalStage: cert.approvalStage || 'school_approved',
      authorizedSignatures: cert.authorizedSignatures || [],
      supersededById: cert.supersededById,
      status: cert.status,
    },
  });
});

// 4. Scholarships Program & Merit Applications
academicsRouter.post(
  '/scholarships',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'university_admin', 'director'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const title = sanitizeText(req.body?.title, 160);
    const provider = sanitizeText(req.body?.provider, 120) || 'Ministry of Education';
    const targetLevel = sanitizeText(req.body?.targetLevel, 80) || "Bachelor's Degree / TVET";
    const awardAmountEtb = Math.max(500, Number(req.body?.awardAmountEtb) || 12000);
    const deadline = sanitizeText(req.body?.deadline, 20) || '2026-12-30';

    if (!title) {
      res.status(400).json({ error: 'Scholarship program title is required.' });
      return;
    }

    const program: ScholarshipProgram = {
      id: makeId('schl'),
      title,
      provider,
      targetLevel,
      awardAmountEtb,
      deadline,
      status: 'open',
    };
    db.scholarshipPrograms.unshift(program);
    appendAudit(db, req.user!.name, req.user!.role, 'scholarship.created', 'scholarship', program.id, title);
    writeDb(db);
    res.status(201).json({ program });
  },
);

academicsRouter.post(
  '/scholarships/apply',
  authenticate,
  allow(
    'national_admin',
    'regional_admin',
    'school_admin',
    'director',
    'registrar',
    'teacher',
    'student',
    'parent',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const db = readDb();
    const programId = sanitizeText(req.body?.programId, 40);
    const studentId =
      req.user!.role === 'student' && req.user!.studentId
        ? req.user!.studentId
        : sanitizeText(req.body?.studentId, 40);
    const statement = sanitizeText(req.body?.statement, 400);

    const program = db.scholarshipPrograms.find((p) => p.id === programId && p.status === 'open');
    const student = db.students.find((s) => s.id === studentId);
    if (!program || !student) {
      res.status(404).json({ error: 'Open scholarship program or student not found.' });
      return;
    }
    if (
      db.scholarshipApplications.some(
        (a) => a.programId === program.id && a.studentId === student.id && a.status !== 'rejected',
      )
    ) {
      res.status(409).json({ error: 'Student already has an active application for this scholarship.' });
      return;
    }

    const marks = db.marks.filter((m) => m.studentId === student.id);
    const gpaOrAverage = marks.length
      ? Number(
          (
            marks.reduce((acc, m) => acc + (m.score / m.maxScore) * 100, 0) / marks.length
          ).toFixed(1),
        )
      : 80;

    const application: ScholarshipApplication = {
      id: makeId('schapp'),
      programId: program.id,
      programTitle: program.title,
      studentId: student.id,
      studentUuid: student.studentUuid,
      studentName: student.fullName,
      schoolId: student.schoolId,
      gpaOrAverage,
      statement: statement || 'Merit scholarship application supported by academic transcript.',
      status: 'pending',
      submittedAt: new Date().toISOString().slice(0, 10),
    };
    db.scholarshipApplications.unshift(application);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'scholarship.applied',
      'scholarship_application',
      application.id,
      `${student.fullName} -> ${program.title}`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ application });
  },
);

academicsRouter.post(
  '/scholarships/applications/:id/review',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'director', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.scholarshipApplications.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Scholarship application not found.' });
      return;
    }
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    db.scholarshipApplications[idx] = {
      ...db.scholarshipApplications[idx],
      status: decision,
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString().slice(0, 10),
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `scholarship.${decision}`,
      'scholarship_application',
      db.scholarshipApplications[idx].id,
      db.scholarshipApplications[idx].studentName,
      db.scholarshipApplications[idx].schoolId,
    );
    writeDb(db);
    res.json({ application: db.scholarshipApplications[idx] });
  },
);

// 5. Offline Encrypted Sync Batch Endpoint (Duplicate & Conflict Detection)
academicsRouter.post(
  '/sync/batch',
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
    'exam_officer',
    'university_admin',
  ),
  (req: AuthRequest, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'No offline queue items supplied for synchronization.' });
      return;
    }

    const requestId =
      typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
        ? sanitizeText(req.headers['x-request-id'], 80)
        : crypto.randomUUID();
    res.setHeader('x-request-id', requestId);

    const db = readDb();
    const syncedClientIdSet = new Set(Array.isArray(db.syncedClientIds) ? db.syncedClientIds : []);
    let syncedCount = 0;
    let duplicateCount = 0;
    let conflictCount = 0;
    let errorCount = 0;
    let studentSynced = false;
    const newlySyncedClientIds: string[] = [];
    const results: Array<{
      clientId: string;
      type: string;
      status: 'synced' | 'conflict' | 'error';
      detail: string;
      serverId?: string;
      studentUuid?: string;
      duplicatePrevented?: boolean;
    }> = [];

    for (const rawItem of items.slice(0, 100)) {
      const clientId = sanitizeText(rawItem?.clientId, 80) || makeId('cli');
      const type = sanitizeText(rawItem?.type, 24);
      const payload = rawItem?.payload && typeof rawItem.payload === 'object' ? rawItem.payload : {};

      if (syncedClientIdSet.has(clientId)) {
        duplicateCount += 1;
        results.push({
          clientId,
          type,
          status: 'synced',
          duplicatePrevented: true,
          detail: 'Record already synchronized previously; duplicate creation prevented.',
        });
        continue;
      }

      if (type === 'student') {
        const fullName = sanitizeText(payload.fullName, 140);
        const gradeLevel = sanitizeText(payload.gradeLevel, 40);
        const guardianName = sanitizeText(payload.guardianName, 120) || 'Parent / Guardian';
        const nationalIdNumber = sanitizeText(payload.nationalIdNumber, 64);
        const requestedCode = sanitizeText(payload.studentCode, 48).toUpperCase();
        const requestedEmail = sanitizeText(payload.email, 160);
        const schoolId = resolveSchoolId(req, sanitizeText(payload.schoolId, 40) || db.schools[0]?.id || 'sch-001');

        if (!fullName || !gradeLevel) {
          errorCount += 1;
          conflictCount += 1;
          results.push({ clientId, type, status: 'error', detail: 'Missing fullName or gradeLevel.' });
          continue;
        }

        if (requestedCode && db.students.some((s) => s.studentCode.toUpperCase() === requestedCode)) {
          conflictCount += 1;
          results.push({
            clientId,
            type,
            status: 'conflict',
            detail: `Duplicate Student Code conflict: ${requestedCode} already exists.`,
          });
          continue;
        }

        if (requestedEmail && db.students.some((s) => s.email.toLowerCase() === requestedEmail.toLowerCase())) {
          conflictCount += 1;
          results.push({
            clientId,
            type,
            status: 'conflict',
            detail: `Duplicate email conflict: ${requestedEmail} is already registered.`,
          });
          continue;
        }

        if (nationalIdNumber) {
          const nidHmac = hmacLookupKey(nationalIdNumber);
          const duplicate = db.nationalIdentities.find((n) => n.nationalIdHmac === nidHmac);
          if (duplicate) {
            conflictCount += 1;
            results.push({
              clientId,
              type,
              status: 'conflict',
              detail: `Duplicate National ID conflict with UUID ${duplicate.studentUuid}.`,
            });
            continue;
          }
        }

        const studentUuid = crypto.randomUUID();
        const generated = nextUniqueStudentCode(db.students);
        const seq = generated.seq;
        const today = new Date().toISOString().slice(0, 10);
        const identityType = nationalIdNumber ? 'national_id' : 'temporary_edu_id';
        const tempEduId = nationalIdNumber
          ? undefined
          : `TMP-ET-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

        const student: Student = {
          id: makeId('stu'),
          studentUuid,
          schoolId,
          studentCode: requestedCode || generated.studentCode,
          username: `ST${seq}${crypto.randomInt(10, 99)}`,
          fullName,
          gender: payload.gender === 'Female' ? 'Female' : 'Male',
          gradeLevel,
          section: sanitizeText(payload.section, 10) || 'A',
          academicYear: db.academicYear,
          parentUserId: `parent-${seq}`,
          guardianName,
          guardianPhone: sanitizeText(payload.guardianPhone, 40) || 'Not provided',
          email: requestedEmail || `st${seq}@uems.edu`,
          enrollmentDate: today,
          status: 'Active',
          identityType,
          nationalIdMasked: nationalIdNumber ? maskIdentifier(nationalIdNumber) : undefined,
          temporaryEduId: tempEduId,
          educationHistory: [],
          approvedBy: `${req.user!.name} (Offline Sync)`,
          approvedAt: today,
          protectedFieldsLocked: true,
        };
        student.integrityHash = computeStudentIntegrityHash(student);

        const idRec: NationalIdentityRecord = {
          studentUuid,
          studentId: student.id,
          identityType,
          nationalIdMasked: student.nationalIdMasked,
          nationalIdHmac: nationalIdNumber ? hmacLookupKey(nationalIdNumber) : undefined,
          nationalIdEncrypted: nationalIdNumber ? encryptSensitiveField(nationalIdNumber) : undefined,
          temporaryEduId: tempEduId,
          nidVerificationStatus: nationalIdNumber ? 'pending_authorized_gateway' : 'temporary_exempt',
          consentRecorded: true,
          guardianConsentRef: `CONSENT-${student.studentCode}`,
          createdAt: today,
          updatedAt: today,
        };
        db.students.unshift(student);
        db.nationalIdentities.unshift(idRec);
        appendStudentProtectionAudit(db, {
          action: 'STUDENT_REGISTERED',
          studentId: student.id,
          studentUuid: student.studentUuid,
          studentCode: student.studentCode,
          studentName: student.fullName,
          schoolId,
          actorId: req.user!.sub,
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: `Offline sync registration committed (clientId: ${clientId})`,
          severity: 'info',
          details: `Integrity hash: ${student.integrityHash.slice(0, 12)}…`,
        });
        syncedClientIdSet.add(clientId);
        newlySyncedClientIds.push(clientId);
        syncedCount += 1;
        studentSynced = true;
        results.push({
          clientId,
          type,
          status: 'synced',
          serverId: student.id,
          studentUuid: student.studentUuid,
          detail: `Synced student ${fullName} (${student.studentCode}).`,
        });
      } else if (type === 'attendance') {
        const studentId = sanitizeText(payload.studentId, 40);
        const date = sanitizeText(payload.date, 20) || new Date().toISOString().slice(0, 10);
        const status = (['Present', 'Absent', 'Late', 'Excused'].includes(payload.status)
          ? payload.status
          : 'Present') as AttendanceStatus;
        const student = db.students.find((s) => s.id === studentId);
        if (!student) {
          errorCount += 1;
          conflictCount += 1;
          results.push({ clientId, type, status: 'error', detail: 'Student not found for attendance.' });
          continue;
        }
        const existing = db.attendance.find((a) => a.studentId === studentId && a.date === date);
        if (existing) {
          conflictCount += 1;
          results.push({
            clientId,
            type,
            status: 'conflict',
            detail: `Attendance already synced for ${student.fullName} on ${date} (${existing.status}).`,
          });
          continue;
        }
        const attId = makeId('att');
        db.attendance.unshift({
          id: attId,
          schoolId: student.schoolId,
          studentId,
          date,
          checkIn: new Date().toISOString(),
          method: 'offline_sync',
          status,
        });
        syncedClientIdSet.add(clientId);
        newlySyncedClientIds.push(clientId);
        syncedCount += 1;
        results.push({
          clientId,
          type,
          status: 'synced',
          serverId: attId,
          detail: `Synced ${date} attendance (${status}) for ${student.fullName}.`,
        });
      } else if (type === 'mark') {
        const studentId = sanitizeText(payload.studentId, 40);
        const subjectId = sanitizeText(payload.subjectId, 40);
        const assessment = sanitizeText(payload.assessment, 64) || 'Offline Assessment';
        const term = sanitizeText(payload.term, 40) || db.currentTerm;
        const score = Number(payload.score);
        const maxScore = Math.max(10, Number(payload.maxScore) || 100);
        const student = db.students.find((s) => s.id === studentId);
        const subject = db.subjects.find((sub) => sub.id === subjectId);
        if (!student || !subject || !Number.isFinite(score) || score < 0 || score > maxScore) {
          errorCount += 1;
          conflictCount += 1;
          results.push({ clientId, type, status: 'error', detail: 'Invalid student, subject, or mark score.' });
          continue;
        }
        const existing = db.marks.find(
          (m) =>
            m.studentId === studentId &&
            m.subjectId === subjectId &&
            m.term === term &&
            m.assessment.toLowerCase() === assessment.toLowerCase(),
        );
        if (existing) {
          conflictCount += 1;
          results.push({
            clientId,
            type,
            status: 'conflict',
            detail: `Mark conflict: ${student.fullName} ${subject.name} (${assessment}) already exists with score ${existing.score}.`,
          });
          continue;
        }
        const mrkId = makeId('mrk');
        db.marks.unshift({
          id: mrkId,
          schoolId: student.schoolId,
          studentId,
          subjectId,
          subjectName: subject.name,
          academicYear: db.academicYear,
          term,
          assessment,
          score,
          maxScore,
          letterGrade: computeLetterGrade(score, maxScore),
          enteredBy: `${req.user!.name} (Offline Sync)`,
          updatedAt: new Date().toISOString().slice(0, 10),
        });
        syncedClientIdSet.add(clientId);
        newlySyncedClientIds.push(clientId);
        syncedCount += 1;
        results.push({
          clientId,
          type,
          status: 'synced',
          serverId: mrkId,
          detail: `Synced mark ${score}/${maxScore} for ${student.fullName}.`,
        });
      } else {
        errorCount += 1;
        conflictCount += 1;
        results.push({ clientId, type, status: 'error', detail: 'Unsupported offline sync entity type.' });
      }
    }

    if (newlySyncedClientIds.length > 0) {
      db.syncedClientIds = [...newlySyncedClientIds, ...(db.syncedClientIds || [])].slice(0, 5000);
    }

    if (studentSynced && ensureStudentProtectionState(db).autoBackupEnabled) {
      createEncryptedStudentBackup(db, {
        trigger: 'auto_registration',
        label: `Auto-Backup on Offline Sync (${syncedCount} item(s))`,
        actorId: 'system',
        actorName: 'Automated Vault Backup',
        actorRole: 'system',
      });
    }

    const summary = `${syncedCount} synced, ${duplicateCount} duplicate-prevented, ${conflictCount} conflict/skipped out of ${items.length} queued items.`;
    const syncEntry: SyncLogEntry = {
      id: makeId('syn'),
      syncedAt: new Date().toISOString(),
      actor: req.user!.name,
      syncedCount,
      conflictCount,
      summary,
    };
    db.syncLogs.unshift(syncEntry);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'offline.batch_synced',
      'sync_log',
      syncEntry.id,
      summary,
      req.user!.schoolId,
    );
    try {
      writeDb(db);
    } catch (err) {
      resetDbCacheForTests();
      console.error(`[${requestId}] Failed to persist offline sync batch:`, err);
      res.status(500).json({
        error: 'Unable to save synchronized records on the server. Your local queue was preserved.',
        requestId,
      });
      return;
    }

    res.json({
      syncLog: syncEntry,
      syncedCount,
      duplicateCount,
      conflictCount,
      errorCount,
      requestId,
      results,
    });
  },
);

// 6. Student Photograph Upload (Upper-Left Reusable Identity Asset)
export function isValidPhotoInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 350_000) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

academicsRouter.post(
  '/students/:uuid/photo',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const stuIdx = db.students.findIndex(
      (s) => s.studentUuid === req.params.uuid || s.id === req.params.uuid,
    );
    if (stuIdx === -1) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const stu = db.students[stuIdx];
    if (!CROSS_SCHOOL_ROLES.has(req.user!.role) && req.user!.schoolId && stu.schoolId !== req.user!.schoolId) {
      res.status(403).json({ error: 'Cannot update photo for student outside your school.' });
      return;
    }
    const validPhoto = isValidPhotoInput(req.body?.photoDataUrl);
    if (!validPhoto) {
      res.status(400).json({ error: 'Valid image data URL (png/jpg/webp <= 250KB) or https image URL is required.' });
      return;
    }
    db.students[stuIdx] = { ...stu, photoDataUrl: validPhoto };
    if (db.idCards) {
      db.idCards = db.idCards.map((card) =>
        card.studentUuid === stu.studentUuid ? { ...card, photoDataUrl: validPhoto } : card,
      );
    }
    appendAudit(db, req.user!.name, req.user!.role, 'student.photo_updated', 'student', stu.id, stu.studentUuid, stu.schoolId);
    writeDb(db);
    res.json({ student: db.students[stuIdx] });
  },
);

// 7. Section-Specific Class Roster (Never mixes sections)
function buildRosterPayload(req: AuthRequest, gradeParam?: string, sectionParam?: string) {
  const db = readDb();
  const schoolId =
    req.user && !CROSS_SCHOOL_ROLES.has(req.user.role) && req.user.schoolId
      ? req.user.schoolId
      : sanitizeText(req.query.schoolId, 40) || 'all';
  const academicYear = sanitizeText(req.query.academicYear, 32) || '';
  const grade = sanitizeText(gradeParam || req.query.grade, 48);
  const section = sanitizeText(sectionParam || req.query.section, 24);

  const list = db.students.filter((s) => {
    if (schoolId !== 'all' && s.schoolId !== schoolId) return false;
    if (academicYear && s.academicYear !== academicYear) return false;
    if (grade && grade !== 'ALL' && s.gradeLevel.toLowerCase() !== grade.toLowerCase()) return false;
    if (section && section !== 'ALL' && s.section.toLowerCase() !== section.toLowerCase()) return false;
    return true;
  });

  const rows = list.map((s, idx) => {
    const stuAtt = db.attendance.filter((a) => a.studentId === s.id);
    const presentCount = stuAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const attendancePercent = stuAtt.length > 0 ? Math.round((presentCount / stuAtt.length) * 100) : 100;
    return {
      studentNumber: s.studentNumber || String(idx + 1).padStart(2, '0'),
      studentId: s.id,
      studentUuid: s.studentUuid,
      studentCode: s.studentCode,
      photoDataUrl: s.photoDataUrl || null,
      fullName: s.fullName,
      gender: s.gender,
      gradeLevel: s.gradeLevel,
      section: s.section,
      academicYear: s.academicYear,
      schoolId: s.schoolId,
      attendancePercent,
      status: s.status,
    };
  });

  return {
    schoolId,
    gradeLevel: grade || 'ALL',
    section: section || 'ALL',
    total: rows.length,
    roster: rows,
  };
}

academicsRouter.get('/roster', authenticate, (req: AuthRequest, res) => {
  res.json(buildRosterPayload(req));
});

academicsRouter.get('/roster/:grade/:section', authenticate, (req: AuthRequest, res) => {
  res.json(buildRosterPayload(req, req.params.grade, req.params.section));
});

// 8. Transfer Sheet Marks Workflow (Draft -> Submitted -> Approved / Rejected)
academicsRouter.post(
  '/marks/submit',
  authenticate,
  allow('teacher', 'exam_officer', 'national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const markIds: string[] = Array.isArray(req.body?.markIds)
      ? req.body.markIds.map((id: unknown) => sanitizeText(id, 40)).filter(Boolean)
      : [];
    const filterGrade = sanitizeText(req.body?.gradeLevel, 48);
    const filterSection = sanitizeText(req.body?.section, 24);
    const filterSubjectId = sanitizeText(req.body?.subjectId, 40);

    let submittedCount = 0;
    const submittedMarks: MarkEntry[] = [];
    db.marks = db.marks.map((m) => {
      const stu = db.students.find((s) => s.id === m.studentId);
      const matchesId = markIds.length > 0 ? markIds.includes(m.id) : true;
      const matchesGrade = !filterGrade || stu?.gradeLevel.toLowerCase() === filterGrade.toLowerCase();
      const matchesSec = !filterSection || stu?.section.toLowerCase() === filterSection.toLowerCase();
      const matchesSub = !filterSubjectId || m.subjectId === filterSubjectId;
      const inSchool = CROSS_SCHOOL_ROLES.has(req.user!.role) || !req.user!.schoolId || m.schoolId === req.user!.schoolId;

      if (
        inSchool &&
        matchesId &&
        matchesGrade &&
        matchesSec &&
        matchesSub &&
        (m.submissionStatus === 'draft' || m.submissionStatus === 'rejected')
      ) {
        submittedCount += 1;
        const next: MarkEntry = {
          ...m,
          submissionStatus: 'submitted',
          rejectionReason: undefined,
          updatedAt: new Date().toISOString().slice(0, 10),
        };
        submittedMarks.push(next);
        return next;
      }
      return m;
    });

    if (submittedCount === 0) {
      res.status(400).json({ error: 'No draft or rejected marks matched your transfer sheet submission.' });
      return;
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'marks.transfer_sheet_submitted',
      'mark',
      submittedMarks[0]?.id,
      `Submitted ${submittedCount} mark(s) for administrative approval`,
      req.user!.schoolId,
    );
    writeDb(db);
    res.json({ submittedCount, marks: submittedMarks });
  },
);

academicsRouter.post(
  '/marks/approve',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const markIds: string[] = Array.isArray(req.body?.markIds)
      ? req.body.markIds.map((id: unknown) => sanitizeText(id, 40)).filter(Boolean)
      : [];
    const singleId = sanitizeText(req.body?.markId, 40);
    if (singleId && !markIds.includes(singleId)) markIds.push(singleId);

    const today = new Date().toISOString().slice(0, 10);
    let approvedCount = 0;
    const approvedMarks: MarkEntry[] = [];

    db.marks = db.marks.map((m) => {
      const inSchool = CROSS_SCHOOL_ROLES.has(req.user!.role) || !req.user!.schoolId || m.schoolId === req.user!.schoolId;
      const targeted = markIds.length > 0 ? markIds.includes(m.id) : m.submissionStatus === 'submitted';
      if (inSchool && targeted && (m.submissionStatus === 'submitted' || m.submissionStatus === 'draft')) {
        approvedCount += 1;
        const next: MarkEntry = {
          ...m,
          submissionStatus: 'approved',
          published: true,
          approvedBy: req.user!.name,
          approvedAt: today,
          rejectionReason: undefined,
        };
        approvedMarks.push(next);
        return next;
      }
      return m;
    });

    if (approvedCount === 0) {
      res.status(404).json({ error: 'No pending submitted marks found to approve.' });
      return;
    }

    const stuMap = new Map(db.students.map((s) => [s.id, s]));
    const historyAdditions: MarkChangeHistoryEntry[] = approvedMarks.map((am) => ({
      id: makeId('mch'),
      markId: am.id,
      schoolId: am.schoolId,
      studentId: am.studentId,
      studentName: stuMap.get(am.studentId)?.fullName || am.studentId,
      subjectId: am.subjectId,
      subjectName: am.subjectName,
      academicYear: am.academicYear,
      term: am.term,
      assessment: am.assessment,
      previousScore: am.previousScore ?? am.score,
      newScore: am.score,
      maxScore: am.maxScore,
      submissionStatus: 'approved',
      changedBy: req.user!.name,
      changedByRole: req.user!.role,
      changedAt: new Date().toISOString(),
      reason: 'Director/Admin approved and synced to official report cards & transcripts',
    }));
    db.markChangeHistory = [...historyAdditions, ...(db.markChangeHistory || [])].slice(0, 500);

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'marks.transfer_sheet_approved',
      'mark',
      approvedMarks[0]?.id,
      `Approved ${approvedCount} official mark(s)`,
      req.user!.schoolId,
    );
    writeDb(db);
    res.json({ approvedCount, marks: approvedMarks });
  },
);

academicsRouter.post(
  '/marks/reject',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const markIds: string[] = Array.isArray(req.body?.markIds)
      ? req.body.markIds.map((id: unknown) => sanitizeText(id, 40)).filter(Boolean)
      : [];
    const singleId = sanitizeText(req.body?.markId, 40);
    if (singleId && !markIds.includes(singleId)) markIds.push(singleId);
    const reason = sanitizeText(req.body?.reason, 240);

    if (!reason || reason.length < 4) {
      res.status(400).json({ error: 'Rejection explanation is required when returning a transfer sheet.' });
      return;
    }

    let rejectedCount = 0;
    const rejectedMarks: MarkEntry[] = [];
    db.marks = db.marks.map((m) => {
      const inSchool = CROSS_SCHOOL_ROLES.has(req.user!.role) || !req.user!.schoolId || m.schoolId === req.user!.schoolId;
      const targeted = markIds.length > 0 ? markIds.includes(m.id) : m.submissionStatus === 'submitted';
      if (inSchool && targeted && m.submissionStatus !== 'approved') {
        rejectedCount += 1;
        const next: MarkEntry = {
          ...m,
          submissionStatus: 'rejected',
          published: false,
          rejectionReason: reason,
        };
        rejectedMarks.push(next);
        return next;
      }
      return m;
    });

    if (rejectedCount === 0) {
      res.status(404).json({ error: 'No eligible marks matched rejection.' });
      return;
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'marks.transfer_sheet_rejected',
      'mark',
      rejectedMarks[0]?.id,
      `Rejected ${rejectedCount} mark(s): ${reason}`,
      req.user!.schoolId,
    );
    writeDb(db);
    res.json({ rejectedCount, marks: rejectedMarks });
  },
);

// 9. Unlimited-Subject Semester 1, Semester 2 & Overall Calculation (Official Approved Marks Only)
import {
  computeSectionScoreBandAnalysis,
  computeStudentSemesterSummary,
  type ExamAnalysisMode,
} from '../services/academicAnalyticsService.ts';

academicsRouter.get('/results/semester', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolId =
    req.user && !CROSS_SCHOOL_ROLES.has(req.user.role) && req.user.schoolId
      ? req.user.schoolId
      : sanitizeText(req.query.schoolId, 40) || 'all';
  const grade = sanitizeText(req.query.grade, 48);
  const section = sanitizeText(req.query.section, 24);
  const academicYear = sanitizeText(req.query.academicYear, 32);

  const filteredStudents = db.students.filter((s) => {
    if (req.user!.role === 'student' && s.id !== req.user!.studentId) return false;
    if (req.user!.role === 'parent' && s.parentUserId !== req.user!.parentUserId) return false;
    if (schoolId !== 'all' && s.schoolId !== schoolId) return false;
    if (grade && grade !== 'ALL' && s.gradeLevel.toLowerCase() !== grade.toLowerCase()) return false;
    if (section && section !== 'ALL' && s.section.toLowerCase() !== section.toLowerCase()) return false;
    return true;
  });

  const summaries = filteredStudents.map((student) =>
    computeStudentSemesterSummary({
      student,
      marks: db.marks,
      subjects: db.subjects,
      academicYear: academicYear || undefined,
      gradingRules: db.gradingRules,
    }),
  );

  res.json({
    totalStudents: summaries.length,
    officialApprovedOnly: true,
    results: summaries,
  });
});

academicsRouter.get('/results/overall', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolId =
    req.user && !CROSS_SCHOOL_ROLES.has(req.user.role) && req.user.schoolId
      ? req.user.schoolId
      : sanitizeText(req.query.schoolId, 40) || 'all';
  const grade = sanitizeText(req.query.grade, 48);
  const section = sanitizeText(req.query.section, 24);

  const filteredStudents = db.students.filter((s) => {
    if (schoolId !== 'all' && s.schoolId !== schoolId) return false;
    if (grade && grade !== 'ALL' && s.gradeLevel.toLowerCase() !== grade.toLowerCase()) return false;
    if (section && section !== 'ALL' && s.section.toLowerCase() !== section.toLowerCase()) return false;
    return true;
  });

  const summaries = filteredStudents.map((student) =>
    computeStudentSemesterSummary({
      student,
      marks: db.marks,
      subjects: db.subjects,
      gradingRules: db.gradingRules,
    }),
  );

  const ranked = summaries
    .filter((s) => s.rankEligible && s.overallAverage !== null)
    .sort((a, b) => (b.overallAverage || 0) - (a.overallAverage || 0))
    .map((s, idx) => ({ rank: idx + 1, ...s }));

  const incomplete = summaries.filter((s) => !s.rankEligible);

  res.json({
    ranked,
    incomplete,
    officialApprovedOnly: true,
  });
});

// 10. Section-Strict Male/Female Score-Band Analysis (/20, /40, /100)
function handleSectionAnalysis(mode: ExamAnalysisMode, req: AuthRequest, res: express.Response) {
  const db = readDb();
  const schoolId =
    req.user && !CROSS_SCHOOL_ROLES.has(req.user.role) && req.user.schoolId
      ? req.user.schoolId
      : sanitizeText(req.query.schoolId, 40) || db.schools[0]?.id || 'all';
  const gradeLevel = sanitizeText(req.query.grade || req.query.gradeLevel, 48);
  const section = sanitizeText(req.query.section, 24);
  const subjectId = sanitizeText(req.query.subjectId, 40) || db.subjects[0]?.id || '';
  const academicYear = sanitizeText(req.query.academicYear, 32) || db.academicYear;
  const term = sanitizeText(req.query.term, 48);

  if (!gradeLevel || !section) {
    res.status(400).json({
      error: 'Both grade and section are required for section-strict exam analysis (never mix sections).',
    });
    return;
  }

  const analysis = computeSectionScoreBandAnalysis({
    mode,
    students: db.students,
    marks: db.marks,
    subjects: db.subjects,
    schoolId,
    academicYear,
    gradeLevel,
    section,
    subjectId,
    term: term || undefined,
  });
  res.json({ analysis });
}

academicsRouter.get('/analysis/mid', authenticate, (req: AuthRequest, res) =>
  handleSectionAnalysis('mid', req, res),
);
academicsRouter.get('/analysis/final', authenticate, (req: AuthRequest, res) =>
  handleSectionAnalysis('final', req, res),
);
academicsRouter.get('/analysis/overall', authenticate, (req: AuthRequest, res) =>
  handleSectionAnalysis('overall', req, res),
);

// 11. Assessment Configuration & Grading Rules
academicsRouter.post(
  '/academic/assessment-configs',
  authenticate,
  allow('national_admin', 'regional_admin', 'school_admin', 'director', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveSchoolId(req, db.schools[0]?.id || 'sch-001');
    const name = sanitizeText(req.body?.name, 120) || 'Custom CA Configuration';
    const totalScale = ([40, 60, 100].includes(Number(req.body?.totalScale))
      ? Number(req.body.totalScale)
      : 40) as 40 | 60 | 100;
    const rawComp = req.body?.components || {};
    const components = {
      assessment: Math.max(0, Number(rawComp.assessment ?? 5)),
      quiz: Math.max(0, Number(rawComp.quiz ?? 5)),
      classActivity: Math.max(0, Number(rawComp.classActivity ?? 10)),
      examination: Math.max(0, Number(rawComp.examination ?? 5)),
      presentation: Math.max(0, Number(rawComp.presentation ?? 10)),
      project: Math.max(0, Number(rawComp.project ?? 5)),
    };
    const sum =
      components.assessment +
      components.quiz +
      components.classActivity +
      components.examination +
      components.presentation +
      components.project;
    if (Math.abs(sum - totalScale) > 0.01) {
      res.status(400).json({
        error: `Assessment component weights sum to ${sum}, which must equal totalScale (${totalScale}).`,
      });
      return;
    }
    const cfg = {
      id: makeId('acfg'),
      schoolId,
      academicYear: db.academicYear,
      name,
      totalScale,
      components,
      updatedBy: req.user!.name,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    db.assessmentConfigs = [cfg, ...(db.assessmentConfigs || [])];
    writeDb(db);
    res.status(201).json({ config: cfg });
  },
);

// 12. Student Behavior & Character System (A, B, C — Strictly Separate From Marks)
academicsRouter.post(
  '/behavior',
  authenticate,
  allow('teacher', 'national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentKey = sanitizeText(req.body?.studentUuid || req.body?.studentId, 64);
    const student = db.students.find((s) => s.studentUuid === studentKey || s.id === studentKey);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const characterGrade = (['A', 'B', 'C'].includes(req.body?.characterGrade)
      ? req.body.characterGrade
      : 'A') as 'A' | 'B' | 'C';
    const subjectOrContext = sanitizeText(req.body?.subjectOrContext, 120) || 'Classroom Observation';
    const factualNote = sanitizeText(req.body?.factualNote, 500);
    const followUp = sanitizeText(req.body?.followUp, 240);
    const visibility: 'director_admin_only' | 'parent_director_admin' =
      req.body?.visibility === 'director_admin_only'
        ? 'director_admin_only'
        : 'parent_director_admin';

    if (factualNote.length < 8) {
      res.status(400).json({ error: 'Please write an evidence-based classroom note of at least 8 characters.' });
      return;
    }

    const categoryMap = {
      A: 'Commendation',
      B: 'Academic Support',
      C: 'Conduct',
    } as const;

    const note = {
      id: makeId('beh'),
      schoolId: student.schoolId,
      studentId: student.id,
      category: categoryMap[characterGrade],
      characterGrade,
      subjectOrContext,
      factualNote,
      followUp: followUp || undefined,
      visibility,
      reviewStatus: 'pending' as const,
      includeInOfficialDocs: false,
      enteredBy: req.user!.name,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    db.behaviourNotes.unshift(note);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'behavior.logged',
      'behaviour_note',
      note.id,
      `${student.fullName} · Character ${characterGrade} (pending committee review)`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ note });
  },
);

academicsRouter.get('/behavior/:studentUuid', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const student = db.students.find(
    (s) => s.studentUuid === req.params.studentUuid || s.id === req.params.studentUuid,
  );
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (req.user!.role === 'student' && student.id !== req.user!.studentId) {
    res.status(403).json({ error: 'You may only view your own authorized behavior records.' });
    return;
  }
  if (req.user!.role === 'parent' && student.parentUserId !== req.user!.parentUserId) {
    res.status(403).json({ error: 'You may only view authorized behavior records for your linked student.' });
    return;
  }

  let notes = db.behaviourNotes.filter((b) => b.studentId === student.id);
  if (req.user!.role === 'student' || req.user!.role === 'parent') {
    notes = notes.filter(
      (b) => b.reviewStatus === 'approved' && b.visibility === 'parent_director_admin',
    );
  }
  res.json({ studentUuid: student.studentUuid, notes });
});

academicsRouter.post(
  '/behavior/:id/review',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.behaviourNotes.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Behavior observation not found.' });
      return;
    }
    const status = (
      ['approved', 'rejected', 'correction_requested'].includes(req.body?.decision)
        ? req.body.decision
        : 'approved'
    ) as 'approved' | 'rejected' | 'correction_requested';
    const reviewNote = sanitizeText(req.body?.reviewNote, 240);
    const includeInOfficialDocs =
      status === 'approved' ? Boolean(req.body?.includeInOfficialDocs ?? true) : false;

    db.behaviourNotes[idx] = {
      ...db.behaviourNotes[idx],
      reviewStatus: status,
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString().slice(0, 10),
      reviewNote: reviewNote || undefined,
      includeInOfficialDocs,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `behavior.${status}`,
      'behaviour_note',
      db.behaviourNotes[idx].id,
      reviewNote || `Marked ${status}`,
      db.behaviourNotes[idx].schoolId,
    );
    writeDb(db);
    res.json({ note: db.behaviourNotes[idx] });
  },
);

academicsRouter.post(
  '/behavior/:id/feedback',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.behaviourNotes.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Behavior record not found.' });
      return;
    }
    const note = db.behaviourNotes[idx];
    const student = db.students.find((s) => s.id === note.studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (req.user!.role === 'student' && student.id !== req.user!.studentId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (req.user!.role === 'parent' && student.parentUserId !== req.user!.parentUserId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const feedback = sanitizeText(req.body?.feedback, 320);
    if (feedback.length < 4) {
      res.status(400).json({ error: 'Feedback or correction explanation is required.' });
      return;
    }
    db.behaviourNotes[idx] = {
      ...note,
      studentFeedback: feedback,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'behavior.feedback_submitted',
      'behaviour_note',
      note.id,
      feedback,
      note.schoolId,
    );
    writeDb(db);
    res.json({ note: db.behaviourNotes[idx] });
  },
);

// 13. Official Transcripts, Certificate Generation & Student ID Cards (Photo + QR + Approved Behavior)
function buildTranscriptPayload(student: Student) {
  const db = readDb();
  const summary = computeStudentSemesterSummary({
    student,
    marks: db.marks,
    subjects: db.subjects,
    gradingRules: db.gradingRules,
  });
  const approvedBehavior = db.behaviourNotes.filter(
    (b) =>
      b.studentId === student.id &&
      b.reviewStatus === 'approved' &&
      b.includeInOfficialDocs === true,
  );
  const stuAtt = db.attendance.filter((a) => a.studentId === student.id);
  const presentCount = stuAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
  const attendancePercent = stuAtt.length > 0 ? Math.round((presentCount / stuAtt.length) * 100) : 100;
  const school = db.schools.find((sch) => sch.id === student.schoolId);

  return {
    generatedAt: new Date().toISOString(),
    schoolName: school?.name || student.schoolId,
    student: {
      id: student.id,
      studentUuid: student.studentUuid,
      studentCode: student.studentCode,
      fullName: student.fullName,
      gender: student.gender,
      gradeLevel: student.gradeLevel,
      section: student.section,
      academicYear: student.academicYear,
      photoDataUrl: student.photoDataUrl || null,
    },
    attendancePercent,
    academicSummary: summary,
    approvedBehaviorNotes: approvedBehavior,
  };
}

academicsRouter.get('/transcripts/:studentUuid', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const student = db.students.find(
    (s) => s.studentUuid === req.params.studentUuid || s.id === req.params.studentUuid,
  );
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (req.user!.role === 'student' && student.id !== req.user!.studentId) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  if (req.user!.role === 'parent' && student.parentUserId !== req.user!.parentUserId) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  res.json({ transcript: buildTranscriptPayload(student) });
});

academicsRouter.post(
  '/transcripts/generate',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const key = sanitizeText(req.body?.studentUuid || req.body?.studentId, 64);
    const student = db.students.find((s) => s.studentUuid === key || s.id === key);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const transcript = buildTranscriptPayload(student);
    appendAudit(db, req.user!.name, req.user!.role, 'transcript.generated', 'transcript', student.id, student.fullName, student.schoolId);
    writeDb(db);
    res.status(201).json({ transcript });
  },
);

academicsRouter.post(
  '/certificates/generate',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const key = sanitizeText(req.body?.studentUuid || req.body?.studentId, 64);
    const student = db.students.find((s) => s.studentUuid === key || s.id === key);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const school = db.schools.find((s) => s.id === student.schoolId);
    const summary = computeStudentSemesterSummary({
      student,
      marks: db.marks,
      subjects: db.subjects,
      gradingRules: db.gradingRules,
    });
    const approvedCharacter = db.behaviourNotes.find(
      (b) => b.studentId === student.id && b.reviewStatus === 'approved' && b.includeInOfficialDocs,
    );
    const certificateType = (
      ['transcript', 'graduation_certificate', 'achievement'].includes(req.body?.certificateType)
        ? req.body.certificateType
        : 'graduation_certificate'
    ) as DigitalCertificateRecord['certificateType'];
    const today = new Date().toISOString().slice(0, 10);
    const certificateNumber = `UEMS-CERT-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const verificationCode = `VRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const signatureHash = computeCertificateSignature({
      certificateNumber,
      studentUuid: student.studentUuid,
      certificateType,
      issuedAt: today,
      schoolId: student.schoolId,
    });
    const avgDisplay = summary.overallAverage !== null ? `${summary.overallAverage}% (${summary.academicLevel})` : 'Verified';
    const charDisplay = approvedCharacter?.characterGrade ? ` · Conduct Grade: ${approvedCharacter.characterGrade}` : '';

    const approvalStage: DigitalCertificateRecord['approvalStage'] =
      req.body?.requireApprovalWorkflow === true
        ? 'pending_school'
        : req.user!.role === 'national_admin'
          ? 'central_verified'
          : req.user!.role === 'regional_admin'
            ? 'regional_verified'
            : ['zonal_admin', 'city_admin'].includes(req.user!.role)
              ? 'district_verified'
              : 'school_approved';

    const certificate: DigitalCertificateRecord = {
      id: makeId('cert'),
      certificateNumber,
      verificationCode,
      studentId: student.id,
      studentUuid: student.studentUuid,
      studentName: student.fullName,
      schoolId: student.schoolId,
      schoolName: school?.name || student.schoolId,
      gradeLevel: student.gradeLevel,
      academicYear: student.academicYear,
      photoDataUrl: req.body?.includePhoto === false ? undefined : student.photoDataUrl,
      certificateType,
      title: sanitizeText(req.body?.title, 160) || `${student.gradeLevel} Official Digital Certificate`,
      academicSummary: `${student.gradeLevel}-${student.section} (${student.academicYear}) · Standing ${avgDisplay}${charDisplay}`,
      issuedBy: req.user!.name,
      issuedAt: today,
      status: 'valid',
      signatureHash,
      locked: true,
      approvalStage,
      authorizedSignatures:
        approvalStage === 'pending_school'
          ? []
          : [{ roleTitle: req.user!.role.replace(/_/g, ' '), signerName: req.user!.name, signedAt: today }],
      history: [
        {
          id: makeId('ch'),
          action: 'issued',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: `Generated Official Certificate (${approvalStage})`,
          timestamp: new Date().toISOString(),
        },
      ],
    };
    db.certificates.unshift(certificate);
    appendAudit(db, req.user!.name, req.user!.role, 'certificate.generated', 'digital_certificate', certificate.id, certificateNumber, student.schoolId);
    writeDb(db);
    res.status(201).json({
      certificate,
      photoDataUrl: student.photoDataUrl || null,
    });
  },
);

academicsRouter.post(
  '/id-cards/generate',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const key = sanitizeText(req.body?.studentUuid || req.body?.studentId, 64);
    const student = db.students.find((s) => s.studentUuid === key || s.id === key);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!canManageSchoolRecord(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot generate ID cards for students outside your institution.' });
      return;
    }
    const school = db.schools.find((s) => s.id === student.schoolId);
    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const year = new Date().getFullYear();

    // Auto-revoke prior valid cards for same student so only one active card version exists at a time
    let nextVersion = 1;
    db.idCards = (db.idCards || []).map((c) => {
      if (c.studentId === student.id) {
        nextVersion = Math.max(nextVersion, (c.version || 1) + 1);
        if (c.status === 'valid') {
          return {
            ...c,
            status: 'revoked' as const,
            correctionHistory: [
              {
                id: makeId('idh'),
                action: 'revoked' as const,
                actorName: req.user!.name,
                actorRole: req.user!.role,
                reason: 'Replaced by new CR80 ID card issue',
                timestamp: nowIso,
              },
              ...(c.correctionHistory || []),
            ],
          };
        }
      }
      return c;
    });

    const approvalStage: StudentIdCardRecord['approvalStage'] =
      req.body?.requireApproval === true
        ? 'pending_school'
        : req.user!.role === 'national_admin'
          ? 'central_verified'
          : req.user!.role === 'regional_admin'
            ? 'regional_verified'
            : ['zonal_admin', 'city_admin'].includes(req.user!.role)
              ? 'district_verified'
              : 'school_approved';

    const idCard = {
      id: makeId('idc'),
      cardNumber: `UEMS-ID-${year}-${crypto.randomInt(100000, 999999)}`,
      verificationCode: `IDC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      studentId: student.id,
      studentUuid: student.studentUuid,
      studentName: student.fullName,
      photoDataUrl: student.photoDataUrl,
      schoolId: student.schoolId,
      schoolName: school?.name || student.schoolId,
      gradeLevel: student.gradeLevel,
      section: student.section,
      academicYear: student.academicYear,
      issuedBy: req.user!.name,
      issuedAt: today,
      expiresAt: sanitizeText(req.body?.expiresAt, 20) || `${year + 1}-08-31`,
      status: 'valid' as const,
      approvalStage,
      approvedBy: approvalStage === 'pending_school' ? undefined : req.user!.name,
      approvedAt: approvalStage === 'pending_school' ? undefined : today,
      version: nextVersion,
      correctionHistory: [
        {
          id: makeId('idh'),
          action: 'issued' as const,
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: `Issued CR80 ID Card v${nextVersion} (${approvalStage})`,
          timestamp: nowIso,
        },
      ],
    };
    db.idCards = [idCard, ...(db.idCards || [])];
    appendAudit(db, req.user!.name, req.user!.role, 'id_card.generated', 'student_id_card', idCard.id, `${idCard.cardNumber} (${student.fullName})`, student.schoolId);
    writeDb(db);
    res.status(201).json({ idCard });
  },
);

academicsRouter.post(
  '/id-cards/batch-generate',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const requestedIds = Array.isArray(req.body?.studentIds)
      ? req.body.studentIds.map((x: unknown) => sanitizeText(x, 64)).filter(Boolean)
      : [];
    const targetGrade = sanitizeText(req.body?.gradeLevel, 32);
    const targetSection = sanitizeText(req.body?.section, 16);
    const targetSchool = sanitizeText(req.body?.schoolId, 40);

    const targets = db.students.filter((s) => {
      if (!canManageSchoolRecord(req, s.schoolId)) return false;
      if (requestedIds.length > 0) return requestedIds.includes(s.id) || requestedIds.includes(s.studentUuid);
      if (targetSchool && targetSchool !== 'all' && s.schoolId !== targetSchool) return false;
      if (targetGrade && targetGrade !== 'ALL' && s.gradeLevel !== targetGrade) return false;
      if (targetSection && targetSection !== 'ALL' && s.section !== targetSection) return false;
      return true;
    });

    if (targets.length === 0) {
      res.status(400).json({ error: 'No matching students selected for batch ID generation.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    const year = new Date().getFullYear();
    const issuedCards = [];

    for (const student of targets.slice(0, 48)) {
      const existingValid = (db.idCards || []).find((c) => c.studentId === student.id && c.status === 'valid');
      if (existingValid) {
        issuedCards.push(existingValid);
        continue;
      }
      const school = db.schools.find((s) => s.id === student.schoolId);
      const idCard = {
        id: makeId('idc'),
        cardNumber: `UEMS-ID-${year}-${crypto.randomInt(100000, 999999)}`,
        verificationCode: `IDC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        studentId: student.id,
        studentUuid: student.studentUuid,
        studentName: student.fullName,
        photoDataUrl: student.photoDataUrl,
        schoolId: student.schoolId,
        schoolName: school?.name || student.schoolId,
        gradeLevel: student.gradeLevel,
        section: student.section,
        academicYear: student.academicYear,
        issuedBy: req.user!.name,
        issuedAt: today,
        expiresAt: `${year + 1}-08-31`,
        status: 'valid' as const,
        approvalStage: 'school_approved' as const,
        approvedBy: req.user!.name,
        approvedAt: today,
        version: 1,
        correctionHistory: [
          {
            id: makeId('idh'),
            action: 'issued' as const,
            actorName: req.user!.name,
            actorRole: req.user!.role,
            reason: 'Batch A4 sheet generation',
            timestamp: nowIso,
          },
        ],
      };
      db.idCards = [idCard, ...(db.idCards || [])];
      issuedCards.push(idCard);
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'id_card.batch_generated',
      'student_id_card',
      'batch',
      `Prepared ${issuedCards.length} CR80 Student ID card(s) for A4 sheet printing`,
      targetSchool || req.user!.schoolId,
    );
    writeDb(db);
    res.status(201).json({ idCards: issuedCards });
  },
);

academicsRouter.post(
  '/id-cards/:id/verify-stage',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const cards = db.idCards || [];
    const idx = cards.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student ID card not found.' });
      return;
    }
    const card = cards[idx];
    if (!canManageSchoolRecord(req, card.schoolId)) {
      res.status(403).json({ error: 'Cannot verify ID card outside your institution scope.' });
      return;
    }
    const stage = req.body?.stage as
      | 'school_approved'
      | 'district_verified'
      | 'regional_verified'
      | 'central_verified';
    if (!['school_approved', 'district_verified', 'regional_verified', 'central_verified'].includes(stage)) {
      res.status(400).json({ error: 'Invalid ID card approval stage.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const nowIso = new Date().toISOString();
    cards[idx] = {
      ...card,
      approvalStage: stage,
      approvedBy: stage === 'school_approved' ? req.user!.name : card.approvedBy,
      approvedAt: stage === 'school_approved' ? today : card.approvedAt,
      districtVerifiedBy: stage === 'district_verified' ? req.user!.name : card.districtVerifiedBy,
      regionalVerifiedBy: stage === 'regional_verified' ? req.user!.name : card.regionalVerifiedBy,
      centralVerifiedBy: stage === 'central_verified' ? req.user!.name : card.centralVerifiedBy,
      correctionHistory: [
        {
          id: makeId('idh'),
          action: stage === 'school_approved' ? 'approved' : 'verified',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: sanitizeText(req.body?.note, 180) || `Verified at ${stage}`,
          timestamp: nowIso,
        },
        ...(card.correctionHistory || []),
      ],
    };
    db.idCards = cards;
    appendAudit(db, req.user!.name, req.user!.role, `id_card.${stage}`, 'student_id_card', card.id, card.cardNumber, card.schoolId);
    writeDb(db);
    res.json({ idCard: cards[idx] });
  },
);

academicsRouter.post(
  '/id-cards/:id/revoke',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const cards = db.idCards || [];
    const idx = cards.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student ID card not found.' });
      return;
    }
    const card = cards[idx];
    cards[idx] = {
      ...card,
      status: 'revoked',
      correctionHistory: [
        {
          id: makeId('idh'),
          action: 'revoked',
          actorName: req.user!.name,
          actorRole: req.user!.role,
          reason: sanitizeText(req.body?.reason, 200) || 'Revoked by administrator',
          timestamp: new Date().toISOString(),
        },
        ...(card.correctionHistory || []),
      ],
    };
    db.idCards = cards;
    appendAudit(db, req.user!.name, req.user!.role, 'id_card.revoked', 'student_id_card', card.id, card.cardNumber, card.schoolId);
    writeDb(db);
    res.json({ idCard: cards[idx] });
  },
);

academicsRouter.get('/id-cards/verify/:code', (req, res) => {
  const code = sanitizeText(req.params.code, 64).toUpperCase();
  const db = readDb();
  const card = (db.idCards || []).find(
    (c) => c.verificationCode.toUpperCase() === code || c.cardNumber.toUpperCase() === code,
  );
  if (!card) {
    res.status(404).json({ verified: false, status: 'not_found' });
    return;
  }
  const student = db.students.find((s) => s.studentUuid === card.studentUuid);
  const today = new Date().toISOString().slice(0, 10);
  const notExpired = !card.expiresAt || card.expiresAt >= today;
  res.json({
    verified: card.status === 'valid' && notExpired,
    status: !notExpired ? 'expired' : card.status,
    idCard: {
      cardNumber: card.cardNumber,
      verificationCode: card.verificationCode,
      studentUuid: card.studentUuid,
      studentName: card.studentName,
      schoolName: card.schoolName,
      gradeLevel: card.gradeLevel,
      section: card.section,
      academicYear: card.academicYear,
      issuedAt: card.issuedAt,
      expiresAt: card.expiresAt,
      approvalStage: card.approvalStage || 'school_approved',
      status: card.status,
      photoDataUrl: card.photoDataUrl || student?.photoDataUrl || null,
    },
  });
});

// 14. Mark Change History (Single Source of Truth Audit Log)
academicsRouter.get('/marks/history', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const studentId = sanitizeText(req.query.studentId, 48);
  const subjectId = sanitizeText(req.query.subjectId, 48);
  const schoolId =
    req.user && !CROSS_SCHOOL_ROLES.has(req.user.role) && req.user.schoolId
      ? req.user.schoolId
      : sanitizeText(req.query.schoolId, 40) || 'all';

  let list = db.markChangeHistory || [];
  if (req.user!.role === 'student') {
    list = list.filter((h) => h.studentId === req.user!.studentId && h.submissionStatus === 'approved');
  } else if (req.user!.role === 'parent') {
    const childIds = new Set(
      db.students.filter((s) => s.parentUserId === req.user!.parentUserId).map((s) => s.id),
    );
    list = list.filter((h) => childIds.has(h.studentId) && h.submissionStatus === 'approved');
  } else {
    if (schoolId !== 'all') list = list.filter((h) => h.schoolId === schoolId);
    if (studentId) list = list.filter((h) => h.studentId === studentId);
    if (subjectId) list = list.filter((h) => h.subjectId === subjectId);
  }
  res.json({ history: list });
});

// 15. Printable Two-Sided A4 Student Report Card (Page 1 Academic + Page 2 Attendance/Conduct/Director Approval/QR)
academicsRouter.get('/report-cards/:studentUuid', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const student = db.students.find(
    (s) => s.studentUuid === req.params.studentUuid || s.id === req.params.studentUuid,
  );
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (req.user!.role === 'student' && student.id !== req.user!.studentId) {
    res.status(403).json({ error: 'You may only view your own report card.' });
    return;
  }
  if (req.user!.role === 'parent' && student.parentUserId !== req.user!.parentUserId) {
    res.status(403).json({ error: 'You may only view report cards for your linked students.' });
    return;
  }
  if (!canManageSchoolRecord(req, student.schoolId) && req.user!.role !== 'student' && req.user!.role !== 'parent') {
    res.status(403).json({ error: 'Cannot view report card outside your school.' });
    return;
  }

  const academicYear = sanitizeText(req.query.academicYear, 32) || student.academicYear || db.academicYear;
  const semester = sanitizeText(req.query.semester, 48) || db.currentTerm;
  const school = db.schools.find((sch) => sch.id === student.schoolId);
  const includeLiveMarks = req.user!.role !== 'student' && req.user!.role !== 'parent';
  const summary = computeStudentSemesterSummary({
    student,
    marks: db.marks,
    subjects: db.subjects,
    academicYear,
    gradingRules: db.gradingRules,
    includeUnapproved: includeLiveMarks,
  });

  // Compute section rank among peers in exact school + grade + section
  const sectionPeers = db.students.filter(
    (s) =>
      s.schoolId === student.schoolId &&
      s.gradeLevel === student.gradeLevel &&
      s.section === student.section,
  );
  const peerRankings = sectionPeers
    .map((peer) =>
      computeStudentSemesterSummary({
        student: peer,
        marks: db.marks,
        subjects: db.subjects,
        academicYear,
        gradingRules: db.gradingRules,
        includeUnapproved: includeLiveMarks,
      }),
    )
    .filter((p) => p.overallAverage !== null)
    .sort((a, b) => (b.overallAverage || 0) - (a.overallAverage || 0));

  const rankIndex = peerRankings.findIndex((p) => p.studentId === student.id);
  const stuAtt = db.attendance.filter((a) => a.studentId === student.id);
  const presentDays = stuAtt.filter((a) => a.status === 'Present').length;
  const lateDays = stuAtt.filter((a) => a.status === 'Late').length;
  const absentDays = stuAtt.filter((a) => a.status === 'Absent').length;
  const excusedDays = stuAtt.filter((a) => a.status === 'Excused').length;
  const attendancePercent =
    stuAtt.length > 0 ? Math.round(((presentDays + lateDays) / stuAtt.length) * 100) : 100;

  const approvedBehavior = db.behaviourNotes.filter(
    (b) => b.studentId === student.id && b.reviewStatus === 'approved',
  );
  const conductGrade = approvedBehavior[0]?.characterGrade || 'A';
  const directorUser = db.userAccounts.find(
    (u) => u.schoolId === student.schoolId && (u.role === 'director' || u.role === 'school_admin'),
  );
  const verificationCode = `RC-${sha256Hex(`${student.studentUuid}|${academicYear}|${summary.overallAverage ?? 0}`).slice(0, 10).toUpperCase()}`;

  const overallAverage = summary.overallAverage ?? 0;
  const finalResult =
    summary.overallAverage === null
      ? 'Pending Marks'
      : overallAverage >= 50
        ? 'Promoted / Passed'
        : 'Academic Support Required';

  res.json({
    reportCard: {
      verificationCode,
      generatedAt: new Date().toISOString(),
      school: {
        id: student.schoolId,
        name: school?.name || student.schoolId,
        region: school?.region || 'Ethiopia',
        schoolCode: school?.schoolCode || 'UEMS-SCH',
      },
      student: {
        id: student.id,
        studentUuid: student.studentUuid,
        studentCode: student.studentCode,
        fullName: student.fullName,
        gender: student.gender,
        gradeLevel: student.gradeLevel,
        section: student.section,
        academicYear,
        semester,
        photoDataUrl: student.photoDataUrl || null,
      },
      page1Academic: {
        subjects: summary.subjectResults,
        semester1Average: summary.semester1Average,
        semester2Average: summary.semester2Average,
        overallAverage: summary.overallAverage,
        academicLevel: summary.academicLevel,
        sectionRank: rankIndex >= 0 ? rankIndex + 1 : null,
        sectionSize: peerRankings.length,
        finalResult,
      },
      page2ConductAndApproval: {
        attendance: {
          presentDays,
          lateDays,
          absentDays,
          excusedDays,
          totalDays: stuAtt.length,
          attendancePercent,
        },
        conductGrade,
        conductNotes: approvedBehavior,
        teacherComment:
          approvedBehavior[0]?.factualNote ||
          `${student.fullName} demonstrates consistent academic engagement and constructive classroom participation.`,
        directorName: directorUser?.fullName || student.approvedBy || 'School Director',
        approvedAt: new Date().toISOString().slice(0, 10),
        digitalStampRef: `UEMS-STAMP-${school?.schoolCode || 'ET'}-${verificationCode}`,
      },
    },
  });
});

// 16. Advanced Class Analysis – MED and FINAL Only (Strictly /100, One A4 Page Summary)
academicsRouter.get('/analysis/class-med-final', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const examTypeRaw = sanitizeText(req.query.examType, 16).toUpperCase();
  if (examTypeRaw !== 'MED' && examTypeRaw !== 'FINAL') {
    res.status(400).json({
      error: 'Advanced Class Analysis supports MED and FINAL examination types only.',
    });
    return;
  }
  const examType = examTypeRaw as 'MED' | 'FINAL';
  const schoolId =
    req.user && !CROSS_SCHOOL_ROLES.has(req.user.role) && req.user.schoolId
      ? req.user.schoolId
      : sanitizeText(req.query.schoolId, 40) || db.schools[0]?.id || 'all';
  const gradeLevel = sanitizeText(req.query.gradeLevel || req.query.grade, 48);
  const section = sanitizeText(req.query.section, 24);
  const academicYear = sanitizeText(req.query.academicYear, 32) || db.academicYear;

  if (!gradeLevel || !section) {
    res.status(400).json({
      error: 'Grade and Section are required for MED/FINAL class analysis.',
    });
    return;
  }

  const sectionStudents = db.students.filter(
    (s) =>
      (schoolId === 'all' || s.schoolId === schoolId) &&
      s.gradeLevel.toLowerCase() === gradeLevel.toLowerCase() &&
      s.section.toLowerCase() === section.toLowerCase(),
  );

  const isMatchExamType = (m: MarkEntry): boolean => {
    if (examType === 'MED') {
      return typeof m.midScore === 'number' || /\b(med|mid|midterm)\b/i.test(m.assessment);
    }
    return typeof m.finalScore === 'number' || /\b(final)\b/i.test(m.assessment);
  };

  const toOutOf100 = (m: MarkEntry): number => {
    if (examType === 'MED' && typeof m.midScore === 'number') {
      // If midScore stored on /20 or /100, normalize > 20 as /100 and <= 20 as * 5
      return m.midScore <= 20 ? Number((m.midScore * 5).toFixed(2)) : Number(m.midScore.toFixed(2));
    }
    if (examType === 'FINAL' && typeof m.finalScore === 'number') {
      return m.finalScore <= 40 ? Number((m.finalScore * 2.5).toFixed(2)) : Number(m.finalScore.toFixed(2));
    }
    return m.maxScore > 0 ? Number(((m.score / m.maxScore) * 100).toFixed(2)) : 0;
  };

  const toLetter = (score100: number): 'A' | 'B' | 'C' | 'D' | 'F' => {
    if (score100 >= 85) return 'A';
    if (score100 >= 70) return 'B';
    if (score100 >= 60) return 'C';
    if (score100 >= 50) return 'D';
    return 'F';
  };

  const studentRows = sectionStudents.map((stu) => {
    const relevantMarks = db.marks.filter(
      (m) =>
        m.studentId === stu.id &&
        (!m.submissionStatus || m.submissionStatus === 'approved') &&
        isMatchExamType(m),
    );
    const subjectScores: Record<string, number> = {};
    for (const m of relevantMarks) {
      subjectScores[m.subjectName] = toOutOf100(m);
    }
    const vals = Object.values(subjectScores);
    const avg = vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : null;
    const grade = avg !== null ? toLetter(avg) : null;
    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      fullName: stu.fullName,
      gender: stu.gender,
      subjectScores,
      average: avg,
      grade,
      passed: avg !== null ? avg >= 50 : null,
    };
  });

  const evaluated = studentRows.filter((r) => r.average !== null);
  const sortedEvaluated = [...evaluated].sort((a, b) => (b.average || 0) - (a.average || 0));
  const rankMap = new Map<string, number>();
  sortedEvaluated.forEach((r, idx) => rankMap.set(r.studentId, idx + 1));

  const rankedStudents = studentRows
    .map((r) => ({ ...r, rank: rankMap.get(r.studentId) ?? null }))
    .sort((a, b) => (a.rank ?? 9999) - (b.rank ?? 9999));

  const scoresList = evaluated.map((r) => r.average as number);
  const classAverage =
    scoresList.length > 0
      ? Number((scoresList.reduce((a, b) => a + b, 0) / scoresList.length).toFixed(2))
      : 0;
  const highestMark = scoresList.length > 0 ? Math.max(...scoresList) : 0;
  const lowestMark = scoresList.length > 0 ? Math.min(...scoresList) : 0;
  const passedCount = evaluated.filter((r) => r.passed === true).length;
  const failedCount = evaluated.filter((r) => r.passed === false).length;
  const passPercentage = evaluated.length > 0 ? Number(((passedCount / evaluated.length) * 100).toFixed(1)) : 0;
  const failPercentage = evaluated.length > 0 ? Number(((failedCount / evaluated.length) * 100).toFixed(1)) : 0;

  const gradeDistribution = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  for (const r of evaluated) {
    if (r.grade) gradeDistribution[r.grade] += 1;
  }

  // Subject averages across the section
  const subjectAgg = new Map<string, number[]>();
  for (const r of evaluated) {
    for (const [subj, val] of Object.entries(r.subjectScores)) {
      const arr = subjectAgg.get(subj) || [];
      arr.push(val);
      subjectAgg.set(subj, arr);
    }
  }
  const subjectAverages = Array.from(subjectAgg.entries()).map(([subjectName, arr]) => ({
    subjectName,
    evaluated: arr.length,
    average: Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)),
    highest: Math.max(...arr),
    lowest: Math.min(...arr),
  }));

  const schoolName = db.schools.find((s) => s.id === schoolId)?.name || 'All Schools';
  res.json({
    analysis: {
      examType,
      normalizedScale: 100,
      schoolId,
      schoolName,
      academicYear,
      gradeLevel,
      section,
      totalStudents: sectionStudents.length,
      evaluatedStudents: evaluated.length,
      classAverage,
      highestMark,
      lowestMark,
      passedCount,
      failedCount,
      passPercentage,
      failPercentage,
      gradeDistribution,
      subjectAverages,
      students: rankedStudents,
      generatedAt: new Date().toISOString(),
    },
  });
});


