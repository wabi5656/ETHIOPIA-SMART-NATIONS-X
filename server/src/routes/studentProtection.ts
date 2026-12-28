import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  authenticate,
  beginMfaEnrollment,
  confirmMfaEnrollment,
  CROSS_SCHOOL_ROLES,
  requireVerifiedGlobalOwner,
  verifySensitiveActionMfa,
  verifySensitiveActionPassword,
  type AuthRequest,
} from '../auth.ts';
import {
  authorizeStudentDeletion,
  getStudentProtectionPolicy,
} from '../config/studentProtection.ts';
import {
  appendAudit,
  appendStudentProtectionAudit,
  computeStudentIntegrityHash,
  DATA_DIR,
  decryptSensitiveField,
  encryptSensitiveField,
  ensureStudentProtectionState,
  getStudentProtectionSummary,
  makeId,
  readDb,
  sha256Hex,
  writeDb,
  type PersistedDatabase,
} from '../db.ts';
import type {
  Student,
  StudentDeletionRequest,
  StudentEncryptedBackupRecord,
  UserRole,
} from '../../../src/types/uems.ts';

export const studentProtectionRouter = express.Router();

const BACKUP_VAULT_DIR = path.resolve(DATA_DIR, 'student-vault-backups');
const MAX_AUTO_BACKUPS = 25;

const SOFT_ARCHIVE_ROLES = new Set<UserRole>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
]);

function sanitizeText(value: unknown, maxLen = 280): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isGlobalSuperAdmin(req: AuthRequest): boolean {
  return Boolean(req.user && req.user.role === 'national_admin' && req.user.ownerVerified);
}

function resolveBackupFile(backupId: string): string | null {
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(backupId)) return null;
  if (!fs.existsSync(BACKUP_VAULT_DIR)) {
    fs.mkdirSync(BACKUP_VAULT_DIR, { recursive: true });
  }
  const resolved = path.resolve(BACKUP_VAULT_DIR, `${backupId}.enc.json`);
  if (!resolved.startsWith(BACKUP_VAULT_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function alertGlobalSuperAdmin(
  db: PersistedDatabase,
  title: string,
  message: string,
  relatedStudentId?: string,
  schoolId = 'national',
): void {
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId,
    recipientRole: 'national_admin',
    title,
    message,
    relatedStudentId,
    read: false,
    createdAt: new Date().toISOString().slice(0, 10),
  });
}

export interface EncryptedStudentSnapshotPayload {
  version: 1;
  createdAt: string;
  trigger: StudentEncryptedBackupRecord['trigger'];
  label: string;
  students: Student[];
  nationalIdentities: PersistedDatabase['nationalIdentities'];
  marks: PersistedDatabase['marks'];
  attendance: PersistedDatabase['attendance'];
  behaviourNotes: PersistedDatabase['behaviourNotes'];
  invoices: PersistedDatabase['invoices'];
  documentApprovals: PersistedDatabase['documentApprovals'];
}

