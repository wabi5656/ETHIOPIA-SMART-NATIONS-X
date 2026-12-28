import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import os from 'os';
import {
  allow,
  authenticate,
  authenticateUsernamePassword,
  clearRefreshCookie,
  confirmPasswordReset,
  CROSS_SCHOOL_ROLES,
  extractBearerToken,
  issueRefreshToken,
  listActiveSessions,
  readRefreshCookie,
  registerUserAccount,
  requestPasswordReset,
  revokeRefreshTokensForUser,
  revokeSessionById,
  revokeSessionToken,
  rotateRefreshToken,
  setRefreshCookie,
  VALID_ROLES,
  type AuthRequest,
  type AuthenticatedRole,
} from '../auth.ts';
import {
  appendAudit,
  DB_FILE,
  encryptSensitiveField,
  getDatabasePersistenceStatus,
  hmacLookupKey,
  makeId,
  maskIdentifier,
  readDb,
  writeDb,
  type NationalIdentityRecord,
} from '../db.ts';
import { getFaydaAdapterStatus, verifyFaydaReference } from '../services/faydaAdapter.ts';
import { getOnlineUsersSnapshot, broadcastToAccount } from '../ws/signaling.ts';
import type {
  CallXCallRecord,
  CallXMessage,
  GlobalPassportPortfolioItem,
  InfrastructureCostItem,
  Student,
  SystemModuleFlag,
} from '../../../src/types/uems.ts';

export const v1GatewayRouter = express.Router();

const RECOGNITION_NOTICE =
  'Receiving institutions determine international recognition. Digital credentials exported by ESN-X include tamper-evident verification metadata and contain zero confidential PII in QR payloads.';

function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function looksLikeRawNationalId(username: string): boolean {
  const cleaned = username.trim().toUpperCase();
  if (cleaned.startsWith('FIN-') || cleaned.startsWith('FAN-') || cleaned.startsWith('FAYDA-')) {
    return true;
  }
  const digitsOnly = cleaned.replace(/\D/g, '');
  return digitsOnly.length >= 10 && digitsOnly.length >= cleaned.length * 0.7;
}

// ---------------------------------------------------------------------------
// 1. HEALTH & OPENAPI SPECIFICATION
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/health', (_req, res) => {
  const db = readDb();
  const fayda = getFaydaAdapterStatus();
  res.json({
    status: 'ok',
    service: 'Ethiopia Smart Nation X (ESN-X) Unified API v1',
    founder: 'Barsiisaa Mitiku Mamo Nagari',
    tagline: 'ONE NATIONAL ID – ONE EDUCATION PASSPORT – ONE COMMUNICATION SYSTEM',
    adapters: {
      fayda: {
        ...fayda,
        badge: fayda.configured ? 'OFFICIAL OIDC READY' : 'DEMO / TEST VERIFIED ONLY',
        simulated: !fayda.configured,
      },
      nsid: {
        provider: 'UEMS X / National Student Identity (NSID)',
        adapterMode: 'demo_test_adapter',
        simulated: true,
        badge: 'DEMO STUDENT & INSTITUTION ADAPTER',
      },
    },
    modulesEnabled: (db.moduleFlags || []).filter((m) => m.enabled).map((m) => m.key),
    postgresSchemaTables: 21,
    database: getDatabasePersistenceStatus(),
    timestamp: new Date().toISOString(),
  });
});

v1GatewayRouter.get('/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.0.3',
    info: {
      title: 'Ethiopia Smart Nation X (ESN-X) Unified API Gateway',
      version: '1.0.0',
      description:
        'Single-Account Ecosystem API connecting National Digital Identity (Fayda Test Adapter), UEMS X / NSID, Global Education Passport, and Ethiopia Smart Call X.',
    },
    servers: [{ url: '/api/v1' }],
    paths: {
      '/health': { get: { summary: 'System health and adapter readiness' } },
      '/auth/register': { post: { summary: 'Create unified single account' } },
      '/auth/login': { post: { summary: 'Sign in and issue access + refresh tokens' } },
      '/auth/refresh': { post: { summary: 'Single-use refresh token rotation' } },
      '/auth/logout': { post: { summary: 'Revoke access and refresh tokens' } },
      '/users/me': { get: { summary: 'Get authenticated profile, consents, and 4 authorized services' } },
      '/identity/fayda/demo-verify': { post: { summary: 'Fayda demo/test verification adapter (TEST VERIFIED)' } },
      '/education/students': { get: { summary: 'List NSID student records' }, post: { summary: 'Create student UUID / temporary education ID with duplicate guard' } },
      '/passport/{studentUuid}': { get: { summary: 'Get lifelong Global Education Passport (KG-PhD)' } },
      '/passport/{studentUuid}/export': { get: { summary: 'Export W3C Verifiable Credential JSON' } },
      '/passport/verify/{code}': { get: { summary: 'Verify QR credential code without confidential PII' } },
      '/communication/messages': { get: { summary: 'List participant messages' }, post: { summary: 'Send private message' } },
      '/communication/messages/sync': { post: { summary: 'Flush offline pending message outbox' } },
      '/communication/calls': { post: { summary: 'Initiate WebRTC app-to-app call session' } },
      '/admin/overview': { get: { summary: 'Owner/Admin system metrics, modules, and costs (no private messages)' } },
    },
  });
});

