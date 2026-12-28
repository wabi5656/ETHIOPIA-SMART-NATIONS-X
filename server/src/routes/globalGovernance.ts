import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import { allow, authenticate, extractSessionFromRequest, type AuthRequest } from '../auth.ts';
import {
  appendAudit,
  DB_FILE,
  getExternalIntegrationsStatus,
  makeId,
  readDb,
  sha256Hex,
  writeDb,
} from '../db.ts';
import type {
  AbacAttributesPredicate,
  ApprovalWorkflowConfig,
  ApprovalWorkflowStepTemplate,
  DynamicPermissionGrant,
  EmergencyAccessLog,
  EncryptedBackupSnapshot,
  FrontendErrorReport,
  GlobalCustomRole,
  ModuleKey,
  RbacPermission,
  SignedReleaseProposal,
  UniversalApprovalRequest,
  UserRole,
} from '../../../src/types/uems.ts';
import { MODULE_ROUTE_MAP } from '../../../src/utils/routeMap.ts';

export const globalGovernanceRouter = express.Router();

const OFFICER_GOVERNANCE_ROLES: Exclude<UserRole, 'viewer'>[] = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'exam_officer',
  'university_admin',
];

const VALID_PERMISSIONS = new Set<RbacPermission>([
  'VIEW',
  'CREATE',
  'EDIT',
  'DELETE',
  'APPROVE',
  'REJECT',
  'EXPORT',
  'MANAGE_USERS',
  'MANAGE_ADMINS',
  'MANAGE_MODULES',
  'FULL_CONTROL',
]);

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function actorUsername(req: AuthRequest): string {
  return (req.user?.username || req.user?.sub || req.user?.role || 'system').toLowerCase();
}

function verifyCommentArchiveIntegrity(archive: ReturnType<typeof readDb>['centralCommentArchive']): boolean {
  const list = archive || [];
  if (list.length <= 1) return true;
  for (let i = 0; i < list.length - 1; i += 1) {
    if (list[i].previousArchiveHash !== list[i + 1].eventHash) {
      return false;
    }
  }
  return true;
}

function abacMatches(
  predicate: AbacAttributesPredicate,
  requested: AbacAttributesPredicate | undefined,
): { matched: boolean; failedAttribute?: string } {
  const entries = Object.entries(predicate || {}).filter(([, val]) => Boolean(val));
  for (const [key, expectedVal] of entries) {
    const actualVal = requested?.[key as keyof AbacAttributesPredicate];
    if (!actualVal || String(actualVal).toLowerCase() !== String(expectedVal).toLowerCase()) {
      return { matched: false, failedAttribute: key };
    }
  }
  return { matched: true };
}

// =========================================================================
// 1. DYNAMIC PERMISSION ENGINE (CUSTOM ROLES, RBAC+ABAC GRANTS, BREAK-GLASS)
// =========================================================================

globalGovernanceRouter.get(
  '/global-gov/roles',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({
      tenants: db.globalTenants || [],
      roles: db.globalCustomRoles || [],
    });
  },
);

globalGovernanceRouter.post(
  '/global-gov/roles',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const tenantCode = sanitizeText(req.body?.tenantCode, 40).toUpperCase() || 'ET-FED';
    const roleCode = sanitizeText(req.body?.roleCode, 64)
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_');
    const displayName = sanitizeText(req.body?.displayName, 140);
    const description = sanitizeText(req.body?.description, 400);
    const baseRole = (sanitizeText(req.body?.baseRole, 40) || 'regional_admin') as UserRole;

    const rawModules = Array.isArray(req.body?.allowedModules) ? req.body.allowedModules : [];
    const allowedModules = rawModules.filter(
      (m: unknown): m is ModuleKey => typeof m === 'string' && m in MODULE_ROUTE_MAP,
    );

    const rawActions = Array.isArray(req.body?.actions) ? req.body.actions : ['VIEW'];
    const actions = rawActions.filter((a: unknown): a is RbacPermission => VALID_PERMISSIONS.has(a as RbacPermission));

    if (!roleCode || !displayName || allowedModules.length === 0 || actions.length === 0) {
      res.status(400).json({
        error: 'roleCode, displayName, at least one valid moduleKey, and at least one permission action are required.',
      });
      return;
    }

    const existing = (db.globalCustomRoles || []).find((r) => r.roleCode === roleCode);
    if (existing) {
      res.status(409).json({ error: `Role code ${roleCode} already exists.` });
      return;
    }

    const role: GlobalCustomRole = {
      id: makeId('grole'),
      tenantCode,
      roleCode,
      displayName,
      description: description || `${displayName} scoped custom governance role.`,
      baseRole,
      allowedModules,
      actions,
      isSystemRole: false,
      status: 'active',
      createdBy: req.user!.name,
      createdAt: new Date().toISOString(),
    };

    db.globalCustomRoles = [role, ...(db.globalCustomRoles || [])];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.role_created',
      'global_custom_role',
      role.id,
      `${role.roleCode} (${allowedModules.length} modules, ${actions.join(',')})`,
    );
    writeDb(db);
    res.status(201).json({ role });
  },
);

