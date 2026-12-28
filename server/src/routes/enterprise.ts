import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  allow,
  authenticate,
  CROSS_SCHOOL_ROLES,
  getAuthSecurityTelemetry,
  requireVerifiedGlobalOwner,
  type AuthRequest,
} from '../auth.ts';
import {
  appendAudit,
  buildDefaultEnterpriseData,
  DATA_DIR,
  DB_FILE,
  makeId,
  readDb,
  sha256Hex,
  verifyAuditChain,
  writeDb,
} from '../db.ts';
import type {
  DeveloperFeatureRecord,
  DeveloperMemberRecord,
  DeveloperPortalRole,
  DigitalDocumentRecord,
  DocumentVerificationStatus,
  EnterpriseBackupRecord,
  EnterpriseData,
  FeatureApprovalStage,
  IdentityInvestigationStatus,
  InstitutionAdminAssignment,
  InstitutionAdminTier,
  InstitutionalPolicyConfig,
  SecurityIncidentRecord,
  SmartIdentityInvestigationRecord,
  TranscriptExtractionDraft,
  UserRole,
} from '../../../src/types/uems.ts';

export const enterpriseRouter = express.Router();

const ADMIN_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
] as const;

const STAFF_ROLES = [
  ...ADMIN_ROLES,
  'registrar',
  'teacher',
  'exam_officer',
  'finance',
] as const;

const ALLOWED_DOC_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'jpg',
  'jpeg',
  'png',
  'xls',
  'xlsx',
  'txt',
]);

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

const MAX_DOC_BYTES = 4 * 1024 * 1024; // 4 MB decoded limit for preview sandbox

const FEATURE_STAGES: FeatureApprovalStage[] = [
  'feature_submitted',
  'initial_review',
  'technical_review',
  'security_review',
  'compatibility_testing',
  'performance_testing',
  'final_approval',
  'production_deployment',
  'user_notification',
  'feature_activation',
];

const DEVELOPER_ROLES = new Set<DeveloperPortalRole>([
  'global_platform_owner',
  'chief_technical_admin',
  'authorized_developer',
  'feature_reviewer',
  'security_auditor',
  'release_manager',
]);

const BACKUP_DIR = path.join(DATA_DIR, 'enterprise-backups');

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getSlice(db: ReturnType<typeof readDb>): EnterpriseData {
  if (!db.enterprise) {
    db.enterprise = buildDefaultEnterpriseData(db.schools);
  }
  return db.enterprise;
}

function canAccessSchool(req: AuthRequest, targetSchoolId: string): boolean {
  if (!req.user) return false;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === targetSchoolId;
}

function safeBackupPath(fileName: string): string | null {
  const clean = path.basename(fileName);
  if (!clean || clean !== fileName || !/^[a-zA-Z0-9._-]+\.json$/.test(clean)) return null;
  const resolved = path.resolve(BACKUP_DIR, clean);
  if (!resolved.startsWith(BACKUP_DIR + path.sep)) return null;
  return resolved;
}

function maskEmail(email?: string): string {
  if (!email || !email.includes('@')) return '***';
  const [user, dom] = email.split('@');
  return `${user.slice(0, 2)}***@${dom}`;
}

