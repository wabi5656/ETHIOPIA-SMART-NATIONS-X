import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, sha256Hex, writeDb } from '../db.ts';
import { buildDefaultStudentBehaviourSuite } from '../behaviourBusiness2050Defaults.ts';
import type {
  BehaviourAdminAuditLog,
  BehaviourApprovalStatus,
  BehaviourCategoryRecord,
  BehaviourDisputeRecord,
  BehaviourRemovalRequest,
  CharacterCertificateTemplate,
  StudentBehaviourRecordV2,
  StudentBehaviourSuiteData,
  StudentCharacterCertificate,
} from '../../../src/types/behaviourBusiness2050.ts';

export const studentBehaviourRouter = express.Router();

const ADMIN_REVIEWER_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
] as const;

const TEACHER_ENTRY_ROLES = ['teacher', ...ADMIN_REVIEWER_ROLES] as const;

function sanitize(v: unknown, maxLen = 400): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function getSuite(db: ReturnType<typeof readDb>): StudentBehaviourSuiteData {
  if (!db.studentBehaviourSuite) {
    const created = buildDefaultStudentBehaviourSuite(db.schools, db.students);
    db.studentBehaviourSuite = created;
    return created;
  }
  return db.studentBehaviourSuite;
}

function logSuiteAudit(
  suite: StudentBehaviourSuiteData,
  entry: Omit<BehaviourAdminAuditLog, 'id' | 'timestamp'>,
) {
  suite.auditLogs.unshift({
    id: makeId('balog'),
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

function isAdminReviewer(role: string): boolean {
  return (ADMIN_REVIEWER_ROLES as readonly string[]).includes(role);
}

const OWNER_OR_ADMIN_REMOVAL_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
] as const;

function buildAutoPositiveNarrative(studentName: string, categories: string[]): string {
  const unique = Array.from(new Set(categories.filter(Boolean)));
  const traitText = unique.length > 0 ? unique.join(', ') : 'respect, discipline, and academic commitment';
  return `${studentName} has consistently demonstrated exemplary positive conduct (${traitText}) in accordance with institutional standards. Keep up the excellent behaviour and leadership.`;
}

function getRemovalFee(suite: StudentBehaviourSuiteData): number {
  const v = Number(suite.config.removalFeeEtb);
  return Number.isFinite(v) && v >= 0 ? v : 1000;
}

function getAuthorizedRecipients(suite: StudentBehaviourSuiteData): string[] {
  return Array.isArray(suite.config.authorizedRecipientRoles) && suite.config.authorizedRecipientRoles.length > 0
    ? suite.config.authorizedRecipientRoles
    : ['national_admin', 'director', 'school_admin', 'registrar', 'parent', 'student'];
}

function syncRecordToLegacyBehaviourNote(
  db: ReturnType<typeof readDb>,
  rec: StudentBehaviourRecordV2,
): void {
  const existingIdx = db.behaviourNotes.findIndex(
    (b) => b.linkedBehaviourRecordId === rec.id,
  );
  const isVisibleOnDocs = rec.status === 'approved';
  const notePayload = {
    id: existingIdx >= 0 ? db.behaviourNotes[existingIdx].id : makeId('beh'),
    schoolId: rec.schoolId,
    studentId: rec.studentId,
    category: (rec.categoryType === 'positive' ? 'Commendation' : 'Conduct') as 'Commendation' | 'Conduct',
    characterGrade: (rec.categoryType === 'positive' ? 'A' : 'C') as 'A' | 'C',
    subjectOrContext: rec.incidentContext || rec.categoryName,
    factualNote: rec.autoPositiveNarrative || `${rec.categoryName}: ${rec.description}`,
    followUp: rec.teacherRecommendation,
    visibility: (rec.visibility === 'confidential_admin_only'
      ? 'director_admin_only'
      : 'parent_director_admin') as 'parent_director_admin' | 'director_admin_only',
    reviewStatus: (rec.status === 'removed' ? 'rejected' : isVisibleOnDocs ? 'approved' : 'pending') as 'approved' | 'pending' | 'rejected',
    reviewedBy: rec.reviewedBy || rec.removedBy || rec.recordingTeacherName,
    reviewedAt: rec.reviewedAt || rec.removedAt || rec.createdAt,
    includeInOfficialDocs: isVisibleOnDocs,
    directPublished: Boolean(rec.directPublished),
    linkedBehaviourRecordId: rec.id,
    autoPositiveStatement: rec.autoPositiveNarrative,
    removedBy: rec.removedBy,
    removedAt: rec.removedAt,
    removalFeeEtb: rec.removalFeeEtb,
    enteredBy: rec.recordingTeacherName,
    createdAt: rec.createdAt,
  };
  if (existingIdx >= 0) db.behaviourNotes[existingIdx] = notePayload;
  else db.behaviourNotes.unshift(notePayload);
}

function upsertActiveCharacterCertificate(
  db: ReturnType<typeof readDb>,
  suite: StudentBehaviourSuiteData,
  studentId: string,
  actorName: string,
  actorRole: string,
): StudentCharacterCertificate | null {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return null;
  const activeApproved = suite.records.filter(
    (r) => r.studentId === student.id && r.status === 'approved',
  );
  const existingCert = suite.certificates.find(
    (c) => c.studentId === student.id && c.status === 'valid',
  );
  if (activeApproved.length === 0) {
    if (existingCert) {
      existingCert.approvedRecordIds = [];
      existingCert.positiveHighlights = [];
      existingCert.improvementHighlights = [];
      existingCert.verifiedAssessmentSummary = buildAutoPositiveNarrative(student.fullName, []);
      existingCert.officialAdminRemarks = 'No active adverse behaviour records on file.';
    }
    return existingCert || null;
  }

  const positiveRecords = activeApproved.filter((r) => r.categoryType === 'positive');
  const improvementRecords = activeApproved.filter((r) => r.categoryType === 'improvement');
  const positiveHighlights = positiveRecords.map((r) => `${r.categoryName}: ${r.description}`);
  const improvementHighlights = improvementRecords.map((r) => `${r.categoryName}: ${r.description}`);
  const aggregatedPersons = Array.from(
    new Set(activeApproved.flatMap((r) => r.authorizedPersons || []).filter(Boolean)),
  ).slice(0, 20);
  const aggregatedInstitutions = Array.from(
    new Set(activeApproved.flatMap((r) => r.authorizedInstitutions || []).filter(Boolean)),
  ).slice(0, 20);
  const summaryText =
    improvementRecords.length === 0 && positiveRecords.length > 0
      ? buildAutoPositiveNarrative(student.fullName, positiveRecords.map((r) => r.categoryName))
      : positiveRecords.length > 0
        ? `Conduct record reflects ${positiveRecords.length} positive commendation(s) and ${improvementRecords.length} documented improvement note(s).`
        : `Documented institutional conduct record (${improvementRecords.length} item(s)) stamped directly to official record.`;

  const now = new Date().toISOString();
  const issueDate = now.slice(0, 10);
  const school = db.schools.find((s) => s.id === student.schoolId);
  const template = suite.templates.find((t) => t.isDefault) || suite.templates[0];

  if (existingCert) {
    existingCert.approvedRecordIds = activeApproved.map((r) => r.id);
    existingCert.positiveHighlights = positiveHighlights;
    existingCert.improvementHighlights = improvementHighlights;
    existingCert.verifiedAssessmentSummary = summaryText;
    existingCert.studentPhotoDataUrl = student.photoDataUrl || existingCert.studentPhotoDataUrl;
    existingCert.authorizedPersons = aggregatedPersons;
    existingCert.authorizedInstitutions = aggregatedInstitutions;
    existingCert.signatureHash = sha256Hex(
      `${existingCert.certificateNumber}|${existingCert.verificationCode}|${student.studentUuid}|${existingCert.approvedRecordIds.join(',')}|${issueDate}`,
    );
    const ver = suite.verifications.find((v) => v.certificateId === existingCert.id);
    if (ver) ver.signatureHash = existingCert.signatureHash;
    return existingCert;
  }

  const certNumber = `CERT-CHR-${new Date().getFullYear()}-${String(suite.certificates.length + 1001).padStart(4, '0')}`;
  const verificationCode = `CHR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const signatureHash = sha256Hex(
    `${certNumber}|${verificationCode}|${student.studentUuid}|${activeApproved.map((r) => r.id).join(',')}|${issueDate}`,
  );
  const cert: StudentCharacterCertificate = {
    id: makeId('ccert'),
    certificateNumber: certNumber,
    verificationCode,
    studentId: student.id,
    studentUuid: student.studentUuid,
    studentCode: student.studentCode,
    studentName: student.fullName,
    schoolId: student.schoolId,
    schoolName: school?.name || template?.schoolName || 'UEMS Institution',
    gradeLevel: student.gradeLevel,
    section: student.section,
    academicYear: student.academicYear,
    templateId: template?.id || 'ctpl-default',
    approvedRecordIds: activeApproved.map((r) => r.id),
    verifiedAssessmentSummary: summaryText,
    positiveHighlights,
    improvementHighlights,
    officialAdminRemarks:
      improvementRecords.length === 0
        ? 'Positive conduct recorded directly by authorized staff.'
        : 'Removable by Application Owner or authorized Administrator only (1,000 ETB student fee applies).',
    issuedBy: actorName,
    issuedByRole: actorRole,
    issuedAt: issueDate,
    signatureHash,
    visibility: suite.config.defaultCertificateVisibility,
    status: 'valid',
    studentPhotoDataUrl: student.photoDataUrl,
    authorizedPersons: aggregatedPersons,
    authorizedInstitutions: aggregatedInstitutions,
  };
  suite.certificates.unshift(cert);
  suite.verifications.unshift({
    id: makeId('cver'),
    verificationCode,
    certificateNumber: certNumber,
    certificateId: cert.id,
    studentId: student.id,
    studentName: student.fullName,
    schoolName: cert.schoolName,
    academicYear: cert.academicYear,
    issuedAt: issueDate,
    signatureHash,
    status: 'valid',
    verificationCount: 0,
  });
  return cert;
}

function isAuthorizedForSchool(req: AuthRequest, schoolId: string): boolean {
  if (!req.user) return false;
  if (req.user.role === 'national_admin' || req.user.role === 'regional_admin') return true;
  if (!req.user.schoolId) return true;
  return req.user.schoolId === schoolId;
}

function canRemoveBehaviour(req: AuthRequest): boolean {
  if (!req.user) return false;
  if (req.user.role === 'national_admin' && req.user.ownerVerified) return true;
  return (OWNER_OR_ADMIN_REMOVAL_ROLES as readonly string[]).includes(req.user.role);
}

// 1. Admin Control Panel Configuration
studentBehaviourRouter.get('/behaviour/config', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const suite = getSuite(db);
  res.json({ config: suite.config, categories: suite.categories, templates: suite.templates });
});

studentBehaviourRouter.patch(
  '/behaviour/config',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const body = req.body || {};
    const now = new Date().toISOString();

    if (typeof body.teacherEntryEnabled === 'boolean') {
      suite.config.teacherEntryEnabled = body.teacherEntryEnabled;
    }
    if (typeof body.requireEvidenceForImprovement === 'boolean') {
      suite.config.requireEvidenceForImprovement = body.requireEvidenceForImprovement;
    }
    if (typeof body.allowStudentGuardianDispute === 'boolean') {
      suite.config.allowStudentGuardianDispute = body.allowStudentGuardianDispute;
    }
    if (typeof body.directPublishEnabled === 'boolean') {
      suite.config.directPublishEnabled = body.directPublishEnabled;
    }
    if (Number.isFinite(Number(body.removalFeeEtb)) && Number(body.removalFeeEtb) >= 0) {
      suite.config.removalFeeEtb = Math.min(100000, Math.round(Number(body.removalFeeEtb)));
    }
    if (Array.isArray(body.authorizedRecipientRoles)) {
      suite.config.authorizedRecipientRoles = body.authorizedRecipientRoles
        .map((x: unknown) => sanitize(x, 40))
        .filter(Boolean);
    }
    if (Array.isArray(body.authorizedTeacherNames)) {
      suite.config.authorizedTeacherNames = body.authorizedTeacherNames
        .map((x: unknown) => sanitize(x, 80))
        .filter(Boolean);
    }
    if (Array.isArray(body.reviewingAdminNames)) {
      suite.config.reviewingAdminNames = body.reviewingAdminNames
        .map((x: unknown) => sanitize(x, 80))
        .filter(Boolean);
    }
    if (Array.isArray(body.configuredAcademicYears)) {
      suite.config.configuredAcademicYears = body.configuredAcademicYears
        .map((x: unknown) => sanitize(x, 32))
        .filter(Boolean);
    }
    if (
      body.defaultCertificateVisibility === 'verified_public' ||
      body.defaultCertificateVisibility === 'institution_only' ||
      body.defaultCertificateVisibility === 'guardian_and_student'
    ) {
      suite.config.defaultCertificateVisibility = body.defaultCertificateVisibility;
    }
    if (Number.isFinite(Number(body.retentionYears)) && Number(body.retentionYears) >= 1) {
      suite.config.retentionYears = Math.min(50, Math.round(Number(body.retentionYears)));
    }
    suite.config.updatedBy = req.user!.name;
    suite.config.updatedAt = now;

    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'config.updated',
      entityType: 'behaviour_config',
      entityId: 'global',
      summary: `Updated behaviour control settings (teacherEntryEnabled=${suite.config.teacherEntryEnabled}, retentionYears=${suite.config.retentionYears}).`,
    });
    appendAudit(db, req.user!.name, req.user!.role, 'behaviour.config_updated', 'behaviour_config', 'global', 'Conduct Control Panel', req.user!.schoolId || 'national');
    writeDb(db);
    res.json({ config: suite.config });
  },
);

// 2. Behaviour Categories Management
studentBehaviourRouter.get('/behaviour/categories', authenticate, (_req, res) => {
  const db = readDb();
  const suite = getSuite(db);
  res.json({ categories: suite.categories });
});

studentBehaviourRouter.post(
  '/behaviour/categories',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const name = sanitize(req.body?.name, 80);
    const description = sanitize(req.body?.description, 240);
    const type = req.body?.type === 'improvement' ? 'improvement' : 'positive';
    if (name.length < 3) {
      res.status(400).json({ error: 'Category name must be at least 3 characters.' });
      return;
    }
    if (suite.categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.type === type)) {
      res.status(409).json({ error: 'A behaviour category with this name already exists.' });
      return;
    }
    const cat: BehaviourCategoryRecord = {
      id: makeId('bcat'),
      name,
      type,
      description: description || `${type === 'positive' ? 'Positive' : 'Improvement'} conduct category.`,
      active: true,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    suite.categories.push(cat);
    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'category.created',
      entityType: 'behaviour_category',
      entityId: cat.id,
      summary: `Created ${type} behaviour category "${name}".`,
    });
    writeDb(db);
    res.status(201).json({ category: cat });
  },
);

studentBehaviourRouter.delete(
  '/behaviour/categories/:id',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const idx = suite.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const [removed] = suite.categories.splice(idx, 1);
    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'category.deleted',
      entityType: 'behaviour_category',
      entityId: removed.id,
      summary: `Removed category "${removed.name}".`,
    });
    writeDb(db);
    res.json({ deleted: true });
  },
);

// 3. Student Profile Behaviour Records (Privacy + RBAC)
studentBehaviourRouter.get('/students/:id/behaviour-records', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const suite = getSuite(db);
  const student = db.students.find((s) => s.id === req.params.id || s.studentUuid === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const role = req.user!.role;
  const isSelf = role === 'student' && req.user!.studentId === student.id;
  const isParent = role === 'parent' && student.parentUserId === req.user!.parentUserId;
  const isStaff = (TEACHER_ENTRY_ROLES as readonly string[]).includes(role);
  if (!isSelf && !isParent && (!isStaff || !isAuthorizedForSchool(req, student.schoolId))) {
    res.status(403).json({ error: 'You are not authorized to view confidential behaviour records for this student.' });
    return;
  }

  let records = suite.records.filter((r) => r.studentId === student.id);
  if (isSelf || isParent) {
    records = records.filter((r) => r.visibility !== 'confidential_admin_only');
  }
  const disputes = suite.disputes.filter((d) => d.studentId === student.id);
  const reviews = suite.reviews.filter((rv) => rv.studentId === student.id);
  const evidence = suite.evidence.filter((ev) => ev.studentId === student.id);
  const certificates = suite.certificates.filter((c) => c.studentId === student.id);
  const removalRequests = (suite.removalRequests || []).filter((rr) => rr.studentId === student.id);
  const activePositive = records.filter((r) => r.status === 'approved' && r.categoryType === 'positive');
  const activeImprovements = records.filter((r) => r.status === 'approved' && r.categoryType === 'improvement');
  const autoPositiveNarrative =
    activeImprovements.length === 0
      ? buildAutoPositiveNarrative(student.fullName, activePositive.map((r) => r.categoryName))
      : undefined;

  logSuiteAudit(suite, {
    actorName: req.user!.name,
    actorRole: role,
    action: 'profile.behaviour_viewed',
    entityType: 'privacy_access',
    entityId: student.id,
    studentId: student.id,
    summary: `Accessed behaviour record profile for ${student.fullName} (${records.length} visible records).`,
  });
  writeDb(db);

  res.json({
    student: {
      id: student.id,
      studentUuid: student.studentUuid,
      studentCode: student.studentCode,
      fullName: student.fullName,
      gradeLevel: student.gradeLevel,
      section: student.section,
      academicYear: student.academicYear,
      schoolId: student.schoolId,
    },
    records,
    disputes,
    reviews,
    evidence,
    certificates,
    removalRequests,
    config: {
      directPublishEnabled: suite.config.directPublishEnabled !== false,
      removalFeeEtb: getRemovalFee(suite),
      authorizedRecipientRoles: getAuthorizedRecipients(suite),
    },
    autoPositiveNarrative,
  });
});

// 4. Teacher / Admin Behaviour Entry (always enters as draft or pending — NEVER auto-approved!)
studentBehaviourRouter.post(
  '/students/:id/behaviour-records',
  authenticate,
  allow(...TEACHER_ENTRY_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    if (req.user!.role === 'teacher' && !suite.config.teacherEntryEnabled) {
      res.status(403).json({ error: 'Teacher behaviour entry is currently disabled by administrator policy.' });
      return;
    }
    const student = db.students.find((s) => s.id === req.params.id || s.studentUuid === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!isAuthorizedForSchool(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot record behaviour outside your assigned institution.' });
      return;
    }

    const body = req.body || {};
    const categoryId = sanitize(body.categoryId, 64);
    const category =
      suite.categories.find((c) => c.id === categoryId) ||
      suite.categories.find((c) => c.name.toLowerCase() === sanitize(body.categoryName, 80).toLowerCase());
    if (!category) {
      res.status(400).json({ error: 'Please select a valid behaviour category.' });
      return;
    }

    const description = sanitize(body.description, 800);
    if (description.length < 10) {
      res.status(400).json({ error: 'Please enter a factual behaviour description (at least 10 characters).' });
      return;
    }

    const evidenceSummary = sanitize(body.evidenceSummary, 400);
    if (suite.config.requireEvidenceForImprovement && category.type === 'improvement' && !evidenceSummary) {
      res.status(400).json({ error: 'Supporting evidence is required for improvement-related records under current policy.' });
      return;
    }

    const directMode = suite.config.directPublishEnabled !== false && body.forcePending !== true;
    const submitNow = body.submitImmediately !== false;
    const removalFeeEtb = getRemovalFee(suite);
    const authorizedRecipients = getAuthorizedRecipients(suite);
    const now = new Date().toISOString();
    const autoNarrative =
      category.type === 'positive'
        ? buildAutoPositiveNarrative(student.fullName, [category.name])
        : undefined;

    const sanitizeStringList = (input: unknown): string[] => {
      if (Array.isArray(input)) {
        return Array.from(new Set(input.map((v) => sanitize(v, 140)).filter(Boolean))).slice(0, 20);
      }
      if (typeof input === 'string' && input.trim()) {
        return Array.from(
          new Set(
            input
              .split(',')
              .map((v) => sanitize(v, 140))
              .filter(Boolean),
          ),
        ).slice(0, 20);
      }
      return [];
    };
    const customPersons = sanitizeStringList(body.authorizedPersons);
    const customInstitutions = sanitizeStringList(body.authorizedInstitutions);

    const record: StudentBehaviourRecordV2 = {
      id: makeId('brec'),
      studentId: student.id,
      studentCode: student.studentCode,
      studentName: student.fullName,
      schoolId: student.schoolId,
      gradeLevel: student.gradeLevel,
      section: student.section,
      academicYear: sanitize(body.academicYear, 32) || student.academicYear,
      categoryId: category.id,
      categoryName: category.name,
      categoryType: category.type,
      description,
      occurrenceDate: sanitize(body.occurrenceDate, 20) || now.slice(0, 10),
      incidentContext: sanitize(body.incidentContext, 240) || 'School instructional setting',
      observationType: body.observationType === 'improvement' ? 'improvement' : category.type,
      evidenceSummary: evidenceSummary || undefined,
      teacherRecommendation: sanitize(body.teacherRecommendation, 300) || undefined,
      recordingTeacherId: req.user!.sub || req.user!.name,
      recordingTeacherName: req.user!.name,
      recordingTeacherRole: req.user!.role,
      visibility:
        body.visibility === 'confidential_admin_only'
          ? 'confidential_admin_only'
          : body.visibility === 'public_verified'
            ? 'public_verified'
            : body.visibility === 'custom_recipient'
              ? 'custom_recipient'
              : 'guardian_and_admin',
      // Direct stamp mode writes immediately to Certificate, Report Card & Transcript
      status: directMode && submitNow ? 'approved' : submitNow ? 'pending' : 'draft',
      directPublished: Boolean(directMode && submitNow),
      publishedTo: directMode && submitNow ? ['certificate', 'report_card', 'transcript'] : [],
      authorizedRecipients: directMode && submitNow ? authorizedRecipients : [],
      authorizedPersons: customPersons,
      authorizedInstitutions: customInstitutions,
      autoPositiveNarrative: autoNarrative,
      removalFeeEtb,
      reviewedBy: directMode && submitNow ? 'Direct Publish System' : undefined,
      reviewedAt: directMode && submitNow ? now.slice(0, 10) : undefined,
      officialAdminRemarks:
        directMode && submitNow
          ? autoNarrative || `Stamped directly to Certificate, Report Card & Transcript. Removable by Owner/Admin only (${removalFeeEtb} ETB student removal fee).`
          : undefined,
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };

    suite.records.unshift(record);
    if (evidenceSummary) {
      suite.evidence.unshift({
        id: makeId('bev'),
        behaviourRecordId: record.id,
        studentId: student.id,
        label: evidenceSummary,
        evidenceType: 'document_note',
        uploadedBy: req.user!.name,
        uploadedAt: now,
      });
    }

    let syncedCertificate: StudentCharacterCertificate | null = null;
    if (record.directPublished) {
      syncRecordToLegacyBehaviourNote(db, record);
      syncedCertificate = upsertActiveCharacterCertificate(
        db,
        suite,
        student.id,
        req.user!.name,
        req.user!.role,
      );
      // Immediately notify all admin-authorized recipients using valid UserRole values
      const validNotifyRoles = new Set([
        'national_admin',
        'regional_admin',
        'zonal_admin',
        'city_admin',
        'school_admin',
        'director',
        'registrar',
        'teacher',
        'parent',
        'student',
      ]);
      for (const recipientRole of authorizedRecipients) {
        if (validNotifyRoles.has(recipientRole)) {
          db.notifications.unshift({
            id: makeId('ntf'),
            schoolId: student.schoolId,
            recipientRole: recipientRole as
              | 'national_admin'
              | 'regional_admin'
              | 'zonal_admin'
              | 'city_admin'
              | 'school_admin'
              | 'director'
              | 'registrar'
              | 'teacher'
              | 'parent'
              | 'student',
            recipientParentId: recipientRole === 'parent' ? student.parentUserId : undefined,
            title: `Direct Conduct Stamp: ${student.fullName}`,
            message: `${category.name} (${category.type}) published directly to Certificate, Report Card & Transcript by ${req.user!.name}.${record.categoryType === 'improvement' ? ` Removal requires Owner/Admin approval and ${removalFeeEtb} ETB fee.` : ''}`,
            relatedStudentId: student.id,
            read: false,
            createdAt: now.slice(0, 10),
          });
        }
      }
    } else {
      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId: student.schoolId,
        recipientRole: 'director',
        title: `Behaviour Record Submitted: ${student.fullName}`,
        message: `${req.user!.name} recorded "${category.name}" awaiting administrator review.`,
        relatedStudentId: student.id,
        read: false,
        createdAt: now.slice(0, 10),
      });
    }

    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: record.directPublished ? 'record.direct_published' : submitNow ? 'record.created_and_submitted' : 'record.saved_draft',
      entityType: 'behaviour_record',
      entityId: record.id,
      studentId: student.id,
      summary: `${record.categoryName} (${record.categoryType}) recorded for ${student.fullName} — status: ${record.status}${record.directPublished ? ' (stamped directly to Certificate, Report Card & Transcript)' : ''}.`,
    });

    appendAudit(db, req.user!.name, req.user!.role, record.directPublished ? 'behaviour_v2.direct_published' : 'behaviour_v2.created', 'student_behaviour_record', record.id, `${student.fullName} (${category.name})`, student.schoolId);
    writeDb(db);
    res.status(201).json({ record, certificate: syncedCertificate });
  },
);

// 5. Submit Draft / Returned Record for Admin Review
studentBehaviourRouter.post(
  '/behaviour-records/:recordId/submit',
  authenticate,
  allow(...TEACHER_ENTRY_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const rec = suite.records.find((r) => r.id === req.params.recordId);
    if (!rec) {
      res.status(404).json({ error: 'Behaviour record not found.' });
      return;
    }
    if (!isAuthorizedForSchool(req, rec.schoolId)) {
      res.status(403).json({ error: 'Not authorized for this institution.' });
      return;
    }
    if (req.body?.description && sanitize(req.body.description, 800).length >= 10) {
      rec.description = sanitize(req.body.description, 800);
    }
    if (req.body?.evidenceSummary) {
      rec.evidenceSummary = sanitize(req.body.evidenceSummary, 400);
    }
    const prev = rec.status;
    rec.status = 'pending';
    rec.updatedAt = new Date().toISOString();

    suite.reviews.unshift({
      id: makeId('brev'),
      behaviourRecordId: rec.id,
      studentId: rec.studentId,
      reviewerName: req.user!.name,
      reviewerRole: req.user!.role,
      action: 'under_review',
      previousStatus: prev,
      newStatus: 'pending',
      comment: 'Submitted for administrator review.',
      reviewedAt: rec.updatedAt,
    });
    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'record.submitted_for_review',
      entityType: 'behaviour_record',
      entityId: rec.id,
      studentId: rec.studentId,
      summary: `Submitted record ${rec.id} for administrator review (${prev} -> pending).`,
    });
    writeDb(db);
    res.json({ record: rec });
  },
);

// 6. Admin Behaviour Approval Dashboard Queue
studentBehaviourRouter.get(
  '/behaviour/admin/queue',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const statusFilter = sanitize(req.query.status, 40) as BehaviourApprovalStatus | '';
    let items = suite.records.filter((r) => isAuthorizedForSchool(req, r.schoolId));
    if (statusFilter) {
      items = items.filter((r) => r.status === statusFilter);
    }
    const counts = {
      total: suite.records.length,
      pending: suite.records.filter((r) => r.status === 'pending').length,
      under_review: suite.records.filter((r) => r.status === 'under_review').length,
      approved: suite.records.filter((r) => r.status === 'approved').length,
      rejected: suite.records.filter((r) => r.status === 'rejected').length,
      returned_for_correction: suite.records.filter((r) => r.status === 'returned_for_correction').length,
      disputed: suite.records.filter((r) => r.status === 'disputed').length,
      removed: suite.records.filter((r) => r.status === 'removed').length,
      removalRequestsPending: (suite.removalRequests || []).filter((rr) => rr.status === 'pending_verification').length,
    };
    res.json({
      records: items,
      counts,
      disputes: suite.disputes,
      removalRequests: suite.removalRequests || [],
      certificates: suite.certificates,
      auditLogs: suite.auditLogs.slice(0, 80),
      config: suite.config,
      categories: suite.categories,
      templates: suite.templates,
    });
  },
);

// 7. Administrator Review Action (Approve / Reject / Under Review / Return / Clarify / Edit / Dispute)
studentBehaviourRouter.post(
  '/behaviour-records/:recordId/review',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const rec = suite.records.find((r) => r.id === req.params.recordId);
    if (!rec) {
      res.status(404).json({ error: 'Behaviour record not found.' });
      return;
    }
    if (!isAuthorizedForSchool(req, rec.schoolId)) {
      res.status(403).json({ error: 'Cannot review records outside your assigned school.' });
      return;
    }
    const action = sanitize(req.body?.action, 40);
    const officialRemarks = sanitize(req.body?.officialRemarks || req.body?.comment, 500);
    const allowedActions = [
      'under_review',
      'approved',
      'rejected',
      'returned_for_correction',
      'clarification_requested',
      'administrative_edit',
      'disputed',
    ];
    if (!allowedActions.includes(action)) {
      res.status(400).json({ error: 'Invalid administrative review action.' });
      return;
    }

    const prevStatus = rec.status;
    const now = new Date().toISOString();

    if (action === 'administrative_edit' && req.body?.description) {
      rec.description = sanitize(req.body.description, 800);
    } else if (action === 'clarification_requested') {
      rec.clarificationRequest = officialRemarks || 'Additional factual clarification requested by administrator.';
      rec.status = 'returned_for_correction';
    } else {
      rec.status = action as BehaviourApprovalStatus;
    }

    if (officialRemarks) rec.officialAdminRemarks = officialRemarks;
    rec.reviewedBy = req.user!.name;
    rec.reviewedAt = now.slice(0, 10);
    rec.updatedAt = now;

    suite.reviews.unshift({
      id: makeId('brev'),
      behaviourRecordId: rec.id,
      studentId: rec.studentId,
      reviewerName: req.user!.name,
      reviewerRole: req.user!.role,
      action: action as 'under_review' | 'approved' | 'rejected' | 'returned_for_correction' | 'clarification_requested' | 'administrative_edit' | 'disputed',
      previousStatus: prevStatus,
      newStatus: rec.status,
      comment: officialRemarks || `Action: ${action}`,
      reviewedAt: now,
    });

    if (['approved', 'rejected', 'returned_for_correction', 'disputed'].includes(rec.status)) {
      suite.approvals.unshift({
        id: makeId('bapp'),
        behaviourRecordId: rec.id,
        studentId: rec.studentId,
        decision: rec.status as 'approved' | 'rejected' | 'returned_for_correction' | 'disputed',
        officialRemarks: officialRemarks || `Reviewed by ${req.user!.name}.`,
        approvedBy: req.user!.name,
        approvedByRole: req.user!.role,
        approvedAt: now,
      });
      syncRecordToLegacyBehaviourNote(db, rec);
      if (rec.status === 'approved') {
        upsertActiveCharacterCertificate(db, suite, rec.studentId, req.user!.name, req.user!.role);
      }
    }

    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `review.${action}`,
      entityType: 'behaviour_record',
      entityId: rec.id,
      studentId: rec.studentId,
      summary: `Admin review ${action} on ${rec.studentName}'s "${rec.categoryName}" (${prevStatus} -> ${rec.status}).`,
    });
    appendAudit(db, req.user!.name, req.user!.role, `behaviour_v2.${action}`, 'student_behaviour_record', rec.id, `${rec.studentName}: ${rec.status}`, rec.schoolId);
    writeDb(db);
    res.json({ record: rec });
  },
);