export function createEncryptedStudentBackup(
  db: PersistedDatabase,
  params: {
    trigger: StudentEncryptedBackupRecord['trigger'];
    label: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole | 'system';
  },
): StudentEncryptedBackupRecord {
  const state = ensureStudentProtectionState(db);
  const id = makeId('stbkp');
  const nowIso = new Date().toISOString();
  const archivedCount = db.students.filter((s) => s.isArchived || s.status === 'Archived').length;

  const snapshot: EncryptedStudentSnapshotPayload = {
    version: 1,
    createdAt: nowIso,
    trigger: params.trigger,
    label: params.label,
    students: db.students,
    nationalIdentities: db.nationalIdentities,
    marks: db.marks,
    attendance: db.attendance,
    behaviourNotes: db.behaviourNotes,
    invoices: db.invoices,
    documentApprovals: db.documentApprovals,
  };

  const plaintext = JSON.stringify(snapshot);
  const ciphertext = encryptSensitiveField(plaintext);
  const envelope = JSON.stringify({
    alg: 'AES-256-GCM',
    backupId: id,
    createdAt: nowIso,
    ciphertext,
  });
  const sha256Checksum = sha256Hex(envelope);
  const filePath = resolveBackupFile(id);
  if (!filePath) {
    throw new Error('Could not resolve secure backup storage path.');
  }
  fs.writeFileSync(filePath, envelope, 'utf-8');

  const record: StudentEncryptedBackupRecord = {
    id,
    label: params.label,
    createdAt: nowIso,
    createdBy: params.actorName,
    createdByRole: params.actorRole,
    trigger: params.trigger,
    studentCount: db.students.length,
    archivedCount,
    sha256Checksum,
    encryptionAlg: 'AES-256-GCM',
    byteLength: Buffer.byteLength(envelope, 'utf-8'),
    lastVerifiedAt: nowIso,
    lastVerifyStatus: 'valid',
    restoreTestCount: 0,
  };

  state.encryptedBackups.unshift(record);
  if (params.trigger === 'auto_registration') {
    state.lastAutoBackupAt = nowIso;
  }

  // Retain all pre_permanent_delete backups + latest MAX_AUTO_BACKUPS regular backups
  const pinned = state.encryptedBackups.filter((b) => b.trigger === 'pre_permanent_delete');
  const rolling = state.encryptedBackups.filter((b) => b.trigger !== 'pre_permanent_delete');
  const keptRolling = rolling.slice(0, MAX_AUTO_BACKUPS);
  const dropped = rolling.slice(MAX_AUTO_BACKUPS);
  for (const old of dropped) {
    const oldPath = resolveBackupFile(old.id);
    if (oldPath && fs.existsSync(oldPath)) {
      try {
        fs.unlinkSync(oldPath);
      } catch {
        // ignore cleanup failure
      }
    }
  }
  state.encryptedBackups = [...pinned, ...keptRolling].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  appendStudentProtectionAudit(db, {
    action: 'BACKUP_CREATED',
    actorId: params.actorId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    reason: `${params.label} (${params.trigger})`,
    severity: 'info',
    details: `${db.students.length} student record(s) encrypted with AES-256-GCM · SHA-256 ${sha256Checksum.slice(0, 12)}…`,
  });

  return record;
}

function readAndDecryptBackup(record: StudentEncryptedBackupRecord): {
  ok: boolean;
  status: 'valid' | 'corrupted' | 'missing';
  snapshot?: EncryptedStudentSnapshotPayload;
  error?: string;
} {
  const filePath = resolveBackupFile(record.id);
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, status: 'missing', error: 'Encrypted backup file not found in vault.' };
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  const computedHash = sha256Hex(raw);
  if (computedHash !== record.sha256Checksum) {
    return {
      ok: false,
      status: 'corrupted',
      error: 'Backup integrity check failed: SHA-256 checksum mismatch.',
    };
  }
  try {
    const envelope = JSON.parse(raw) as { ciphertext?: string };
    if (!envelope?.ciphertext) {
      return { ok: false, status: 'corrupted', error: 'Invalid encrypted backup envelope.' };
    }
    const decrypted = decryptSensitiveField(envelope.ciphertext);
    if (!decrypted) {
      return {
        ok: false,
        status: 'corrupted',
        error: 'Unable to decrypt backup payload (encryption key changed or payload altered).',
      };
    }
    const snapshot = JSON.parse(decrypted) as EncryptedStudentSnapshotPayload;
    if (!Array.isArray(snapshot?.students)) {
      return { ok: false, status: 'corrupted', error: 'Decrypted backup payload is malformed.' };
    }
    return { ok: true, status: 'valid', snapshot };
  } catch {
    return { ok: false, status: 'corrupted', error: 'Backup payload could not be parsed.' };
  }
}