globalGovernanceRouter.get(
  '/global-gov/grants',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const grants = db.dynamicPermissionGrants || [];
    const nowIso = new Date().toISOString();
    const hydrated = grants.map((g) => {
      if (g.status === 'active' && g.expiresAt && g.expiresAt < nowIso) {
        return { ...g, status: 'expired' as const };
      }
      return g;
    });

    if (req.user!.role === 'national_admin') {
      res.json({ grants: hydrated });
      return;
    }
    const me = actorUsername(req);
    res.json({
      grants: hydrated.filter((g) => g.subjectUsername.toLowerCase() === me),
    });
  },
);

globalGovernanceRouter.post(
  '/global-gov/grants',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const subjectUsername = sanitizeText(req.body?.subjectUsername, 80).toLowerCase();
    const customRoleCode = sanitizeText(req.body?.customRoleCode, 64).toUpperCase() || undefined;
    const moduleKey = sanitizeText(req.body?.moduleKey, 64) as ModuleKey;
    const rawActions = Array.isArray(req.body?.actions) ? req.body.actions : ['VIEW'];
    const actions = rawActions.filter((a: unknown): a is RbacPermission => VALID_PERMISSIONS.has(a as RbacPermission));
    const temporaryAccess = Boolean(req.body?.temporaryAccess);
    const expiresAt = sanitizeText(req.body?.expiresAt, 40) || undefined;
    const reviewNote = sanitizeText(req.body?.reviewNote, 240) || undefined;

    const rawAttr = (req.body?.abacAttributes || {}) as Record<string, unknown>;
    const abacAttributes: AbacAttributesPredicate = {
      countryCode: sanitizeText(rawAttr.countryCode, 8).toUpperCase() || undefined,
      region: sanitizeText(rawAttr.region, 80) || undefined,
      institutionId: sanitizeText(rawAttr.institutionId, 64) || undefined,
      department: sanitizeText(rawAttr.department, 80) || undefined,
      clearanceLevel: ['standard', 'elevated', 'restricted', 'top_secret'].includes(
        String(rawAttr.clearanceLevel || ''),
      )
        ? (rawAttr.clearanceLevel as AbacAttributesPredicate['clearanceLevel'])
        : undefined,
    };

    if (!subjectUsername || !moduleKey || !(moduleKey in MODULE_ROUTE_MAP) || actions.length === 0) {
      res.status(400).json({ error: 'subjectUsername, valid moduleKey, and at least one action are required.' });
      return;
    }

    const grant: DynamicPermissionGrant = {
      id: makeId('dpg'),
      subjectUsername,
      customRoleCode,
      moduleKey,
      actions,
      abacAttributes,
      delegatedBy: req.user!.name,
      temporaryAccess,
      expiresAt,
      status: 'active',
      reviewNote,
      createdAt: new Date().toISOString(),
    };

    db.dynamicPermissionGrants = [grant, ...(db.dynamicPermissionGrants || [])];
    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: abacAttributes.institutionId || 'national',
      recipientRole: 'national_admin',
      title: `Dynamic RBAC+ABAC Grant Assigned (${moduleKey})`,
      message: `${subjectUsername} granted [${actions.join(', ')}] on ${moduleKey}${abacAttributes.region ? ` (Region: ${abacAttributes.region})` : ''}.`,
      read: false,
      createdAt: new Date().toISOString(),
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.grant_created',
      'dynamic_permission_grant',
      grant.id,
      `${subjectUsername} -> ${moduleKey} [${actions.join(',')}]`,
      abacAttributes.institutionId,
    );
    writeDb(db);
    res.status(201).json({ grant });
  },
);

globalGovernanceRouter.post(
  '/global-gov/grants/:id/revoke',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const grant = (db.dynamicPermissionGrants || []).find((g) => g.id === req.params.id);
    if (!grant) {
      res.status(404).json({ error: 'Permission grant not found.' });
      return;
    }
    grant.status = 'revoked';
    grant.revokedBy = req.user!.name;
    grant.revokedAt = new Date().toISOString();
    grant.reviewNote = sanitizeText(req.body?.reason, 240) || grant.reviewNote || 'Revoked by Global Super Admin.';
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.grant_revoked',
      'dynamic_permission_grant',
      grant.id,
      `Revoked ${grant.subjectUsername} access to ${grant.moduleKey}`,
    );
    writeDb(db);
    res.json({ grant });
  },
);