// 8. Student / Guardian Dispute or Correction Appeal
studentBehaviourRouter.post('/behaviour-records/:recordId/dispute', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const suite = getSuite(db);
  if (!suite.config.allowStudentGuardianDispute && !isAdminReviewer(req.user!.role)) {
    res.status(403).json({ error: 'Student/guardian disputes are currently disabled.' });
    return;
  }
  const rec = suite.records.find((r) => r.id === req.params.recordId);
  if (!rec) {
    res.status(404).json({ error: 'Behaviour record not found.' });
    return;
  }
  const reason = sanitize(req.body?.reason, 500);
  if (reason.length < 8) {
    res.status(400).json({ error: 'Please explain the reason for the correction/appeal request (at least 8 characters).' });
    return;
  }
  const now = new Date().toISOString();
  rec.status = 'disputed';
  rec.updatedAt = now;

  const dispute: BehaviourDisputeRecord = {
    id: makeId('bdisp'),
    behaviourRecordId: rec.id,
    studentId: rec.studentId,
    requestedBy: req.user!.name,
    requestedByRole: req.user!.role,
    reason,
    requestedCorrection: sanitize(req.body?.requestedCorrection, 400) || undefined,
    status: 'open',
    createdAt: now,
  };
  suite.disputes.unshift(dispute);
  logSuiteAudit(suite, {
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'dispute.opened',
    entityType: 'behaviour_dispute',
    entityId: dispute.id,
    studentId: rec.studentId,
    summary: `Dispute opened on record ${rec.id} for ${rec.studentName}; automatically excluded from certificates until resolved.`,
  });
  writeDb(db);
  res.status(201).json({ dispute, record: rec });
});