function canSoftArchiveInSchool(req: AuthRequest, schoolId: string): boolean {
  if (!req.user) return false;
  if (!SOFT_ARCHIVE_ROLES.has(req.user.role)) return false;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === schoolId;
}

export function logAndBlockUnauthorizedStudentDeletion(
  req: AuthRequest,
  target: Student | undefined,
  attemptedAction: string,
): void {
  const db = readDb();
  const actorName = req.user?.name || 'Anonymous';
  const actorRole = req.user?.role || 'viewer';
  const actorId = req.user?.sub || 'unknown';
  const reason = `Unauthorized ${attemptedAction} attempt blocked by Permanent Student Protection policy.`;

  appendStudentProtectionAudit(db, {
    action: 'UNAUTHORIZED_DELETE_BLOCKED',
    studentId: target?.id,
    studentUuid: target?.studentUuid,
    studentCode: target?.studentCode,
    studentName: target?.fullName,
    schoolId: target?.schoolId,
    actorId,
    actorName,
    actorRole,
    reason,
    ipHint: req.ip || undefined,
    blocked: true,
    severity: 'critical',
    details: `${req.method} ${req.originalUrl}`,
  });

  alertGlobalSuperAdmin(
    db,
    'SECURITY ALERT: Unauthorized Student Deletion Attempt',
    `${actorName} (${actorRole}) tried to delete ${target ? `${target.fullName} (${target.studentCode})` : 'a student record'}. Action was blocked and logged.`,
    target?.id,
    target?.schoolId || 'national',
  );

  appendAudit(
    db,
    actorName,
    actorRole,
    'student.unauthorized_delete_blocked',
    'student',
    target?.id || 'unknown',
    `${attemptedAction} blocked`,
    target?.schoolId,
  );
  writeDb(db);
}

// 1. Overview Dashboard
studentProtectionRouter.get(
  '/student-protection/overview',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureStudentProtectionState(db);
    const superAdmin = isGlobalSuperAdmin(req);
    const isAdminViewer = superAdmin || SOFT_ARCHIVE_ROLES.has(req.user!.role) || req.user!.role === 'registrar';

    if (!isAdminViewer) {
      res.status(403).json({
        error: 'Only authorized administrators can access the Student Record Protection Dashboard.',
      });
      return;
    }

    const canCrossSchool = CROSS_SCHOOL_ROLES.has(req.user!.role);
    const schoolFilter = !canCrossSchool && req.user!.schoolId ? req.user!.schoolId : null;

    const scopedStudents = schoolFilter
      ? db.students.filter((s) => s.schoolId === schoolFilter)
      : db.students;
    const archivedStudents = scopedStudents.filter((s) => s.isArchived || s.status === 'Archived');
    const activeStudents = scopedStudents.filter((s) => !s.isArchived && s.status !== 'Archived');

    const deletionRequests = schoolFilter
      ? state.deletionRequests.filter((r) => r.schoolId === schoolFilter)
      : state.deletionRequests;

    const auditEntries = superAdmin
      ? state.auditEntries.slice(0, 200)
      : state.auditEntries
          .filter((e) => !schoolFilter || e.schoolId === schoolFilter)
          .slice(0, 100);

    const securityAlerts = auditEntries.filter((e) => e.blocked || e.severity === 'critical');

    res.json({
      isGlobalSuperAdmin: superAdmin,
      mfaEnabled: Boolean(db.mfaCredential?.enabled),
      summary: {
        ...getStudentProtectionSummary(db),
        totalRegistered: scopedStudents.length,
        activeCount: activeStudents.length,
        archivedCount: archivedStudents.length,
        pendingDeletionRequests: deletionRequests.filter((r) => r.status === 'pending_super_admin').length,
        blockedAttemptsCount: securityAlerts.filter((e) => e.blocked).length,
      },
      archivedStudents,
      activeStudents: activeStudents.map((s) => ({
        id: s.id,
        studentUuid: s.studentUuid,
        studentCode: s.studentCode,
        fullName: s.fullName,
        schoolId: s.schoolId,
        gradeLevel: s.gradeLevel,
        section: s.section,
        enrollmentDate: s.enrollmentDate,
        status: s.status,
        integrityHash: s.integrityHash || computeStudentIntegrityHash(s),
        protectedFieldsLocked: s.protectedFieldsLocked !== false,
      })),
      deletionRequests,
      auditEntries,
      securityAlerts,
      encryptedBackups: superAdmin ? state.encryptedBackups : [],
      autoBackupEnabled: state.autoBackupEnabled,
      policy: getStudentProtectionPolicy(),
    });
  },
);