// ---------------------------------------------------------------------------
// 2. AUTHENTICATION & REFRESH TOKEN ROTATION
// ---------------------------------------------------------------------------
v1GatewayRouter.post('/auth/register', (req, res) => {
  const username = sanitizeText(req.body?.username, 80);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const fullName = sanitizeText(req.body?.fullName || req.body?.full_name, 140);
  const email = sanitizeText(req.body?.email, 140);
  const requestedRole = (sanitizeText(req.body?.role || req.body?.primary_role, 40) || 'citizen') as AuthenticatedRole;

  if (looksLikeRawNationalId(username)) {
    res.status(400).json({
      error: 'Raw National ID or Fayda numbers cannot be used as usernames. Choose a regular username.',
      code: 'ERR_RAW_NID_USERNAME_FORBIDDEN',
    });
    return;
  }

  const selfAllowedRoles = new Set<AuthenticatedRole>([
    'student',
    'teacher',
    'parent',
    'citizen',
    'farmer',
    'entrepreneur',
    'investor',
    'researcher',
    'healthcare_pro',
    'organization',
  ]);
  const safeRole: AuthenticatedRole = VALID_ROLES.includes(requestedRole) && selfAllowedRoles.has(requestedRole)
    ? requestedRole
    : 'citizen';

  const result = registerUserAccount({ username, password, fullName, email, role: safeRole });
  if (!result.ok || !result.account || !result.token) {
    res.status(result.status || 400).json({ error: result.error || 'Registration failed.' });
    return;
  }

  const refreshToken = issueRefreshToken({
    accountId: result.account.id,
    role: result.account.role,
    username: result.account.username,
    name: result.account.fullName,
    schoolId: result.account.schoolId,
  });

  setRefreshCookie(res, req, refreshToken);
  const { salt: _s, hash: _h, mfaSecretEncrypted: _m, resetTokenHash: _rt, ...safeAccount } = result.account;
  res.status(201).json({
    account: safeAccount,
    token: result.token,
    access_token: result.token,
    refreshToken,
    refresh_token: refreshToken,
    expiresAt: result.expiresAt,
    authorizedServices: ['national-identity', 'uems-nsid', 'global-passport', 'smart-call-x'],
  });
});

v1GatewayRouter.post('/auth/login', (req, res) => {
  const username = sanitizeText(req.body?.username, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = authenticateUsernamePassword(username, password);
  if (!result.ok) {
    res.status(401).json({ error: result.error || 'Invalid credentials.' });
    return;
  }
  if (result.mfaRequired) {
    res.json({ mfaRequired: true, challengeToken: result.challengeToken });
    return;
  }

  const refreshToken = issueRefreshToken({
    accountId: result.userId || `uems-${result.role}`,
    role: result.role || 'citizen',
    username: result.username || username,
    name: result.userName || username,
  });

  const db = readDb();
  appendAudit(db, result.userName || username, result.role || 'citizen', 'v1.auth.login', 'auth', result.userId || username);
  writeDb(db);

  setRefreshCookie(res, req, refreshToken);
  res.json({
    token: result.token,
    access_token: result.token,
    refreshToken,
    refresh_token: refreshToken,
    userId: result.userId,
    role: result.role,
    username: result.username,
    userName: result.userName,
    preferredLanguage: result.preferredLanguage || 'om',
    expiresAt: result.expiresAt,
    authorizedServices: ['national-identity', 'uems-nsid', 'global-passport', 'smart-call-x'],
  });
});

v1GatewayRouter.post('/auth/refresh', (req, res) => {
  const bodyRefresh = sanitizeText(req.body?.refreshToken || req.body?.refresh_token, 256);
  const cookieRefresh = sanitizeText(readRefreshCookie(req), 256);
  const rawRefresh = bodyRefresh || cookieRefresh;
  const rotated = rotateRefreshToken(rawRefresh);
  if (!rotated.ok) {
    if (!bodyRefresh && cookieRefresh) {
      clearRefreshCookie(res, req);
    }
    res.status(401).json({ error: rotated.error || 'Invalid refresh token.' });
    return;
  }
  if (rotated.refreshToken) {
    setRefreshCookie(res, req, rotated.refreshToken);
  }
  res.json({
    token: rotated.token,
    access_token: rotated.token,
    refreshToken: rotated.refreshToken,
    refresh_token: rotated.refreshToken,
    role: rotated.role,
    userId: rotated.userId,
    username: rotated.username,
    userName: rotated.userName,
    expiresAt: rotated.expiresAt,
  });
});

v1GatewayRouter.post('/auth/logout', authenticate, (req: AuthRequest, res) => {
  const token = extractBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  const rawRefresh =
    sanitizeText(req.body?.refreshToken || req.body?.refresh_token, 256) ||
    sanitizeText(readRefreshCookie(req), 256) ||
    undefined;
  revokeRefreshTokensForUser(req.user!.sub, rawRefresh);
  clearRefreshCookie(res, req);
  res.json({ loggedOut: true });
});

v1GatewayRouter.post('/auth/password-reset/request', (req, res) => {
  const identifier = sanitizeText(req.body?.usernameOrEmail || req.body?.username || req.body?.email, 160);
  const ipHeader = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
  const clientIp = ipHeader || req.socket.remoteAddress || 'unknown';
  const result = requestPasswordReset(identifier, { ip: clientIp });
  res.json({ ok: true, message: result.message });
});

v1GatewayRouter.post('/auth/password-reset/confirm', (req, res) => {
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

v1GatewayRouter.get('/auth/sessions', authenticate, (req: AuthRequest, res) => {
  res.json({
    sessions: listActiveSessions(req.user!.sub, false),
    currentJti: req.user!.jti,
  });
});

v1GatewayRouter.post('/auth/sessions/:jti/revoke', authenticate, (req: AuthRequest, res) => {
  const result = revokeSessionById(sanitizeText(req.params.jti, 80), req.user!);
  if (!result.ok) {
    res.status(403).json({ error: result.error });
    return;
  }
  res.json({ revoked: true });
});

// ---------------------------------------------------------------------------
// 3. USERS, PROFILE, CONSENT & AUTHORIZED SERVICES
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/users/me', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const profile = db.userProfiles.find((p) => p.accountId === req.user!.sub);
  const consents = (db.consentRecords || []).filter((c) => c.accountId === req.user!.sub);
  const modules = db.moduleFlags || [];
  res.json({
    id: req.user!.sub,
    username: req.user!.username,
    name: req.user!.name,
    role: req.user!.role,
    schoolId: req.user!.schoolId,
    profile: profile || null,
    consents,
    authorizedServices: modules.filter((m) => m.enabled).map((m) => m.key.replace(/_/g, '-')),
    moduleFlags: modules,
    sessions: listActiveSessions(req.user!.sub, false),
  });
});

v1GatewayRouter.patch('/users/me/profile', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const idx = db.userProfiles.findIndex((p) => p.accountId === req.user!.sub);
  const fullName = sanitizeText(req.body?.fullName || req.body?.full_name, 120);
  const region = sanitizeText(req.body?.region, 80);
  const bio = sanitizeText(req.body?.bio, 260);
  if (idx >= 0) {
    db.userProfiles[idx] = {
      ...db.userProfiles[idx],
      fullName: fullName || db.userProfiles[idx].fullName,
      region: region || db.userProfiles[idx].region,
      bio: bio || db.userProfiles[idx].bio,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
  }
  writeDb(db);
  res.json({ updated: true, profile: idx >= 0 ? db.userProfiles[idx] : null });
});

v1GatewayRouter.post('/users/me/consent', authenticate, (req: AuthRequest, res) => {
  const scope = sanitizeText(req.body?.scope || req.body?.consent_scope, 80);
  const granted = Boolean(req.body?.granted);
  const purpose = sanitizeText(req.body?.purpose, 200) || 'User controlled data exchange';
  if (!scope) {
    res.status(400).json({ error: 'Consent scope is required.' });
    return;
  }
  const db = readDb();
  const list = db.consentRecords || [];
  const idx = list.findIndex((c) => c.accountId === req.user!.sub && c.scope === scope);
  const item = {
    id: idx >= 0 ? list[idx].id : makeId('cns'),
    accountId: req.user!.sub,
    scope,
    granted,
    purpose,
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) list[idx] = item;
  else list.unshift(item);
  db.consentRecords = list;
  writeDb(db);
  res.json({ consent: item });
});

// ---------------------------------------------------------------------------
// 4. NATIONAL DIGITAL IDENTITY (FAYDA GATEWAY & DEMO TEST ADAPTER)
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/identity/fayda/adapter-status', authenticate, (_req, res) => {
  const status = getFaydaAdapterStatus();
  res.json({
    ...status,
    badge: status.configured ? 'OFFICIAL OIDC READY' : 'DEMO / TEST VERIFIED ONLY',
    simulated: !status.configured,
    disclosure: status.configured
      ? status.detail
      : 'DEMO / TEST ADAPTER ACTIVE: Never enter real Fayda FIN/FAN numbers in demo mode. Official integration requires FAYDA_API_URL and FAYDA_CLIENT_ID.',
  });
});