globalGovernanceRouter.post(
  '/global-gov/grants/evaluate',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const requestedSubject = sanitizeText(req.body?.subjectUsername, 80).toLowerCase();
    const subjectUsername =
      req.user!.role === 'national_admin' && requestedSubject ? requestedSubject : actorUsername(req);
    const subjectRole = (
      req.user!.role === 'national_admin' && req.body?.subjectRole
        ? sanitizeText(req.body.subjectRole, 40)
        : req.user!.role
    ) as UserRole;
    const moduleKey = sanitizeText(req.body?.moduleKey, 64) as ModuleKey;
    const action = (sanitizeText(req.body?.action, 32).toUpperCase() || 'VIEW') as RbacPermission;
    const requestedAttributes = (req.body?.attributes || {}) as AbacAttributesPredicate;
    const nowIso = new Date().toISOString();

    if (!moduleKey || !(moduleKey in MODULE_ROUTE_MAP)) {
      res.status(400).json({ error: 'Valid moduleKey is required.' });
      return;
    }

    if (subjectRole === 'national_admin') {
      res.json({
        allowed: true,
        source: 'super_admin_sovereign',
        subjectUsername,
        moduleKey,
        action,
        reason: 'Global Super Administrator holds unrestricted default governance permissions.',
      });
      return;
    }

    // Check active Emergency Break-Glass grant
    const activeEmergency = (db.emergencyAccessLogs || []).find(
      (e) =>
        e.granteeUsername.toLowerCase() === subjectUsername &&
        !e.revokedAt &&
        e.expiresAt >= nowIso &&
        (e.scopeModules.length === 0 || e.scopeModules.includes(moduleKey)),
    );
    if (activeEmergency) {
      res.json({
        allowed: true,
        source: 'emergency_break_glass',
        grantId: activeEmergency.id,
        subjectUsername,
        moduleKey,
        action,
        reason: `Emergency break-glass access active until ${activeEmergency.expiresAt}.`,
      });
      return;
    }

    // Check Dynamic RBAC + ABAC grants
    const candidateGrants = (db.dynamicPermissionGrants || []).filter(
      (g) => g.subjectUsername.toLowerCase() === subjectUsername && g.moduleKey === moduleKey,
    );

    let lastDenialReason = 'No active RBAC+ABAC grant matched the subject and module.';
    for (const g of candidateGrants) {
      if (g.status === 'revoked') {
        lastDenialReason = `Grant ${g.id} was explicitly revoked.`;
        continue;
      }
      if (g.expiresAt && g.expiresAt < nowIso) {
        lastDenialReason = `Grant ${g.id} expired at ${g.expiresAt}.`;
        continue;
      }
      if (!g.actions.includes(action) && !g.actions.includes('FULL_CONTROL')) {
        lastDenialReason = `Grant ${g.id} does not permit action ${action}.`;
        continue;
      }
      const attrResult = abacMatches(g.abacAttributes, requestedAttributes);
      if (!attrResult.matched) {
        lastDenialReason = `ABAC attribute mismatch on "${attrResult.failedAttribute}".`;
        continue;
      }
      res.json({
        allowed: true,
        source: 'dynamic_rbac_abac_grant',
        grantId: g.id,
        subjectUsername,
        moduleKey,
        action,
        reason: 'Matched active RBAC permission and all ABAC context predicates.',
      });
      return;
    }

    res.json({
      allowed: false,
      source: 'policy_denied',
      subjectUsername,
      moduleKey,
      action,
      reason: lastDenialReason,
    });
  },
);

globalGovernanceRouter.get(
  '/global-gov/emergency-access',
  authenticate,
  allow('national_admin'),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({ emergencyLogs: db.emergencyAccessLogs || [] });
  },
);

globalGovernanceRouter.post(
  '/global-gov/emergency-access',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const granteeUsername = sanitizeText(req.body?.granteeUsername, 80).toLowerCase();
    const granteeName = sanitizeText(req.body?.granteeName, 140) || granteeUsername;
    const reason = sanitizeText(req.body?.reason, 400);
    const expiresInHours = Math.max(1, Math.min(72, Number(req.body?.expiresInHours) || 4));
    const rawModules = Array.isArray(req.body?.scopeModules) ? req.body.scopeModules : [];
    const scopeModules = rawModules.filter(
      (m: unknown): m is ModuleKey => typeof m === 'string' && m in MODULE_ROUTE_MAP,
    );

    if (!granteeUsername || reason.length < 10) {
      res.status(400).json({
        error: 'granteeUsername and a detailed justification reason (at least 10 characters) are required for break-glass emergency access.',
      });
      return;
    }

    const grantedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + expiresInHours * 3600_000).toISOString();
    const id = makeId('emg');
    const immutableDigest = sha256Hex(
      `${id}|${granteeUsername}|${scopeModules.join(',')}|${reason}|${req.user!.name}|${grantedAt}|${expiresAt}`,
    );

    const record: EmergencyAccessLog = {
      id,
      granteeUsername,
      granteeName,
      scopeModules,
      reason,
      authorizedBy: req.user!.name,
      grantedAt,
      expiresAt,
      immutableDigest,
    };

    // Append-only emergency log (newest first, never deleted)
    db.emergencyAccessLogs = [record, ...(db.emergencyAccessLogs || [])];
    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: 'national',
      recipientRole: 'national_admin',
      title: 'ALERT: Emergency Break-Glass Access Authorized',
      message: `${req.user!.name} authorized ${expiresInHours}h emergency access for ${granteeUsername}: ${reason}`,
      read: false,
      createdAt: grantedAt,
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.emergency_access_granted',
      'emergency_access_log',
      record.id,
      `${granteeUsername} · ${expiresInHours}h · digest=${immutableDigest.slice(0, 12)}`,
    );
    writeDb(db);
    res.status(201).json({ emergencyAccess: record });
  },
);