// 2. Soft Archive (NO hard delete!)
studentProtectionRouter.post(
  '/student-protection/students/:id/archive',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }
    const target = db.students[idx];
    if (!canSoftArchiveInSchool(req, target.schoolId)) {
      logAndBlockUnauthorizedStudentDeletion(req, target, 'soft_archive');
      res.status(403).json({
        error: 'Unauthorized. This archive attempt has been blocked, logged, and reported to the Global Super Admin.',
      });
      return;
    }

    const reason = sanitizeText(req.body?.reason, 300);
    if (reason.length < 5) {
      res.status(400).json({ error: 'A clear archive reason (at least 5 characters) is required.' });
      return;
    }
    if (target.isArchived || target.status === 'Archived') {
      res.status(409).json({ error: 'Student record is already archived.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const updated: Student = {
      ...target,
      previousStatus: target.status,
      status: 'Archived',
      isArchived: true,
      archivedAt: nowIso,
      archivedBy: req.user!.name,
      archivedByRole: req.user!.role,
      archiveReason: reason,
    };
    db.students[idx] = updated;

    appendStudentProtectionAudit(db, {
      action: 'STUDENT_SOFT_ARCHIVED',
      studentId: updated.id,
      studentUuid: updated.studentUuid,
      studentCode: updated.studentCode,
      studentName: updated.fullName,
      schoolId: updated.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason,
      severity: 'warning',
      details: `Original status (${target.status}) and all linked marks/attendance/identity records preserved.`,
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'student.soft_archived',
      'student',
      updated.id,
      `${updated.fullName} · ${reason}`,
      updated.schoolId,
    );
    writeDb(db);
    res.json({ archived: true, permanentlyDeleted: false, student: updated });
  },
);

// 3. Restore Archived Student (Global Super Admin only)
studentProtectionRouter.post(
  '/student-protection/students/:id/restore',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }
    const target = db.students[idx];
    if (!target.isArchived && target.status !== 'Archived') {
      res.status(400).json({ error: 'Student record is not currently archived.' });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 300) || 'Restored by Global Super Admin.';
    const restoredStatus =
      target.previousStatus && target.previousStatus !== 'Archived'
        ? target.previousStatus
        : 'Active';

    const updated: Student = {
      ...target,
      status: restoredStatus,
      isArchived: false,
      archivedAt: undefined,
      archivedBy: undefined,
      archivedByRole: undefined,
      archiveReason: undefined,
      previousStatus: undefined,
    };
    db.students[idx] = updated;

    const state = ensureStudentProtectionState(db);
    state.deletionRequests = state.deletionRequests.map((r) =>
      r.studentId === target.id && r.status === 'pending_super_admin'
        ? { ...r, status: 'restored', reviewedBy: req.user!.name, reviewedById: req.user!.sub, reviewedAt: new Date().toISOString(), reviewReason: reason }
        : r,
    );

    appendStudentProtectionAudit(db, {
      action: 'STUDENT_RESTORED',
      studentId: updated.id,
      studentUuid: updated.studentUuid,
      studentCode: updated.studentCode,
      studentName: updated.fullName,
      schoolId: updated.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason,
      severity: 'info',
      details: `Restored to status: ${restoredStatus}`,
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'student.restored',
      'student',
      updated.id,
      `${updated.fullName} -> ${restoredStatus}`,
      updated.schoolId,
    );
    writeDb(db);
    res.json({ restored: true, student: updated });
  },
);