v1GatewayRouter.post('/identity/fayda/demo-verify', authenticate, async (req: AuthRequest, res) => {
  const faydaRef = sanitizeText(req.body?.faydaReference || req.body?.fayda_reference, 64).toUpperCase();
  if (faydaRef.length < 8) {
    res.status(400).json({ error: 'Test Fayda reference must be at least 8 characters (e.g. FAYDA-TEST-88442211).' });
    return;
  }

  const adapterStatus = getFaydaAdapterStatus();
  await verifyFaydaReference(faydaRef);
  const refHmac = hmacLookupKey(faydaRef);
  const masked = maskIdentifier(faydaRef);
  const nowIso = new Date().toISOString();

  const db = readDb();
  // Ensure same Fayda test ref isn't linked to two different accounts
  const duplicateLog = (db.faydaDemoLogs || []).find(
    (log) => log.maskedReference === masked && log.accountId !== req.user!.sub && log.outcome === 'TEST VERIFIED',
  );
  const duplicateNid = db.nationalIdentities.find(
    (n) => n.nationalIdHmac === refHmac && n.studentId !== req.user!.studentId && n.studentUuid !== req.user!.sub,
  );
  if (duplicateLog || duplicateNid) {
    res.status(409).json({ error: 'This Fayda test reference is already linked to another profile.' });
    return;
  }

  const result = {
    status: adapterStatus.configured ? ('VERIFIED' as const) : ('TEST VERIFIED' as const),
    badge: adapterStatus.configured ? 'OFFICIAL VERIFIED' : 'DEMO / TEST VERIFIED',
    adapterMode: adapterStatus.configured ? ('official_oidc' as const) : ('demo_test_adapter' as const),
    simulated: !adapterStatus.configured,
    maskedReference: masked,
    disclosure: adapterStatus.configured
      ? 'Verified via configured Fayda OIDC endpoint.'
      : 'Simulated TEST VERIFIED response from Fayda Demo Adapter. Not an official government identity check.',
    verifiedAt: nowIso,
  };

  db.faydaDemoLogs = [
    {
      id: makeId('fyd'),
      accountId: req.user!.sub,
      adapterName: 'FaydaDemoTestAdapter',
      simulated: result.simulated,
      outcome: result.status,
      maskedReference: masked,
      createdAt: nowIso,
    },
    ...(db.faydaDemoLogs || []).slice(0, 99),
  ];

  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'identity.fayda_demo_verified',
    'identity_reference',
    req.user!.sub,
    `${result.status} (${masked})`,
    req.user!.schoolId || 'national',
  );
  writeDb(db);

  res.json(result);
});