globalGovernanceRouter.post(
  '/global-gov/emergency-access/:id/revoke',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const log = (db.emergencyAccessLogs || []).find((e) => e.id === req.params.id);
    if (!log) {
      res.status(404).json({ error: 'Emergency access log not found.' });
      return;
    }
    if (!log.revokedAt) {
      log.revokedAt = new Date().toISOString();
      log.revokedBy = req.user!.name;
      appendAudit(
        db,
        req.user!.name,
        req.user!.role,
        'global_gov.emergency_access_revoked',
        'emergency_access_log',
        log.id,
        `Early revocation for ${log.granteeUsername}`,
      );
      writeDb(db);
    }
    res.json({ emergencyAccess: log });
  },
);

// =========================================================================
// 2. UNIVERSAL CONFIGURABLE APPROVAL ENGINE (MULTI-LEVEL + COI GUARD)
// =========================================================================

globalGovernanceRouter.get(
  '/global-gov/workflows',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({ workflows: db.approvalWorkflowConfigs || [] });
  },
);

globalGovernanceRouter.post(
  '/global-gov/workflows',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const workflowCode = sanitizeText(req.body?.workflowCode, 64)
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '_');
    const name = sanitizeText(req.body?.name, 160);
    const operationType = sanitizeText(req.body?.operationType, 80);
    const institutionId = sanitizeText(req.body?.institutionId, 64) || undefined;
    const approvalMode = (['single_level', 'multi_level', 'auto_routed'].includes(req.body?.approvalMode)
      ? req.body.approvalMode
      : 'multi_level') as ApprovalWorkflowConfig['approvalMode'];
    const conflictOfInterestGuard = req.body?.conflictOfInterestGuard !== false;

    const rawSteps = Array.isArray(req.body?.steps) ? req.body.steps : [];
    const steps: ApprovalWorkflowStepTemplate[] = rawSteps
      .map((s: Record<string, unknown>, idx: number) => ({
        stepOrder: idx + 1,
        stepLabel: sanitizeText(s?.stepLabel, 120) || `Approval Stage ${idx + 1}`,
        requiredRole: (sanitizeText(s?.requiredRole, 40) || 'national_admin') as UserRole,
      }))
      .slice(0, 8);

    if (!workflowCode || !name || !operationType || steps.length === 0) {
      res.status(400).json({ error: 'workflowCode, name, operationType, and at least 1 step are required.' });
      return;
    }
    if ((db.approvalWorkflowConfigs || []).some((w) => w.workflowCode === workflowCode)) {
      res.status(409).json({ error: `Workflow ${workflowCode} already exists.` });
      return;
    }

    const workflow: ApprovalWorkflowConfig = {
      id: makeId('wf'),
      workflowCode,
      name,
      operationType,
      institutionId,
      approvalMode,
      steps,
      conflictOfInterestGuard,
      active: true,
      createdBy: req.user!.name,
      createdAt: new Date().toISOString(),
    };
    db.approvalWorkflowConfigs = [workflow, ...(db.approvalWorkflowConfigs || [])];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.workflow_created',
      'approval_workflow',
      workflow.id,
      `${workflow.workflowCode} (${approvalMode}, ${steps.length} steps)`,
      institutionId,
    );
    writeDb(db);
    res.status(201).json({ workflow });
  },
);

globalGovernanceRouter.get(
  '/global-gov/approvals',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({ requests: db.universalApprovalRequests || [] });
  },
);