// 4. Step 1 of Two-Step Deletion Approval: Request Permanent Deletion (auto soft-archives!)
studentProtectionRouter.post(
  '/student-protection/students/:id/deletion-request',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }
    const target = db.students[idx];
    if (!canSoftArchiveInSchool(req, target.schoolId)) {
      logAndBlockUnauthorizedStudentDeletion(req, target, 'deletion_request');
      res.status(403).json({
        error: 'Unauthorized. This deletion request was blocked, logged, and reported to the Global Super Admin.',
      });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 400);
    if (reason.length < 8) {
      res.status(400).json({ error: 'Provide a detailed reason (at least 8 characters) for requesting permanent deletion.' });
      return;
    }

    const state = ensureStudentProtectionState(db);
    const existingPending = state.deletionRequests.find(
      (r) => r.studentId === target.id && r.status === 'pending_super_admin',
    );
    if (existingPending) {
      res.status(409).json({
        error: 'A pending deletion request already exists for this student awaiting Global Super Admin review.',
        request: existingPending,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    // Step 1 always soft-archives immediately to protect against accidental deletion
    if (!target.isArchived && target.status !== 'Archived') {
      db.students[idx] = {
        ...target,
        previousStatus: target.status,
        status: 'Archived',
        isArchived: true,
        archivedAt: nowIso,
        archivedBy: req.user!.name,
        archivedByRole: req.user!.role,
        archiveReason: `Deletion request submitted: ${reason}`,
      };
    }

    const requestRecord: StudentDeletionRequest = {
      id: makeId('dreq'),
      studentId: target.id,
      studentUuid: target.studentUuid,
      studentCode: target.studentCode,
      studentName: target.fullName,
      schoolId: target.schoolId,
      requestedBy: req.user!.name,
      requestedById: req.user!.sub,
      requestedByRole: req.user!.role,
      reason,
      status: 'pending_super_admin',
      createdAt: nowIso,
    };

    state.deletionRequests.unshift(requestRecord);

    appendStudentProtectionAudit(db, {
      action: 'DELETION_REQUESTED',
      studentId: target.id,
      studentUuid: target.studentUuid,
      studentCode: target.studentCode,
      studentName: target.fullName,
      schoolId: target.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason,
      severity: 'warning',
      details: `Step 1 submitted (record soft-archived). Awaiting Global Super Admin password + MFA approval.`,
    });

    alertGlobalSuperAdmin(
      db,
      'Two-Step Student Deletion Request Pending',
      `${req.user!.name} (${req.user!.role}) requested permanent deletion of ${target.fullName} (${target.studentCode}). Reason: ${reason}`,
      target.id,
      target.schoolId,
    );

    writeDb(db);
    res.status(201).json({
      request: requestRecord,
      student: db.students[idx],
      permanentlyDeleted: false,
    });
  },
);

// 5. Reject Deletion Request (Global Super Admin only)
studentProtectionRouter.post(
  '/student-protection/deletion-requests/:requestId/reject',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureStudentProtectionState(db);
    const reqIdx = state.deletionRequests.findIndex((r) => r.id === req.params.requestId);
    if (reqIdx === -1) {
      res.status(404).json({ error: 'Deletion request not found.' });
      return;
    }
    const item = state.deletionRequests[reqIdx];
    if (item.status !== 'pending_super_admin') {
      res.status(409).json({ error: `Request is already ${item.status}.` });
      return;
    }
    const reviewReason = sanitizeText(req.body?.reason, 300) || 'Rejected by Global Super Admin.';
    state.deletionRequests[reqIdx] = {
      ...item,
      status: 'rejected',
      reviewedBy: req.user!.name,
      reviewedById: req.user!.sub,
      reviewedAt: new Date().toISOString(),
      reviewReason,
    };

    appendStudentProtectionAudit(db, {
      action: 'DELETION_REQUEST_REJECTED',
      studentId: item.studentId,
      studentUuid: item.studentUuid,
      studentCode: item.studentCode,
      studentName: item.studentName,
      schoolId: item.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason: reviewReason,
      severity: 'info',
    });

    writeDb(db);
    res.json({ request: state.deletionRequests[reqIdx] });
  },
);

