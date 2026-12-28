import crypto from 'crypto';
import express from 'express';
import {
  allow,
  authenticate,
  authenticateAdminPasscode,
  authenticateUsernamePassword,
  authenticateOwnerWithPasswordOnly,
  setupOwnerWithPasswordOnly,
  beginMfaEnrollment,
  changeOwnCredentials,
  clearRefreshCookie,
  confirmMfaEnrollment,
  confirmPasswordReset,
  CROSS_SCHOOL_ROLES,
  disableMfaEnrollment,
  extractBearerToken,
  extractSessionFromRequest,
  generateOwnerRecoveryCodes,
  getAuthConfigurationStatus,
  hasClaimedOwnerAccount,
  issueRefreshToken,
  issueSessionToken,
  listBlockedAccountsForReview,
  listSecurityAlertsForOwner,
  readRefreshCookie,
  recoverOwnerWithCode,
  registerUserAccount,
  requestPasswordReset,
  requestUsernameHelp,
  revokeRefreshTokensForUser,
  revokeSessionToken,
  setRefreshCookie,
  setupInitialAdminPasscode,
  unblockUserAccountByAdmin,
  VALID_ROLES,
  verifyMfaChallenge,
  type AuthRequest,
  type AuthenticatedRole,
} from './auth.ts';
import {
  appendAudit,
  appendStudentProtectionAudit,
  computeStudentIntegrityHash,
  encryptSensitiveField,
  ensureStudentProtectionState,
  getDatabasePersistenceStatus,
  hmacLookupKey,
  makeId,
  maskIdentifier,
  nextUniqueStudentCode,
  pushServerErrorLog,
  readDb,
  resetDbCacheForTests,
  toPublicWorkspace,
  writeDb,
  type NationalIdentityRecord,
} from './db.ts';
import { checkDatabase } from './postgres.ts';
import { createRateLimiter } from './middleware/rateLimit.ts';
import { registrationRouter } from './routes/registration.ts';
import { biometricRouter } from './routes/biometric.ts';
import { identityRouter } from './routes/identity.ts';
import { academicsRouter, computeLetterGrade, isValidPhotoInput } from './routes/academics.ts';
import { aiRouter } from './routes/ai.ts';
import { esnxRouter } from './routes/esnx.ts';
import { communicationRouter } from './routes/communication.ts';
import { governanceRouter } from './routes/governance.ts';
import { v1GatewayRouter } from './routes/v1Gateway.ts';
import { appAnalyzerRouter } from './routes/appAnalyzer.ts';
import { devStudioRouter } from './routes/devStudio.ts';
import { fayidaKooRouter } from './routes/fayidaKoo.ts';
import { smartAttendanceRouter } from './routes/smartAttendance.ts';
import { uemsInfinityRouter } from './routes/uemsInfinity.ts';
import { globalGovernanceRouter } from './routes/globalGovernance.ts';
import { superEcosystemRouter } from './routes/superEcosystem.ts';
import { globalNetworkRouter } from './routes/globalNetwork.ts';
import { enterpriseRouter } from './routes/enterprise.ts';
import { studentBehaviourRouter } from './routes/studentBehaviour.ts';
import { xbusinessRouter } from './routes/xbusiness.ts';
import { prosperityRouter } from './routes/prosperity.ts';
import { ethiopia2050Router } from './routes/ethiopia2050.ts';
import {
  createEncryptedStudentBackup,
  logAndBlockUnauthorizedStudentDeletion,
  studentProtectionRouter,
} from './routes/studentProtection.ts';
import { sourceZipRouter } from './routes/sourceZip.ts';
import { devopsRouter } from './routes/devops.ts';
import { nationalOperationsRouter } from './routes/nationalOperations.ts';
import { operationsRadarRouter } from './routes/operationsRadar.ts';
import { masterEcosystemRouter } from './routes/masterEcosystem.ts';
import { ethioSmartSuiteRouter } from './routes/ethioSmartSuite.ts';
import { safetyAndDeviceRouter } from './routes/safetyAndDevice.ts';
import { jobRadarAndLifeRouter } from './routes/jobRadarAndLife.ts';
import { universalTransitRouter } from './routes/universalTransit.ts';
import { costOfLivingTenantRouter } from './routes/costOfLivingTenant.ts';
import { globalMobilityV10Router } from './routes/globalMobilityV10.ts';
import { smartEducationV12Router } from './routes/smartEducationV12.ts';
import { smartRadarV13Router } from './routes/smartRadarV13.ts';
import { safetyRadarV135Router } from './routes/safetyRadarV135.ts';
import { qrClassroomAttendanceRouter } from './routes/qrClassroomAttendance.ts';
import { schoolIntelligenceV2Router } from './routes/schoolIntelligenceV2.ts';
import { esnxV3BrainRouter } from './routes/esnxV3Brain.ts';
import { enforceMenuPermissionMiddleware, menuControlRouter } from './routes/menuControl.ts';
import { smartMarksRouter } from './routes/smartMarks.ts';
import { sumContinuousAssessment } from './services/academicAnalyticsService.ts';
import { sendLocalizedError } from './i18n/messages.ts';
import type {
  AttendanceStatus,
  BehaviourNote,
  Course,
  CourseAssignment,
  DocumentType,
  FeeInvoice,
  FinanceTransaction,
  IdentityFraudIncident,
  InvoiceStatus,
  LearningResource,
  MarkChangeHistoryEntry,
  MarkEntry,
  Student,
  Teacher,
} from '../../src/types/uems.ts';

export const apiRouter = express.Router();

const DOCUMENT_TYPES = new Set<DocumentType>([
  'roster',
  'transcript',
  'transfer-sheet',
  'certificate',
  'student-report',
]);
const OFFICIAL_TYPES = new Set<string>(['transfer-sheet', 'certificate']);

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function computeInvoiceStatus(amountDue: number, amountPaid: number, dueDate: string): InvoiceStatus {
  if (amountPaid >= amountDue && amountDue > 0) return 'Paid';
  const today = new Date().toISOString().slice(0, 10);
  if (dueDate < today && amountPaid < amountDue) return 'Overdue';
  if (amountPaid > 0) return 'Partial';
  return 'Pending';
}

function resolveRequestedSchoolId(req: AuthRequest, fallbackSchoolId: string): string {
  const candidate = sanitizeText(req.body?.schoolId, 40);
  if (req.user && CROSS_SCHOOL_ROLES.has(req.user.role)) {
    return candidate || fallbackSchoolId;
  }
  return req.user?.schoolId || candidate || fallbackSchoolId;
}

const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'auth' });
const apiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 600, keyPrefix: 'api' });

apiRouter.use(apiRateLimiter);
apiRouter.use('/auth', authRateLimiter);

apiRouter.use((req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 500) {
      pushServerErrorLog('error', req.originalUrl, `HTTP_${res.statusCode}`, `Server error status ${res.statusCode}`);
    } else if (res.statusCode === 403 || res.statusCode === 429) {
      pushServerErrorLog('warn', req.originalUrl, `HTTP_${res.statusCode}`, `Security or rate limit response ${res.statusCode}`);
    }
  });
  next();
});

apiRouter.get('/health', async (_req, res) => {
  const persistence = getDatabasePersistenceStatus();
  let dbConnected = true;
  let dbError: string | null = null;
  let counts: Record<string, number> | null = null;

  try {
    const db = readDb();
    counts = {
      schools: (db.schools || []).length,
      students: (db.students || []).filter((s) => !s.isArchived).length,
      teachers: (db.teachers || []).length,
      users: (db.userAccounts || []).length,
      marks: (db.marks || []).length + (db.smartMarkRecords || []).length,
    };
  } catch (err) {
    dbConnected = false;
    dbError = err instanceof Error ? err.message : 'Unable to read durable store';
  }

  if (persistence.postgresConfigured) {
    try {
      const pgOk = await checkDatabase();
      if (!pgOk) {
        dbConnected = false;
        dbError = 'PostgreSQL health check returned false';
      }
    } catch (err) {
      dbConnected = false;
      dbError = err instanceof Error ? err.message : 'Unable to reach PostgreSQL';
    }
  }

  const healthy = dbConnected;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    service: 'ETHIOPIA SMART NATIONS X — MIRACLE X 3.0',
    owner: 'Barsiisaa Mitiku Mamo Nagari',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    database: {
      ...persistence,
      connected: dbConnected,
      error: dbError,
    },
    counts,
    checkedAt: new Date().toISOString(),
  });
});

apiRouter.get('/system/database-status', async (_req, res) => {
  const status = getDatabasePersistenceStatus();
  let connected = false;
  let pingError: string | null = null;
  if (status.postgresConfigured) {
    try {
      connected = await checkDatabase();
    } catch (err) {
      pingError = err instanceof Error ? err.message : 'Unable to reach PostgreSQL';
    }
  }
  res.json({
    ...status,
    connected,
    pingError,
    migrationsRange: '000_schema.sql .. 018_app_state_persistence.sql',
    note: status.postgresConfigured
      ? 'PostgreSQL app_state persistence is active with local atomic backup mirroring.'
      : 'Running on local durable JSON store (data/uems-store.json + rolling .bak). Set DATABASE_URL to enable cloud PostgreSQL persistence.',
  });
});

apiRouter.get('/auth/status', (req, res) => {
  res.json(getAuthConfigurationStatus(req));
});

apiRouter.post('/auth/setup', (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  const result = setupInitialAdminPasscode(passcode);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  const db = readDb();
  appendAudit(db, 'National System Administrator', 'national_admin', 'auth.passcode_claimed', 'auth', 'national_admin');
  writeDb(db);
  res.json({ token: result.token, role: 'national_admin' });
});

apiRouter.post('/auth/owner-password/setup', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const session = extractSessionFromRequest(req);
  const isVerifiedAdmin = Boolean(session && session.role === 'national_admin');
  const envSetupToken = (process.env.ESNX_OWNER_SETUP_TOKEN || '').trim();
  if (envSetupToken && !isVerifiedAdmin) {
    const providedSetup = typeof req.body?.setupToken === 'string' ? req.body.setupToken.trim() : '';
    const expectedHash = crypto.createHash('sha256').update(envSetupToken).digest();
    const providedHash = crypto.createHash('sha256').update(providedSetup).digest();
    if (!providedSetup || !crypto.timingSafeEqual(expectedHash, providedHash)) {
      res.status(403).json({
        error:
          'Valid one-time setup token is required — or sign in first with your previous password under Password Only.',
      });
      return;
    }
  }
  const result = setupOwnerWithPasswordOnly(password);
  if (!result.ok || !result.account) {
    res.status(result.status || 400).json({ error: result.error });
    return;
  }
  const { salt: _s, hash: _h, mfaSecretEncrypted: _m, resetTokenHash: _rt, ...safeAccount } = result.account;
  const db = readDb();
  appendAudit(db, safeAccount.fullName, safeAccount.role, 'auth.owner_password_setup', 'auth', safeAccount.username);
  writeDb(db);
  const refreshToken = issueRefreshToken({
    accountId: safeAccount.id,
    role: safeAccount.role,
    username: safeAccount.username,
    name: safeAccount.fullName,
  });
  setRefreshCookie(res, req, refreshToken);
  res.status(201).json({
    account: safeAccount,
    token: result.token,
    refreshToken,
    role: safeAccount.role,
    username: safeAccount.username,
    userName: safeAccount.fullName,
    expiresAt: result.expiresAt,
  });
});

apiRouter.post('/auth/owner-password/login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const ipHeader =
    typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
  const result = authenticateOwnerWithPasswordOnly(password, { ip: clientIp, userAgent });
  if (!result.ok) {
    if (result.status === 429) {
      if (result.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
      }
      res.status(429).json({ error: result.error });
      return;
    }
    sendLocalizedError(req, res, result.status || 401, 'ERR_INVALID_CREDENTIALS', result.error);
    return;
  }
  if (result.mfaRequired) {
    res.json({ mfaRequired: true, challengeToken: result.challengeToken });
    return;
  }
  const db = readDb();
  appendAudit(db, result.userName || 'Application Owner', result.role || 'national_admin', 'auth.login', 'auth', 'owner');
  writeDb(db);
  const refreshToken = issueRefreshToken({
    accountId: result.userId || 'usr-owner',
    role: result.role || 'national_admin',
    username: result.username || 'owner',
    name: result.userName || 'Application Owner',
  });
  setRefreshCookie(res, req, refreshToken);
  res.json({
    token: result.token,
    refreshToken,
    userId: result.userId,
    role: result.role,
    username: result.username,
    userName: result.userName,
    preferredLanguage: result.preferredLanguage,
    expiresAt: result.expiresAt,
  });
});