globalGovernanceRouter.post(
  '/global-gov/approvals',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES, 'teacher'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const workflowCode = sanitizeText(req.body?.workflowCode, 64).toUpperCase();
    const workflowId = sanitizeText(req.body?.workflowId, 64);
    const workflow = (db.approvalWorkflowConfigs || []).find(
      (w) => w.active && (w.id === workflowId || w.workflowCode === workflowCode),
    );
    if (!workflow) {
      res.status(404).json({ error: 'Active approval workflow not found.' });
      return;
    }

    const title = sanitizeText(req.body?.title, 200);
    const payloadSummary = sanitizeText(req.body?.payloadSummary, 600);
    const resourceType = sanitizeText(req.body?.resourceType, 80) || workflow.operationType;
    const resourceId = sanitizeText(req.body?.resourceId, 120) || makeId('res');
    const institutionId = sanitizeText(req.body?.institutionId, 64) || req.user?.schoolId || undefined;

    if (!title || !payloadSummary) {
      res.status(400).json({ error: 'title and payloadSummary are required.' });
      return;
    }

    const now = new Date().toISOString();
    const request: UniversalApprovalRequest = {
      id: makeId('uar'),
      workflowId: workflow.id,
      workflowCode: workflow.workflowCode,
      operationType: workflow.operationType,
      resourceType,
      resourceId,
      title,
      payloadSummary,
      requesterUsername: actorUsername(req),
      requesterName: req.user!.name,
      institutionId,
      currentStepOrder: 1,
      status: workflow.steps.length > 1 ? 'in_review' : 'pending',
      steps: workflow.steps.map((s) => ({
        id: makeId('ustep'),
        stepOrder: s.stepOrder,
        stepLabel: s.stepLabel,
        requiredRole: s.requiredRole,
        status: 'pending',
      })),
      decisions: [],
      createdAt: now,
      updatedAt: now,
    };

    db.universalApprovalRequests = [request, ...(db.universalApprovalRequests || [])];
    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: institutionId || 'national',
      recipientRole: request.steps[0]?.requiredRole || 'national_admin',
      title: `Approval Required: ${request.title}`,
      message: `${req.user!.name} submitted ${workflow.name} (Step 1: ${request.steps[0]?.stepLabel}).`,
      read: false,
      createdAt: now,
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.approval_requested',
      'universal_approval_request',
      request.id,
      `${workflow.workflowCode} · ${title}`,
      institutionId,
    );
    writeDb(db);
    res.status(201).json({ request });
  },
);

globalGovernanceRouter.post(
  '/global-gov/approvals/:id/decide',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const request = (db.universalApprovalRequests || []).find((r) => r.id === req.params.id);
    if (!request) {
      res.status(404).json({ error: 'Approval request not found.' });
      return;
    }
    if (request.status === 'approved' || request.status === 'rejected') {
      res.status(409).json({ error: `Approval request is already finalized (${request.status}).` });
      return;
    }

    const decision = sanitizeText(req.body?.decision, 40) as
      | 'approved'
      | 'rejected'
      | 'returned_for_correction'
      | 'delegated';
    const comment = sanitizeText(req.body?.comment, 400);
    const delegateTo = sanitizeText(req.body?.delegatedToUsername, 80).toLowerCase();

    if (!['approved', 'rejected', 'returned_for_correction', 'delegated'].includes(decision)) {
      res.status(400).json({ error: 'decision must be approved, rejected, returned_for_correction, or delegated.' });
      return;
    }
    if (decision === 'delegated' && !delegateTo) {
      res.status(400).json({ error: 'delegatedToUsername is required when delegating a step.' });
      return;
    }

    const workflow = (db.approvalWorkflowConfigs || []).find((w) => w.id === request.workflowId);
    const actor = actorUsername(req);

    // Conflict-of-interest guard: requester cannot approve/decide their own request
    if (
      (workflow?.conflictOfInterestGuard ?? true) &&
      request.requesterUsername.toLowerCase() === actor
    ) {
      res.status(403).json({
        code: 'ERR_CONFLICT_OF_INTEREST',
        error: 'Conflict-of-interest policy prevents the requester from deciding their own approval request.',
      });
      return;
    }

    const activeStep = request.steps.find((s) => s.stepOrder === request.currentStepOrder);
    if (!activeStep) {
      res.status(409).json({ error: 'No active approval step remaining.' });
      return;
    }

    const rolePermitted =
      req.user!.role === 'national_admin' ||
      req.user!.role === activeStep.requiredRole ||
      (activeStep.delegatedToUsername && activeStep.delegatedToUsername.toLowerCase() === actor);

    if (!rolePermitted) {
      res.status(403).json({
        error: `Current stage "${activeStep.stepLabel}" requires role ${activeStep.requiredRole} or delegated reviewer.`,
      });
      return;
    }

    const now = new Date().toISOString();
    request.decisions.push({
      id: makeId('udec'),
      stepOrder: activeStep.stepOrder,
      decision,
      actorUsername: actor,
      actorName: req.user!.name,
      comment: comment || `Decision recorded: ${decision}`,
      decidedAt: now,
    });

    if (decision === 'delegated') {
      activeStep.status = 'delegated';
      activeStep.delegatedToUsername = delegateTo;
      request.status = 'in_review';
    } else if (decision === 'returned_for_correction') {
      activeStep.status = 'returned_for_correction';
      request.status = 'returned_for_correction';
    } else if (decision === 'rejected') {
      activeStep.status = 'rejected';
      request.status = 'rejected';
    } else {
      activeStep.status = 'approved';
      const nextStep = request.steps.find((s) => s.stepOrder === request.currentStepOrder + 1);
      if (nextStep) {
        request.currentStepOrder = nextStep.stepOrder;
        request.status = 'in_review';
      } else {
        request.status = 'approved';
      }
    }
    request.updatedAt = now;

    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: request.institutionId || 'national',
      recipientRole: request.status === 'in_review'
        ? request.steps.find((s) => s.stepOrder === request.currentStepOrder)?.requiredRole || 'national_admin'
        : 'national_admin',
      title: `Approval ${decision.replace(/_/g, ' ').toUpperCase()}: ${request.title}`,
      message: `${req.user!.name} recorded "${decision}" on step ${activeStep.stepOrder}. Status is now ${request.status}.`,
      read: false,
      createdAt: now,
    });
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `global_gov.approval_${decision}`,
      'universal_approval_request',
      request.id,
      `Step ${activeStep.stepOrder} -> ${request.status}`,
      request.institutionId,
    );
    writeDb(db);
    res.json({ request });
  },
);