// 6. Step 2 (FINAL): Approve Permanent Deletion (Global Super Admin + Password + MFA + Confirm Phrase + Pre-Delete Encrypted Backup)
studentProtectionRouter.post(
  '/student-protection/deletion-requests/:requestId/approve-permanent-delete',
  authenticate,
  (req: AuthRequest, res) => {
    if (!isGlobalSuperAdmin(req)) {
      const dbRead = readDb();
      const pending = ensureStudentProtectionState(dbRead).deletionRequests.find(
        (r) => r.id === req.params.requestId,
      );
      const target = pending ? dbRead.students.find((s) => s.id === pending.studentId) : undefined;
      logAndBlockUnauthorizedStudentDeletion(req, target, 'approve_permanent_delete');
      res.status(403).json({
        error: 'Only the verified GLOBAL SUPER ADMIN can authorize permanent deletion. This attempt has been blocked and reported.',
      });
      return;
    }

    const db = readDb();
    const state = ensureStudentProtectionState(db);
    const reqIdx = state.deletionRequests.findIndex((r) => r.id === req.params.requestId);
    if (reqIdx === -1) {
      res.status(404).json({ error: 'Deletion request not found.' });
      return;
    }
    const item = state.deletionRequests[reqIdx];
    if (item.status !== 'pending_super_admin') {
      res.status(409).json({ error: `Deletion request has already been processed (${item.status}).` });
      return;
    }

    const confirmPhrase = sanitizeText(req.body?.confirmPhrase, 120);
    const expectedPhrase = `PERMANENTLY DELETE ${item.studentCode}`;
    if (confirmPhrase !== expectedPhrase) {
      res.status(400).json({
        error: `Explicit confirmation phrase mismatch. Type exactly: ${expectedPhrase}`,
      });
      return;
    }

    const reviewReason = sanitizeText(req.body?.reason, 400);
    if (reviewReason.length < 8) {
      res.status(400).json({ error: 'A detailed authorization reason (at least 8 characters) is required.' });
      return;
    }

    const pwCheck = verifySensitiveActionPassword(req.user!, String(req.body?.password || ''));
    if (!pwCheck.ok) {
      res.status(401).json({ error: pwCheck.error });
      return;
    }

    const mfaCheck = verifySensitiveActionMfa(String(req.body?.mfaCode || ''));
    if (!mfaCheck.ok) {
      res.status(mfaCheck.status || 401).json({ error: mfaCheck.error });
      return;
    }

    try {
      authorizeStudentDeletion(
        {
          role: req.user!.role,
          ownerVerified: req.user!.ownerVerified,
          mfaVerified: true,
        },
        item.studentId,
        reviewReason,
      );
    } catch (policyErr) {
      res.status(403).json({
        error: policyErr instanceof Error ? policyErr.message : 'ACCESS DENIED',
      });
      return;
    }

    const target = db.students.find((s) => s.id === item.studentId);
    if (!target) {
      res.status(404).json({ error: 'Student record no longer exists in main database.' });
      return;
    }

    // Create mandatory AES-256-GCM encrypted backup snapshot BEFORE removing record
    const snapshotRecord = createEncryptedStudentBackup(db, {
      trigger: 'pre_permanent_delete',
      label: `Pre-Delete Snapshot: ${target.fullName} (${target.studentCode})`,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
    });

    const nowIso = new Date().toISOString();
    // Execute authorized permanent deletion across linked records
    db.students = db.students.filter((s) => s.id !== target.id);
    db.nationalIdentities = db.nationalIdentities.filter((n) => n.studentUuid !== target.studentUuid);
    db.transfers = db.transfers.filter((t) => t.studentUuid !== target.studentUuid);
    db.invoices = db.invoices.filter((inv) => inv.studentId !== target.id);
    db.attendance = db.attendance.filter((att) => att.studentId !== target.id);
    db.marks = db.marks.filter((m) => m.studentId !== target.id);
    db.behaviourNotes = db.behaviourNotes.filter((b) => b.studentId !== target.id);
    db.documentApprovals = db.documentApprovals.filter((a) => a.studentId !== target.id);
    db.biometricConsents = db.biometricConsents.filter((c) => c.studentId !== target.id);
    db.studentBiometrics = db.studentBiometrics.filter((b) => b.studentId !== target.id);

    state.deletionRequests[reqIdx] = {
      ...item,
      status: 'approved_permanently_deleted',
      reviewedBy: req.user!.name,
      reviewedById: req.user!.sub,
      reviewedAt: nowIso,
      reviewReason,
      passwordVerifiedAt: nowIso,
      mfaVerifiedAt: nowIso,
      snapshotBackupId: snapshotRecord.id,
    };

    appendStudentProtectionAudit(db, {
      action: 'PERMANENT_DELETE_APPROVED',
      studentId: target.id,
      studentUuid: target.studentUuid,
      studentCode: target.studentCode,
      studentName: target.fullName,
      schoolId: target.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason: reviewReason,
      severity: 'critical',
      details: `Verified via Password + MFA. Pre-delete encrypted backup created: ${snapshotRecord.id}`,
    });

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'student.permanently_deleted_with_mfa',
      'student',
      target.id,
      `${target.fullName} (${target.studentCode}) · Backup ${snapshotRecord.id}`,
      target.schoolId,
    );

    writeDb(db);
    res.json({
      permanentlyDeleted: true,
      request: state.deletionRequests[reqIdx],
      snapshotBackup: snapshotRecord,
    });
  },
);