function maskPhone(phone?: string): string {
  if (!phone) return '***';
  const digits = phone.replace(/\s+/g, '');
  if (digits.length < 4) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-2)}`;
}

// ---------------------------------------------------------------------------
// 1. LIVE GLOBAL MONITORING, AUDIT CHAIN VERIFICATION & SYSTEM HEALTH
// ---------------------------------------------------------------------------

enterpriseRouter.get(
  '/enterprise/monitoring',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const sec = getAuthSecurityTelemetry();
    const chain = verifyAuditChain(db.auditLogs);
    const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);

    const visibleSchools = canCross
      ? db.schools
      : db.schools.filter((s) => s.id === req.user!.schoolId);
    const dbSizeBytes = fs.existsSync(DB_FILE) ? fs.statSync(DB_FILE).size : 0;
    const activeAttendanceSessions = (db.smartAttendanceSessions || []).filter(
      (s) => s.status === 'active',
    ).length;
    const openIncidents = ent.securityIncidents.filter(
      (i) => i.status === 'open' || i.status === 'investigating',
    ).length;
    const pendingInvestigations = ent.identityInvestigations.filter(
      (i) => i.status !== 'resolved' && i.status !== 'false_alarm',
    ).length;

    res.json({
      runtimeHonestyNote:
        'Metrics reflect the live single-node Express + JSON store sandbox. Multi-region PostgreSQL/Redis replication, horizontal Kubernetes load balancers, and external penetration testing are production deployment requirements.',
      institutions: {
        total: visibleSchools.length,
        active: visibleSchools.filter((s) => s.status === 'active').length,
      },
      users: {
        totalAccounts: canCross
          ? db.userAccounts.length
          : db.userAccounts.filter((u) => !u.schoolId || u.schoolId === req.user!.schoolId).length,
        activeAccounts: db.userAccounts.filter((u) => u.status === 'active').length,
        activeSessions: sec.activeSessionCount,
        onlineAdmins: sec.onlineAdminCount,
      },
      security: {
        failedLoginAttempts: sec.failedLoginAttempts,
        lockedAccountsCount: sec.currentlyLockedKeys,
        mfaEnabledWorkspace: Boolean(db.mfaCredential?.enabled),
        openSecurityIncidents: openIncidents,
        pendingIdentityInvestigations: pendingInvestigations,
        auditChain: chain,
      },
      health: {
        apiStatus: 'healthy',
        databaseStatus: fs.existsSync(DB_FILE) ? 'healthy' : 'initializing',
        storageBytes: dbSizeBytes,
        storageMb: Number((dbSizeBytes / (1024 * 1024)).toFixed(3)),
        activeAttendanceSessions,
        backupCount: ent.backups.length,
        lastBackupAt: ent.backups[0]?.createdAt || null,
        uptimeSeconds: Math.floor(process.uptime()),
      },
      ownerVerified: Boolean(req.user!.role === 'national_admin' && req.user!.ownerVerified),
    });
  },
);

enterpriseRouter.get(
  '/enterprise/audit/verify',
  authenticate,
  allow(...ADMIN_ROLES),
  (_req, res) => {
    const db = readDb();
    res.json(verifyAuditChain(db.auditLogs));
  },
);

// ---------------------------------------------------------------------------
// 2. PER-INSTITUTION ADMINISTRATOR STRUCTURE & MULTI-TENANT POLICIES
// ---------------------------------------------------------------------------

enterpriseRouter.get(
  '/enterprise/institution-admins',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
    const admins = ent.institutionAdmins.filter(
      (a) => canCross || a.schoolId === req.user!.schoolId,
    );
    const policies = ent.institutionalPolicies.filter(
      (p) => canCross || p.schoolId === req.user!.schoolId,
    );
    res.json({ institutionAdmins: admins, institutionalPolicies: policies });
  },
);

enterpriseRouter.post(
  '/enterprise/institution-admins',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const schoolId = sanitizeText(req.body?.schoolId, 64) || req.user!.schoolId || db.schools[0]?.id || '';
    const school = db.schools.find((s) => s.id === schoolId);
    if (!school) {
      res.status(404).json({ error: 'Target institution not found.' });
      return;
    }
    if (!canAccessSchool(req, schoolId)) {
      res.status(403).json({ error: 'Cannot manage administrators for another institution.' });
      return;
    }
    const adminTier = (
      ['institution_admin', 'assistant_admin', 'department_admin', 'staff_manager'].includes(
        req.body?.adminTier,
      )
        ? req.body.adminTier
        : 'assistant_admin'
    ) as InstitutionAdminTier;

    // Only the verified Global Owner can assign top-level institution_admin
    if (
      adminTier === 'institution_admin' &&
      !(req.user!.role === 'national_admin' && req.user!.ownerVerified)
    ) {
      res.status(403).json({
        error: 'Only the verified Global Super Administrator may assign a top-level Institution Administrator.',
      });
      return;
    }

    const username = sanitizeText(req.body?.username, 64).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 140);
    const department = sanitizeText(req.body?.department, 120) || undefined;
    const rawPerms: unknown[] = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
    const permissions = rawPerms
      .filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
      .slice(0, 20);

    if (!username || !fullName) {
      res.status(400).json({ error: 'username and fullName are required.' });
      return;
    }
    if (ent.institutionAdmins.some((a) => a.schoolId === schoolId && a.username === username)) {
      res.status(409).json({ error: `Administrator "${username}" is already assigned to ${school.name}.` });
      return;
    }

    const now = new Date().toISOString().slice(0, 10);
    const record: InstitutionAdminAssignment = {
      id: makeId('iadm'),
      schoolId,
      schoolName: school.name,
      username,
      fullName,
      adminTier,
      department,
      permissions: permissions.length ? permissions : ['students', 'teachers', 'academics'],
      status: 'active',
      assignedBy: req.user!.name,
      createdAt: now,
      updatedAt: now,
    };
    ent.institutionAdmins.unshift(record);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'institution_admin.assigned',
      'institution_admin',
      record.id,
      `${username} (${adminTier}) @ ${school.name}`,
      schoolId,
    );
    writeDb(db);
    res.status(201).json({ admin: record });
  },
);

enterpriseRouter.patch(
  '/enterprise/institution-admins/:id',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const record = ent.institutionAdmins.find((a) => a.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Institution administrator record not found.' });
      return;
    }
    if (!canAccessSchool(req, record.schoolId)) {
      res.status(403).json({ error: 'Cannot modify administrators of another institution.' });
      return;
    }
    if (req.body?.status === 'active' || req.body?.status === 'suspended') {
      record.status = req.body.status;
    }
    if (Array.isArray(req.body?.permissions)) {
      record.permissions = (req.body.permissions as unknown[])
        .filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
        .slice(0, 20);
    }
    record.updatedAt = new Date().toISOString().slice(0, 10);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'institution_admin.updated',
      'institution_admin',
      record.id,
      `status=${record.status}`,
      record.schoolId,
    );
    writeDb(db);
    res.json({ admin: record });
  },
);

enterpriseRouter.put(
  '/enterprise/institutional-policies/:schoolId',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const school = db.schools.find((s) => s.id === req.params.schoolId);
    if (!school) {
      res.status(404).json({ error: 'Institution not found.' });
      return;
    }
    if (!canAccessSchool(req, school.id)) {
      res.status(403).json({ error: 'Cannot update settings for another institution.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const existingIdx = ent.institutionalPolicies.findIndex((p) => p.schoolId === school.id);
    const policy: InstitutionalPolicyConfig = {
      schoolId: school.id,
      schoolName: school.name,
      countryCode: sanitizeText(req.body?.countryCode, 8).toUpperCase() || 'ET',
      educationSystem: sanitizeText(req.body?.educationSystem, 80) || 'Ethiopian National Curriculum',
      academicCalendar: sanitizeText(req.body?.academicCalendar, 64) || 'Ethiopian (13-Month)',
      gradingSystem: sanitizeText(req.body?.gradingSystem, 64) || 'Percentage / Letter (A-F)',
      currencyCode: sanitizeText(req.body?.currencyCode, 8).toUpperCase() || 'ETB',
      defaultLanguage: sanitizeText(req.body?.defaultLanguage, 8) || 'om',
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };
    if (existingIdx >= 0) ent.institutionalPolicies[existingIdx] = policy;
    else ent.institutionalPolicies.push(policy);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'institutional_policy.updated',
      'institutional_policy',
      school.id,
      `${policy.countryCode} / ${policy.currencyCode} / ${policy.gradingSystem}`,
      school.id,
    );
    writeDb(db);
    res.json({ policy });
  },
);

// ---------------------------------------------------------------------------
// 3. PROFILE ADMINISTRATION MENU PERMISSION TOGGLES (GLOBAL OWNER CONTROL)
// ---------------------------------------------------------------------------

enterpriseRouter.get('/enterprise/profile-menu-permissions', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const role = req.user!.role;
  const schoolId = req.user!.schoolId;
  const isOwner = role === 'national_admin' && req.user!.ownerVerified;

  const permissions = ent.profileMenuPermissions.map((perm) => ({
    ...perm,
    visibleToCurrentUser:
      isOwner ||
      (perm.enabledGlobally &&
        perm.allowedRoles.includes(role) &&
        (!schoolId || !perm.disabledSchoolIds.includes(schoolId))),
  }));
  res.json({ permissions });
});

enterpriseRouter.put(
  '/enterprise/profile-menu-permissions/:menuKey',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const item = ent.profileMenuPermissions.find((p) => p.menuKey === req.params.menuKey);
    if (!item) {
      res.status(404).json({ error: 'Profile menu permission key not found.' });
      return;
    }
    if (typeof req.body?.enabledGlobally === 'boolean') {
      item.enabledGlobally = req.body.enabledGlobally;
    }
    if (Array.isArray(req.body?.disabledSchoolIds)) {
      item.disabledSchoolIds = (req.body.disabledSchoolIds as unknown[])
        .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0);
    }
    if (Array.isArray(req.body?.allowedRoles)) {
      item.allowedRoles = (req.body.allowedRoles as unknown[])
        .filter((r: unknown): r is UserRole => typeof r === 'string' && r.trim().length > 0);
    }
    item.updatedBy = req.user!.name;
    item.updatedAt = new Date().toISOString();
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'profile_menu.permission_updated',
      'profile_menu_permission',
      item.menuKey,
      `enabledGlobally=${item.enabledGlobally}`,
      'national',
    );
    writeDb(db);
    res.json({ permission: item });
  },
);

// ---------------------------------------------------------------------------
// 4. SECURITY INCIDENTS, BACKUP & DISASTER RECOVERY
// ---------------------------------------------------------------------------

enterpriseRouter.get(
  '/enterprise/security-incidents',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
    const incidents = ent.securityIncidents.filter(
      (i) => canCross || !i.schoolId || i.schoolId === req.user!.schoolId,
    );
    res.json({ incidents });
  },
);

enterpriseRouter.post(
  '/enterprise/security-incidents',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const severity = (
      ['low', 'medium', 'high', 'critical'].includes(req.body?.severity)
        ? req.body.severity
        : 'medium'
    ) as SecurityIncidentRecord['severity'];
    const category = sanitizeText(req.body?.category, 64) || 'unauthorized_access';
    const summary = sanitizeText(req.body?.summary, 500);
    if (!summary) {
      res.status(400).json({ error: 'Incident summary is required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const incident: SecurityIncidentRecord = {
      id: makeId('sec'),
      schoolId: req.user!.schoolId || sanitizeText(req.body?.schoolId, 64) || undefined,
      severity,
      category,
      summary,
      status: 'open',
      reportedBy: req.user!.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    ent.securityIncidents.unshift(incident);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'security.incident_reported',
      'security_incident',
      incident.id,
      `[${severity.toUpperCase()}] ${category}: ${summary}`,
      incident.schoolId,
    );
    writeDb(db);
    res.status(201).json({ incident });
  },
);

enterpriseRouter.patch(
  '/enterprise/security-incidents/:id',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const inc = ent.securityIncidents.find((i) => i.id === req.params.id);
    if (!inc) {
      res.status(404).json({ error: 'Security incident not found.' });
      return;
    }
    if (inc.schoolId && !canAccessSchool(req, inc.schoolId)) {
      res.status(403).json({ error: 'Cannot manage security incidents from another institution.' });
      return;
    }
    if (['open', 'investigating', 'resolved', 'dismissed'].includes(req.body?.status)) {
      inc.status = req.body.status;
    }
    if (typeof req.body?.resolutionNote === 'string') {
      inc.resolutionNote = sanitizeText(req.body.resolutionNote, 400);
    }
    if (inc.status === 'resolved' || inc.status === 'dismissed') {
      inc.resolvedBy = req.user!.name;
    }
    inc.updatedAt = new Date().toISOString();
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'security.incident_updated',
      'security_incident',
      inc.id,
      `status=${inc.status}`,
      inc.schoolId,
    );
    writeDb(db);
    res.json({ incident: inc });
  },
);

enterpriseRouter.get(
  '/enterprise/backups',
  authenticate,
  requireVerifiedGlobalOwner,
  (_req, res) => {
    const db = readDb();
    const ent = getSlice(db);
    res.json({ backups: ent.backups });
  },
);

enterpriseRouter.post(
  '/enterprise/backups/create',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
    const label = sanitizeText(req.body?.label, 80) || `Enterprise Snapshot ${new Date().toISOString().slice(0, 10)}`;
    const id = makeId('bkp');
    const fileName = `uems-${id}.json`;
    const targetPath = safeBackupPath(fileName);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid backup file name.' });
      return;
    }
    const payload = JSON.stringify({
      backupId: id,
      label,
      createdAt: new Date().toISOString(),
      schools: db.schools,
      students: db.students,
      teachers: db.teachers,
      attendance: db.attendance,
      marks: db.marks,
      certificates: db.certificates,
    });
    const sha = sha256Hex(payload);
    fs.writeFileSync(targetPath, payload, 'utf-8');
    const record: EnterpriseBackupRecord = {
      id,
      label,
      fileName,
      sizeBytes: Buffer.byteLength(payload, 'utf-8'),
      sha256Hash: sha,
      createdBy: req.user!.name,
      createdAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
    };
    ent.backups.unshift(record);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'enterprise.backup_created',
      'enterprise_backup',
      record.id,
      `${label} (${record.sizeBytes} bytes, sha256=${sha.slice(0, 12)})`,
      'national',
    );
    writeDb(db);
    res.status(201).json({ backup: record });
  },
);

enterpriseRouter.post(
  '/enterprise/backups/:id/verify',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const bkp = ent.backups.find((b) => b.id === req.params.id);
    if (!bkp) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    const targetPath = safeBackupPath(bkp.fileName);
    if (!targetPath || !fs.existsSync(targetPath)) {
      res.status(404).json({ valid: false, error: 'Backup file missing from storage.' });
      return;
    }
    const raw = fs.readFileSync(targetPath, 'utf-8');
    const computed = sha256Hex(raw);
    const valid = computed === bkp.sha256Hash;
    if (valid) {
      bkp.verifiedAt = new Date().toISOString();
      writeDb(db);
    }
    res.json({ valid, expectedHash: bkp.sha256Hash, computedHash: computed, backup: bkp });
  },
);

// ---------------------------------------------------------------------------
// 5. OFFICIAL EMPLOYEE ID VERIFICATION & SMART DOCUMENT UPLOAD / OCR CENTER
// ---------------------------------------------------------------------------

enterpriseRouter.post('/enterprise/employee-id/verify', (req, res) => {
  const db = readDb();
  const rawId = sanitizeText(req.body?.employeeId, 64).toUpperCase();
  if (!rawId) {
    res.status(400).json({ error: 'Please enter your Official Employee ID.' });
    return;
  }

  const emp = (db.universalEmployees || []).find(
    (e) =>
      e.employeeId.toUpperCase() === rawId ||
      e.employeeCode.toUpperCase() === rawId,
  );
  if (emp) {
    res.json({
      found: true,
      source: 'universal_employee_registry',
      requiresAdminVerification: true,
      securityNotice:
        'Entering an Employee ID alone does not activate an account. Administrator or official institutional verification is required before account activation.',
      profilePreview: {
        employeeId: emp.employeeId,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        position: emp.positionTitle,
        department: emp.department,
        institutionName: emp.institutionName,
        employmentStatus: emp.employmentStatus,
        workLocation: `${emp.woreda}, ${emp.zone}, ${emp.region}`,
        maskedEmail: maskEmail(emp.email),
        maskedPhone: maskPhone(emp.phoneNumber),
      },
    });
    return;
  }

  const teacher = db.teachers.find((t) => t.staffCode.toUpperCase() === rawId);
  if (teacher) {
    const school = db.schools.find((s) => s.id === teacher.schoolId);
    res.json({
      found: true,
      source: 'teacher_registry',
      requiresAdminVerification: true,
      securityNotice:
        'Entering an Employee ID alone does not activate an account. Administrator or official institutional verification is required before account activation.',
      profilePreview: {
        employeeId: teacher.staffCode,
        employeeCode: teacher.staffCode,
        fullName: teacher.fullName,
        position: 'Teacher',
        department: teacher.department,
        institutionName: school?.name || 'Registered Institution',
        employmentStatus: teacher.status,
        workLocation: school ? `${school.woreda}, ${school.region}` : 'Registered Campus',
        maskedEmail: maskEmail(teacher.email),
        maskedPhone: '***',
      },
    });
    return;
  }

  res.status(404).json({
    found: false,
    requiresAdminVerification: true,
    error:
      'Official Employee ID was not found in the authorized registry. Submit a manual administrator verification request.',
  });
});

enterpriseRouter.get('/enterprise/documents', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
  const isStaff = (STAFF_ROLES as readonly string[]).includes(req.user!.role);

  const docs = ent.documents
    .filter((d) => {
      if (canCross) return true;
      if (isStaff && (!req.user!.schoolId || d.schoolId === req.user!.schoolId)) return true;
      return d.ownerUserId === req.user!.sub;
    })
    .map(({ storedDataUrl, ...meta }) => ({
      ...meta,
      hasInlinePreview: Boolean(storedDataUrl),
    }));

  res.json({ documents: docs });
});

enterpriseRouter.post('/enterprise/documents', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const title = sanitizeText(req.body?.title, 180);
  const fileName = path.basename(sanitizeText(req.body?.fileName, 180));
  const mimeType = sanitizeText(req.body?.mimeType, 100).toLowerCase();
  const category = (
    [
      'transcript',
      'academic_record',
      'leaving_certificate',
      'transfer_certificate',
      'birth_certificate',
      'identity_doc',
      'passport_photo',
      'qualification',
      'certification',
      'other',
    ].includes(req.body?.category)
      ? req.body.category
      : 'other'
  ) as DigitalDocumentRecord['category'];
  const ownerType = (
    ['student', 'teacher', 'employee', 'institution'].includes(req.body?.ownerType)
      ? req.body.ownerType
      : 'student'
  ) as DigitalDocumentRecord['ownerType'];
  const schoolId = req.user!.schoolId || sanitizeText(req.body?.schoolId, 64) || db.schools[0]?.id || 'sch-001';
  const sourceServer = sanitizeText(req.body?.sourceServer, 200) || undefined;
  const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64.trim() : '';

  if (!title || !fileName) {
    res.status(400).json({ error: 'title and fileName are required.' });
    return;
  }
  const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : '';
  if (!ALLOWED_DOC_EXTENSIONS.has(ext)) {
    res.status(400).json({
      error: `Unsupported file extension ".${ext}". Allowed: PDF, DOC, DOCX, JPG, JPEG, PNG, XLS, XLSX, TXT.`,
    });
    return;
  }
  if (mimeType && !ALLOWED_DOC_MIMES.has(mimeType)) {
    res.status(400).json({ error: `Unsupported MIME type "${mimeType}".` });
    return;
  }

  let decodedBuf = Buffer.from('');
  let storedDataUrl: string | undefined;
  if (contentBase64) {
    const cleanB64 = contentBase64.includes(',') ? contentBase64.split(',')[1] : contentBase64;
    decodedBuf = Buffer.from(cleanB64, 'base64');
    if (decodedBuf.length > MAX_DOC_BYTES) {
      res.status(413).json({ error: 'Document exceeds the 4 MB upload limit.' });
      return;
    }
    const resolvedMime = mimeType || (ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'text/plain');
    storedDataUrl = `data:${resolvedMime};base64,${decodedBuf.toString('base64')}`;
  } else {
    decodedBuf = Buffer.from(`${title}:${fileName}:${Date.now()}`, 'utf-8');
  }

  const hash = crypto.createHash('sha256').update(decodedBuf).digest('hex');
  const duplicate = ent.documents.find((d) => d.schoolId === schoolId && d.sha256Hash === hash);
  const previousVersion = req.body?.previousVersionId
    ? ent.documents.find((d) => d.id === req.body.previousVersionId)
    : undefined;

  const doc: DigitalDocumentRecord = {
    id: makeId('doc'),
    schoolId,
    ownerUserId: req.user!.sub,
    ownerName: sanitizeText(req.body?.ownerName, 140) || req.user!.name,
    ownerType,
    category,
    title,
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    extension: ext,
    sizeBytes: decodedBuf.length,
    sha256Hash: hash,
    version: previousVersion ? previousVersion.version + 1 : 1,
    previousVersionId: previousVersion?.id,
    verificationStatus: 'pending_verification',
    sourceServer,
    storedDataUrl,
    createdAt: new Date().toISOString(),
  };

  ent.documents.unshift(doc);
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'document.uploaded',
    'digital_document',
    doc.id,
    `${title} (${fileName}, v${doc.version}, sha256=${hash.slice(0, 10)})`,
    schoolId,
  );
  writeDb(db);
  const { storedDataUrl: _omit, ...safeMeta } = doc;
  res.status(201).json({
    document: safeMeta,
    duplicateDetected: Boolean(duplicate),
    duplicateDocumentId: duplicate?.id || null,
  });
});

enterpriseRouter.get('/enterprise/documents/:id/preview', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const doc = ent.documents.find((d) => d.id === req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
  const isStaff = (STAFF_ROLES as readonly string[]).includes(req.user!.role);
  const allowed =
    canCross ||
    doc.ownerUserId === req.user!.sub ||
    (isStaff && (!req.user!.schoolId || doc.schoolId === req.user!.schoolId));
  if (!allowed) {
    res.status(403).json({ error: 'Not authorized to view this document.' });
    return;
  }
  res.json({ document: doc });
});

enterpriseRouter.get('/enterprise/documents/:id/download', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const doc = ent.documents.find((d) => d.id === req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
  const isStaff = (STAFF_ROLES as readonly string[]).includes(req.user!.role);
  if (
    !canCross &&
    doc.ownerUserId !== req.user!.sub &&
    !(isStaff && (!req.user!.schoolId || doc.schoolId === req.user!.schoolId))
  ) {
    res.status(403).json({ error: 'Not authorized to download this document.' });
    return;
  }
  const safeName = doc.fileName.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (doc.storedDataUrl && doc.storedDataUrl.includes(',')) {
    const b64 = doc.storedDataUrl.split(',')[1];
    const buf = Buffer.from(b64, 'base64');
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.send(buf);
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`Document: ${doc.title}\nFile: ${doc.fileName}\nSHA-256: ${doc.sha256Hash}\n`);
});

enterpriseRouter.patch(
  '/enterprise/documents/:id',
  authenticate,
  allow(...STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const doc = ent.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canAccessSchool(req, doc.schoolId)) {
      res.status(403).json({ error: 'Cannot verify documents belonging to another institution.' });
      return;
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      doc.title = sanitizeText(req.body.title, 180);
    }
    const validStatuses: DocumentVerificationStatus[] = [
      'uploaded',
      'processing',
      'pending_verification',
      'verified',
      'rejected',
      'requires_correction',
    ];
    if (validStatuses.includes(req.body?.verificationStatus)) {
      doc.verificationStatus = req.body.verificationStatus;
      doc.verifiedBy = req.user!.name;
      doc.verifiedAt = new Date().toISOString();
    }
    if (typeof req.body?.verificationNote === 'string') {
      doc.verificationNote = sanitizeText(req.body.verificationNote, 400);
    }
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'document.verification_updated',
      'digital_document',
      doc.id,
      `status=${doc.verificationStatus}`,
      doc.schoolId,
    );
    writeDb(db);
    const { storedDataUrl: _omit, ...safeMeta } = doc;
    res.json({ document: safeMeta });
  },
);

enterpriseRouter.post(
  '/enterprise/documents/:id/extract-transcript',
  authenticate,
  allow(...STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const doc = ent.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canAccessSchool(req, doc.schoolId)) {
      res.status(403).json({ error: 'Cannot process documents from another institution.' });
      return;
    }

    const rawText = sanitizeText(req.body?.transcriptText, 5000);
    const textToParse =
      rawText ||
      (doc.storedDataUrl && doc.mimeType.startsWith('text/')
        ? Buffer.from(doc.storedDataUrl.split(',')[1] || '', 'base64').toString('utf-8')
        : '');

    const pick = (regex: RegExp) => textToParse.match(regex)?.[1]?.trim();
    const subjects: Array<{ subject: string; score: string }> = [];
    for (const line of textToParse.split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z][A-Za-z\s]{2,28})[:\-]\s*(\d{1,3}(?:\.\d+)?)\s*$/);
      if (m) subjects.push({ subject: m[1].trim(), score: m[2] });
    }

    const draft: TranscriptExtractionDraft = {
      extractedAt: new Date().toISOString(),
      extractionMethod: textToParse ? 'structured_text_parser' : 'manual_review',
      requiresHumanVerification: true,
      confidenceNote: textToParse
        ? 'Draft fields extracted from text content. Review carefully and verify against issuing school before approval.'
        : 'Uploaded image/PDF queued for manual OCR review. Never auto-approved without authorized school verification.',
      studentName: pick(/(?:student|name)\s*[:\-]\s*([^\n\r]+)/i) || doc.ownerName,
      previousSchool: pick(/(?:school|institution)\s*[:\-]\s*([^\n\r]+)/i),
      gradeLevel: pick(/(?:grade|class|level)\s*[:\-]\s*([^\n\r]+)/i),
      academicYear: pick(/(?:year|academic\s*year)\s*[:\-]\s*([0-9\/\-]+)/i) || db.academicYear,
      studentIdCode: pick(/(?:student\s*id|id\s*code)\s*[:\-]\s*([A-Z0-9\-]+)/i),
      subjects: subjects.slice(0, 20),
    };

    doc.transcriptDraft = draft;
    doc.verificationStatus = 'pending_verification';
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'document.transcript_extracted_draft',
      'digital_document',
      doc.id,
      `requiresHumanVerification=true, subjects=${draft.subjects.length}`,
      doc.schoolId,
    );
    writeDb(db);
    res.json({
      draft,
      verificationStatus: doc.verificationStatus,
      autoApproved: false,
    });
  },
);

// ---------------------------------------------------------------------------
// 6. SMART ATTENDANCE IDENTITY SECURITY INVESTIGATION CENTER
// ---------------------------------------------------------------------------

enterpriseRouter.get(
  '/enterprise/identity-investigations',
  authenticate,
  allow(...STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
    const investigations = ent.identityInvestigations.filter(
      (inv) => canCross || inv.schoolId === req.user!.schoolId,
    );
    res.json({ investigations });
  },
);

enterpriseRouter.post(
  '/enterprise/attendance/check-identity',
  authenticate,
  allow(...STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const studentId = sanitizeText(req.body?.studentId, 64);
    const studentCode = sanitizeText(req.body?.studentCode, 64).toUpperCase();
    const classroomName = sanitizeText(req.body?.classroomName, 120) || 'Main Classroom';
    const attendanceSessionId = sanitizeText(req.body?.attendanceSessionId, 64) || undefined;
    const expectedSchoolId = sanitizeText(req.body?.schoolId, 64) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
    const simulatedIssue = sanitizeText(req.body?.detectedIssueType, 64);

    const student = db.students.find(
      (s) => (studentId && s.id === studentId) || (studentCode && s.studentCode.toUpperCase() === studentCode),
    );
    if (!student) {
      res.status(404).json({ error: 'Student ID not found in authorized registry.' });
      return;
    }

    let alertType: SmartIdentityInvestigationRecord['alertType'] | null = null;
    if (student.status === 'pending_payment' || student.status === 'pending_school_approval') {
      alertType = 'expired_or_revoked_id';
    } else if (student.schoolId !== expectedSchoolId) {
      alertType = 'unauthorized_classroom';
    } else if (
      [
        'card_owner_mismatch',
        'duplicate_registration',
        'conflicting_session',
        'unauthorized_classroom',
        'expired_or_revoked_id',
        'repeated_attempt',
      ].includes(simulatedIssue)
    ) {
      alertType = simulatedIssue as SmartIdentityInvestigationRecord['alertType'];
    }

    if (!alertType) {
      res.json({
        verified: true,
        status: 'VERIFIED_PRESENT',
        neutralAudioKey: 'normal_verified',
        audioMessage: {
          en: 'Student identity successfully verified.',
          om: 'Eenyummaan barataa milkaa’inaan mirkanaa’eera.',
          am: 'የተማሪ ማንነት በተሳካ ሁኔታ ተረጋግጧል።',
        },
        student: {
          id: student.id,
          fullName: student.fullName,
          studentCode: student.studentCode,
          gradeLevel: student.gradeLevel,
          section: student.section,
        },
      });
      return;
    }

    // Neutral privacy-preserving alert — never publicly accuses or auto-blocks a student!
    const neutralMessages: Record<SmartIdentityInvestigationRecord['alertType'], string> = {
      card_owner_mismatch: 'Security alert. This student identification number requires verification.',
      duplicate_registration: 'Security alert. This student identification number requires verification.',
      conflicting_session: 'Security alert. This student identification number requires verification.',
      unauthorized_classroom: 'Attention. An identification card requiring verification has been detected.',
      expired_or_revoked_id: 'Attention. An identification card requiring verification has been detected.',
      repeated_attempt: 'Attention. An identification card requiring verification has been detected.',
    };

    const inv: SmartIdentityInvestigationRecord = {
      id: makeId('inv'),
      schoolId: expectedSchoolId,
      studentId: student.id,
      studentName: student.fullName,
      studentCode: student.studentCode,
      classroomName,
      attendanceSessionId,
      alertType,
      neutralMessage: neutralMessages[alertType],
      status: 'new_alert',
      detectedAt: new Date().toISOString(),
    };
    ent.identityInvestigations.unshift(inv);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'attendance.identity_verification_paused',
      'identity_investigation',
      inv.id,
      `${alertType} · ${classroomName}`,
      expectedSchoolId,
    );
    writeDb(db);

    res.status(202).json({
      verified: false,
      status: 'PENDING_IDENTITY_VERIFICATION',
      autoBlockedOrAccused: false,
      neutralAudioKey: alertType === 'unauthorized_classroom' ? 'unauthorized_room' : 'duplicate_verify',
      audioMessage: {
        en: neutralMessages[alertType],
        om: 'Of eeggannoo nageenyaa. Waraqaan eenyummaa kun mirkaneessa dabalataa barbaada.',
        am: 'የደህንነት ማንቂያ። ይህ የመታወቂያ ቁጥር ተጨማሪ ማረጋገጫ ያስፈልገዋል።',
      },
      investigation: inv,
    });
  },
);

enterpriseRouter.patch(
  '/enterprise/identity-investigations/:id',
  authenticate,
  allow(...ADMIN_ROLES, 'teacher'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const inv = ent.identityInvestigations.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Identity investigation record not found.' });
      return;
    }
    if (!canAccessSchool(req, inv.schoolId)) {
      res.status(403).json({ error: 'Cannot update investigations from another institution.' });
      return;
    }
    const validStatuses: IdentityInvestigationStatus[] = [
      'new_alert',
      'pending_review',
      'additional_verification_required',
      'confirmed_identity_mismatch',
      'false_alarm',
      'resolved',
    ];
    if (validStatuses.includes(req.body?.status)) {
      inv.status = req.body.status;
    }
    inv.investigatingAdmin = req.user!.name;
    if (typeof req.body?.investigationResult === 'string') {
      inv.investigationResult = sanitizeText(req.body.investigationResult, 400);
    }
    if (inv.status === 'resolved' || inv.status === 'false_alarm') {
      inv.resolvedAt = new Date().toISOString();
    }
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'attendance.investigation_updated',
      'identity_investigation',
      inv.id,
      `status=${inv.status}`,
      inv.schoolId,
    );
    writeDb(db);
    res.json({ investigation: inv });
  },
);

// ---------------------------------------------------------------------------
// 7. SMART DEVELOPER PORTAL & AUTOMATIC FEATURE DISTRIBUTION ENGINE
// ---------------------------------------------------------------------------

enterpriseRouter.get('/enterprise/developer/overview', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const isOwner = req.user!.role === 'national_admin' && req.user!.ownerVerified;
  res.json({
    stages: FEATURE_STAGES,
    isGlobalOwner: isOwner,
    members: (isOwner || (ADMIN_ROLES as readonly string[]).includes(req.user!.role))
      ? ent.developerMembers
      : [],
    features: ent.developerFeatures,
    activeCriticalOperations: {
      activeAttendanceSessions: (db.smartAttendanceSessions || []).filter((s) => s.status === 'active').length,
      publishedActiveExams: db.examinations.filter((e) => e.status === 'published').length,
    },
  });
});

enterpriseRouter.get('/enterprise/developer/explore', (req, res) => {
  const db = readDb();
  const ent = getSlice(db);
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  const list = ent.developerFeatures.filter((f) => {
    if (!q) return true;
    return `${f.name} ${f.description} ${f.featureCode} ${f.versionNumber}`.toLowerCase().includes(q);
  });
  res.json({
    features: list.map((f) => ({
      id: f.id,
      featureCode: f.featureCode,
      name: f.name,
      description: f.description,
      versionNumber: f.versionNumber,
      stage: f.stage,
      activationStatus: f.activationStatus,
      targetScope: f.targetScope,
      documentation: f.documentation,
      deployedAt: f.deployedAt,
    })),
  });
});

enterpriseRouter.post(
  '/enterprise/developer/members',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const username = sanitizeText(req.body?.username, 64).toLowerCase();
    const fullName = sanitizeText(req.body?.fullName, 140);
    const developerRole = req.body?.developerRole as DeveloperPortalRole;

    if (!username || !fullName || !DEVELOPER_ROLES.has(developerRole)) {
      res.status(400).json({ error: 'Valid username, fullName, and developerRole are required.' });
      return;
    }
    if (ent.developerMembers.some((m) => m.username === username)) {
      res.status(409).json({ error: `Developer "${username}" is already registered.` });
      return;
    }
    const member: DeveloperMemberRecord = {
      id: makeId('dev'),
      username,
      fullName,
      developerRole,
      status: 'active',
      approvedBy: req.user!.name,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    ent.developerMembers.unshift(member);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'developer.member_approved',
      'developer_member',
      member.id,
      `${username} (${developerRole})`,
      'national',
    );
    writeDb(db);
    res.status(201).json({ member });
  },
);

enterpriseRouter.delete(
  '/enterprise/developer/members/:id',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const member = ent.developerMembers.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Developer member not found.' });
      return;
    }
    if (member.developerRole === 'global_platform_owner') {
      res.status(403).json({ error: 'Cannot revoke the Global Platform Owner.' });
      return;
    }
    member.status = 'revoked';
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'developer.member_revoked',
      'developer_member',
      member.id,
      member.username,
      'national',
    );
    writeDb(db);
    res.json({ member });
  },
);

enterpriseRouter.post(
  '/enterprise/developer/features',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const isOwner = req.user!.role === 'national_admin' && req.user!.ownerVerified;
    const isApprovedDev = ent.developerMembers.some(
      (m) => m.status === 'active' && m.username.toLowerCase() === (req.user!.username || '').toLowerCase(),
    );
    if (!isOwner && !isApprovedDev && !(ADMIN_ROLES as readonly string[]).includes(req.user!.role)) {
      res.status(403).json({ error: 'Only approved developers or platform administrators may submit new features.' });
      return;
    }

    const featureCode = sanitizeText(req.body?.featureCode, 64).toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
    const name = sanitizeText(req.body?.name, 140);
    const description = sanitizeText(req.body?.description, 600);
    const versionNumber = sanitizeText(req.body?.versionNumber, 32) || '1.0.0';

    if (!featureCode || !name || !description) {
      res.status(400).json({ error: 'featureCode, name, and description are required.' });
      return;
    }
    if (ent.developerFeatures.some((f) => f.featureCode === featureCode)) {
      res.status(409).json({ error: `Feature code ${featureCode} is already registered.` });
      return;
    }

    const targetScope = (
      [
        'all_users',
        'all_institutions',
        'selected_institutions',
        'teachers',
        'students',
        'admins',
        'developers',
      ].includes(req.body?.targetScope)
        ? req.body.targetScope
        : 'all_users'
    ) as DeveloperFeatureRecord['targetScope'];

    const nowIso = new Date().toISOString();
    const feature: DeveloperFeatureRecord = {
      id: makeId('feat'),
      featureCode,
      name,
      description,
      developerName: req.user!.name,
      versionNumber,
      previousVersion: sanitizeText(req.body?.previousVersion, 32) || undefined,
      stage: 'feature_submitted',
      securityStatus: 'pending',
      compatibilityStatus: 'pending',
      activationStatus: 'inactive',
      targetScope,
      targetRoles: Array.isArray(req.body?.targetRoles) ? (req.body.targetRoles as UserRole[]) : [],
      targetSchoolIds: Array.isArray(req.body?.targetSchoolIds) ? (req.body.targetSchoolIds as string[]) : [],
      apiSpecSummary: sanitizeText(req.body?.apiSpecSummary, 300) || undefined,
      migrationNotes: sanitizeText(req.body?.migrationNotes, 400) || undefined,
      documentation: sanitizeText(req.body?.documentation, 600) || undefined,
      rolloutPercent: Math.max(5, Math.min(100, Number(req.body?.rolloutPercent) || 100)),
      stageHistory: [
        {
          stage: 'feature_submitted',
          actor: req.user!.name,
          note: sanitizeText(req.body?.note, 200) || 'Submitted for 10-stage approval pipeline.',
          at: nowIso,
        },
      ],
      submittedAt: nowIso,
    };
    ent.developerFeatures.unshift(feature);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'developer.feature_submitted',
      'developer_feature',
      feature.id,
      `${featureCode} v${versionNumber}`,
      'national',
    );
    writeDb(db);
    res.status(201).json({ feature });
  },
);

enterpriseRouter.post(
  '/enterprise/developer/features/:id/advance',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const feature = ent.developerFeatures.find((f) => f.id === req.params.id);
    if (!feature) {
      res.status(404).json({ error: 'Feature not found in registry.' });
      return;
    }
    const currentIdx = FEATURE_STAGES.indexOf(feature.stage);
    const requestedStage = req.body?.targetStage as FeatureApprovalStage | undefined;
    const nextIdx = requestedStage ? FEATURE_STAGES.indexOf(requestedStage) : currentIdx + 1;
    if (nextIdx < 0 || nextIdx >= FEATURE_STAGES.length) {
      res.status(400).json({ error: 'Feature is already at final stage or invalid targetStage.' });
      return;
    }
    const nextStage = FEATURE_STAGES[nextIdx];

    // Strict Global Platform Owner authority for Final Approval & Production Deployment
    const ownerOnlyStages: FeatureApprovalStage[] = [
      'final_approval',
      'production_deployment',
      'user_notification',
      'feature_activation',
    ];
    if (
      ownerOnlyStages.includes(nextStage) &&
      !(req.user!.role === 'national_admin' && req.user!.ownerVerified)
    ) {
      res.status(403).json({
        error: 'Only the verified Global Platform Owner may approve and deploy features to production.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    feature.stage = nextStage;
    if (nextStage === 'security_review') feature.securityStatus = 'passed';
    if (nextStage === 'compatibility_testing') feature.compatibilityStatus = 'passed';
    if (nextStage === 'production_deployment') feature.deployedAt = nowIso;
    if (nextStage === 'feature_activation') {
      feature.activationStatus = 'active';
      feature.deployedAt = feature.deployedAt || nowIso;
    }

    feature.stageHistory.push({
      stage: nextStage,
      actor: req.user!.name,
      note: sanitizeText(req.body?.note, 240) || undefined,
      at: nowIso,
    });

    // Automatically broadcast multilingual notification when published/notified/activated
    if (nextStage === 'user_notification' || nextStage === 'feature_activation') {
      const noticeText = `NEW UEMS FEATURE AVAILABLE! ${feature.name} v${feature.versionNumber} — ${feature.description}`;
      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId: db.schools[0]?.id || 'sch-001',
        recipientRole: 'national_admin',
        title: `NEW UEMS FEATURE AVAILABLE: ${feature.name} (v${feature.versionNumber})`,
        message: `${noticeText} | HAARAA: ${feature.name} | አዲስ ባህሪ: ${feature.name}`,
        read: false,
        createdAt: nowIso,
      });
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `developer.feature_${nextStage}`,
      'developer_feature',
      feature.id,
      `${feature.featureCode} v${feature.versionNumber} -> ${nextStage}`,
      'national',
    );
    writeDb(db);
    res.json({ feature });
  },
);

enterpriseRouter.post(
  '/enterprise/developer/features/:id/rollback',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const feature = ent.developerFeatures.find((f) => f.id === req.params.id);
    if (!feature) {
      res.status(404).json({ error: 'Feature not found in registry.' });
      return;
    }
    const activeAttendance = (db.smartAttendanceSessions || []).filter((s) => s.status === 'active').length;
    if (activeAttendance > 0 && req.body?.force !== true) {
      res.status(409).json({
        error: `Cannot interrupt ${activeAttendance} active attendance session(s). Retry once sessions conclude or confirm force override.`,
      });
      return;
    }
    const nowIso = new Date().toISOString();
    feature.activationStatus = 'rolled_back';
    feature.stageHistory.push({
      stage: feature.stage,
      actor: req.user!.name,
      note: sanitizeText(req.body?.reason, 240) || `Rolled back safely to ${feature.previousVersion || 'previous stable version'}.`,
      at: nowIso,
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'developer.feature_rolled_back',
      'developer_feature',
      feature.id,
      `Reverted ${feature.featureCode} -> ${feature.previousVersion || 'stable baseline'}`,
      'national',
    );
    writeDb(db);
    res.json({ feature });
  },
);

enterpriseRouter.patch(
  '/enterprise/developer/features/:id/targeting',
  authenticate,
  requireVerifiedGlobalOwner,
  (req: AuthRequest, res) => {
    const db = readDb();
    const ent = getSlice(db);
    const feature = ent.developerFeatures.find((f) => f.id === req.params.id);
    if (!feature) {
      res.status(404).json({ error: 'Feature not found.' });
      return;
    }
    if (
      [
        'all_users',
        'all_institutions',
        'selected_institutions',
        'teachers',
        'students',
        'admins',
        'developers',
      ].includes(req.body?.targetScope)
    ) {
      feature.targetScope = req.body.targetScope;
    }
    if (Number.isFinite(Number(req.body?.rolloutPercent))) {
      feature.rolloutPercent = Math.max(5, Math.min(100, Math.floor(Number(req.body.rolloutPercent))));
    }
    if (['inactive', 'active', 'suspended', 'rolled_back'].includes(req.body?.activationStatus)) {
      feature.activationStatus = req.body.activationStatus;
    }
    if (Array.isArray(req.body?.targetSchoolIds)) {
      feature.targetSchoolIds = (req.body.targetSchoolIds as unknown[]).filter(
        (s: unknown): s is string => typeof s === 'string',
      );
    }
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'developer.feature_targeting_updated',
      'developer_feature',
      feature.id,
      `scope=${feature.targetScope}, rollout=${feature.rolloutPercent}%, status=${feature.activationStatus}`,
      'national',
    );
    writeDb(db);
    res.json({ feature });
  },
);