v1GatewayRouter.post('/identity/temporary-id', authenticate, (req: AuthRequest, res) => {
  const temporaryEduId = `TMP-ESN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const db = readDb();
  appendAudit(db, req.user!.name, req.user!.role, 'identity.temporary_id_issued', 'identity_reference', temporaryEduId);
  writeDb(db);
  res.status(201).json({
    temporaryEduId,
    identityMode: 'temporary_edu_id',
    status: 'ACTIVE_TEMPORARY',
    disclosure: 'Issued temporary education ID without storing a National ID.',
  });
});

// ---------------------------------------------------------------------------
// 5. UEMS X / NATIONAL STUDENT IDENTITY (NSID) & INSTITUTIONS
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/education/nsid/adapter-status', authenticate, (_req, res) => {
  res.json({
    provider: 'UEMS X / National Student Identity (NSID)',
    adapterMode: 'demo_test_adapter',
    simulated: true,
    badge: 'DEMO STUDENT & INSTITUTION ADAPTER',
    duplicatePreventionEnabled: true,
    supportsTemporaryEduId: true,
  });
});

v1GatewayRouter.get('/education/nsid/demo-records', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const visible = db.students.slice(0, 6).map((s) => ({
    studentUuid: s.studentUuid,
    temporaryEduId: s.temporaryEduId,
    fullName: s.fullName,
    gradeLevel: s.gradeLevel,
    schoolId: s.schoolId,
    adapterBadge: 'DEMO RECORD',
  }));
  res.json({
    adapterMode: 'demo_test_adapter',
    records: visible,
    institutions: db.schools.slice(0, 6).map((sc) => ({
      id: sc.id,
      schoolCode: sc.schoolCode,
      name: sc.name,
      region: sc.region,
      institutionTier: sc.institutionTier || 'secondary',
    })),
    requestedBy: req.user!.username,
  });
});

v1GatewayRouter.get('/education/institutions', authenticate, (_req, res) => {
  const db = readDb();
  res.json({ institutions: db.schools });
});

v1GatewayRouter.get('/education/students', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const role = req.user!.role;
  const students = db.students.filter((s) => {
    if (CROSS_SCHOOL_ROLES.has(role) || role === 'director' || role === 'registrar' || role === 'teacher') {
      return CROSS_SCHOOL_ROLES.has(role) || !req.user!.schoolId || s.schoolId === req.user!.schoolId;
    }
    if (role === 'parent') return s.parentUserId === req.user!.parentUserId;
    return s.id === req.user!.studentId || s.parentUserId === req.user!.sub;
  });
  res.json({ students });
});

v1GatewayRouter.post('/education/students', authenticate, (req: AuthRequest, res) => {
  const fullName = sanitizeText(req.body?.fullName || req.body?.full_name, 140);
  const nationalId = sanitizeText(req.body?.nationalId || req.body?.national_id, 64);
  const grade = sanitizeText(req.body?.grade, 40) || 'Grade 10';
  const educationLevel = sanitizeText(req.body?.educationLevel || req.body?.current_level, 60) || 'Secondary';
  const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || readDb().schools[0]?.id || 'sch-001';

  if (!fullName) {
    res.status(400).json({ error: 'Student fullName is required.' });
    return;
  }

  const db = readDb();
  const nidHmac = nationalId ? hmacLookupKey(nationalId) : undefined;
  if (nidHmac && db.nationalIdentities.some((n) => n.nationalIdHmac === nidHmac)) {
    res.status(409).json({
      error: 'Duplicate student profile blocked: this National ID reference is already registered.',
      code: 'ERR_DUPLICATE_NSID',
    });
    return;
  }

  const normalizedDuplicate = db.students.find(
    (s) => s.fullName.trim().toLowerCase() === fullName.toLowerCase() && s.schoolId === schoolId,
  );
  if (normalizedDuplicate && !req.body?.allowSameName) {
    res.status(409).json({
      error: 'Duplicate student profile blocked for the same school and full name.',
      code: 'ERR_DUPLICATE_STUDENT',
    });
    return;
  }

  const studentUuid = crypto.randomUUID();
  const temporaryEduId = nationalId ? undefined : `TMP-ET-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const studentId = makeId('stu');
  const today = new Date().toISOString().slice(0, 10);

  const schoolObj = db.schools.find((sc) => sc.id === schoolId);
  const newStudent: Student = {
    id: studentId,
    studentUuid,
    studentCode: `NSID-${Math.floor(100000 + Math.random() * 899999)}`,
    schoolId,
    fullName,
    gender: req.body?.gender === 'Female' ? 'Female' : 'Male',
    gradeLevel: grade,
    section: sanitizeText(req.body?.section, 20) || 'A',
    academicYear: db.academicYear,
    enrollmentDate: today,
    status: 'Active',
    guardianName: sanitizeText(req.body?.parentName || req.body?.guardianName, 120) || req.user!.name,
    guardianPhone: sanitizeText(req.body?.parentPhone || req.body?.guardianPhone, 40) || '+251-900-000000',
    email: sanitizeText(req.body?.email, 140) || `${req.user!.username}@student.esnx.gov.et`,
    parentUserId: req.user!.sub,
    identityType: nationalId ? 'national_id' : 'temporary_edu_id',
    nationalIdMasked: nationalId ? maskIdentifier(nationalId) : undefined,
    temporaryEduId,
    educationHistory: [
      {
        schoolId,
        schoolName: schoolObj?.name || 'UEMS X Partner Institution',
        institutionTier: schoolObj?.institutionTier || 'secondary',
        academicYear: db.academicYear,
        gradeLevel: `${educationLevel} · ${grade}`,
        status: 'enrolled',
      },
    ],
  };

  const newIdentity: NationalIdentityRecord = {
    studentUuid,
    studentId,
    identityType: nationalId ? 'national_id' : 'temporary_edu_id',
    nationalIdMasked: nationalId ? maskIdentifier(nationalId) : undefined,
    nationalIdEncrypted: nationalId ? encryptSensitiveField(nationalId) : undefined,
    nationalIdHmac: nidHmac,
    temporaryEduId,
    nidVerificationStatus: nationalId ? 'pending_authorized_gateway' : 'temporary_exempt',
    consentRecorded: true,
    guardianConsentRef: `ESNX-${newStudent.studentCode}`,
    createdAt: today,
    updatedAt: today,
  };

  db.students.unshift(newStudent);
  db.nationalIdentities.unshift(newIdentity);
  appendAudit(db, req.user!.name, req.user!.role, 'nsid.student_created', 'student', studentUuid, fullName, schoolId);
  writeDb(db);

  res.status(201).json({
    student: newStudent,
    studentUuid,
    temporaryEduId,
    identitySeparatedFromStudentUuid: true,
  });
});