// 7. Create Encrypted Backup Manually (Global Super Admin)
studentProtectionRouter.post(
  '/student-protection/backups',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const label =
      sanitizeText(req.body?.label, 120) ||
      `Manual Vault Backup (${new Date().toISOString().slice(0, 10)})`;
    const backup = createEncryptedStudentBackup(db, {
      trigger: 'manual',
      label,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
    });
    writeDb(db);
    res.status(201).json({ backup });
  },
);

// 8. Verify Encrypted Backup Integrity (Restoration Dry-Run Test)
studentProtectionRouter.post(
  '/student-protection/backups/:id/verify',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureStudentProtectionState(db);
    const bIdx = state.encryptedBackups.findIndex((b) => b.id === req.params.id);
    if (bIdx === -1) {
      res.status(404).json({ error: 'Encrypted backup record not found.' });
      return;
    }
    const record = state.encryptedBackups[bIdx];
    const check = readAndDecryptBackup(record);
    const nowIso = new Date().toISOString();

    state.encryptedBackups[bIdx] = {
      ...record,
      lastVerifiedAt: nowIso,
      lastVerifyStatus: check.status,
      restoreTestCount: record.restoreTestCount + 1,
    };

    appendStudentProtectionAudit(db, {
      action: 'BACKUP_VERIFIED',
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason: `Restoration dry-run verification for ${record.label}`,
      severity: check.ok ? 'info' : 'critical',
      details: check.ok
        ? `Valid AES-256-GCM decryption · ${check.snapshot?.students.length || 0} student(s) readable.`
        : check.error,
    });

    writeDb(db);
    res.json({
      valid: check.ok,
      status: check.status,
      studentCount: check.snapshot?.students.length ?? null,
      error: check.error,
      backup: state.encryptedBackups[bIdx],
    });
  },
);