apiRouter.post('/auth/register', (req, res) => {
  const username = sanitizeText(req.body?.username, 64);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = sanitizeText(req.body?.fullName, 140);
  const email = sanitizeText(req.body?.email, 160);
  const phone = sanitizeText(req.body?.phone, 40) || undefined;
  const requestedRole = sanitizeText(req.body?.role, 40) as AuthenticatedRole;
  const schoolId = sanitizeText(req.body?.schoolId, 40) || undefined;

  // Public self-registration supports student/parent/teacher + citizen/sector profiles; admin & officer roles require National/Regional Admin
  const session = extractSessionFromRequest(req);
  const selfAllowedRoles = new Set<AuthenticatedRole>([
    'student',
    'parent',
    'teacher',
    'citizen',
    'farmer',
    'entrepreneur',
    'investor',
    'researcher',
    'healthcare_pro',
    'organization',
  ]);
  const role: AuthenticatedRole = VALID_ROLES.includes(requestedRole) ? requestedRole : 'citizen';
  const claimOwner = req.body?.claimOwner === true;
  const isVerifiedOwner = Boolean(session && session.role === 'national_admin' && session.ownerVerified);
  const ownerAlreadyClaimed = hasClaimedOwnerAccount(readDb());
  const isOneTimeOwnerClaim = claimOwner && !ownerAlreadyClaimed;
  const effectiveRole: AuthenticatedRole = isOneTimeOwnerClaim ? 'national_admin' : role;

  const envSetupToken = (process.env.ESNX_OWNER_SETUP_TOKEN || '').trim();
  if (isOneTimeOwnerClaim && envSetupToken && !isVerifiedOwner) {
    const providedSetup = typeof req.body?.setupToken === 'string' ? req.body.setupToken.trim() : '';
    const expectedHash = crypto.createHash('sha256').update(envSetupToken).digest();
    const providedHash = crypto.createHash('sha256').update(providedSetup).digest();
    if (!providedSetup || !crypto.timingSafeEqual(expectedHash, providedHash)) {
      res.status(403).json({
        error:
          'Valid one-time setup token is required — or sign in first with your previous password under Password Only.',
      });
      return;
    }
  }

  if (claimOwner && ownerAlreadyClaimed && !isVerifiedOwner) {
    res.status(403).json({
      error: 'The application owner account has already been created. Please sign in with your username and password.',
    });
    return;
  }
  if (effectiveRole === 'national_admin' && !isVerifiedOwner && !isOneTimeOwnerClaim) {
    res.status(403).json({
      error: 'Only the verified Global Super Administrator (platform owner) may create a Global Super Admin account.',
    });
    return;
  }
  if (!isOneTimeOwnerClaim && !selfAllowedRoles.has(effectiveRole) && (!session || !CROSS_SCHOOL_ROLES.has(session.role))) {
    res.status(403).json({
      error: 'Administrative and public-officer roles can only be provisioned by an authenticated National or Regional Administrator.',
    });
    return;
  }

  const result = registerUserAccount(
    { username, password, fullName, email, phone, role: effectiveRole, schoolId },
    {
      allowPrivileged: Boolean(session && CROSS_SCHOOL_ROLES.has(session.role)),
      isOneTimeOwnerClaim,
    },
  );
  if (!result.ok) {
    res.status(result.status || 400).json({ error: result.error });
    return;
  }
  const { salt: _s, hash: _h, mfaSecretEncrypted: _m, resetTokenHash: _rt, ...safeAccount } = result.account!;
  const refreshToken = issueRefreshToken({
    accountId: safeAccount.id,
    role: safeAccount.role,
    username: safeAccount.username,
    name: safeAccount.fullName,
    schoolId: safeAccount.schoolId,
  });
  setRefreshCookie(res, req, refreshToken);
  res.status(201).json({
    account: safeAccount,
    token: result.token,
    refreshToken,
    role: safeAccount.role,
    expiresAt: result.expiresAt,
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (username) {
    const ipHeader = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
    const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
    const result = authenticateUsernamePassword(username, password, { ip: clientIp, userAgent });
    if (!result.ok) {
      if (result.status === 429) {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        res.status(429).json({ error: result.error });
        return;
      }
      sendLocalizedError(req, res, result.status || 401, 'ERR_INVALID_CREDENTIALS', result.error);
      return;
    }
    if (result.mfaRequired) {
      res.json({ mfaRequired: true, challengeToken: result.challengeToken });
      return;
    }
    const db = readDb();
    appendAudit(db, result.userName || username, result.role || 'viewer', 'auth.login', 'auth', username);
    writeDb(db);
    const refreshToken = issueRefreshToken({
      accountId: result.userId || `uems-${result.role}`,
      role: result.role || 'citizen',
      username: result.username || username,
      name: result.userName || username,
    });
    setRefreshCookie(res, req, refreshToken);
    res.json({
      token: result.token,
      refreshToken,
      userId: result.userId,
      role: result.role,
      username: result.username,
      userName: result.userName,
      preferredLanguage: result.preferredLanguage,
      expiresAt: result.expiresAt,
    });
    return;
  }

  const result = authenticateAdminPasscode(passcode);
  if (!result.ok) {
    const isLocked =
      typeof result.error === 'string' &&
      /too many failed|temporarily locked/i.test(result.error);
    res.status(isLocked ? 429 : 401).json({ error: result.error });
    return;
  }
  if (result.mfaRequired) {
    res.json({ mfaRequired: true, challengeToken: result.challengeToken });
    return;
  }
  const db = readDb();
  appendAudit(db, 'National System Administrator', 'national_admin', 'auth.login', 'auth', 'national_admin');
  writeDb(db);
  const refreshToken = issueRefreshToken({
    accountId: 'uems-national_admin',
    role: 'national_admin',
    username: 'national.admin',
    name: 'National System Administrator',
  });
  setRefreshCookie(res, req, refreshToken);
  res.json({ token: result.token, refreshToken, role: 'national_admin', expiresAt: result.expiresAt });
});

apiRouter.post('/auth/logout', authenticate, (req: AuthRequest, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  const rawRefresh = sanitizeText(readRefreshCookie(req), 256) || undefined;
  revokeRefreshTokensForUser(req.user!.sub, rawRefresh);
  clearRefreshCookie(res, req);
  const db = readDb();
  appendAudit(db, req.user!.name, req.user!.role, 'auth.logout', 'auth', req.user!.sub);
  writeDb(db);
  res.json({ loggedOut: true });
});

apiRouter.post('/auth/change-credentials', authenticate, (req: AuthRequest, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newUsername = typeof req.body?.newUsername === 'string' ? sanitizeText(req.body.newUsername, 64) : undefined;
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : undefined;
  const result = changeOwnCredentials(req.user!, { currentPassword, newUsername, newPassword });
  if (!result.ok) {
    res.status(result.status || 400).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    token: result.token,
    refreshToken: result.refreshToken,
    username: result.username,
    userName: result.userName,
    expiresAt: result.expiresAt,
  });
});

apiRouter.post('/auth/password-reset/request', (req, res) => {
  const identifier = sanitizeText(req.body?.usernameOrEmail || req.body?.username || req.body?.email, 160);
  const ipHeader = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
  const result = requestPasswordReset(identifier, { ip: clientIp });
  // Always return the exact same generic response; never expose account existence or raw tokens
  res.json({ ok: true, message: result.message });
});

apiRouter.post('/auth/password-reset/confirm', (req, res) => {
  const resetToken = sanitizeText(req.body?.resetToken, 120);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const ipHeader = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
  const result = confirmPasswordReset(resetToken, newPassword, { ip: clientIp });
  if (!result.ok) {
    res.status(result.status || 400).json({ error: result.error });
    return;
  }
  res.json({ ok: true, message: 'Password updated. All previous sessions have been revoked.' });
});

apiRouter.post('/auth/username-help', (req, res) => {
  const contact = sanitizeText(req.body?.emailOrPhone || req.body?.email || req.body?.phone, 160);
  const ipHeader = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
  const result = requestUsernameHelp(contact, { ip: clientIp });
  res.json({ ok: true, message: result.message });
});

apiRouter.post('/auth/owner-recovery/generate', authenticate, allow('national_admin'), (req: AuthRequest, res) => {
  const result = generateOwnerRecoveryCodes(req.user!);
  if (!result.ok) {
    res.status(result.status || 403).json({ error: result.error });
    return;
  }
  res.json({ ok: true, codes: result.codes });
});

apiRouter.post('/auth/owner-recovery/recover', (req, res) => {
  const username = sanitizeText(req.body?.username, 100);
  const recoveryCode = sanitizeText(req.body?.recoveryCode, 64);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const ipHeader = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
  const result = recoverOwnerWithCode({ username, recoveryCode, newPassword }, { ip: clientIp });
  if (!result.ok) {
    res.status(result.status || 401).json({ error: result.error });
    return;
  }
  if (result.refreshToken) {
    setRefreshCookie(res, req, result.refreshToken);
  }
  res.json({ ok: true, token: result.token, refreshToken: result.refreshToken, role: 'national_admin' });
});

apiRouter.get('/auth/security/blocked-accounts', authenticate, allow('national_admin'), (_req: AuthRequest, res) => {
  res.json({ accounts: listBlockedAccountsForReview() });
});

apiRouter.post('/auth/security/unblock/:userId', authenticate, allow('national_admin'), (req: AuthRequest, res) => {
  const result = unblockUserAccountByAdmin(sanitizeText(req.params.userId, 64), req.user!);
  if (!result.ok) {
    res.status(result.status || 404).json({ error: result.error });
    return;
  }
  res.json({ ok: true, username: result.username });
});

apiRouter.get('/auth/security/alerts', authenticate, allow('national_admin'), (_req: AuthRequest, res) => {
  res.json({ alerts: listSecurityAlertsForOwner() });
});

apiRouter.post('/auth/mfa/verify', (req, res) => {
  const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const result = verifyMfaChallenge(challengeToken, code);
  if (!result.ok) {
    res.status(401).json({ error: result.error });
    return;
  }
  const db = readDb();
  appendAudit(db, 'Verified User', result.role || 'national_admin', 'auth.mfa_login', 'auth', result.role || 'national_admin');
  writeDb(db);
  res.json({ token: result.token, role: result.role || 'national_admin', expiresAt: result.expiresAt });
});

apiRouter.post('/auth/mfa/enroll', authenticate, allow('national_admin'), (_req: AuthRequest, res) => {
  const enrollment = beginMfaEnrollment();
  res.json(enrollment);
});

apiRouter.post('/auth/mfa/verify-enroll', authenticate, allow('national_admin'), (req: AuthRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const result = confirmMfaEnrollment(code);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  const db = readDb();
  appendAudit(db, req.user!.name, req.user!.role, 'auth.mfa_enabled', 'auth', 'national_admin');
  writeDb(db);
  res.json({ ok: true, mfaEnabled: true });
});

apiRouter.post('/auth/mfa/disable', authenticate, allow('national_admin'), (req: AuthRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const result = disableMfaEnrollment(code);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  const db = readDb();
  appendAudit(db, req.user!.name, req.user!.role, 'auth.mfa_disabled', 'auth', 'national_admin');
  writeDb(db);
  res.json({ ok: true, mfaEnabled: false });
});

apiRouter.post('/auth/switch-role', authenticate, (req: AuthRequest, res) => {
  if (!req.user?.ownerVerified) {
    res.status(403).json({ error: 'Only verified workspace owners can switch role previews.' });
    return;
  }
  const targetRole = req.body?.role as AuthenticatedRole;
  if (!VALID_ROLES.includes(targetRole)) {
    res.status(400).json({ error: 'Invalid role requested.' });
    return;
  }
  const schoolId = sanitizeText(req.body?.schoolId, 40) || undefined;
  const token = issueSessionToken(targetRole, schoolId, req.user.mfaVerified);
  res.json({ token, role: targetRole });
});

// Mount Master Admin Menu Control API & enforce backend menu access gates
apiRouter.use('/', menuControlRouter);
apiRouter.use(enforceMenuPermissionMiddleware);

// Mount multi-school registration, biometric adapter, National Identity, Academics/QR/Sync & AI routers
apiRouter.use('/', registrationRouter);
apiRouter.use('/', biometricRouter);
apiRouter.use('/', identityRouter);
apiRouter.use('/', smartMarksRouter);
apiRouter.use('/', academicsRouter);
apiRouter.use('/', aiRouter);
apiRouter.use('/', esnxRouter);
apiRouter.use('/', communicationRouter);
apiRouter.use('/', governanceRouter);
apiRouter.use('/', appAnalyzerRouter);
apiRouter.use('/', devStudioRouter);
apiRouter.use('/', fayidaKooRouter);
apiRouter.use('/', smartAttendanceRouter);
apiRouter.use('/', uemsInfinityRouter);
apiRouter.use('/', globalGovernanceRouter);
apiRouter.use('/', superEcosystemRouter);
apiRouter.use('/', globalNetworkRouter);
apiRouter.use('/', enterpriseRouter);
apiRouter.use('/', studentBehaviourRouter);
apiRouter.use('/', xbusinessRouter);
apiRouter.use('/', prosperityRouter);
apiRouter.use('/', ethiopia2050Router);
apiRouter.use('/', studentProtectionRouter);
apiRouter.use('/', sourceZipRouter);
apiRouter.use('/', devopsRouter);
apiRouter.use('/', nationalOperationsRouter);
apiRouter.use('/', operationsRadarRouter);
apiRouter.use('/', masterEcosystemRouter);
apiRouter.use('/', ethioSmartSuiteRouter);
apiRouter.use('/', safetyAndDeviceRouter);
apiRouter.use('/', jobRadarAndLifeRouter);
apiRouter.use('/', universalTransitRouter);
apiRouter.use('/', costOfLivingTenantRouter);
apiRouter.use('/', globalMobilityV10Router);
apiRouter.use('/', smartEducationV12Router);
apiRouter.use('/', smartRadarV13Router);
apiRouter.use('/', safetyRadarV135Router);
apiRouter.use('/', qrClassroomAttendanceRouter);
apiRouter.use('/', schoolIntelligenceV2Router);
apiRouter.use('/', esnxV3BrainRouter);
apiRouter.use('/v1', v1GatewayRouter);

// Workspace Loader (applies multi-school, parent, student, and audit RBAC boundaries)
apiRouter.get('/workspace', (req, res) => {
  const db = readDb();
  const session = extractSessionFromRequest(req);
  const publicWs = toPublicWorkspace(db);

  const requestedSchoolId = sanitizeText(req.query.school_id, 40);
  const canCrossSchool = !session || CROSS_SCHOOL_ROLES.has(session.role);

  // Lock school-scoped authenticated roles strictly to their schoolId
  const effectiveSchoolFilter = canCrossSchool
    ? requestedSchoolId && requestedSchoolId !== 'all'
      ? requestedSchoolId
      : null
    : session?.schoolId || null;

  const bySchool = <T extends { schoolId: string }>(items: T[]): T[] =>
    effectiveSchoolFilter ? items.filter((item) => item.schoolId === effectiveSchoolFilter) : items;

  if (session?.role === 'parent') {
    const allowedStudents = publicWs.students.filter((s) => s.parentUserId === session.parentUserId);
    const allowedIds = new Set(allowedStudents.map((s) => s.id));
    const allowedUuids = new Set(allowedStudents.map((s) => s.studentUuid));
    res.json({
      ...publicWs,
      students: allowedStudents,
      nationalIdentities: publicWs.nationalIdentities.filter((n) => allowedUuids.has(n.studentUuid)),
      transfers: publicWs.transfers.filter((t) => allowedUuids.has(t.studentUuid)),
      teachers: bySchool(publicWs.teachers),
      sections: bySchool(publicWs.sections),
      teacherAssignments: bySchool(publicWs.teacherAssignments),
      examinations: bySchool(publicWs.examinations).filter((e) => e.status === 'published'),
      examinationAttempts: (publicWs.examinationAttempts || []).filter(
        (a) => a.status !== 'deleted' && allowedIds.has(a.participantId),
      ),
      certificates: publicWs.certificates.filter((c) => allowedIds.has(c.studentId)),
      scholarshipApplications: publicWs.scholarshipApplications.filter((a) => allowedIds.has(a.studentId)),
      aiLogs: publicWs.aiLogs.filter((l) => l.userId === session.sub),
      syncLogs: [],
      userAccounts: [],
      registrationPayments: [],
      biometricDevices: bySchool(publicWs.biometricDevices),
      biometricConsents: publicWs.biometricConsents.filter((c) => allowedIds.has(c.studentId)),
      studentBiometrics: publicWs.studentBiometrics.filter((b) => allowedIds.has(b.studentId)),
      marks: publicWs.marks.filter(
        (m) =>
          allowedIds.has(m.studentId) &&
          m.published !== false &&
          (!m.submissionStatus || m.submissionStatus === 'approved'),
      ),
      behaviourNotes: publicWs.behaviourNotes.filter(
        (b) =>
          allowedIds.has(b.studentId) &&
          b.visibility === 'parent_director_admin' &&
          (!b.reviewStatus || b.reviewStatus === 'approved'),
      ),
      documentApprovals: publicWs.documentApprovals.filter((a) => allowedIds.has(a.studentId)),
      invoices: publicWs.invoices.filter((i) => allowedIds.has(i.studentId)),
      attendance: publicWs.attendance.filter((a) => allowedIds.has(a.studentId)),
      courses: bySchool(publicWs.courses),
      notices: bySchool(publicWs.notices),
      notifications: publicWs.notifications.filter(
        (n) =>
          (n.recipientRole === 'parent' && n.recipientParentId === session.parentUserId) ||
          (n.schoolId === 'national' && n.recipientRole === 'parent'),
      ),
      employmentApplications: [],
      financeTransactions: [],
      auditLogs: [],
      idCards: (publicWs.idCards || []).filter((c) => allowedIds.has(c.studentId)),
      markChangeHistory: (publicWs.markChangeHistory || []).filter((h) => allowedIds.has(h.studentId)),
      identityFraudIncidents: [],
      identityAppeals: (publicWs.identityAppeals || []).filter(
        (a) => (a.studentId && allowedIds.has(a.studentId)) || a.submittedBy === session.name,
      ),
      bleCalibrations: [],
      studentBleTokens: [],
      smartAttendanceSessions: [],
      smartAttendanceEntries: (publicWs.smartAttendanceEntries || []).filter((e) => allowedIds.has(e.studentId)),
      attendanceAudioAlerts: [],
      universalEmployees: [],
      employeeMovements: [],
      employeeActivities: [],
      smartScoreBoxes: (publicWs.smartScoreBoxes || []).filter(
        (b) => allowedIds.has(b.studentId) && b.approvalState === 'approved',
      ),
      infinityApprovals: [],
      systemTestingState: undefined,
      serverErrorLogs: [],
      adminHierarchy: [],
      adminCreationRequests: [],
      hierarchicalComments: [],
      centralCommentArchive: [],
      outboxEvents: [],
      moduleAssignments: [],
      globalCustomRoles: [],
      dynamicPermissionGrants: [],
      emergencyAccessLogs: [],
      approvalWorkflowConfigs: [],
      universalApprovalRequests: [],
      frontendErrorReports: [],
      signedReleaseProposals: [],
      backupSnapshots: [],
      attendanceSensorConfigs: [],
      attendanceSensorEvents: (publicWs.attendanceSensorEvents || []).filter((e) => allowedIds.has(e.studentId)),
      superEcosystem: publicWs.superEcosystem
        ? {
            ...publicWs.superEcosystem,
            careerApplications: publicWs.superEcosystem.careerApplications.filter(
              (a) => a.applicantUserId === session.sub,
            ),
            transportBoardingLogs: publicWs.superEcosystem.transportBoardingLogs.filter((l) =>
              allowedIds.has(l.studentId),
            ),
            gpsCheckins: publicWs.superEcosystem.gpsCheckins.filter((g) => allowedIds.has(g.studentId)),
            marketplaceOrders: publicWs.superEcosystem.marketplaceOrders.filter(
              (o) => o.buyerUserId === session.sub,
            ),
            libraryLoans: publicWs.superEcosystem.libraryLoans.filter(
              (l) => l.borrowerUserId === session.sub,
            ),
          }
        : undefined,
      globalNetwork: publicWs.globalNetwork
        ? {
            regions: publicWs.globalNetwork.regions,
            institutions: publicWs.globalNetwork.institutions,
            verifiableCredentials: publicWs.globalNetwork.verifiableCredentials.filter(
              (vc) => vc.subjectId === session.sub || allowedIds.has(vc.subjectId),
            ),
            webhooks: [],
            privacyConsents: publicWs.globalNetwork.privacyConsents.filter((c) => c.userId === session.sub),
            retentionRequests: publicWs.globalNetwork.retentionRequests.filter((r) => r.requesterUserId === session.sub),
          }
        : undefined,
      enterprise: publicWs.enterprise
        ? {
            institutionAdmins: [],
            profileMenuPermissions: publicWs.enterprise.profileMenuPermissions,
            institutionalPolicies: [],
            securityIncidents: [],
            backups: [],
            documents: publicWs.enterprise.documents
              .filter((d) => d.ownerUserId === session.sub)
              .map(({ storedDataUrl: _omit, ...safe }) => safe),
            identityInvestigations: [],
            developerMembers: [],
            developerFeatures: publicWs.enterprise.developerFeatures.filter((f) => f.activationStatus === 'active'),
          }
        : undefined,
      supportTickets: (publicWs.supportTickets || []).filter(
        (t) =>
          t.creatorAccountId === session.sub ||
          (session.username && t.creatorUsername.toLowerCase() === session.username.toLowerCase()),
      ),
    });
    return;
  }

  if (session?.role === 'student') {
    const selfId = session.studentId || 'stu-001';
    const selfStudents = publicWs.students.filter((s) => s.id === selfId);
    const selfUuids = new Set(selfStudents.map((s) => s.studentUuid));
    const selfCourseIds = new Set(bySchool(publicWs.courses).map((c) => c.id));
    res.json({
      ...publicWs,
      students: selfStudents,
      nationalIdentities: publicWs.nationalIdentities.filter((n) => selfUuids.has(n.studentUuid)),
      transfers: publicWs.transfers.filter((t) => selfUuids.has(t.studentUuid)),
      teachers: bySchool(publicWs.teachers),
      sections: bySchool(publicWs.sections),
      teacherAssignments: bySchool(publicWs.teacherAssignments),
      examinations: bySchool(publicWs.examinations).filter((e) => e.status === 'published'),
      examinationAttempts: (publicWs.examinationAttempts || []).filter(
        (a) => a.status !== 'deleted' && a.participantId === selfId,
      ),
      certificates: publicWs.certificates.filter((c) => c.studentId === selfId),
      scholarshipApplications: publicWs.scholarshipApplications.filter((a) => a.studentId === selfId),
      aiLogs: publicWs.aiLogs.filter((l) => l.userId === session.sub),
      syncLogs: [],
      userAccounts: [],
      registrationPayments: [],
      biometricDevices: [],
      biometricConsents: publicWs.biometricConsents.filter((c) => c.studentId === selfId),
      studentBiometrics: publicWs.studentBiometrics.filter((b) => b.studentId === selfId),
      marks: publicWs.marks.filter(
        (m) =>
          m.studentId === selfId &&
          m.published !== false &&
          (!m.submissionStatus || m.submissionStatus === 'approved'),
      ),
      behaviourNotes: publicWs.behaviourNotes.filter(
        (b) =>
          b.studentId === selfId &&
          b.reviewStatus === 'approved' &&
          b.visibility === 'parent_director_admin',
      ),
      documentApprovals: publicWs.documentApprovals.filter((a) => a.studentId === selfId),
      invoices: publicWs.invoices.filter((i) => i.studentId === selfId),
      attendance: publicWs.attendance.filter((a) => a.studentId === selfId),
      courses: bySchool(publicWs.courses),
      learningResources: publicWs.learningResources.filter((r) => selfCourseIds.has(r.courseId)),
      assignments: publicWs.assignments.filter((a) => selfCourseIds.has(a.courseId)),
      notices: bySchool(publicWs.notices),
      notifications: publicWs.notifications.filter(
        (n) => n.schoolId === 'national' && n.recipientRole === 'student',
      ),
      employmentApplications: [],
      financeTransactions: [],
      auditLogs: [],
      idCards: (publicWs.idCards || []).filter((c) => c.studentId === selfId),
      markChangeHistory: (publicWs.markChangeHistory || []).filter((h) => h.studentId === selfId),
      identityFraudIncidents: [],
      identityAppeals: (publicWs.identityAppeals || []).filter(
        (a) => a.studentId === selfId || a.submittedBy === session.name,
      ),
      bleCalibrations: [],
      studentBleTokens: (publicWs.studentBleTokens || []).filter((t) => t.studentId === selfId),
      smartAttendanceSessions: [],
      smartAttendanceEntries: (publicWs.smartAttendanceEntries || []).filter((e) => e.studentId === selfId),
      attendanceAudioAlerts: [],
      universalEmployees: [],
      employeeMovements: [],
      employeeActivities: [],
      smartScoreBoxes: (publicWs.smartScoreBoxes || []).filter(
        (b) => b.studentId === selfId && b.approvalState === 'approved',
      ),
      infinityApprovals: [],
      systemTestingState: undefined,
      serverErrorLogs: [],
      adminHierarchy: [],
      adminCreationRequests: [],
      hierarchicalComments: [],
      centralCommentArchive: [],
      outboxEvents: [],
      moduleAssignments: [],
      globalCustomRoles: [],
      dynamicPermissionGrants: [],
      emergencyAccessLogs: [],
      approvalWorkflowConfigs: [],
      universalApprovalRequests: [],
      frontendErrorReports: [],
      signedReleaseProposals: [],
      backupSnapshots: [],
      attendanceSensorConfigs: [],
      attendanceSensorEvents: (publicWs.attendanceSensorEvents || []).filter(
        (e) => e.studentId === selfId,
      ),
      superEcosystem: publicWs.superEcosystem
        ? {
            ...publicWs.superEcosystem,
            careerApplications: publicWs.superEcosystem.careerApplications.filter(
              (a) => a.applicantUserId === session.sub,
            ),
            transportBoardingLogs: publicWs.superEcosystem.transportBoardingLogs.filter(
              (l) => l.studentId === selfId,
            ),
            gpsCheckins: publicWs.superEcosystem.gpsCheckins.filter((g) => g.studentId === selfId),
            marketplaceOrders: publicWs.superEcosystem.marketplaceOrders.filter(
              (o) => o.buyerUserId === session.sub,
            ),
            libraryLoans: publicWs.superEcosystem.libraryLoans.filter(
              (l) => l.borrowerUserId === session.sub,
            ),
          }
        : undefined,
      globalNetwork: publicWs.globalNetwork
        ? {
            regions: publicWs.globalNetwork.regions,
            institutions: publicWs.globalNetwork.institutions,
            verifiableCredentials: publicWs.globalNetwork.verifiableCredentials.filter(
              (vc) => vc.subjectId === session.sub || vc.subjectId === selfId,
            ),
            webhooks: [],
            privacyConsents: publicWs.globalNetwork.privacyConsents.filter((c) => c.userId === session.sub),
            retentionRequests: publicWs.globalNetwork.retentionRequests.filter((r) => r.requesterUserId === session.sub),
          }
        : undefined,
      enterprise: publicWs.enterprise
        ? {
            institutionAdmins: [],
            profileMenuPermissions: publicWs.enterprise.profileMenuPermissions,
            institutionalPolicies: [],
            securityIncidents: [],
            backups: [],
            documents: publicWs.enterprise.documents
              .filter((d) => d.ownerUserId === session.sub)
              .map(({ storedDataUrl: _omit, ...safe }) => safe),
            identityInvestigations: [],
            developerMembers: [],
            developerFeatures: publicWs.enterprise.developerFeatures.filter((f) => f.activationStatus === 'active'),
          }
        : undefined,
      supportTickets: (publicWs.supportTickets || []).filter(
        (t) =>
          t.creatorAccountId === session.sub ||
          (session.username && t.creatorUsername.toLowerCase() === session.username.toLowerCase()),
      ),
    });
    return;
  }

  const citizenSectorRoles = new Set<AuthenticatedRole>([
    'citizen',
    'farmer',
    'entrepreneur',
    'investor',
    'researcher',
    'healthcare_pro',
    'organization',
  ]);
  if (session && citizenSectorRoles.has(session.role)) {
    res.json({
      ...publicWs,
      userProfiles: publicWs.userProfiles.filter(
        (p) => p.consentProfileSharing || p.accountId === session.sub || p.username === session.username,
      ),
      skillsPassports: publicWs.skillsPassports.filter(
        (s) => s.consentGranted || s.userId === session.sub,
      ),
      students: [],
      nationalIdentities: [],
      transfers: [],
      teachers: [],
      examinations: [],
      examinationAttempts: [],
      certificates: [],
      scholarshipApplications: [],
      aiLogs: publicWs.aiLogs.filter((l) => l.userId === session.sub),
      syncLogs: [],
      userAccounts: [],
      registrationPayments: [],
      biometricDevices: [],
      biometricConsents: [],
      studentBiometrics: [],
      marks: [],
      behaviourNotes: [],
      documentApprovals: [],
      invoices: [],
      financeTransactions: [],
      employmentApplications: publicWs.employmentApplications.map(({ contactInfo: _ci, ...masked }) => ({
        ...masked,
        contactInfo: 'Protected (Officer View)',
      })),
      notifications: publicWs.notifications.filter(
        (n) => n.schoolId === 'national' || n.recipientRole === session.role,
      ),
      auditLogs: [],
      idCards: [],
      identityAppeals: [],
      bleCalibrations: [],
      studentBleTokens: [],
      smartAttendanceSessions: [],
      smartAttendanceEntries: [],
      attendanceAudioAlerts: [],
      universalEmployees: [],
      employeeMovements: [],
      employeeActivities: [],
      smartScoreBoxes: [],
      infinityApprovals: [],
      adminHierarchy: [],
      adminCreationRequests: [],
      hierarchicalComments: [],
      centralCommentArchive: [],
      outboxEvents: [],
      moduleAssignments: [],
      globalCustomRoles: [],
      dynamicPermissionGrants: [],
      emergencyAccessLogs: [],
      approvalWorkflowConfigs: [],
      universalApprovalRequests: [],
      frontendErrorReports: [],
      signedReleaseProposals: [],
      backupSnapshots: [],
      attendanceSensorConfigs: [],
      attendanceSensorEvents: [],
      superEcosystem: publicWs.superEcosystem
        ? {
            ...publicWs.superEcosystem,
            marketplaceListings: publicWs.superEcosystem.marketplaceListings.filter(
              (m) => m.status === 'approved' || m.sellerUserId === session.sub,
            ),
            marketplaceOrders: publicWs.superEcosystem.marketplaceOrders.filter(
              (o) => o.buyerUserId === session.sub,
            ),
            libraryLoans: publicWs.superEcosystem.libraryLoans.filter(
              (l) => l.borrowerUserId === session.sub,
            ),
            careerApplications: publicWs.superEcosystem.careerApplications.filter(
              (a) => a.applicantUserId === session.sub,
            ),
            transportRoutes: [],
            transportBoardingLogs: [],
            gpsCheckins: [],
          }
        : undefined,
      globalNetwork: publicWs.globalNetwork
        ? {
            regions: publicWs.globalNetwork.regions,
            institutions: publicWs.globalNetwork.institutions,
            verifiableCredentials: publicWs.globalNetwork.verifiableCredentials.filter(
              (vc) => vc.subjectId === session.sub,
            ),
            webhooks: [],
            privacyConsents: publicWs.globalNetwork.privacyConsents.filter((c) => c.userId === session.sub),
            retentionRequests: publicWs.globalNetwork.retentionRequests.filter((r) => r.requesterUserId === session.sub),
          }
        : undefined,
      enterprise: publicWs.enterprise
        ? {
            institutionAdmins: [],
            profileMenuPermissions: publicWs.enterprise.profileMenuPermissions,
            institutionalPolicies: [],
            securityIncidents: [],
            backups: [],
            documents: publicWs.enterprise.documents
              .filter((d) => d.ownerUserId === session.sub)
              .map(({ storedDataUrl: _omit, ...safe }) => safe),
            identityInvestigations: [],
            developerMembers: [],
            developerFeatures: publicWs.enterprise.developerFeatures.filter((f) => f.activationStatus === 'active'),
          }
        : undefined,
      supportTickets: (publicWs.supportTickets || []).filter(
        (t) =>
          t.creatorAccountId === session.sub ||
          (session.username && t.creatorUsername.toLowerCase() === session.username.toLowerCase()),
      ),
    });
    return;
  }

  const scopedStudents = bySchool(publicWs.students);
  const scopedStudentUuids = new Set(scopedStudents.map((s) => s.studentUuid));
  const scopedCourses = bySchool(publicWs.courses);
  const scopedCourseIds = new Set(scopedCourses.map((c) => c.id));
  const canViewAudit =
    session?.role === 'national_admin' ||
    session?.role === 'regional_admin' ||
    session?.role === 'zonal_admin' ||
    session?.role === 'city_admin' ||
    session?.role === 'school_admin' ||
    session?.role === 'director' ||
    session?.role === 'university_admin';

  res.json({
    ...publicWs,
    userProfiles: canViewAudit
      ? publicWs.userProfiles
      : publicWs.userProfiles.filter(
          (p) => p.consentProfileSharing || (session && (p.accountId === session.sub || p.username === session.username)),
        ),
    skillsPassports: canViewAudit
      ? publicWs.skillsPassports
      : publicWs.skillsPassports.filter((s) => s.consentGranted || (session && s.userId === session.sub)),
    students: scopedStudents,
    nationalIdentities: publicWs.nationalIdentities.filter((n) => scopedStudentUuids.has(n.studentUuid)),
    transfers: effectiveSchoolFilter
      ? publicWs.transfers.filter(
          (t) => t.fromSchoolId === effectiveSchoolFilter || t.toSchoolId === effectiveSchoolFilter,
        )
      : publicWs.transfers,
    teachers: bySchool(publicWs.teachers),
    sections: bySchool(publicWs.sections),
    teacherAssignments: bySchool(publicWs.teacherAssignments),
    examinations: ['national_admin', 'regional_admin', 'city_admin', 'zonal_admin', 'university_admin'].includes(
      session?.role || '',
    )
      ? bySchool(publicWs.examinations)
      : bySchool(publicWs.examinations).filter((e) => e.status !== 'deleted'),
    examinationAttempts: ['national_admin', 'regional_admin', 'city_admin', 'zonal_admin', 'university_admin'].includes(
      session?.role || '',
    )
      ? bySchool(publicWs.examinationAttempts || [])
      : bySchool(publicWs.examinationAttempts || []).filter((a) => a.status !== 'deleted'),
    certificates: bySchool(publicWs.certificates),
    scholarshipApplications: bySchool(publicWs.scholarshipApplications),
    employmentApplications: canViewAudit
      ? publicWs.employmentApplications
      : publicWs.employmentApplications.map(({ contactInfo: _ci, ...masked }) => ({
          ...masked,
          contactInfo: 'Protected (Officer View)',
        })),
    userAccounts: canViewAudit
      ? effectiveSchoolFilter
        ? publicWs.userAccounts.filter((u) => !u.schoolId || u.schoolId === effectiveSchoolFilter)
        : publicWs.userAccounts
      : [],
    registrationPayments: bySchool(publicWs.registrationPayments),
    biometricDevices: bySchool(publicWs.biometricDevices),
    biometricConsents: bySchool(publicWs.biometricConsents),
    studentBiometrics: bySchool(publicWs.studentBiometrics),
    marks: bySchool(publicWs.marks),
    universalEmployees: effectiveSchoolFilter
      ? (publicWs.universalEmployees || []).filter((e) => !e.schoolId || e.schoolId === effectiveSchoolFilter)
      : (publicWs.universalEmployees || []),
    smartScoreBoxes: bySchool(publicWs.smartScoreBoxes || []),
    behaviourNotes: bySchool(publicWs.behaviourNotes),
    documentApprovals: bySchool(publicWs.documentApprovals),
    invoices: bySchool(publicWs.invoices),
    financeTransactions: bySchool(publicWs.financeTransactions),
    courses: scopedCourses,
    learningResources: publicWs.learningResources.filter((r) => scopedCourseIds.has(r.courseId)),
    assignments: publicWs.assignments.filter((a) => scopedCourseIds.has(a.courseId)),
    attendance: bySchool(publicWs.attendance),
    notices: bySchool(publicWs.notices),
    notifications: effectiveSchoolFilter
      ? publicWs.notifications.filter((n) => n.schoolId === effectiveSchoolFilter || n.schoolId === 'national')
      : publicWs.notifications,
    auditLogs: canViewAudit
      ? effectiveSchoolFilter
        ? publicWs.auditLogs.filter((a) => !a.schoolId || a.schoolId === effectiveSchoolFilter)
        : publicWs.auditLogs
      : [],
    idCards: bySchool(publicWs.idCards || []),
    assessmentConfigs: bySchool(publicWs.assessmentConfigs || []),
    markChangeHistory: bySchool(publicWs.markChangeHistory || []),
    identityFraudIncidents: canViewAudit ? bySchool(publicWs.identityFraudIncidents || []) : [],
    identityAppeals: bySchool(publicWs.identityAppeals || []),
    bleCalibrations: bySchool(publicWs.bleCalibrations || []),
    studentBleTokens: bySchool(publicWs.studentBleTokens || []),
    smartAttendanceSessions: bySchool(publicWs.smartAttendanceSessions || []),
    smartAttendanceEntries: bySchool(publicWs.smartAttendanceEntries || []),
    attendanceAudioAlerts: canViewAudit || session?.role === 'teacher' ? bySchool(publicWs.attendanceAudioAlerts || []) : [],
    systemTestingState: session?.role === 'national_admin' ? publicWs.systemTestingState : undefined,
    serverErrorLogs: session?.role === 'national_admin' ? publicWs.serverErrorLogs || [] : [],
    adminHierarchy: canViewAudit ? publicWs.adminHierarchy || [] : [],
    adminCreationRequests: session?.role === 'national_admin' ? publicWs.adminCreationRequests || [] : [],
    hierarchicalComments: canViewAudit ? publicWs.hierarchicalComments || [] : [],
    centralCommentArchive: session?.role === 'national_admin' ? publicWs.centralCommentArchive || [] : [],
    outboxEvents: session?.role === 'national_admin' ? publicWs.outboxEvents || [] : [],
    moduleAssignments: session?.role === 'national_admin' ? publicWs.moduleAssignments || [] : [],
    globalCustomRoles: canViewAudit ? publicWs.globalCustomRoles || [] : [],
    dynamicPermissionGrants:
      session?.role === 'national_admin'
        ? publicWs.dynamicPermissionGrants || []
        : session?.username
          ? (publicWs.dynamicPermissionGrants || []).filter(
              (g) => g.subjectUsername.toLowerCase() === session.username!.toLowerCase(),
            )
          : [],
    emergencyAccessLogs: session?.role === 'national_admin' ? publicWs.emergencyAccessLogs || [] : [],
    approvalWorkflowConfigs: canViewAudit ? publicWs.approvalWorkflowConfigs || [] : [],
    universalApprovalRequests: canViewAudit ? publicWs.universalApprovalRequests || [] : [],
    frontendErrorReports: session?.role === 'national_admin' ? publicWs.frontendErrorReports || [] : [],
    signedReleaseProposals: canViewAudit ? publicWs.signedReleaseProposals || [] : [],
    backupSnapshots: session?.role === 'national_admin' ? publicWs.backupSnapshots || [] : [],
    attendanceSensorConfigs: session ? bySchool(publicWs.attendanceSensorConfigs || []) : [],
    attendanceSensorEvents: session ? bySchool(publicWs.attendanceSensorEvents || []) : [],
    globalNetwork: publicWs.globalNetwork
      ? {
          regions: publicWs.globalNetwork.regions,
          institutions: publicWs.globalNetwork.institutions,
          verifiableCredentials: session ? publicWs.globalNetwork.verifiableCredentials : [],
          webhooks: canViewAudit
            ? publicWs.globalNetwork.webhooks.map((w) => ({ ...w, signingSecretHash: '[REDACTED]' }))
            : [],
          privacyConsents: canViewAudit
            ? publicWs.globalNetwork.privacyConsents
            : session
              ? publicWs.globalNetwork.privacyConsents.filter((c) => c.userId === session.sub)
              : [],
          retentionRequests: canViewAudit
            ? publicWs.globalNetwork.retentionRequests
            : session
              ? publicWs.globalNetwork.retentionRequests.filter((r) => r.requesterUserId === session.sub)
              : [],
        }
      : undefined,
    enterprise: publicWs.enterprise
      ? {
          institutionAdmins: canViewAudit ? bySchool(publicWs.enterprise.institutionAdmins) : [],
          profileMenuPermissions: publicWs.enterprise.profileMenuPermissions,
          institutionalPolicies: canViewAudit ? bySchool(publicWs.enterprise.institutionalPolicies) : [],
          securityIncidents: canViewAudit ? publicWs.enterprise.securityIncidents : [],
          backups: session?.role === 'national_admin' ? publicWs.enterprise.backups : [],
          documents: session
            ? bySchool(publicWs.enterprise.documents).map(({ storedDataUrl: _omit, ...safe }) => safe)
            : [],
          identityInvestigations: canViewAudit || session?.role === 'teacher'
            ? bySchool(publicWs.enterprise.identityInvestigations)
            : [],
          developerMembers: session?.role === 'national_admin' ? publicWs.enterprise.developerMembers : [],
          developerFeatures: publicWs.enterprise.developerFeatures,
        }
      : undefined,
    supportTickets:
      session?.role === 'national_admin' || session?.role === 'regional_admin' || session?.role === 'public_servant'
        ? publicWs.supportTickets || []
        : session
          ? (publicWs.supportTickets || []).filter(
              (t) =>
                t.creatorAccountId === session.sub ||
                (session.username && t.creatorUsername.toLowerCase() === session.username.toLowerCase()),
            )
          : [],
  });
});

// Students CRUD
apiRouter.post(
  '/students',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const requestIdHeader = req.headers['x-request-id'];
    const requestId =
      typeof requestIdHeader === 'string' && requestIdHeader.trim()
        ? sanitizeText(requestIdHeader, 80)
        : crypto.randomUUID();
    res.setHeader('x-request-id', requestId);

    const idemHeader = req.headers['idempotency-key'];
    const rawIdemKey =
      (typeof idemHeader === 'string' && idemHeader.trim()) ||
      sanitizeText(req.body?.clientRequestId, 80);
    const idempotencyKey = rawIdemKey ? sanitizeText(rawIdemKey, 80) : '';

    const db = readDb();
    if (idempotencyKey) {
      const prior = (db.idempotencyRecords || []).find(
        (r) => r.key === idempotencyKey && r.entityType === 'student',
      );
      if (prior) {
        const existingStudent = db.students.find((s) => s.id === prior.entityId);
        if (existingStudent) {
          res.status(200).json({
            success: true,
            savedToServer: true,
            idempotentReplay: true,
            requestId,
            student: existingStudent,
            pausedForReview: Boolean(prior.responseSummary?.pausedForReview),
          });
          return;
        }
      }
    }

    const schoolId = resolveRequestedSchoolId(req, db.schools[0]?.id || 'sch-001');
    const fullName = sanitizeText(req.body?.fullName, 120);
    const gradeLevel = sanitizeText(req.body?.gradeLevel, 24);
    const section = sanitizeText(req.body?.section, 10) || 'A';
    const guardianName = sanitizeText(req.body?.guardianName, 120);
    const guardianPhone = sanitizeText(req.body?.guardianPhone, 40);
    const email = sanitizeText(req.body?.email, 160);
    const gender = req.body?.gender === 'Female' ? 'Female' : 'Male';
    const nationalIdNumber = sanitizeText(req.body?.nationalIdNumber, 64);
    const status = (
      ['Active', 'Probation', 'Graduated', 'Suspended'].includes(req.body?.status)
        ? req.body.status
        : 'Active'
    ) as Student['status'];

    if (!fullName || !gradeLevel || !guardianName) {
      res.status(400).json({
        error: 'Student name, grade level, and guardian name are required.',
        requestId,
      });
      return;
    }

    let identityType: 'national_id' | 'temporary_edu_id' = 'temporary_edu_id';
    let nationalIdMasked: string | undefined;
    let nationalIdHmac: string | undefined;
    let nationalIdEncrypted: string | undefined;
    let temporaryEduId: string | undefined;

    const requestedStudentCode = sanitizeText(req.body?.studentCode, 48).toUpperCase();
    if (
      requestedStudentCode &&
      db.students.some((s) => s.studentCode.toUpperCase() === requestedStudentCode)
    ) {
      db.identityFraudIncidents = [
        {
          id: makeId('frd'),
          schoolId,
          stationCode: 'REGISTRATION-DESK',
          scannedCode: requestedStudentCode,
          incidentType: 'duplicate_id',
          severity: 'critical',
          description: `Blocked duplicate student ID registration attempt for ${requestedStudentCode}.`,
          detectedBy: req.user!.name,
          detectedAt: new Date().toISOString(),
          status: 'pending_human_review',
        },
        ...(db.identityFraudIncidents || []),
      ];
      writeDb(db);
      res.status(409).json({
        error: `Duplicate Student ID (${requestedStudentCode}) detected and blocked for human officer review.`,
      });
      return;
    }

    if (nationalIdNumber) {
      nationalIdHmac = hmacLookupKey(nationalIdNumber);
      const duplicateNid = db.nationalIdentities.find((n) => n.nationalIdHmac === nationalIdHmac);
      if (duplicateNid) {
        db.identityFraudIncidents = [
          {
            id: makeId('frd'),
            schoolId,
            stationCode: 'REGISTRATION-DESK',
            scannedCode: maskIdentifier(nationalIdNumber),
            studentUuid: duplicateNid.studentUuid,
            incidentType: 'duplicate_id',
            severity: 'critical',
            description: `Blocked duplicate National ID linked to existing Student UUID ${duplicateNid.studentUuid}.`,
            detectedBy: req.user!.name,
            detectedAt: new Date().toISOString(),
            status: 'pending_human_review',
          },
          ...(db.identityFraudIncidents || []),
        ];
        writeDb(db);
        res.status(409).json({
          error: `Duplicate National ID detected. Existing Student UUID ${duplicateNid.studentUuid} cannot be duplicated.`,
        });
        return;
      }
      identityType = 'national_id';
      nationalIdMasked = maskIdentifier(nationalIdNumber);
      nationalIdEncrypted = encryptSensitiveField(nationalIdNumber);
    } else {
      temporaryEduId = `TMP-ET-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    }

    const suspiciousMatch = db.students.find(
      (s) =>
        (s.fullName.toLowerCase() === fullName.toLowerCase() &&
          s.guardianName.toLowerCase() === guardianName.toLowerCase() &&
          s.schoolId === schoolId) ||
        (email && s.email.toLowerCase() === email.toLowerCase()),
    );
    const holdForReview = Boolean(suspiciousMatch && req.body?.holdForReview === true);
    const finalStatus: Student['status'] = holdForReview ? 'Probation' : status;

    const generated = nextUniqueStudentCode(db.students);
    const nextNum = generated.seq;
    const studentUuid = crypto.randomUUID();
    const today = new Date().toISOString().slice(0, 10);
    const validPhoto = isValidPhotoInput(req.body?.photoDataUrl);
    const studentNumber = sanitizeText(req.body?.studentNumber, 20) || String(db.students.length + 1).padStart(2, '0');
    const student: Student = {
      id: makeId('stu'),
      studentUuid,
      schoolId,
      studentCode: requestedStudentCode || generated.studentCode,
      studentNumber,
      username: `ST${nextNum}${crypto.randomInt(10, 99)}`,
      fullName,
      gender,
      gradeLevel,
      section,
      academicYear: db.academicYear,
      parentUserId: `parent-${nextNum}`,
      guardianName,
      guardianPhone: guardianPhone || 'Not provided',
      email: email || `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@uems.edu`,
      photoDataUrl: validPhoto || undefined,
      enrollmentDate: today,
      status: finalStatus,
      identityType,
      nationalIdMasked,
      temporaryEduId,
      educationHistory: [],
      approvedBy: holdForReview ? 'Pending Review' : req.user!.name,
      approvedAt: today,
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
      consentRecorded: true,
      guardianConsentRef: `CONSENT-${student.studentCode}`,
      createdAt: today,
      updatedAt: today,
    };

    db.students.unshift(student);
    db.nationalIdentities.unshift(identityRecord);
    let createdFraudIncident: IdentityFraudIncident | undefined;
    if (holdForReview && suspiciousMatch) {
      createdFraudIncident = {
        id: makeId('frd'),
        schoolId,
        stationCode: 'REGISTRATION-DESK',
        scannedCode: student.studentCode,
        studentId: student.id,
        studentUuid,
        registeredStudentName: fullName,
        incidentType: 'duplicate_id',
        severity: 'high',
        description: `Suspicious match with ${suspiciousMatch.fullName} (${suspiciousMatch.studentCode}) — registration paused for admin review.`,
        detectedBy: req.user!.name,
        detectedAt: new Date().toISOString(),
        status: 'pending_human_review',
      };
      db.identityFraudIncidents = [createdFraudIncident, ...(db.identityFraudIncidents || [])];
      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId,
        recipientRole: 'school_admin',
        title: 'Suspicious Registration Paused for Review',
        message: `${fullName} matched ${suspiciousMatch.studentCode}. Paused in Probation status pending appeal/review.`,
        relatedStudentId: student.id,
        read: false,
        createdAt: today,
      });
    }
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      holdForReview ? 'student.paused_for_review' : 'student.created',
      'student',
      student.id,
      `${student.fullName} · UUID ${studentUuid}`,
      schoolId,
    );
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
      reason: holdForReview ? 'Registered and held for admin review' : 'Permanent student registration',
      severity: 'info',
      details: `Integrity hash: ${student.integrityHash?.slice(0, 12)}…`,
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
    if (idempotencyKey) {
      db.idempotencyRecords = [
        {
          key: idempotencyKey,
          entityType: 'student',
          entityId: student.id,
          statusCode: holdForReview ? 202 : 201,
          createdAt: new Date().toISOString(),
          responseSummary: { pausedForReview: holdForReview, studentUuid },
        },
        ...(db.idempotencyRecords || []).slice(0, 1999),
      ];
    }
    try {
      writeDb(db);
    } catch (err) {
      resetDbCacheForTests();
      console.error(`[${requestId}] Failed to persist student registration:`, err);
      res.status(500).json({
        error: 'Unable to permanently save student registration right now. Please retry.',
        requestId,
      });
      return;
    }
    res.status(holdForReview ? 202 : 201).json({
      success: true,
      savedToServer: true,
      requestId,
      student,
      pausedForReview: holdForReview,
      ...(createdFraudIncident ? { fraudIncident: createdFraudIncident } : {}),
    });
  },
);

apiRouter.post(
  '/students/restore-batch',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const incoming = Array.isArray(req.body?.students) ? req.body.students : [];
    if (incoming.length === 0) {
      res.json({ restored: 0 });
      return;
    }
    const db = readDb();
    let restored = 0;
    const existingIds = new Set(db.students.map((s) => s.id));
    const existingCodes = new Set(db.students.map((s) => (s.studentCode || '').toUpperCase()));

    for (const raw of incoming.slice(0, 500)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const id = sanitizeText(item.id, 100);
      const fullName = sanitizeText(item.fullName, 160);
      const studentCode = sanitizeText(item.studentCode, 64) || id;
      if (!id || !fullName) continue;
      if (existingIds.has(id) || existingCodes.has(studentCode.toUpperCase())) continue;

      const safeStatus = (
        ['Active', 'Probation', 'Graduated', 'Suspended', 'Archived'].includes(String(item.status))
          ? String(item.status)
          : 'Active'
      ) as Student['status'];

      const safeGender = item.gender === 'Male' ? 'Male' : 'Female';
      const student: Student = {
        id,
        studentUuid: sanitizeText(item.studentUuid, 80) || crypto.randomUUID(),
        studentCode,
        fullName,
        dateOfBirth: sanitizeText(item.dateOfBirth, 30) || '',
        gender: safeGender,
        gradeLevel: sanitizeText(item.gradeLevel, 40) || 'Grade 1',
        section: sanitizeText(item.section, 24) || 'A',
        guardianName: sanitizeText(item.guardianName, 160) || 'Guardian',
        guardianPhone: sanitizeText(item.guardianPhone, 40) || '',
        email: sanitizeText(item.email, 160) || '',
        schoolId: sanitizeText(item.schoolId, 64) || db.schools[0]?.id || 'sch-001',
        academicYear: sanitizeText(item.academicYear, 20) || '2026/27',
        enrollmentDate: sanitizeText(item.enrollmentDate, 30) || new Date().toISOString().slice(0, 10),
        status: safeStatus,
        ...(typeof item.nationalIdNumber === 'string' && item.nationalIdNumber
          ? { nationalIdNumber: sanitizeText(item.nationalIdNumber, 64) }
          : {}),
        ...(typeof item.photoDataUrl === 'string' && item.photoDataUrl.startsWith('data:image/')
          ? { photoDataUrl: item.photoDataUrl.slice(0, 350000) }
          : {}),
      };
      db.students.push(student);
      existingIds.add(id);
      existingCodes.add(studentCode.toUpperCase());
      restored += 1;
    }

    if (restored > 0) {
      writeDb(db);
    }
    res.json({ restored, total: db.students.length });
  },
);

apiRouter.patch(
  '/students/:id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const existing = db.students[idx];
    if (!CROSS_SCHOOL_ROLES.has(req.user!.role) && req.user!.schoolId && existing.schoolId !== req.user!.schoolId) {
      res.status(403).json({ error: 'Cannot modify students belonging to another school.' });
      return;
    }
    const isSuperAdmin = Boolean(req.user!.role === 'national_admin' && req.user!.ownerVerified);

    // Block modifying archived students without explicit Global Super Admin restore
    if ((existing.isArchived || existing.status === 'Archived') && req.body?.status && req.body.status !== 'Archived') {
      res.status(403).json({
        error: 'Archived student records can only be restored by the Global Super Admin via the Restore endpoint.',
      });
      return;
    }

    // Protect immutable core identity fields from unauthorized modification
    const attemptedImmutableChanges: string[] = [];
    if (req.body?.studentUuid && sanitizeText(req.body.studentUuid, 64) !== existing.studentUuid) {
      attemptedImmutableChanges.push('studentUuid');
    }
    if (req.body?.studentCode && sanitizeText(req.body.studentCode, 48) !== existing.studentCode) {
      attemptedImmutableChanges.push('studentCode');
    }
    if (req.body?.fullName && sanitizeText(req.body.fullName, 120) !== existing.fullName) {
      attemptedImmutableChanges.push('fullName');
    }
    if (req.body?.enrollmentDate && sanitizeText(req.body.enrollmentDate, 20) !== existing.enrollmentDate) {
      attemptedImmutableChanges.push('enrollmentDate');
    }
    if (req.body?.schoolId && sanitizeText(req.body.schoolId, 40) !== existing.schoolId) {
      attemptedImmutableChanges.push('schoolId');
    }

    if (attemptedImmutableChanges.length > 0 && !isSuperAdmin) {
      appendStudentProtectionAudit(db, {
        action: 'PROTECTED_FIELD_BLOCKED',
        studentId: existing.id,
        studentUuid: existing.studentUuid,
        studentCode: existing.studentCode,
        studentName: existing.fullName,
        schoolId: existing.schoolId,
        actorId: req.user!.sub,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        reason: `Blocked unauthorized modification of protected field(s): ${attemptedImmutableChanges.join(', ')}`,
        blocked: true,
        severity: 'critical',
      });
      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId: existing.schoolId,
        recipientRole: 'national_admin',
        title: 'Protected Student Field Modification Blocked',
        message: `${req.user!.name} (${req.user!.role}) tried to alter ${attemptedImmutableChanges.join(', ')} on ${existing.fullName} (${existing.studentCode}).`,
        relatedStudentId: existing.id,
        read: false,
        createdAt: new Date().toISOString().slice(0, 10),
      });
      writeDb(db);
      res.status(403).json({
        error: `Protected student identity field(s) (${attemptedImmutableChanges.join(', ')}) cannot be modified without Global Super Admin authorization.`,
      });
      return;
    }

    const modificationReason = sanitizeText(req.body?.modificationReason || req.body?.reason, 300);
    if (attemptedImmutableChanges.length > 0 && modificationReason.length < 5) {
      res.status(400).json({
        error: 'A clear reason (at least 5 characters) is required when the Global Super Admin updates protected student fields.',
      });
      return;
    }

    const updated: Student = {
      ...existing,
      fullName: isSuperAdmin && req.body?.fullName ? sanitizeText(req.body.fullName, 120) || existing.fullName : existing.fullName,
      studentCode: isSuperAdmin && req.body?.studentCode ? sanitizeText(req.body.studentCode, 48) || existing.studentCode : existing.studentCode,
      enrollmentDate: isSuperAdmin && req.body?.enrollmentDate ? sanitizeText(req.body.enrollmentDate, 20) || existing.enrollmentDate : existing.enrollmentDate,
      gradeLevel: sanitizeText(req.body?.gradeLevel, 40) || existing.gradeLevel,
      section: sanitizeText(req.body?.section, 24) || existing.section,
      guardianName: sanitizeText(req.body?.guardianName, 120) || existing.guardianName,
      guardianPhone: sanitizeText(req.body?.guardianPhone, 40) || existing.guardianPhone,
      status: ['Active', 'Probation', 'Graduated', 'Suspended'].includes(req.body?.status)
        ? req.body.status
        : existing.status,
      protectedFieldsLocked: true,
    };
    updated.integrityHash = computeStudentIntegrityHash(updated);
    db.students[idx] = updated;

    appendStudentProtectionAudit(db, {
      action: attemptedImmutableChanges.length > 0 ? 'PROTECTED_FIELD_MODIFIED' : 'STUDENT_MODIFIED',
      studentId: updated.id,
      studentUuid: updated.studentUuid,
      studentCode: updated.studentCode,
      studentName: updated.fullName,
      schoolId: updated.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason:
        modificationReason ||
        (attemptedImmutableChanges.length > 0
          ? `Global Super Admin updated ${attemptedImmutableChanges.join(', ')}`
          : 'Routine profile/class/status update'),
      severity: attemptedImmutableChanges.length > 0 ? 'warning' : 'info',
    });
    appendAudit(db, req.user!.name, req.user!.role, 'student.updated', 'student', updated.id, updated.status, updated.schoolId);
    writeDb(db);
    res.json({ student: updated });
  },
);

// Permanent Student Registration Protection: Direct DELETE NEVER hard-deletes!
apiRouter.delete(
  '/students/:id',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    const target = idx >= 0 ? db.students[idx] : undefined;

    const isVerifiedSuperAdmin = Boolean(
      req.user && req.user.role === 'national_admin' && req.user.ownerVerified,
    );

    if (!isVerifiedSuperAdmin) {
      logAndBlockUnauthorizedStudentDeletion(req, target, 'direct_delete');
      res.status(403).json({
        error:
          'Permanent deletion blocked. Only the verified GLOBAL SUPER ADMIN may authorize student record archival or two-step deletion. This attempt has been logged and reported.',
      });
      return;
    }

    if (!target) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    // Even Global Super Admin direct DELETE performs a SAFE SOFT-ARCHIVE (never hard delete!)
    if (target.isArchived || target.status === 'Archived') {
      res.status(409).json({
        error:
          'Student record is already archived. Use the Two-Step Deletion Approval workflow with password + MFA verification in Student Record Protection to permanently remove it.',
        permanentlyDeleted: false,
      });
      return;
    }

    const reason =
      sanitizeText(req.body?.reason, 300) ||
      'Soft-archived via protected DELETE endpoint (no hard deletion permitted directly).';
    const nowIso = new Date().toISOString();
    const archived: Student = {
      ...target,
      previousStatus: target.status,
      status: 'Archived',
      isArchived: true,
      archivedAt: nowIso,
      archivedBy: req.user!.name,
      archivedByRole: req.user!.role,
      archiveReason: reason,
    };
    db.students[idx] = archived;

    appendStudentProtectionAudit(db, {
      action: 'STUDENT_SOFT_ARCHIVED',
      studentId: archived.id,
      studentUuid: archived.studentUuid,
      studentCode: archived.studentCode,
      studentName: archived.fullName,
      schoolId: archived.schoolId,
      actorId: req.user!.sub,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      reason,
      severity: 'warning',
      details: 'Direct DELETE intercepted and converted to reversible soft-archive. All records preserved.',
    });
    appendAudit(db, req.user!.name, req.user!.role, 'student.soft_archived', 'student', target.id, target.fullName, target.schoolId);
    writeDb(db);
    res.json({
      deleted: false,
      archived: true,
      permanentlyDeleted: false,
      message: 'Record safely archived instead of permanently deleted. Global Super Admin may restore it at any time.',
      student: archived,
    });
  },
);

// Promote or assign student to any of the 19 education levels preserving history
apiRouter.post(
  '/students/:id/promote',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.students.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const existing = db.students[idx];
    if (!CROSS_SCHOOL_ROLES.has(req.user!.role) && req.user!.schoolId && existing.schoolId !== req.user!.schoolId) {
      res.status(403).json({ error: 'Cannot promote students outside your school scope.' });
      return;
    }

    const nextGradeLevel = sanitizeText(req.body?.nextGradeLevel, 48);
    const nextSection = sanitizeText(req.body?.nextSection, 16) || existing.section;
    const nextAcademicYear = sanitizeText(req.body?.academicYear, 24) || existing.academicYear;
    if (!nextGradeLevel) {
      res.status(400).json({ error: 'Target grade / education level is required.' });
      return;
    }

    const school = db.schools.find((s) => s.id === existing.schoolId);
    const history = existing.educationHistory ? [...existing.educationHistory] : [];
    history.push({
      schoolId: existing.schoolId,
      schoolName: school?.name || existing.schoolId,
      institutionTier: school?.institutionTier || 'secondary',
      academicYear: existing.academicYear,
      gradeLevel: existing.gradeLevel,
      status: 'Promoted',
    });

    db.students[idx] = {
      ...existing,
      gradeLevel: nextGradeLevel,
      section: nextSection,
      academicYear: nextAcademicYear,
      educationHistory: history,
    };

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'student.promoted',
      'student',
      existing.id,
      `${existing.fullName}: ${existing.gradeLevel} -> ${nextGradeLevel} (${nextSection})`,
      existing.schoolId,
    );
    writeDb(db);
    res.json({ student: db.students[idx] });
  },
);

// Live Mark Entry
apiRouter.post(
  '/marks',
  authenticate,
  allow('teacher', 'exam_officer', 'national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 40);
    const subjectId = sanitizeText(req.body?.subjectId, 40);
    const academicYear = sanitizeText(req.body?.academicYear, 32) || '2026/2027';
    const term = sanitizeText(req.body?.term, 48) || 'Term 1';
    const assessment = sanitizeText(req.body?.assessment, 64) || 'Midterm';
    const caBreakdown =
      req.body?.caBreakdown && typeof req.body.caBreakdown === 'object'
        ? {
            assessment: Math.max(0, Number(req.body.caBreakdown.assessment || 0)),
            quiz: Math.max(0, Number(req.body.caBreakdown.quiz || 0)),
            classActivity: Math.max(0, Number(req.body.caBreakdown.classActivity || 0)),
            examination: Math.max(0, Number(req.body.caBreakdown.examination || 0)),
            presentation: Math.max(0, Number(req.body.caBreakdown.presentation || 0)),
            project: Math.max(0, Number(req.body.caBreakdown.project || 0)),
          }
        : undefined;
    const midScore =
      req.body?.midScore !== undefined && req.body?.midScore !== '' ? Number(req.body.midScore) : undefined;
    const finalScore =
      req.body?.finalScore !== undefined && req.body?.finalScore !== '' ? Number(req.body.finalScore) : undefined;

    const computedFromCa = caBreakdown ? sumContinuousAssessment(caBreakdown) : null;
    const rawScore =
      req.body?.score !== undefined && req.body?.score !== ''
        ? Number(req.body.score)
        : computedFromCa !== null
          ? computedFromCa + (midScore || 0) + (finalScore || 0)
          : NaN;
    const score = rawScore;
    const maxScore = Number(req.body?.maxScore || (caBreakdown && !midScore && !finalScore ? 40 : 100));
    const requestedStatus = sanitizeText(req.body?.submissionStatus, 24);
    const submissionStatus: MarkEntry['submissionStatus'] = ['draft', 'submitted', 'approved', 'rejected'].includes(
      requestedStatus,
    )
      ? (requestedStatus as MarkEntry['submissionStatus'])
      : 'approved';

    const student = db.students.find((s) => s.id === studentId);
    const subject = db.subjects.find((sub) => sub.id === subjectId);
    if (!student || !subject) {
      res.status(404).json({ error: 'Selected student or subject not found.' });
      return;
    }
    if (!CROSS_SCHOOL_ROLES.has(req.user!.role) && req.user!.schoolId && student.schoolId !== req.user!.schoolId) {
      res.status(403).json({ error: 'Cannot record marks for a student in another school.' });
      return;
    }
    if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
      res.status(400).json({ error: 'Score must be between 0 and max score.' });
      return;
    }

    const now = new Date().toISOString().slice(0, 10);
    const existingIdx = db.marks.findIndex(
      (m) =>
        m.studentId === studentId &&
        m.subjectId === subjectId &&
        m.academicYear === academicYear &&
        m.term === term &&
        m.assessment.toLowerCase() === assessment.toLowerCase(),
    );

    let saved: MarkEntry;
    let prevScore: number | null = null;
    if (existingIdx >= 0) {
      const prev = db.marks[existingIdx];
      prevScore = prev.score;
      saved = {
        ...prev,
        previousScore: prev.score !== score ? prev.score : prev.previousScore,
        score,
        maxScore,
        caBreakdown: caBreakdown || prev.caBreakdown,
        midScore: midScore !== undefined ? midScore : prev.midScore,
        finalScore: finalScore !== undefined ? finalScore : prev.finalScore,
        submissionStatus,
        published: submissionStatus === 'approved',
        letterGrade: computeLetterGrade(score, maxScore),
        enteredBy: req.user!.name,
        updatedAt: now,
      };
      db.marks[existingIdx] = saved;
    } else {
      saved = {
        id: makeId('mrk'),
        schoolId: student.schoolId,
        studentId,
        subjectId,
        subjectName: subject.name,
        academicYear,
        term,
        assessment,
        score,
        maxScore,
        caBreakdown,
        midScore,
        finalScore,
        submissionStatus,
        published: submissionStatus === 'approved',
        letterGrade: computeLetterGrade(score, maxScore),
        enteredBy: req.user!.name,
        approvedBy: submissionStatus === 'approved' ? req.user!.name : undefined,
        approvedAt: submissionStatus === 'approved' ? now : undefined,
        updatedAt: now,
      };
      db.marks.unshift(saved);
    }

    const historyEntry: MarkChangeHistoryEntry = {
      id: makeId('mch'),
      markId: saved.id,
      schoolId: student.schoolId,
      studentId: student.id,
      studentName: student.fullName,
      subjectId: subject.id,
      subjectName: subject.name,
      academicYear,
      term,
      assessment,
      previousScore: prevScore,
      newScore: score,
      maxScore,
      submissionStatus: submissionStatus || 'approved',
      changedBy: req.user!.name,
      changedByRole: req.user!.role,
      changedAt: new Date().toISOString(),
      reason: sanitizeText(req.body?.reason, 200) || (prevScore === null ? 'Initial mark entry' : 'Mark updated'),
    };
    db.markChangeHistory = [historyEntry, ...(db.markChangeHistory || [])].slice(0, 500);

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'mark.saved',
      'mark',
      saved.id,
      `${student.fullName} · ${subject.name} (${score}/${maxScore}) [${submissionStatus}]`,
      student.schoolId,
    );
    writeDb(db);
    res.json({ mark: saved, historyEntry });
  },
);

// Official Document Access & Approval Workflow
apiRouter.get('/students/:id/documents/:type', authenticate, (req: AuthRequest, res) => {
  const type = req.params.type as DocumentType;
  if (!DOCUMENT_TYPES.has(type)) {
    res.status(400).json({ error: 'Unsupported document type.' });
    return;
  }
  const db = readDb();
  const student = db.students.find((s) => s.id === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (req.user!.role === 'parent' && student.parentUserId !== req.user!.parentUserId) {
    res.status(403).json({ error: 'You may only view records linked to your parent account.' });
    return;
  }
  if (req.user!.role === 'student' && student.id !== req.user!.studentId) {
    res.status(403).json({ error: 'You may only view your own student records.' });
    return;
  }
  if (OFFICIAL_TYPES.has(type) && req.user!.role !== 'national_admin') {
    const approval = db.documentApprovals
      .filter((a) => a.studentId === student.id && a.documentType === type)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
    if (!approval || approval.status !== 'approved') {
      res.status(403).json({
        error: 'This official document requires director or administrator approval before printing.',
        approvalStatus: approval?.status || 'not_requested',
      });
      return;
    }
  }

  appendAudit(db, req.user!.name, req.user!.role, 'document.viewed', type, student.id, student.fullName, student.schoolId);
  writeDb(db);
  res.json({
    documentType: type,
    generatedAt: new Date().toISOString(),
    student,
    marks: db.marks.filter((m) => m.studentId === student.id),
  });
});

apiRouter.post(
  '/students/:id/documents/:type/request',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const type = req.params.type;
    if (!OFFICIAL_TYPES.has(type)) {
      res.status(400).json({ error: 'Approval is only required for certificate and transfer-sheet.' });
      return;
    }
    const db = readDb();
    const student = db.students.find((s) => s.id === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const now = new Date().toISOString().slice(0, 10);
    const existingPendingIdx = db.documentApprovals.findIndex(
      (a) => a.studentId === student.id && a.documentType === type && a.status === 'pending',
    );
    let record;
    if (existingPendingIdx >= 0) {
      db.documentApprovals[existingPendingIdx].requestedBy = req.user!.name;
      db.documentApprovals[existingPendingIdx].requestedAt = now;
      record = db.documentApprovals[existingPendingIdx];
    } else {
      record = {
        id: makeId('apr'),
        schoolId: student.schoolId,
        studentId: student.id,
        documentType: type as 'transfer-sheet' | 'certificate',
        status: 'pending' as const,
        requestedBy: req.user!.name,
        requestedAt: now,
      };
      db.documentApprovals.unshift(record);
    }

    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: student.schoolId,
      recipientRole: 'director',
      title: 'Official Document Approval Requested',
      message: `${type === 'certificate' ? 'Certificate' : 'Transfer Sheet'} requested for ${student.fullName} (${student.studentCode}).`,
      relatedStudentId: student.id,
      read: false,
      createdAt: now,
    });

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'document.approval_requested',
      type,
      student.id,
      student.fullName,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ approval: record });
  },
);

apiRouter.post(
  '/document-approvals/:approvalId/review',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const decision = req.body?.decision;
    const reviewNote = sanitizeText(req.body?.reviewNote, 240);
    if (!['approved', 'rejected'].includes(decision)) {
      res.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }
    const db = readDb();
    const idx = db.documentApprovals.findIndex(
      (a) => a.id === req.params.approvalId && a.status === 'pending',
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Pending approval request not found.' });
      return;
    }
    const now = new Date().toISOString().slice(0, 10);
    db.documentApprovals[idx] = {
      ...db.documentApprovals[idx],
      status: decision,
      reviewedBy: req.user!.name,
      reviewedAt: now,
      reviewNote: reviewNote || undefined,
    };
    const updated = db.documentApprovals[idx];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `document.${decision}`,
      updated.documentType,
      updated.studentId,
      reviewNote || `Marked ${decision}`,
      updated.schoolId,
    );
    writeDb(db);
    res.json({ approval: updated });
  },
);

// Behaviour Notes + Automated Parent & Director Notifications
apiRouter.post(
  '/students/:id/behaviour',
  authenticate,
  allow('teacher', 'national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const student = db.students.find((s) => s.id === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const category = (
      ['Commendation', 'Attendance Follow-up', 'Academic Support', 'Conduct'].includes(req.body?.category)
        ? req.body.category
        : 'Academic Support'
    ) as BehaviourNote['category'];
    const factualNote = sanitizeText(req.body?.factualNote, 500);
    const followUp = sanitizeText(req.body?.followUp, 240);
    const visibility =
      req.body?.visibility === 'director_admin_only'
        ? 'director_admin_only'
        : 'parent_director_admin';

    if (factualNote.length < 8) {
      res.status(400).json({ error: 'Please enter a factual note of at least 8 characters.' });
      return;
    }

    const now = new Date().toISOString().slice(0, 10);
    const note: BehaviourNote = {
      id: makeId('beh'),
      schoolId: student.schoolId,
      studentId: student.id,
      category,
      factualNote,
      followUp: followUp || undefined,
      visibility,
      enteredBy: req.user!.name,
      createdAt: now,
    };
    db.behaviourNotes.unshift(note);

    if (visibility === 'parent_director_admin') {
      db.notifications.unshift({
        id: makeId('ntf'),
        schoolId: student.schoolId,
        recipientRole: 'parent',
        recipientParentId: student.parentUserId,
        title: `Student record updated (${category})`,
        message: `A support/behaviour record was added for ${student.fullName}. Please review in Parent Communication.`,
        relatedStudentId: student.id,
        read: false,
        createdAt: now,
      });
    }
    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: student.schoolId,
      recipientRole: 'director',
      title: `Student ${category} logged`,
      message: `${req.user!.name} logged a ${category} note for ${student.fullName}.`,
      relatedStudentId: student.id,
      read: false,
      createdAt: now,
    });

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'behaviour.created',
      'behaviour_note',
      note.id,
      student.fullName,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ note });
  },
);

apiRouter.post('/notifications/:id/read', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const idx = db.notifications.findIndex((n) => n.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  db.notifications[idx].read = true;
  writeDb(db);
  res.json({ notification: db.notifications[idx] });
});

// Manual Attendance Fallback (also used by Biometric View manual mode)
apiRouter.post(
  '/attendance',
  authenticate,
  allow('teacher', 'national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 40);
    const date = sanitizeText(req.body?.date, 20) || new Date().toISOString().slice(0, 10);
    const status = req.body?.status as AttendanceStatus;

    if (!['Present', 'Absent', 'Late', 'Excused'].includes(status)) {
      res.status(400).json({ error: 'Invalid attendance status.' });
      return;
    }
    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const existingIdx = db.attendance.findIndex((a) => a.studentId === studentId && a.date === date);
    if (existingIdx >= 0) {
      db.attendance[existingIdx] = {
        ...db.attendance[existingIdx],
        status,
        method: 'manual',
      };
      writeDb(db);
      res.json({ record: db.attendance[existingIdx] });
      return;
    }

    const record = {
      id: makeId('att'),
      schoolId: student.schoolId,
      studentId,
      date,
      checkIn: new Date().toISOString(),
      method: 'manual' as const,
      status,
    };
    db.attendance.unshift(record);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'attendance.marked',
      'attendance',
      studentId,
      `${date}: ${status} (manual)`,
      student.schoolId,
    );
    writeDb(db);
    res.status(201).json({ record });
  },
);

// Teachers CRUD
apiRouter.post(
  '/teachers',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveRequestedSchoolId(req, db.schools[0]?.id || 'sch-001');
    const fullName = sanitizeText(req.body?.fullName, 120);
    const department = sanitizeText(req.body?.department, 80);
    const qualification = sanitizeText(req.body?.qualification, 120) || 'B.Ed. / M.Sc.';
    const email = sanitizeText(req.body?.email, 160);
    const phone = sanitizeText(req.body?.phone, 40) || '+251 911 000 000';
    const weeklyHours = Math.max(4, Math.min(40, Number(req.body?.weeklyHours) || 18));
    const subjects = sanitizeText(req.body?.subjects, 200)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const assignedClasses = sanitizeText(req.body?.assignedClasses, 200)
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    if (!fullName || !department) {
      res.status(400).json({ error: 'Teacher name and department are required.' });
      return;
    }

    const nextNum = 101 + db.teachers.length;
    const teacher: Teacher = {
      id: makeId('tch'),
      schoolId,
      staffCode: `FAC-${nextNum}`,
      username: `TC${nextNum}${crypto.randomInt(10, 99)}`,
      fullName,
      department,
      subjects: subjects.length ? subjects : ['General Studies'],
      assignedClasses: assignedClasses.length ? assignedClasses : ['Grade 10-A'],
      qualification,
      email: email || `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@uems.edu`,
      phone,
      weeklyHours,
      status: 'Active',
      approvedBy: req.user!.name,
      approvedAt: new Date().toISOString().slice(0, 10),
    };

    db.teachers.unshift(teacher);
    appendAudit(db, req.user!.name, req.user!.role, 'teacher.created', 'teacher', teacher.id, teacher.fullName, schoolId);
    writeDb(db);
    res.status(201).json({ teacher });
  },
);

apiRouter.patch(
  '/teachers/:id',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.teachers.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    const existing = db.teachers[idx];
    db.teachers[idx] = {
      ...existing,
      status: ['Active', 'On Leave', 'Visiting'].includes(req.body?.status)
        ? req.body.status
        : existing.status,
    };
    appendAudit(db, req.user!.name, req.user!.role, 'teacher.updated', 'teacher', existing.id, db.teachers[idx].status, existing.schoolId);
    writeDb(db);
    res.json({ teacher: db.teachers[idx] });
  },
);

// Finance: Invoices + Income/Expense Transactions
apiRouter.post(
  '/finance/invoices',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'finance', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const studentId = sanitizeText(req.body?.studentId, 40);
    const category = (
      ['Tuition', 'Laboratory', 'Library & ICT', 'Transport', 'Examination'].includes(req.body?.category)
        ? req.body.category
        : 'Tuition'
    ) as FeeInvoice['category'];
    const amountDue = Number(req.body?.amountDue);
    const amountPaid = Math.max(0, Number(req.body?.amountPaid) || 0);
    const dueDate = sanitizeText(req.body?.dueDate, 20) || new Date().toISOString().slice(0, 10);

    const student = db.students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Selected student does not exist.' });
      return;
    }
    if (!Number.isFinite(amountDue) || amountDue <= 0) {
      res.status(400).json({ error: 'Invoice amount due must be greater than zero.' });
      return;
    }

    const clampedPaid = Math.min(amountDue, amountPaid);
    const invoice: FeeInvoice = {
      id: makeId('inv'),
      schoolId: student.schoolId,
      invoiceNumber: `INV-2026-${401 + db.invoices.length}`,
      studentId,
      term: db.currentTerm,
      category,
      amountDue,
      amountPaid: clampedPaid,
      dueDate,
      status: computeInvoiceStatus(amountDue, clampedPaid, dueDate),
      lastPaymentDate: clampedPaid > 0 ? new Date().toISOString().slice(0, 10) : undefined,
    };

    db.invoices.unshift(invoice);
    appendAudit(db, req.user!.name, req.user!.role, 'invoice.created', 'fee_invoice', invoice.id, invoice.invoiceNumber, student.schoolId);
    writeDb(db);
    res.status(201).json({ invoice });
  },
);

apiRouter.post(
  '/finance/invoices/:id/payment',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'finance', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.invoices.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const payment = Number(req.body?.paymentAmount);
    if (!Number.isFinite(payment) || payment <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const inv = db.invoices[idx];
    const nextPaid = Math.min(inv.amountDue, inv.amountPaid + payment);
    const today = new Date().toISOString().slice(0, 10);
    db.invoices[idx] = {
      ...inv,
      amountPaid: nextPaid,
      status: computeInvoiceStatus(inv.amountDue, nextPaid, inv.dueDate),
      lastPaymentDate: today,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'invoice.payment_recorded',
      'fee_invoice',
      inv.id,
      `ETB ${payment} on ${inv.invoiceNumber}`,
      inv.schoolId,
    );
    writeDb(db);
    res.json({ invoice: db.invoices[idx] });
  },
);

apiRouter.post(
  '/finance/transactions',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'finance', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveRequestedSchoolId(req, db.schools[0]?.id || 'sch-001');
    const transactionType = req.body?.transactionType === 'expense' ? 'expense' : 'income';
    const category = sanitizeText(req.body?.category, 64);
    const description = sanitizeText(req.body?.description, 240);
    const amount = Number(req.body?.amount);
    const currency = req.body?.currency === 'USD' ? 'USD' : 'ETB';
    const transactionDate = sanitizeText(req.body?.transactionDate, 20) || new Date().toISOString().slice(0, 10);

    if (!category || !description || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Category, description, and positive amount are required.' });
      return;
    }

    const tx: FinanceTransaction = {
      id: makeId('fin'),
      schoolId,
      transactionType,
      category,
      description,
      amount,
      currency,
      transactionDate,
      enteredBy: req.user!.name,
    };
    db.financeTransactions.unshift(tx);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'finance.created',
      'finance_transaction',
      tx.id,
      `${transactionType.toUpperCase()} ${currency} ${amount} · ${category}`,
      schoolId,
    );
    writeDb(db);
    res.status(201).json({ transaction: tx });
  },
);

// E-Learning Courses, Resources & Assignments
apiRouter.post(
  '/courses',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveRequestedSchoolId(req, db.schools[0]?.id || 'sch-001');
    const title = sanitizeText(req.body?.title, 160);
    const description = sanitizeText(req.body?.description, 400);
    const grade = sanitizeText(req.body?.grade, 24) || 'Grade 10';
    if (!title) {
      res.status(400).json({ error: 'Course title is required.' });
      return;
    }
    const course: Course = {
      id: makeId('crs'),
      schoolId,
      title,
      description: description || 'Structured curriculum module.',
      grade,
      teacherName: req.user!.name,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.courses.unshift(course);
    appendAudit(db, req.user!.name, req.user!.role, 'course.created', 'course', course.id, course.title, schoolId);
    writeDb(db);
    res.status(201).json({ course });
  },
);

apiRouter.post(
  '/courses/:id/resources',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const title = sanitizeText(req.body?.title, 160);
    const resourceType = (
      ['Digital Book', 'Lecture Notes', 'Video Lesson', 'Lab Guide'].includes(req.body?.resourceType)
        ? req.body.resourceType
        : 'Digital Book'
    ) as LearningResource['resourceType'];
    const resourceUrl = sanitizeText(req.body?.resourceUrl, 300);

    if (!title || !isSafeHttpUrl(resourceUrl)) {
      res.status(400).json({ error: 'Title and valid http/https resource URL are required.' });
      return;
    }

    const resource: LearningResource = {
      id: makeId('lrs'),
      courseId: req.params.id,
      title,
      resourceType,
      resourceUrl,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.learningResources.unshift(resource);
    appendAudit(db, req.user!.name, req.user!.role, 'resource.created', 'learning_resource', resource.id, title, course.schoolId);
    writeDb(db);
    res.status(201).json({ resource });
  },
);

apiRouter.post(
  '/courses/:id/assignments',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const course = db.courses.find((c) => c.id === req.params.id);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const title = sanitizeText(req.body?.title, 160);
    const instructions = sanitizeText(req.body?.instructions, 400);
    const dueAt = sanitizeText(req.body?.dueAt, 20) || new Date().toISOString().slice(0, 10);
    const maxPoints = Math.max(10, Math.min(500, Number(req.body?.maxPoints) || 100));

    if (!title) {
      res.status(400).json({ error: 'Assignment title is required.' });
      return;
    }

    const assignment: CourseAssignment = {
      id: makeId('asg'),
      courseId: req.params.id,
      title,
      instructions: instructions || 'Complete and submit before deadline.',
      dueAt,
      maxPoints,
    };
    db.assignments.unshift(assignment);
    appendAudit(db, req.user!.name, req.user!.role, 'assignment.created', 'assignment', assignment.id, title, course.schoolId);
    writeDb(db);
    res.status(201).json({ assignment });
  },
);

// Notices
apiRouter.post(
  '/notices',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const schoolId = resolveRequestedSchoolId(req, db.schools[0]?.id || 'sch-001');
    const title = sanitizeText(req.body?.title, 160);
    const summary = sanitizeText(req.body?.summary, 400);
    const category = (
      ['Academic', 'Finance', 'Examination', 'Administration'].includes(req.body?.category)
        ? req.body.category
        : 'Academic'
    ) as 'Academic' | 'Finance' | 'Examination' | 'Administration';

    if (!title || !summary) {
      res.status(400).json({ error: 'Notice title and summary are required.' });
      return;
    }

    const notice = {
      id: makeId('not'),
      schoolId,
      title,
      category,
      date: new Date().toISOString().slice(0, 10),
      author: req.user!.name,
      summary,
    };
    db.notices.unshift(notice);
    appendAudit(db, req.user!.name, req.user!.role, 'notice.published', 'notice', notice.id, title, schoolId);
    writeDb(db);
    res.status(201).json({ notice });
  },
);