// ---------------------------------------------------------------------------
// 6. GLOBAL EDUCATION PASSPORT (KG–PhD, W3C EXPORT & NON-PII QR VERIFY)
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/passport/universities', authenticate, (req, res) => {
  const db = readDb();
  const countryFilter = sanitizeText(req.query.country, 80).toLowerCase();
  const levelFilter = sanitizeText(req.query.level, 80).toLowerCase();
  const list = (db.internationalUniversities || []).filter((u) => {
    const matchCountry = !countryFilter || u.country.toLowerCase().includes(countryFilter) || u.region.toLowerCase().includes(countryFilter);
    const matchLevel = !levelFilter || u.levelsSupported.some((lvl) => lvl.toLowerCase().includes(levelFilter));
    return matchCountry && matchLevel;
  });
  res.json({ universities: list });
});

v1GatewayRouter.get('/passport/scholarships', authenticate, (_req, res) => {
  const db = readDb();
  res.json({ scholarships: db.scholarshipPrograms || [] });
});

v1GatewayRouter.get('/passport/verify/:code', (req, res) => {
  const code = sanitizeText(req.params.code, 120);
  const db = readDb();
  const cert = db.certificates.find(
    (c) => c.certificateNumber === code || c.verificationCode === code,
  );
  if (cert) {
    // Public QR verification NEVER leaks national IDs, phone numbers, home addresses, or grades PII
    res.json({
      valid: cert.status !== 'revoked',
      credentialCode: cert.certificateNumber,
      credentialType: cert.certificateType,
      title: cert.title,
      issuedAt: cert.issuedAt,
      qrContainsPii: false,
      recognitionNotice: RECOGNITION_NOTICE,
    });
    return;
  }

  const portfolio = (db.passportPortfolios || []).find((p) => p.verificationCode === code);
  if (portfolio) {
    res.json({
      valid: true,
      credentialCode: portfolio.verificationCode,
      credentialType: portfolio.itemType,
      title: portfolio.title,
      provider: portfolio.provider,
      issuedAt: portfolio.completedDate,
      qrContainsPii: false,
      recognitionNotice: RECOGNITION_NOTICE,
    });
    return;
  }

  res.status(404).json({ valid: false, error: 'Verification code not found.', qrContainsPii: false });
});