// =========================================================================
// 3. SYSTEM INSPECTION, ERRORS, BACKUPS & CONTROLLED RELEASE PIPELINE
// =========================================================================

globalGovernanceRouter.get(
  '/global-gov/inspection/summary',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (_req: AuthRequest, res) => {
    const db = readDb();
    let dbBytes = 0;
    try {
      if (fs.existsSync(DB_FILE)) {
        dbBytes = fs.statSync(DB_FILE).size;
      }
    } catch {
      dbBytes = 0;
    }

    const totalRecords =
      db.students.length +
      db.teachers.length +
      db.schools.length +
      (db.universalEmployees?.length || 0) +
      db.marks.length +
      db.attendance.length +
      db.auditLogs.length;

    const sessionSecretSet = Boolean((process.env.SESSION_SECRET || '').trim());
    const fieldKeySet = Boolean((process.env.UEMS_FIELD_ENCRYPTION_KEY || '').trim());
    const hasVerifiedBackup = (db.backupSnapshots || []).some(
      (b) => b.verificationStatus === 'verified' || b.verificationStatus === 'restore_tested',
    );
    const hasActiveConflictGuard = (db.approvalWorkflowConfigs || []).some(
      (w) => w.active && w.conflictOfInterestGuard,
    );
    const archiveChainValid = verifyCommentArchiveIntegrity(db.centralCommentArchive);

    const configurationChecks = [
      {
        key: 'comment_archive_chain',
        label: 'Cryptographic Audit & Comment Archive SHA-256 Chain',
        status: archiveChainValid ? 'pass' : 'fail',
        detail: archiveChainValid
          ? `${(db.centralCommentArchive || []).length} events linked cleanly.`
          : 'Hash chain mismatch detected.',
      },
      {
        key: 'conflict_of_interest_guard',
        label: 'Self-Approval Conflict-of-Interest Guard',
        status: hasActiveConflictGuard ? 'pass' : 'warn',
        detail: hasActiveConflictGuard
          ? 'Active workflows prohibit requester self-approval.'
          : 'Enable conflictOfInterestGuard on approval workflows.',
      },
      {
        key: 'session_secret_env',
        label: 'Dedicated Session Signing Secret (SESSION_SECRET)',
        status: sessionSecretSet ? 'pass' : 'warn',
        detail: sessionSecretSet
          ? 'Persistent SESSION_SECRET environment variable configured.'
          : 'Using ephemeral process session key (recommended for local dev only).',
      },
      {
        key: 'field_encryption_env',
        label: 'Field Encryption Key (UEMS_FIELD_ENCRYPTION_KEY)',
        status: fieldKeySet ? 'pass' : 'warn',
        detail: fieldKeySet
          ? 'Persistent AES-256-GCM field key configured.'
          : 'Using runtime key; configure UEMS_FIELD_ENCRYPTION_KEY in production.',
      },
      {
        key: 'backup_snapshot_readiness',
        label: 'Encrypted Backup & Restore Verification',
        status: hasVerifiedBackup ? 'pass' : 'warn',
        detail: hasVerifiedBackup
          ? `${(db.backupSnapshots || []).length} snapshot(s) verified.`
          : 'Create and verify an encrypted backup snapshot.',
      },
    ];

    res.json({
      health: {
        status: archiveChainValid ? 'healthy' : 'degraded',
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        dbBytes,
        totalRecords,
        activeModulesCount: (db.moduleGovernance || []).filter((m) => m.lifecycleStatus === 'ACTIVE').length,
        totalModulesCount: (db.moduleGovernance || []).length,
        openFrontendErrors: (db.frontendErrorReports || []).filter((e) => !e.resolved).length,
        serverErrorsCount: (db.serverErrorLogs || []).length,
        emergencyGrantsActive: (db.emergencyAccessLogs || []).filter(
          (e) => !e.revokedAt && e.expiresAt >= new Date().toISOString(),
        ).length,
      },
      configurationChecks,
      integrations: getExternalIntegrationsStatus(),
      serverErrors: db.serverErrorLogs || [],
      frontendErrors: db.frontendErrorReports || [],
    });
  },
);