// 9. Restore Missing/Deleted Students from Encrypted Backup (Global Super Admin + Password Verification)
studentProtectionRouter.post(
  '/student-protection/backups/:id/restore',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const pwCheck = verifySensitiveActionPassword(req.user!, String(req.body?.password || ''));
    if (!pwCheck.ok) {
      res.status(401).json({ error: pwCheck.error });
      return;
    }
    const reason = sanitizeText(req.body?.reason, 300) || 'Recovered student records from encrypted backup.';

    const db = readDb();
    const state = ensureStudentProtectionState(db);
    const record = state.encryptedBackups.find((b) => b.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Encrypted backup record not found.' });
      return;
    }

    const check = readAndDecryptBackup(record);
    if (!check.ok || !check.snapshot) {
      res.status(400).json({ error: check.error || 'Backup could not be decrypted for recovery.' });
      return;
    }

    const existingIds = new Set(db.students.map((s) => s.id));
    let restoredStudentsCount = 0;
    for (const s of check.snapshot.students) {
      if (!existingIds.has(s.id)) {
        db.students.unshift({
          ...s,
          integrityHash: s.integrityHash || computeStudentIntegrityHash(s),
          protectedFieldsLocked: true,
        });
        existingIds.add(s.id);
        restoredStudentsCount += 1;
      }
    }

    const existingNidUuids = new Set(db.nationalIdentities.map((n) => n.studentUuid));
    for (const n of check.snapshot.nationalIdentities || []) {
      if (!existingNidUuids.has(n.studentUuid)) {
        db.nationalIdentities.push(n);
      }
    }

    const existingMarkIds = new Set(db.marks.map((m) => m.id));
    for (const m of check.snapshot.marks || []) {
      if (!existingMarkIds.has(m.id)) db.marks.push(m);
    }

    const existingAttIds = new Set(db.attendance.map((a) => a.id));
    for (const a of check.snapshot.attendance || []) {
      if (!existingAttIds.has(a.id)) db.attendance.push(a);
    }

    appendStudentProtectionAudit(db, {
      action: 'BACKUP_RESTORED',
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason,
      severity: 'warning',
      details: `Backup ${record.id}: recovered ${restoredStudentsCount} missing student record(s) without overwriting newer registrations.`,
    });
    writeDb(db);
    res.json({ restored: true, restoredStudentsCount, backupId: record.id });
  },
);

// 10. Check Integrity Hash on Every Student Record (Tamper Detection)
studentProtectionRouter.post(
  '/student-protection/verify-integrity',
  authenticate,
  requireVerifiedGlobalOwner,
  (_req: AuthRequest, res) => {
    const db = readDb();
    const checked = db.students.map((s) => {
      const expected = computeStudentIntegrityHash(s);
      const actual = s.integrityHash || expected;
      return {
        id: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        valid: expected === actual,
        expectedHash: expected,
        actualHash: actual,
      };
    });
    const mismatches = checked.filter((c) => !c.valid);
    res.json({
      totalChecked: checked.length,
      validCount: checked.length - mismatches.length,
      mismatchCount: mismatches.length,
      mismatches,
    });
  },
);

// 11. Convenience MFA Enrollment Endpoints for Global Super Admin inside Protection Dashboard
studentProtectionRouter.post(
  '/student-protection/mfa/enroll',
  authenticate,
  requireVerifiedGlobalOwner,
  (_req: AuthRequest, res) => {
    res.json(beginMfaEnrollment());
  },
);

studentProtectionRouter.post(
  '/student-protection/mfa/verify-enroll',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const code = sanitizeText(req.body?.code, 12);
    const result = confirmMfaEnrollment(code);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const db = readDb();
    appendAudit(db, req.user!.name, req.user!.role, 'auth.mfa_enabled', 'auth', 'national_admin');
    writeDb(db);
    res.json({ ok: true, mfaEnabled: true });
  },
);