studentBehaviourRouter.post(
  '/behaviour-disputes/:disputeId/resolve',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const dispute = suite.disputes.find((d) => d.id === req.params.disputeId);
    if (!dispute) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }
    const resolution = req.body?.resolution;
    if (!['resolved_upheld', 'resolved_amended', 'resolved_removed'].includes(resolution)) {
      res.status(400).json({ error: 'Invalid dispute resolution.' });
      return;
    }
    const now = new Date().toISOString();
    dispute.status = resolution;
    dispute.resolutionNote = sanitize(req.body?.resolutionNote, 400) || 'Resolved by administrator.';
    dispute.resolvedBy = req.user!.name;
    dispute.resolvedAt = now;

    const rec = suite.records.find((r) => r.id === dispute.behaviourRecordId);
    if (rec) {
      rec.status = resolution === 'resolved_removed' ? 'removed' : 'approved';
      rec.officialAdminRemarks = dispute.resolutionNote;
      rec.reviewedBy = req.user!.name;
      rec.reviewedAt = now.slice(0, 10);
      if (resolution === 'resolved_removed') {
        rec.removedBy = req.user!.name;
        rec.removedByRole = req.user!.role;
        rec.removedAt = now.slice(0, 10);
        rec.removalReason = dispute.resolutionNote;
      }
      rec.updatedAt = now;
      syncRecordToLegacyBehaviourNote(db, rec);
      upsertActiveCharacterCertificate(db, suite, rec.studentId, req.user!.name, req.user!.role);
    }
    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: `dispute.${resolution}`,
      entityType: 'behaviour_dispute',
      entityId: dispute.id,
      studentId: dispute.studentId,
      summary: `Dispute resolved (${resolution}) by ${req.user!.name}.`,
    });
    writeDb(db);
    res.json({ dispute, record: rec });
  },
);