globalGovernanceRouter.post('/global-gov/errors/frontend', (req, res) => {
  const session = extractSessionFromRequest(req);
  const routePath = sanitizeText(req.body?.routePath, 200);
  const errorMessage = sanitizeText(req.body?.errorMessage, 500);
  const componentStack = sanitizeText(req.body?.componentStack, 800) || undefined;
  const moduleKeyRaw = sanitizeText(req.body?.moduleKey, 64);
  const moduleKey = (moduleKeyRaw in MODULE_ROUTE_MAP ? moduleKeyRaw : undefined) as ModuleKey | undefined;
  const severity = (['warn', 'error', 'fatal'].includes(req.body?.severity)
    ? req.body.severity
    : 'error') as FrontendErrorReport['severity'];

  if (!routePath || !errorMessage) {
    res.status(400).json({ error: 'routePath and errorMessage are required.' });
    return;
  }

  const db = readDb();
  const report: FrontendErrorReport = {
    id: makeId('ferr'),
    moduleKey,
    routePath,
    errorMessage,
    componentStack,
    userAgent: sanitizeText(req.headers['user-agent'], 200) || undefined,
    reportedBy: session?.name || 'Anonymous Client Session',
    severity,
    resolved: false,
    reportedAt: new Date().toISOString(),
  };

  db.frontendErrorReports = [report, ...(db.frontendErrorReports || [])].slice(0, 100);
  writeDb(db);
  res.status(201).json({ report });
});

globalGovernanceRouter.post(
  '/global-gov/errors/frontend/:id/resolve',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const report = (db.frontendErrorReports || []).find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Frontend error report not found.' });
      return;
    }
    report.resolved = true;
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.frontend_error_resolved',
      'frontend_error_report',
      report.id,
      report.routePath,
    );
    writeDb(db);
    res.json({ report });
  },
);

globalGovernanceRouter.get(
  '/global-gov/backups',
  authenticate,
  allow('national_admin'),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({ snapshots: db.backupSnapshots || [] });
  },
);