v1GatewayRouter.post('/passport/portfolio', authenticate, (req: AuthRequest, res) => {
  const studentUuid = sanitizeText(req.body?.studentUuid, 80);
  const title = sanitizeText(req.body?.title, 180);
  const provider = sanitizeText(req.body?.provider, 160);
  const educationLevel = sanitizeText(req.body?.educationLevel, 80) || 'Continuing Education';
  const itemType = (['course', 'training', 'research', 'international_course', 'skill_badge'].includes(req.body?.itemType)
    ? req.body.itemType
    : 'course') as GlobalPassportPortfolioItem['itemType'];
  const credits = Number(req.body?.credits) || 0;

  if (!studentUuid || !title || !provider) {
    res.status(400).json({ error: 'studentUuid, title, and provider are required.' });
    return;
  }

  const db = readDb();
  const item: GlobalPassportPortfolioItem = {
    id: makeId('pp'),
    studentUuid,
    accountId: req.user!.sub,
    itemType,
    title,
    provider,
    educationLevel,
    completedDate: sanitizeText(req.body?.completedDate, 20) || new Date().toISOString().slice(0, 10),
    credits,
    verificationCode: `ESNX-GP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
  };
  db.passportPortfolios = [item, ...(db.passportPortfolios || [])];
  appendAudit(db, req.user!.name, req.user!.role, 'passport.portfolio_added', 'passport_portfolio', item.id, title);
  writeDb(db);
  res.status(201).json({ item });
});

v1GatewayRouter.post('/passport/share-consent', authenticate, (req: AuthRequest, res) => {
  const studentUuid = sanitizeText(req.body?.studentUuid, 80);
  const recipientOrg = sanitizeText(req.body?.recipientOrg, 160);
  const sharedScopes = Array.isArray(req.body?.sharedScopes)
    ? req.body.sharedScopes.map((s: unknown) => sanitizeText(s, 60)).filter(Boolean)
    : ['transcripts', 'skills'];
  const active = req.body?.active !== false;

  if (!studentUuid || !recipientOrg) {
    res.status(400).json({ error: 'studentUuid and recipientOrg are required.' });
    return;
  }
  const db = readDb();
  const consent = {
    id: makeId('psc'),
    studentUuid,
    recipientOrg,
    sharedScopes,
    active,
    updatedAt: new Date().toISOString(),
  };
  db.passportShareConsents = [consent, ...(db.passportShareConsents || [])];
  appendAudit(db, req.user!.name, req.user!.role, 'passport.share_consent_updated', 'passport_consent', consent.id, recipientOrg);
  writeDb(db);
  res.status(201).json({ consent });
});

v1GatewayRouter.get('/passport/:studentUuid', authenticate, (req: AuthRequest, res) => {
  const studentUuid = sanitizeText(req.params.studentUuid, 80);
  const db = readDb();
  const student = db.students.find((s) => s.studentUuid === studentUuid || s.id === studentUuid);
  if (!student) {
    res.status(404).json({ error: 'Student Global Education Passport not found.' });
    return;
  }

  const role = req.user!.role;
  const isOwnerOfPassport =
    student.id === req.user!.studentId ||
    student.parentUserId === req.user!.sub ||
    (req.user!.parentUserId && student.parentUserId === req.user!.parentUserId);
  const isAuthorizedEducator = CROSS_SCHOOL_ROLES.has(role) || role === 'director' || role === 'registrar' || role === 'teacher';
  if (!isOwnerOfPassport && !isAuthorizedEducator) {
    res.status(403).json({ error: 'Not authorized to inspect this Global Education Passport.' });
    return;
  }

  const certificates = db.certificates.filter((c) => c.studentUuid === student.studentUuid || c.studentId === student.id);
  const portfolio = (db.passportPortfolios || []).filter((p) => p.studentUuid === student.studentUuid);
  const skills = (db.skillsPassports || []).filter((sk) => sk.userId === req.user!.sub || sk.fullName === student.fullName);
  const shareConsents = (db.passportShareConsents || []).filter((c) => c.studentUuid === student.studentUuid);

  res.json({
    passportVersion: '1.0.0',
    studentUuid: student.studentUuid,
    temporaryEduId: student.temporaryEduId,
    holderName: student.fullName,
    currentLevel: student.gradeLevel,
    recognitionNotice: RECOGNITION_NOTICE,
    academicHistory: student.educationHistory || [],
    certificates: certificates.map((c) => ({
      id: c.id,
      certificateCode: c.certificateNumber,
      title: c.title,
      certificateType: c.certificateType,
      issuedAt: c.issuedAt,
      revoked: c.status === 'revoked',
      qrVerificationUrl: `/api/v1/passport/verify/${c.verificationCode || c.certificateNumber}`,
      qrPayloadContainsPii: false,
    })),
    portfolio,
    skills,
    shareConsents,
  });
});

v1GatewayRouter.get('/passport/:studentUuid/export', authenticate, (req: AuthRequest, res) => {
  const studentUuid = sanitizeText(req.params.studentUuid, 80);
  const db = readDb();
  const student = db.students.find((s) => s.studentUuid === studentUuid || s.id === studentUuid);
  if (!student) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }
  const cert = db.certificates.find((c) => c.studentUuid === student.studentUuid || c.studentId === student.id);
  const verificationCode = cert?.verificationCode || cert?.certificateNumber || `ESNX-PASSPORT-${student.studentUuid.slice(0, 8).toUpperCase()}`;
  const issuedIso = new Date().toISOString();

  res.json({
    '@context': [
      'https://www.w3.org/2018/credentials/v1',
      'https://esnx.gov.et/contexts/global-education-passport/v1',
    ],
    id: `urn:esnx:passport:${student.studentUuid}`,
    type: ['VerifiableCredential', 'GlobalEducationPassport'],
    issuer: {
      id: 'did:web:esnx.gov.et:uemsx',
      name: 'Ethiopia Smart Nation X (ESN-X) — UEMS X Registry',
      creator: 'Barsiisaa Mitiku Mamo Nagari',
    },
    issuanceDate: issuedIso,
    credentialSubject: {
      id: `urn:esnx:student:${student.studentUuid}`,
      studentUuid: student.studentUuid,
      temporaryEduId: student.temporaryEduId,
      holderName: student.fullName,
      currentLevel: student.gradeLevel,
      academicHistoryCount: (student.educationHistory || []).length,
      portfolioCount: (db.passportPortfolios || []).filter((p) => p.studentUuid === student.studentUuid).length,
      recognitionNotice: RECOGNITION_NOTICE,
    },
    proof: {
      type: 'EsnxPassportDigest2026',
      created: issuedIso,
      verificationMethod: `/api/v1/passport/verify/${verificationCode}`,
      qrContainsPii: false,
    },
  });
});

// ---------------------------------------------------------------------------
// 7. ETHIOPIA SMART CALL X — CONTACTS, PRIVATE MESSAGING, OFFLINE OUTBOX SYNC & WEBRTC
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/communication/contacts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const onlineList = getOnlineUsersSnapshot();
  const onlineMap = new Map(onlineList.map((u) => [u.accountId, u]));
  const contacts = db.userAccounts
    .filter((u) => u.status === 'active' && u.id !== req.user!.sub)
    .map((u) => ({
      accountId: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      online: Boolean(onlineMap.get(u.id)),
    }));
  res.json({ contacts, onlineCount: onlineList.length });
});

v1GatewayRouter.get('/communication/messages', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const sub = req.user!.sub;
  const peerId = sanitizeText(req.query.peerId, 80);
  const groupIdsForUser = new Set(
    (db.callxGroups || []).filter((g) => g.memberAccountIds.includes(sub)).map((g) => g.id),
  );
  // Strictly scoped to participants/group members — NO admin bypass!
  let messages = (db.callxMessages || []).filter((m) => {
    if (m.groupId) return groupIdsForUser.has(m.groupId);
    return m.fromAccountId === sub || m.toAccountId === sub;
  });
  if (peerId) {
    messages = messages.filter(
      (m) =>
        !m.groupId &&
        ((m.fromAccountId === sub && m.toAccountId === peerId) ||
          (m.fromAccountId === peerId && m.toAccountId === sub)),
    );
  }
  res.json({ messages });
});

v1GatewayRouter.post('/communication/messages', authenticate, (req: AuthRequest, res) => {
  const toAccountId = sanitizeText(req.body?.toAccountId || req.body?.recipient_user_id, 80);
  const groupId = sanitizeText(req.body?.groupId, 80);
  const content = sanitizeText(req.body?.content || req.body?.body, 1500);
  if (!content || (!toAccountId && !groupId)) {
    res.status(400).json({ error: 'Message content and recipient or group are required.' });
    return;
  }
  const db = readDb();
  const msg: CallXMessage = {
    id: makeId('msg'),
    roomId: groupId ? `grp:${groupId}` : [req.user!.sub, toAccountId].sort().join(':'),
    fromAccountId: req.user!.sub,
    fromName: req.user!.name,
    toAccountId: toAccountId || undefined,
    groupId: groupId || undefined,
    messageType: 'text',
    content,
    encryptedTransport: true,
    createdAt: new Date().toISOString(),
    readBy: [req.user!.sub],
  };
  db.callxMessages = [...(db.callxMessages || []), msg];
  writeDb(db);
  if (toAccountId) {
    broadcastToAccount(toAccountId, { type: 'chat:message', message: msg });
  }
  res.status(201).json({ message: msg, deliveryStatus: 'delivered' });
});

v1GatewayRouter.post('/communication/messages/sync', authenticate, (req: AuthRequest, res) => {
  const outbox = Array.isArray(req.body?.messages) ? req.body.messages : [];
  if (outbox.length === 0) {
    res.json({ synced: [], deliveryStatus: 'delivered' });
    return;
  }
  const db = readDb();
  const synced: Array<{ clientTempId: string; id: string; deliveryStatus: 'delivered' }> = [];
  for (const item of outbox.slice(0, 50)) {
    const toAccountId = sanitizeText(item?.toAccountId, 80);
    const groupId = sanitizeText(item?.groupId, 80);
    const content = sanitizeText(item?.content, 1500);
    const clientTempId = sanitizeText(item?.clientTempId, 80) || makeId('tmp');
    if (!content || (!toAccountId && !groupId)) continue;

    const msg: CallXMessage = {
      id: makeId('msg'),
      roomId: groupId ? `grp:${groupId}` : [req.user!.sub, toAccountId].sort().join(':'),
      fromAccountId: req.user!.sub,
      fromName: req.user!.name,
      toAccountId: toAccountId || undefined,
      groupId: groupId || undefined,
      messageType: 'text',
      content,
      encryptedTransport: true,
      createdAt: new Date().toISOString(),
      readBy: [req.user!.sub],
    };
    db.callxMessages = [...(db.callxMessages || []), msg];
    synced.push({ clientTempId, id: msg.id, deliveryStatus: 'delivered' });
    if (toAccountId) {
      broadcastToAccount(toAccountId, { type: 'chat:message', message: msg });
    }
  }
  writeDb(db);
  res.json({ synced, syncedCount: synced.length });
});

v1GatewayRouter.post('/communication/calls', authenticate, (req: AuthRequest, res) => {
  const calleeAccountId = sanitizeText(req.body?.calleeAccountId || req.body?.callee_user_id, 80);
  const callType = (['voice', 'video', 'group_voice', 'group_video'].includes(req.body?.callType)
    ? req.body.callType
    : 'voice') as CallXCallRecord['callType'];
  if (!calleeAccountId) {
    res.status(400).json({ error: 'calleeAccountId is required.' });
    return;
  }
  const db = readDb();
  const callee = db.userAccounts.find((u) => u.id === calleeAccountId);
  const call: CallXCallRecord = {
    id: makeId('cal'),
    callCode: `CALLX-${Date.now().toString().slice(-6)}`,
    callerAccountId: req.user!.sub,
    callerName: req.user!.name,
    calleeAccountId,
    calleeName: callee?.fullName || calleeAccountId,
    callType,
    status: 'ringing',
    lowBandwidthMode: Boolean(req.body?.lowBandwidthMode),
    recordingConsentGiven: Boolean(req.body?.recordingConsentGiven),
    durationSec: 0,
    bytesTransferredEstimate: 0,
    startedAt: new Date().toISOString(),
  };
  db.callxCalls = [call, ...(db.callxCalls || [])];
  writeDb(db);
  broadcastToAccount(calleeAccountId, { type: 'call:incoming', call });
  res.status(201).json({
    call,
    offlineCallingSupported: false,
    pstnDisclosure: 'Ordinary SIM/PSTN calling awaits a licensed Telecom SIP Gateway.',
  });
});

v1GatewayRouter.patch('/communication/calls/:id', authenticate, (req: AuthRequest, res) => {
  const callId = sanitizeText(req.params.id, 80);
  const db = readDb();
  const idx = (db.callxCalls || []).findIndex((c) => c.id === callId);
  if (idx === -1) {
    res.status(404).json({ error: 'Call session not found.' });
    return;
  }
  const current = db.callxCalls[idx];
  if (current.callerAccountId !== req.user!.sub && current.calleeAccountId !== req.user!.sub) {
    res.status(403).json({ error: 'Only call participants may update this call session.' });
    return;
  }
  const nextStatus = (['ringing', 'active', 'ended', 'missed', 'declined'].includes(req.body?.status)
    ? req.body.status
    : current.status) as CallXCallRecord['status'];
  db.callxCalls[idx] = {
    ...current,
    status: nextStatus,
    endedAt: nextStatus === 'ended' || nextStatus === 'declined' ? new Date().toISOString() : current.endedAt,
  };
  writeDb(db);
  res.json({ call: db.callxCalls[idx] });
});

// ---------------------------------------------------------------------------
// 8. NOTIFICATIONS
// ---------------------------------------------------------------------------
v1GatewayRouter.get('/notifications', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const list = db.notifications.filter(
    (n) => CROSS_SCHOOL_ROLES.has(req.user!.role) || !req.user!.schoolId || n.schoolId === req.user!.schoolId,
  );
  res.json({ notifications: list });
});

v1GatewayRouter.post('/notifications/:id/read', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const idx = db.notifications.findIndex((n) => n.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  db.notifications[idx] = { ...db.notifications[idx], read: true };
  writeDb(db);
  res.json({ notification: db.notifications[idx] });
});

// ---------------------------------------------------------------------------
// 9. ADMIN & OWNER CONSOLE (HEALTH, MODULES, COSTS — STRICT PRIVATE DATA BOUNDARY)
// ---------------------------------------------------------------------------
v1GatewayRouter.get(
  '/admin/overview',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    let dbSizeBytes = 0;
    try {
      if (fs.existsSync(DB_FILE)) dbSizeBytes = fs.statSync(DB_FILE).size;
    } catch {
      dbSizeBytes = 0;
    }
    res.json({
      privacyBoundary:
        'Platform Owners and Admins manage server health, backups, module activation, and infrastructure costs ONLY. Private messages, private call contents, passwords, and raw National IDs are strictly inaccessible.',
      health: {
        uptimeSec: Math.round(process.uptime()),
        dbSizeBytes,
        freeMemMb: Math.round(os.freemem() / 1024 / 1024),
        onlineWebSocketClients: getOnlineUsersSnapshot().length,
      },
      counts: {
        users: db.userAccounts.length,
        students: db.students.length,
        institutions: db.schools.length,
        credentials: db.certificates.length,
        aggregateMessagesCount: (db.callxMessages || []).length,
        aggregateCallsCount: (db.callxCalls || []).length,
      },
      moduleFlags: db.moduleFlags || [],
      infrastructureCosts: db.infrastructureCosts || [],
      requestedBy: req.user!.username,
    });
  },
);

v1GatewayRouter.get(
  '/admin/audit-logs',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (_req, res) => {
    const db = readDb();
    res.json({ auditLogs: db.auditLogs.slice(0, 60) });
  },
);

v1GatewayRouter.patch(
  '/admin/modules/:key',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const key = sanitizeText(req.params.key, 60) as SystemModuleFlag['key'];
    const db = readDb();
    const list = db.moduleFlags || [];
    const idx = list.findIndex((m) => m.key === key);
    if (idx === -1) {
      res.status(404).json({ error: 'Module flag not found.' });
      return;
    }
    list[idx] = {
      ...list[idx],
      enabled: Boolean(req.body?.enabled),
      updatedBy: req.user!.name,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    db.moduleFlags = list;
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'admin.module_toggled',
      'system_module',
      key,
      `${key} => ${list[idx].enabled ? 'enabled' : 'disabled'}`,
    );
    writeDb(db);
    res.json({ module: list[idx], moduleFlags: list });
  },
);

v1GatewayRouter.post(
  '/admin/costs',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const category = (sanitizeText(req.body?.category, 80) || 'Hosting & Compute') as InfrastructureCostItem['category'];
    const provider = sanitizeText(req.body?.provider, 120);
    const monthlyUsd = Math.max(0, Number(req.body?.monthlyUsd) || 0);
    const billingStatus = (['active', 'planned', 'sandbox_free_tier'].includes(req.body?.billingStatus)
      ? req.body.billingStatus
      : 'planned') as InfrastructureCostItem['billingStatus'];
    const notes = sanitizeText(req.body?.notes, 240);

    if (!provider) {
      res.status(400).json({ error: 'Provider name is required.' });
      return;
    }
    const db = readDb();
    const item: InfrastructureCostItem = {
      id: makeId('cost'),
      category,
      provider,
      monthlyUsd,
      billingStatus,
      notes,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    db.infrastructureCosts = [item, ...(db.infrastructureCosts || [])];
    appendAudit(db, req.user!.name, req.user!.role, 'admin.cost_recorded', 'infrastructure_cost', item.id, `${provider}: $${monthlyUsd}/mo`);
    writeDb(db);
    res.status(201).json({ cost: item, infrastructureCosts: db.infrastructureCosts });
  },
);

// STRICT OWNER PRIVACY RULE: Admins/Owners can NEVER fetch private user messages or private call records
v1GatewayRouter.get(
  '/admin/private-messages',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (_req, res) => {
    res.status(403).json({
      error: 'PRIVACY_BOUNDARY: Platform owners and admins cannot access private user messages.',
      code: 'ERR_PRIVACY_BOUNDARY',
    });
  },
);

v1GatewayRouter.get(
  '/admin/private-calls',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (_req, res) => {
    res.status(403).json({
      error: 'PRIVACY_BOUNDARY: Platform owners and admins cannot access private user call logs.',
      code: 'ERR_PRIVACY_BOUNDARY',
    });
  },
);