// 9. Character Certificate Template Management
studentBehaviourRouter.post(
  '/behaviour/templates',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const name = sanitize(req.body?.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Template name is required.' });
      return;
    }
    const tpl: CharacterCertificateTemplate = {
      id: makeId('ctpl'),
      name,
      schoolName: sanitize(req.body?.schoolName, 120) || db.schools[0]?.name || 'UEMS Institution',
      headerTitle: sanitize(req.body?.headerTitle, 120) || 'Official Student Character Certificate',
      preambleText:
        sanitize(req.body?.preambleText, 300) ||
        'This certifies that based solely on verified and administratively approved institutional records,',
      footerTagline: sanitize(req.body?.footerTagline, 120) || 'Education for a Prosperous Addis Ababa',
      primaryColor: sanitize(req.body?.primaryColor, 20) || '#0b2d82',
      accentColor: sanitize(req.body?.accentColor, 20) || '#d4a62a',
      includeWatermark: req.body?.includeWatermark !== false,
      includeSchoolLogo: req.body?.includeSchoolLogo !== false,
      isDefault: Boolean(req.body?.isDefault),
      updatedBy: req.user!.name,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    if (tpl.isDefault) {
      suite.templates.forEach((t) => {
        t.isDefault = false;
      });
    }
    suite.templates.unshift(tpl);
    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'template.created',
      entityType: 'certificate_template',
      entityId: tpl.id,
      summary: `Saved character certificate template "${tpl.name}".`,
    });
    writeDb(db);
    res.status(201).json({ template: tpl });
  },
);