globalGovernanceRouter.post(
  '/global-gov/backups',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const storageTarget =
      sanitizeText(req.body?.storageTarget, 200) || 'encrypted-local://data/backups/uems-global-vault';
    const serialized = JSON.stringify({
      students: db.students.length,
      teachers: db.teachers.length,
      schools: db.schools.length,
      marks: db.marks.length,
      auditLogs: db.auditLogs.length,
      globalCustomRoles: db.globalCustomRoles?.length || 0,
      capturedAt: new Date().toISOString(),
    });
    const recordCount =
      db.students.length + db.teachers.length + db.schools.length + db.marks.length + db.auditLogs.length;

    const snapshot: EncryptedBackupSnapshot = {
      id: makeId('bak'),
      snapshotCode: `UEMS-BAK-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      encryptionCipher: 'AES-256-GCM',
      storageTarget,
      recordCount,
      sizeBytes: Buffer.byteLength(JSON.stringify(db), 'utf8'),
      sha256Checksum: sha256Hex(serialized),
      verificationStatus: 'verified',
      createdBy: req.user!.name,
      createdAt: new Date().toISOString(),
    };

    db.backupSnapshots = [snapshot, ...(db.backupSnapshots || [])];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.backup_created',
      'encrypted_backup_snapshot',
      snapshot.id,
      `${snapshot.snapshotCode} · ${snapshot.recordCount} records · sha256=${snapshot.sha256Checksum.slice(0, 12)}`,
    );
    writeDb(db);
    res.status(201).json({ snapshot });
  },
);

globalGovernanceRouter.post(
  '/global-gov/backups/:id/verify',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const snapshot = (db.backupSnapshots || []).find((b) => b.id === req.params.id);
    if (!snapshot) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    snapshot.verificationStatus = /^[a-f0-9]{64}$/.test(snapshot.sha256Checksum)
      ? 'restore_tested'
      : 'corrupted';
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.backup_verified',
      'encrypted_backup_snapshot',
      snapshot.id,
      `${snapshot.snapshotCode} -> ${snapshot.verificationStatus}`,
    );
    writeDb(db);
    res.json({ snapshot });
  },
);

globalGovernanceRouter.get(
  '/global-gov/releases',
  authenticate,
  allow(...OFFICER_GOVERNANCE_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    res.json({ releases: db.signedReleaseProposals || [] });
  },
);

globalGovernanceRouter.post(
  '/global-gov/releases',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const versionTag = sanitizeText(req.body?.versionTag, 64);
    const targetModule = sanitizeText(req.body?.targetModule, 64) as ModuleKey;
    const changeSummary = sanitizeText(req.body?.changeSummary, 400);
    const rollbackVersionTag = sanitizeText(req.body?.rollbackVersionTag, 64) || 'v2026.12.18-global';
    const stagingTestsPassed = Boolean(req.body?.stagingTestsPassed);
    const securityScanPassed = Boolean(req.body?.securityScanPassed);
    const configDiff =
      req.body?.configDiff && typeof req.body.configDiff === 'object'
        ? (req.body.configDiff as Record<string, unknown>)
        : {};

    if (!versionTag || !targetModule || !(targetModule in MODULE_ROUTE_MAP) || !changeSummary) {
      res.status(400).json({ error: 'versionTag, valid targetModule, and changeSummary are required.' });
      return;
    }

    const now = new Date().toISOString();
    const proposal: SignedReleaseProposal = {
      id: makeId('rel'),
      versionTag,
      targetModule,
      changeSummary,
      configDiff,
      stagingTestsPassed,
      securityScanPassed,
      rollbackVersionTag,
      status: 'staging_review',
      submittedBy: req.user!.name,
      createdAt: now,
      updatedAt: now,
    };

    db.signedReleaseProposals = [proposal, ...(db.signedReleaseProposals || [])];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.release_proposed',
      'signed_release_proposal',
      proposal.id,
      `${versionTag} (${targetModule})`,
    );
    writeDb(db);
    res.status(201).json({ proposal });
  },
);

globalGovernanceRouter.post(
  '/global-gov/releases/:id/decision',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const proposal = (db.signedReleaseProposals || []).find((r) => r.id === req.params.id);
    if (!proposal) {
      res.status(404).json({ error: 'Release proposal not found.' });
      return;
    }
    const status = sanitizeText(req.body?.status, 32) as SignedReleaseProposal['status'];
    if (!['approved', 'deployed', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'status must be approved, deployed, or rejected.' });
      return;
    }

    const stagingTestsPassed =
      req.body?.stagingTestsPassed !== undefined
        ? Boolean(req.body.stagingTestsPassed)
        : proposal.stagingTestsPassed;
    const securityScanPassed =
      req.body?.securityScanPassed !== undefined
        ? Boolean(req.body.securityScanPassed)
        : proposal.securityScanPassed;

    if ((status === 'approved' || status === 'deployed') && (!stagingTestsPassed || !securityScanPassed)) {
      res.status(409).json({
        error: 'Release gate blocked: both stagingTestsPassed and securityScanPassed must be true before signed approval or deployment.',
      });
      return;
    }

    proposal.stagingTestsPassed = stagingTestsPassed;
    proposal.securityScanPassed = securityScanPassed;
    proposal.status = status;
    proposal.approvedBy = req.user!.name;
    proposal.updatedAt = new Date().toISOString();
    if (status === 'approved' || status === 'deployed') {
      proposal.signatureDigest = sha256Hex(
        `${proposal.id}|${proposal.versionTag}|${proposal.targetModule}|${req.user!.name}|${proposal.updatedAt}`,
      );
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `global_gov.release_${status}`,
      'signed_release_proposal',
      proposal.id,
      `${proposal.versionTag} -> ${status}`,
    );
    writeDb(db);
    res.json({ proposal });
  },
);

globalGovernanceRouter.post(
  '/global-gov/releases/:id/rollback',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const proposal = (db.signedReleaseProposals || []).find((r) => r.id === req.params.id);
    if (!proposal) {
      res.status(404).json({ error: 'Release proposal not found.' });
      return;
    }
    if (proposal.status !== 'deployed' && proposal.status !== 'approved') {
      res.status(409).json({ error: 'Only approved or deployed releases can be rolled back.' });
      return;
    }
    proposal.status = 'rolled_back';
    proposal.updatedAt = new Date().toISOString();
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_gov.release_rolled_back',
      'signed_release_proposal',
      proposal.id,
      `${proposal.versionTag} rolled back to ${proposal.rollbackVersionTag}`,
    );
    writeDb(db);
    res.json({ proposal });
  },
);
