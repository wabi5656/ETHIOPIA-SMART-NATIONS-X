export interface StudentProtectionPolicy {
  appName: string;
  appEnv: string;
  permanentRegistration: boolean;
  unauthorizedDeletion: boolean;
  unauthorizedModification: boolean;
  softDelete: boolean;
  restoreRecords: boolean;
  auditLog: boolean;
  automaticBackup: boolean;
  superAdminApproval: boolean;
  requireMFA: boolean;
}

function readBoolEnv(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return defaultValue;
  return raw.toLowerCase() === 'true' || raw === '1';
}

/**
 * Fail-closed student protection policy loaded from environment flags.
 * Unauthorized deletion and unauthorized modification are permanently false.
 */
export function getStudentProtectionPolicy(): StudentProtectionPolicy {
  return {
    appName: process.env.APP_NAME || 'ETHIOPIA_SMART_NATIONS_X',
    appEnv: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    permanentRegistration: readBoolEnv('ENABLE_STUDENT_PROTECTION', true),
    unauthorizedDeletion: false,
    unauthorizedModification: false,
    softDelete: readBoolEnv('ENABLE_SOFT_DELETE', true),
    restoreRecords: true,
    auditLog: readBoolEnv('ENABLE_AUDIT_LOG', true),
    automaticBackup: readBoolEnv('ENABLE_AUTOMATIC_BACKUP', true),
    superAdminApproval: readBoolEnv('REQUIRE_ADMIN_APPROVAL', true),
    requireMFA: readBoolEnv('REQUIRE_MFA_FOR_DELETION', true),
  };
}

export const studentProtection: StudentProtectionPolicy = getStudentProtectionPolicy();

export interface DeletionCandidateUser {
  role?: string;
  ownerVerified?: boolean;
  mfaVerified?: boolean;
}

export interface DeletionAuthorizationResult {
  authorized: true;
  studentId: string;
  reason: string;
  authorizedByRole: string;
  policyEnforced: {
    superAdminApproval: boolean;
    requireMFA: boolean;
    softDeleteEnabled: boolean;
    automaticBackupEnabled: boolean;
  };
  authorizedAt: string;
}

/**
 * Strict server-side authorization guard for permanent student deletion.
 * Only a verified GLOBAL SUPER ADMIN (national_admin + ownerVerified) who has
 * passed MFA verification and supplied a non-empty studentId + reason may proceed.
 */
export function authorizeStudentDeletion(
  user: DeletionCandidateUser | null | undefined,
  studentId: string,
  reason: string,
): DeletionAuthorizationResult {
  const policy = getStudentProtectionPolicy();
  const isGlobalSuperAdmin =
    Boolean(user) &&
    (user?.role === 'GLOBAL_SUPER_ADMIN' ||
      (user?.role === 'national_admin' && user?.ownerVerified === true));

  if (!isGlobalSuperAdmin) {
    throw new Error('ACCESS DENIED');
  }

  if (policy.requireMFA && !user?.mfaVerified) {
    throw new Error('MFA VERIFICATION REQUIRED');
  }

  const trimmedId = (studentId || '').trim();
  const trimmedReason = (reason || '').trim();
  if (!trimmedId || !trimmedReason) {
    throw new Error('STUDENT ID AND REASON REQUIRED');
  }

  return {
    authorized: true,
    studentId: trimmedId,
    reason: trimmedReason,
    authorizedByRole: user?.role || 'national_admin',
    policyEnforced: {
      superAdminApproval: policy.superAdminApproval,
      requireMFA: policy.requireMFA,
      softDeleteEnabled: policy.softDelete,
      automaticBackupEnabled: policy.automaticBackup,
    },
    authorizedAt: new Date().toISOString(),
  };
}