// 10. DIGITAL CHARACTER CERTIFICATE GENERATOR (strictly APPROVED records ONLY!)
studentBehaviourRouter.post(
  '/students/:id/character-certificates/generate',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const student = db.students.find((s) => s.id === req.params.id || s.studentUuid === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!isAuthorizedForSchool(req, student.schoolId)) {
      res.status(403).json({ error: 'Cannot issue character certificates outside your school.' });
      return;
    }

    const requestedIds: string[] = Array.isArray(req.body?.recordIds) ? req.body.recordIds : [];
    // If specific record IDs were provided, explicitly reject if ANY are unapproved/pending/rejected/disputed
    if (requestedIds.length > 0) {
      const bad = requestedIds
        .map((id) => suite.records.find((r) => r.id === id && r.studentId === student.id))
        .filter((r) => !r || r.status !== 'approved');
      if (bad.length > 0) {
        res.status(400).json({
          error:
            'Certificates can ONLY be generated from ADMINISTRATOR-APPROVED behaviour records. Pending, rejected, returned, or disputed records are strictly excluded.',
        });
        return;
      }
    }

    const approvedRecords = suite.records.filter(
      (r) =>
        r.studentId === student.id &&
        r.status === 'approved' &&
        (requestedIds.length === 0 || requestedIds.includes(r.id)),
    );

    if (approvedRecords.length === 0) {
      res.status(400).json({
        error:
          'No administrator-approved behaviour records found for this student. Approve at least one behaviour record before generating a Character Certificate.',
      });
      return;
    }

    const school = db.schools.find((s) => s.id === student.schoolId);
    const template =
      suite.templates.find((t) => t.id === req.body?.templateId) ||
      suite.templates.find((t) => t.isDefault) ||
      suite.templates[0];
    const now = new Date().toISOString();
    const issueDate = now.slice(0, 10);
    const certNumber = `CERT-CHR-${new Date().getFullYear()}-${String(suite.certificates.length + 1001).padStart(4, '0')}`;
    const verificationCode = `CHR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const positiveHighlights = approvedRecords
      .filter((r) => r.categoryType === 'positive')
      .map((r) => `${r.categoryName}: ${r.description}`);
    const improvementHighlights = approvedRecords
      .filter((r) => r.categoryType === 'improvement')
      .map((r) => `${r.categoryName}: ${r.description}`);

    const summaryText =
      positiveHighlights.length > 0
        ? `Verified demonstration of ${approvedRecords
            .filter((r) => r.categoryType === 'positive')
            .map((r) => r.categoryName)
            .join(', ')} based on ${approvedRecords.length} approved institutional conduct record(s).`
        : `Verified institutional conduct review covering ${approvedRecords.length} approved record(s).`;

    const officialAdminRemarks =
      sanitize(req.body?.officialAdminRemarks, 400) ||
      approvedRecords.map((r) => r.officialAdminRemarks).filter(Boolean)[0] ||
      'Student conduct reviewed and verified by authorized institutional administration.';

    const signatureHash = sha256Hex(
      `${certNumber}|${verificationCode}|${student.studentUuid}|${approvedRecords.map((r) => r.id).join(',')}|${issueDate}`,
    );

    const certPersons = Array.from(
      new Set([
        ...approvedRecords.flatMap((r) => r.authorizedPersons || []),
        ...(Array.isArray(req.body?.authorizedPersons)
          ? req.body.authorizedPersons.map((v: unknown) => sanitize(v, 140))
          : []),
      ].filter(Boolean)),
    ).slice(0, 20);
    const certInstitutions = Array.from(
      new Set([
        ...approvedRecords.flatMap((r) => r.authorizedInstitutions || []),
        ...(Array.isArray(req.body?.authorizedInstitutions)
          ? req.body.authorizedInstitutions.map((v: unknown) => sanitize(v, 140))
          : []),
      ].filter(Boolean)),
    ).slice(0, 20);

    const cert: StudentCharacterCertificate = {
      id: makeId('ccert'),
      certificateNumber: certNumber,
      verificationCode,
      studentId: student.id,
      studentUuid: student.studentUuid,
      studentCode: student.studentCode,
      studentName: student.fullName,
      schoolId: student.schoolId,
      schoolName: school?.name || template?.schoolName || 'UEMS Institution',
      gradeLevel: student.gradeLevel,
      section: student.section,
      academicYear: student.academicYear,
      templateId: template?.id || 'ctpl-default',
      approvedRecordIds: approvedRecords.map((r) => r.id),
      verifiedAssessmentSummary: summaryText,
      positiveHighlights,
      improvementHighlights,
      officialAdminRemarks,
      issuedBy: req.user!.name,
      issuedByRole: req.user!.role,
      issuedAt: issueDate,
      signatureHash,
      visibility: req.body?.visibility || suite.config.defaultCertificateVisibility,
      status: 'valid',
      studentPhotoDataUrl: student.photoDataUrl,
      authorizedPersons: certPersons,
      authorizedInstitutions: certInstitutions,
    };

    suite.certificates.unshift(cert);
    suite.verifications.unshift({
      id: makeId('cver'),
      verificationCode,
      certificateNumber: certNumber,
      certificateId: cert.id,
      studentId: student.id,
      studentName: student.fullName,
      schoolName: cert.schoolName,
      academicYear: cert.academicYear,
      issuedAt: issueDate,
      signatureHash,
      status: 'valid',
      verificationCount: 0,
    });

    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'certificate.generated',
      entityType: 'character_certificate',
      entityId: cert.id,
      studentId: student.id,
      summary: `Generated Character Certificate ${certNumber} (${verificationCode}) from ${approvedRecords.length} approved record(s).`,
    });
    appendAudit(db, req.user!.name, req.user!.role, 'character_certificate.generated', 'student_certificate', cert.id, `${certNumber} · ${student.fullName}`, student.schoolId);
    writeDb(db);
    res.status(201).json({ certificate: cert });
  },
);

studentBehaviourRouter.get('/students/:id/character-certificates', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const suite = getSuite(db);
  const student = db.students.find((s) => s.id === req.params.id || s.studentUuid === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  const certs = suite.certificates.filter((c) => c.studentId === student.id);
  res.json({ certificates: certs });
});

studentBehaviourRouter.get('/character-certificates', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const suite = getSuite(db);
  const role = req.user!.role;
  let certs = suite.certificates;
  if (role === 'student') certs = certs.filter((c) => c.studentId === req.user!.studentId);
  else if (isAdminReviewer(role)) certs = certs.filter((c) => isAuthorizedForSchool(req, c.schoolId));
  res.json({ certificates: certs });
});

// 11. PUBLIC QR Verification Endpoint (never exposes pending/rejected/disputed records!)
studentBehaviourRouter.get('/character-certificates/verify/:code', (req, res) => {
  const db = readDb();
  const suite = getSuite(db);
  const code = sanitize(req.params.code, 64).toUpperCase();
  const ver = suite.verifications.find(
    (v) => v.verificationCode.toUpperCase() === code || v.certificateNumber.toUpperCase() === code,
  );
  if (!ver) {
    res.status(404).json({ verified: false, status: 'not_found', message: 'No matching character certificate found.' });
    return;
  }
  ver.verificationCount += 1;
  ver.lastVerifiedAt = new Date().toISOString();
  const cert = suite.certificates.find((c) => c.id === ver.certificateId);
  writeDb(db);
  res.json({
    verified: ver.status === 'valid',
    status: ver.status,
    verification: ver,
    certificate: cert
      ? {
          certificateNumber: cert.certificateNumber,
          verificationCode: cert.verificationCode,
          studentName: cert.studentName,
          studentCode: cert.studentCode,
          schoolName: cert.schoolName,
          gradeLevel: cert.gradeLevel,
          section: cert.section,
          academicYear: cert.academicYear,
          verifiedAssessmentSummary: cert.verifiedAssessmentSummary,
          officialAdminRemarks: cert.officialAdminRemarks,
          issuedBy: cert.issuedBy,
          issuedAt: cert.issuedAt,
          signatureHash: cert.signatureHash,
          status: cert.status,
        }
      : undefined,
  });
});

studentBehaviourRouter.get(
  '/behaviour/audit-logs',
  authenticate,
  allow(...ADMIN_REVIEWER_ROLES),
  (_req, res) => {
    const db = readDb();
    const suite = getSuite(db);
    res.json({ auditLogs: suite.auditLogs });
  },
);

// 12. Conduct Summary for Certificate / Report Card / Transcript (with auto-positive narrative)
studentBehaviourRouter.get('/students/:id/conduct-summary', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const suite = getSuite(db);
  const student = db.students.find((s) => s.id === req.params.id || s.studentUuid === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  const activeRecords = suite.records.filter((r) => r.studentId === student.id && r.status === 'approved');
  const positiveRecords = activeRecords.filter((r) => r.categoryType === 'positive');
  const improvementRecords = activeRecords.filter((r) => r.categoryType === 'improvement');
  const autoPositiveNarrative =
    improvementRecords.length === 0
      ? buildAutoPositiveNarrative(student.fullName, positiveRecords.map((r) => r.categoryName))
      : undefined;
  res.json({
    studentId: student.id,
    activeRecords,
    positiveCount: positiveRecords.length,
    improvementCount: improvementRecords.length,
    autoPositiveNarrative,
    removalFeeEtb: getRemovalFee(suite),
    pendingRemovalRequests: (suite.removalRequests || []).filter(
      (rr) => rr.studentId === student.id && rr.status === 'pending_verification',
    ),
  });
});

// 13. Student submits 1,000 ETB Behaviour Removal Fee Payment Request
studentBehaviourRouter.post(
  '/behaviour-records/:recordId/removal-request',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const suite = getSuite(db);
    const rec = suite.records.find((r) => r.id === req.params.recordId);
    if (!rec) {
      res.status(404).json({ error: 'Behaviour record not found.' });
      return;
    }
    if (rec.status === 'removed') {
      res.status(409).json({ error: 'This behaviour record has already been removed.' });
      return;
    }
    const role = req.user!.role;
    const isSelf = role === 'student' && req.user!.studentId === rec.studentId;
    const stu = db.students.find((s) => s.id === rec.studentId);
    const isParent = role === 'parent' && stu?.parentUserId === req.user!.parentUserId;
    const isOwnerOrAdmin = canRemoveBehaviour(req);
    const isSchoolStaff = isAdminReviewer(role) && isAuthorizedForSchool(req, rec.schoolId);
    if (!isSelf && !isParent && !isOwnerOrAdmin && !isSchoolStaff) {
      res.status(403).json({
        error: 'Only the student whose conduct was recorded, their parent/guardian, or an authorized administrator may submit a removal fee request.',
      });
      return;
    }
    const feeRequired = rec.removalFeeEtb ?? getRemovalFee(suite);
    const amountEtb = Number(req.body?.amountEtb ?? feeRequired);
    if (!Number.isFinite(amountEtb) || amountEtb < feeRequired) {
      res.status(400).json({
        error: `Behaviour removal requires the full fee of ${feeRequired} ETB paid by the student.`,
      });
      return;
    }
    const paymentMethod = sanitize(req.body?.paymentMethod, 80) || 'Commercial Bank of Ethiopia';
    const transactionReference = sanitize(req.body?.transactionReference, 80);
    if (transactionReference.length < 4) {
      res.status(400).json({
        error: 'Enter the payment transaction reference / receipt number (at least 4 characters).',
      });
      return;
    }

    if (!suite.removalRequests) suite.removalRequests = [];
    const now = new Date().toISOString();
    const request: BehaviourRemovalRequest = {
      id: makeId('brem'),
      behaviourRecordId: rec.id,
      studentId: rec.studentId,
      studentCode: rec.studentCode,
      studentName: rec.studentName,
      schoolId: rec.schoolId,
      categoryName: rec.categoryName,
      amountEtb,
      currency: 'ETB',
      payerName: sanitize(req.body?.payerName, 120) || rec.studentName,
      paymentMethod,
      transactionReference,
      reason: sanitize(req.body?.reason, 400) || `Student requested removal after ${amountEtb} ETB payment.`,
      status: 'pending_verification',
      submittedBy: req.user!.name,
      submittedByRole: req.user!.role,
      submittedAt: now,
    };
    suite.removalRequests.unshift(request);
    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: rec.schoolId,
      recipientRole: 'national_admin',
      title: `1,000 ETB Removal Payment Submitted: ${rec.studentName}`,
      message: `${request.payerName} submitted ${amountEtb} ETB (${paymentMethod} · Ref: ${transactionReference}) to remove "${rec.categoryName}".`,
      relatedStudentId: rec.studentId,
      read: false,
      createdAt: now.slice(0, 10),
    });
    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'removal_fee.submitted',
      entityType: 'behaviour_removal_fee',
      entityId: request.id,
      studentId: rec.studentId,
      summary: `Submitted ${amountEtb} ETB removal fee (${paymentMethod} / ${transactionReference}) for record ${rec.id}.`,
    });
    writeDb(db);
    res.status(201).json({ removalRequest: request });
  },
);

studentBehaviourRouter.get(
  '/behaviour/removal-requests',
  authenticate,
  allow(...OWNER_OR_ADMIN_REMOVAL_ROLES),
  (_req, res) => {
    const db = readDb();
    const suite = getSuite(db);
    res.json({
      removalRequests: suite.removalRequests || [],
      removalFeeEtb: getRemovalFee(suite),
    });
  },
);

// 14. OWNER / ADMIN ONLY: Verify 1,000 ETB fee payment & remove record from Certificate, Report Card & Transcript
studentBehaviourRouter.post(
  '/behaviour/removal-requests/:requestId/verify-and-remove',
  authenticate,
  (req: AuthRequest, res) => {
    if (!canRemoveBehaviour(req)) {
      res.status(403).json({
        error: 'Only the Application Owner or an authorized Administrator can verify payment and remove a behaviour record.',
      });
      return;
    }
    const db = readDb();
    const suite = getSuite(db);
    const reqItem = (suite.removalRequests || []).find((r) => r.id === req.params.requestId);
    if (!reqItem) {
      res.status(404).json({ error: 'Removal fee request not found.' });
      return;
    }
    if (reqItem.status !== 'pending_verification') {
      res.status(409).json({ error: `This removal fee request has already been processed (${reqItem.status}).` });
      return;
    }
    const decision = req.body?.decision === 'reject' ? 'reject' : 'verify_and_remove';
    const adminNote = sanitize(req.body?.adminNote, 400);
    const now = new Date().toISOString();

    reqItem.verifiedBy = req.user!.name;
    reqItem.verifiedByRole = req.user!.role;
    reqItem.verifiedAt = now;
    reqItem.adminNote = adminNote || (decision === 'verify_and_remove' ? '1,000 ETB payment verified; record removed from Certificate, Report Card & Transcript.' : 'Payment could not be verified.');

    let removedRecord: StudentBehaviourRecordV2 | undefined;
    if (decision === 'verify_and_remove') {
      reqItem.status = 'verified_and_removed';
      removedRecord = suite.records.find((r) => r.id === reqItem.behaviourRecordId);
      if (removedRecord) {
        removedRecord.status = 'removed';
        removedRecord.removedBy = req.user!.name;
        removedRecord.removedByRole = req.user!.role;
        removedRecord.removedAt = now.slice(0, 10);
        removedRecord.removalReason = `Verified ${reqItem.amountEtb} ETB removal fee (${reqItem.paymentMethod} Ref: ${reqItem.transactionReference}).`;
        removedRecord.updatedAt = now;
        syncRecordToLegacyBehaviourNote(db, removedRecord);
        upsertActiveCharacterCertificate(db, suite, removedRecord.studentId, req.user!.name, req.user!.role);
      }
      db.financeTransactions.unshift({
        id: makeId('fin'),
        schoolId: reqItem.schoolId,
        transactionType: 'income',
        category: 'Behaviour Removal Fee',
        description: `${reqItem.studentName} (${reqItem.studentCode}) — Removal of "${reqItem.categoryName}" via ${reqItem.paymentMethod} Ref ${reqItem.transactionReference}`,
        amount: reqItem.amountEtb,
        currency: 'ETB',
        transactionDate: now.slice(0, 10),
        enteredBy: req.user!.name,
      });
    } else {
      reqItem.status = 'rejected';
    }

    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: decision === 'verify_and_remove' ? 'removal_fee.verified_and_removed' : 'removal_fee.rejected',
      entityType: 'behaviour_removal_fee',
      entityId: reqItem.id,
      studentId: reqItem.studentId,
      summary: `${decision === 'verify_and_remove' ? `Verified ${reqItem.amountEtb} ETB & REMOVED` : 'Rejected'} request ${reqItem.id} for ${reqItem.studentName}.`,
    });
    appendAudit(db, req.user!.name, req.user!.role, `behaviour_v2.${decision}`, 'behaviour_removal_fee', reqItem.id, `${reqItem.studentName} · ${reqItem.amountEtb} ETB`, reqItem.schoolId);
    writeDb(db);
    res.json({ removalRequest: reqItem, record: removedRecord });
  },
);

// 15. OWNER / ADMIN ONLY: Direct Removal Override (teachers & students get HTTP 403!)
studentBehaviourRouter.post(
  '/behaviour-records/:recordId/remove',
  authenticate,
  (req: AuthRequest, res) => {
    if (!canRemoveBehaviour(req)) {
      res.status(403).json({
        error: 'Only the Application Owner or an authorized Administrator can remove a behaviour record from Certificates, Report Cards, or Transcripts.',
      });
      return;
    }
    const db = readDb();
    const suite = getSuite(db);
    const rec = suite.records.find((r) => r.id === req.params.recordId);
    if (!rec) {
      res.status(404).json({ error: 'Behaviour record not found.' });
      return;
    }
    if (!isAuthorizedForSchool(req, rec.schoolId)) {
      res.status(403).json({ error: 'Cannot remove records outside your assigned institution.' });
      return;
    }
    const now = new Date().toISOString();
    rec.status = 'removed';
    rec.removedBy = req.user!.name;
    rec.removedByRole = req.user!.role;
    rec.removedAt = now.slice(0, 10);
    rec.removalReason = sanitize(req.body?.reason, 400) || `Removed by ${req.user!.role} (${req.user!.name}).`;
    rec.updatedAt = now;

    syncRecordToLegacyBehaviourNote(db, rec);
    upsertActiveCharacterCertificate(db, suite, rec.studentId, req.user!.name, req.user!.role);

    logSuiteAudit(suite, {
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'record.removed_by_owner_or_admin',
      entityType: 'behaviour_record',
      entityId: rec.id,
      studentId: rec.studentId,
      summary: `Removed "${rec.categoryName}" from ${rec.studentName}'s Certificate, Report Card & Transcript (${rec.removalReason}).`,
    });
    appendAudit(db, req.user!.name, req.user!.role, 'behaviour_v2.removed', 'student_behaviour_record', rec.id, `${rec.studentName}: ${rec.removalReason}`, rec.schoolId);
    writeDb(db);
    res.json({ record: rec });
  },
);

