import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  appendAudit,
  decryptSensitiveField,
  encryptSensitiveField,
  hashSecret,
  makeId,
  readDb,
  sha256Hex,
  verifySecret,
  writeDb,
  type UserAccountRecord,
} from './db.ts';
import type { DeviceSessionInfo, UserRole } from '../../src/types/uems.ts';
import { sendLocalizedError } from './i18n/messages.ts';

const activeSessionsMap = new Map<string, DeviceSessionInfo>();
const failedLoginTracker = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();
let totalFailedLoginCount = 0;

const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_THRESHOLD = 5;
const ipFailureTimestamps = new Map<string, number[]>();

function envInt(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

function envFlag(name: string, fallback = true): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

function getLockoutPolicy() {
  return {
    enabled: envFlag('LOGIN_LOCKOUT_ENABLED', true),
    stage1Max: envInt('LOGIN_LOCKOUT_1_MAX_FAILURES', 3),
    stage1Mins: envInt('LOGIN_LOCKOUT_1_MINUTES', 20),
    stage2Max: envInt('LOGIN_LOCKOUT_2_MAX_FAILURES', 2),
    stage2Mins: envInt('LOGIN_LOCKOUT_2_MINUTES', 60),
    stage3Max: envInt('LOGIN_LOCKOUT_3_MAX_FAILURES', 2),
    stage3Mins: envInt('LOGIN_LOCKOUT_3_MINUTES', 1440),
    finalMax: envInt('LOGIN_LOCKOUT_FINAL_FAILURES', 3),
    ipPerMin: envInt('LOGIN_IP_RATE_LIMIT_PER_MINUTE', 10),
    resetExpireMins: envInt('PASSWORD_RESET_EXPIRE_MINUTES', 15),
    alertsEnabled: envFlag('LOGIN_ALERTS_ENABLED', true),
  };
}

export function maskIdentifierValue(raw: string): string {
  const clean = (raw || '').trim();
  if (clean.length <= 4) return '****';
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    const maskedLocal =
      local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 3))}${local.slice(-1)}`;
    return `${maskedLocal}@${domain || ''}`;
  }
  return `${clean.slice(0, 2)}${'*'.repeat(Math.max(3, clean.length - 4))}${clean.slice(-2)}`;
}

export function isOwnerAccount(account: UserAccountRecord): boolean {
  const envOwnerUser = (process.env.ESNX_OWNER_USERNAME || '').trim().toLowerCase();
  const envOwnerEmail = (process.env.ESNX_OWNER_EMAIL || '').trim().toLowerCase();
  if (envOwnerUser && account.username.toLowerCase() === envOwnerUser) return true;
  if (envOwnerEmail && account.email.toLowerCase() === envOwnerEmail) return true;
  return account.role === 'national_admin' && !SEEDED_USER_IDS.has(account.id);
}

export function isIpLoginRateLimited(ip: string): boolean {
  const { ipPerMin } = getLockoutPolicy();
  const now = Date.now();
  const recent = (ipFailureTimestamps.get(ip) || []).filter((ts) => now - ts < 60_000);
  ipFailureTimestamps.set(ip, recent);
  return recent.length >= ipPerMin;
}

function recordIpLoginFailure(ip: string): void {
  const now = Date.now();
  const recent = (ipFailureTimestamps.get(ip) || []).filter((ts) => now - ts < 60_000);
  recent.push(now);
  ipFailureTimestamps.set(ip, recent);
}

export function resetIpLoginRateLimitForTests(): void {
  ipFailureTimestamps.clear();
  failedLoginTracker.clear();
}

function enqueueSecurityAlert(
  db: ReturnType<typeof readDb>,
  params: {
    dedupeKey: string;
    eventType: string;
    severity: 'info' | 'warning' | 'critical';
    recipient: string;
    subject: string;
    body: string;
  },
): void {
  if (!getLockoutPolicy().alertsEnabled) return;
  const nowMs = Date.now();
  if (!Array.isArray(db.securityAlertsOutbox)) db.securityAlertsOutbox = [];
  const existsRecent = db.securityAlertsOutbox.some(
    (a) => a.dedupeKey === params.dedupeKey && nowMs - Date.parse(a.createdAt) < 10 * 60_000,
  );
  if (existsRecent) return;
  db.securityAlertsOutbox.unshift({
    id: makeId('sec-alert'),
    dedupeKey: params.dedupeKey,
    eventType: params.eventType,
    severity: params.severity,
    recipientMasked: maskIdentifierValue(params.recipient || process.env.SECURITY_ALERT_EMAIL || 'owner-security'),
    subject: params.subject.slice(0, 200),
    body: params.body,
    status: 'pending',
    attempts: 0,
    createdAt: new Date(nowMs).toISOString(),
  });
  db.securityAlertsOutbox = db.securityAlertsOutbox.slice(0, 200);
}

function revokeAllUserAccessAndRefresh(db: ReturnType<typeof readDb>, accountId: string): void {
  const nowSec = Math.floor(Date.now() / 1000);
  const revocations = (db.revokedTokens || []).filter((r) => r.exp >= nowSec);
  for (const s of activeSessionsMap.values()) {
    if (s.sub === accountId && s.active) {
      s.active = false;
      if (!revocations.some((r) => r.jti === s.jti)) {
        revocations.push({ jti: s.jti, exp: Math.floor(Date.parse(s.expiresAt) / 1000) || nowSec + 3600 });
      }
    }
  }
  db.revokedTokens = revocations;
  const nowIso = new Date().toISOString();
  db.refreshTokens = (db.refreshTokens || []).map((r) =>
    r.accountId === accountId && !r.revokedAt ? { ...r, revokedAt: nowIso } : r,
  );
}

export function getAuthSecurityTelemetry(): {
  activeSessionCount: number;
  onlineAdminCount: number;
  failedLoginAttempts: number;
  currentlyLockedKeys: number;
} {
  const now = Date.now();
  let activeSessionCount = 0;
  let onlineAdminCount = 0;
  const adminRoles = new Set<string>([
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'university_admin',
  ]);
  for (const s of activeSessionsMap.values()) {
    if (s.active && Date.parse(s.expiresAt) > now) {
      activeSessionCount += 1;
      if (adminRoles.has(s.role)) onlineAdminCount += 1;
    }
  }
  let currentlyLockedKeys = 0;
  for (const entry of failedLoginTracker.values()) {
    if (entry.lockedUntil && entry.lockedUntil > now) currentlyLockedKeys += 1;
  }
  return {
    activeSessionCount,
    onlineAdminCount,
    failedLoginAttempts: totalFailedLoginCount,
    currentlyLockedKeys,
  };
}

function recordFailedLogin(key: string): { locked: boolean; attempts: number } {
  const now = Date.now();
  totalFailedLoginCount += 1;
  const cur = failedLoginTracker.get(key);
  if (!cur || now - cur.firstAt > LOCKOUT_WINDOW_MS) {
    failedLoginTracker.set(key, { count: 1, firstAt: now });
    return { locked: false, attempts: 1 };
  }
  const nextCount = cur.count + 1;
  const lockedUntil = nextCount >= LOCKOUT_THRESHOLD ? now + LOCKOUT_WINDOW_MS : undefined;
  failedLoginTracker.set(key, { count: nextCount, firstAt: cur.firstAt, lockedUntil });
  return { locked: Boolean(lockedUntil), attempts: nextCount };
}

function checkLoginLocked(key: string): number {
  const cur = failedLoginTracker.get(key);
  if (!cur || !cur.lockedUntil) return 0;
  const remaining = cur.lockedUntil - Date.now();
  if (remaining <= 0) {
    failedLoginTracker.delete(key);
    return 0;
  }
  return remaining;
}

const PRIVILEGED_ROLES = new Set<AuthenticatedRole>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'exam_officer',
  'finance',
  'university_admin',
  'public_servant',
]);

export function detectDeviceLabel(userAgent?: string): string {
  const ua = (userAgent || '').toLowerCase();
  if (!ua) return 'Web / API Client';
  if (ua.includes('okhttp') || ua.includes('android') || ua.includes('esnx-android')) return 'Android Mobile (ESN-X App)';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'iOS Mobile Browser';
  if (ua.includes('windows')) return 'Desktop / Laptop (Windows)';
  if (ua.includes('macintosh') || ua.includes('mac os')) return 'Desktop / Laptop (macOS)';
  if (ua.includes('linux')) return 'Desktop / Linux Client';
  return 'Web Browser';
}

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

function getEnvPasscode(): string {
  return (process.env.UEMS_ADMIN_PASSCODE || '').trim();
}

function constantTimeCompareString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// RFC 4648 Base32 & RFC 6238 TOTP helpers (zero external dependencies)
export function generateBase32Secret(byteLen = 20): string {
  const bytes = crypto.randomBytes(byteLen);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  const key = decodeBase32(secretBase32);
  const step = Math.floor(timestampMs / 1000 / 30);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, code: string, timestampMs = Date.now()): boolean {
  const clean = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (let drift = -1; drift <= 1; drift += 1) {
    const candidate = generateTotpCode(secretBase32, timestampMs + drift * 30_000);
    if (constantTimeCompareString(clean, candidate)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(secretBase32: string, accountLabel = 'national_admin@uemsx.edu'): string {
  return `otpauth://totp/UEMS%20X:${encodeURIComponent(accountLabel)}?secret=${secretBase32}&issuer=UEMS%20X&digits=6&period=30`;
}

export type AuthenticatedRole = Exclude<UserRole, 'viewer'>;

export const VALID_ROLES: AuthenticatedRole[] = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'teacher',
  'exam_officer',
  'finance',
  'student',
  'parent',
  'university_admin',
  'citizen',
  'farmer',
  'entrepreneur',
  'investor',
  'researcher',
  'healthcare_pro',
  'public_servant',
  'organization',
];

export const CROSS_SCHOOL_ROLES = new Set<AuthenticatedRole>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
]);

export interface SessionPayload {
  jti: string;
  sub: string;
  username?: string;
  name: string;
  role: AuthenticatedRole;
  ownerVerified: boolean;
  mfaVerified?: boolean;
  schoolId?: string;
  parentUserId?: string;
  studentId?: string;
  iat: number;
  exp: number;
}

interface MfaChallengePayload {
  purpose: 'mfa_login_challenge';
  sub: string;
  username?: string;
  name?: string;
  role: AuthenticatedRole;
  schoolId?: string;
  parentUserId?: string;
  studentId?: string;
  iat: number;
  exp: number;
}

export interface AuthRequest extends Request {
  user?: SessionPayload;
}

const ROLE_PROFILES: Record<
  AuthenticatedRole,
  { name: string; username: string; schoolId?: string; parentUserId?: string; studentId?: string }
> = {
  national_admin: { name: 'National Administrator', username: 'national.admin' },
  regional_admin: { name: 'Regional Administrator (Oromia)', username: 'regional.admin' },
  zonal_admin: { name: 'Zonal Administrator (Finfinne Zone)', username: 'zonal.admin' },
  city_admin: { name: 'City Education Administrator', username: 'city.admin' },
  school_admin: { name: 'School Administrator (Finfinne)', username: 'school.admin', schoolId: 'sch-001' },
  director: { name: 'School Director (Finfinne)', username: 'director.finfinne', schoolId: 'sch-001' },
  registrar: { name: 'Academic Registrar', username: 'registrar.finfinne', schoolId: 'sch-001' },
  teacher: { name: 'Dr. Tola Mosisa (Teacher)', username: 'teacher.tola', schoolId: 'sch-001' },
  exam_officer: { name: 'Examination Officer', username: 'exam.officer', schoolId: 'sch-001' },
  finance: { name: 'Finance Officer', username: 'finance.officer', schoolId: 'sch-001' },
  student: { name: 'Bontu Tadesse (Student)', username: 'student.bontu', schoolId: 'sch-001', studentId: 'stu-001' },
  parent: { name: 'Tadesse Galata (Parent)', username: 'parent.tadesse', schoolId: 'sch-001', parentUserId: 'parent-tadesse' },
  university_admin: { name: 'Finfinne University Administrator', username: 'univ.admin', schoolId: 'sch-004' },
  citizen: { name: 'Chaltu Bekele (Citizen)', username: 'citizen.chaltu' },
  farmer: { name: 'Obbo Kebede Lemma (Farmer)', username: 'farmer.kebede' },
  entrepreneur: { name: 'Dawit Tesfaye (Entrepreneur)', username: 'entrepreneur.dawit' },
  investor: { name: 'Selamawit Girma (Investor)', username: 'investor.selamawit' },
  researcher: { name: 'Dr. Tigist Haile (Researcher)', username: 'researcher.tigist' },
  healthcare_pro: { name: 'Dr. Mulugeta Taye (Healthcare Pro)', username: 'health.mulugeta' },
  public_servant: { name: 'Hanna Worku (Public Servant)', username: 'servant.hanna' },
  organization: { name: 'Oromia Agri-Tech Cooperative (Org)', username: 'org.agritech' },
};

function signPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as T;
  } catch {
    return null;
  }
}

export function issueSessionToken(
  role: AuthenticatedRole = 'national_admin',
  schoolIdOverride?: string,
  mfaVerified = false,
  accountOverride?: {
    sub?: string;
    username?: string;
    name?: string;
    parentUserId?: string;
    studentId?: string;
    ownerVerified?: boolean;
    deviceLabel?: string;
  },
): string {
  const now = Math.floor(Date.now() / 1000);
  const profile = ROLE_PROFILES[role];
  const isCrossSchool = CROSS_SCHOOL_ROLES.has(role);
  const exp = now + 60 * 60 * 24 * 7; // 7 days — combined with 365-day rotating refresh token so users stay signed in until explicit logout
  const payload: SessionPayload = {
    jti: crypto.randomUUID(),
    sub: accountOverride?.sub || `uems-${role}`,
    username: accountOverride?.username || profile.username,
    name: accountOverride?.name || profile.name,
    role,
    ownerVerified: accountOverride?.ownerVerified ?? (role === 'national_admin' || role === 'director'),
    mfaVerified,
    schoolId: isCrossSchool ? undefined : schoolIdOverride || profile.schoolId,
    parentUserId: accountOverride?.parentUserId ?? profile.parentUserId,
    studentId: accountOverride?.studentId ?? profile.studentId,
    iat: now,
    exp,
  };
  activeSessionsMap.set(payload.jti, {
    jti: payload.jti,
    sub: payload.sub,
    username: payload.username,
    userName: payload.name,
    role: payload.role,
    deviceLabel: accountOverride?.deviceLabel || 'Web / API Client',
    issuedAt: new Date(now * 1000).toISOString(),
    expiresAt: new Date(exp * 1000).toISOString(),
    active: true,
  });
  return signPayload(payload);
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parsed = verifySignedPayload<SessionPayload>(token);
  if (!parsed) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!parsed.exp || parsed.exp < now || !VALID_ROLES.includes(parsed.role)) {
    return null;
  }
  if (parsed.jti) {
    const db = readDb();
    if (db.revokedTokens?.some((rev) => rev.jti === parsed.jti)) {
      return null;
    }
  }
  return parsed;
}

export function revokeSessionToken(token: string): boolean {
  const parsed = verifySignedPayload<SessionPayload>(token);
  if (!parsed || !parsed.jti) return false;
  const db = readDb();
  const now = Math.floor(Date.now() / 1000);
  const activeRevocations = (db.revokedTokens || []).filter((rev) => rev.exp >= now);
  if (!activeRevocations.some((rev) => rev.jti === parsed.jti)) {
    activeRevocations.push({ jti: parsed.jti, exp: parsed.exp || now + 3600 });
  }
  db.revokedTokens = activeRevocations;
  writeDb(db);
  const existing = activeSessionsMap.get(parsed.jti);
  if (existing) {
    existing.active = false;
  }
  return true;
}

function hashRefreshTokenValue(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim()).digest('hex');
}

const REFRESH_COOKIE_NAME = 'esn_rt';
const REFRESH_TTL_MS = 1000 * 60 * 60 * 24 * 365; // 365 days — stays signed in until explicit logout

function isSecureRequest(req: { headers?: Record<string, unknown>; secure?: boolean }): boolean {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  return Boolean(req?.secure || proto.includes('https'));
}

export function readRefreshCookie(req: { headers?: Record<string, unknown> }): string {
  const rawCookie = typeof req?.headers?.cookie === 'string' ? req.headers.cookie : '';
  if (!rawCookie) return '';
  const pairs = rawCookie.split(';');
  for (const part of pairs) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === REFRESH_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return '';
}

export function setRefreshCookie(
  res: { setHeader: (name: string, value: string | string[]) => unknown; getHeader?: (name: string) => unknown },
  req: { headers?: Record<string, unknown>; secure?: boolean },
  plainToken: string,
): void {
  const maxAge = Math.floor(REFRESH_TTL_MS / 1000);
  const secure = isSecureRequest(req);
  const sameSiteAttrs = secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
  const cookie = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(plainToken)}; Path=/; HttpOnly; ${sameSiteAttrs}; Max-Age=${maxAge}`;
  const prev = res.getHeader?.('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookie);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookie]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookie]);
  }
}

export function clearRefreshCookie(
  res: { setHeader: (name: string, value: string | string[]) => unknown; getHeader?: (name: string) => unknown },
  req: { headers?: Record<string, unknown>; secure?: boolean },
): void {
  const secure = isSecureRequest(req);
  const sameSiteAttrs = secure ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
  const cookie = `${REFRESH_COOKIE_NAME}=; Path=/; HttpOnly; ${sameSiteAttrs}; Max-Age=0`;
  const prev = res.getHeader?.('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookie);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookie]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookie]);
  }
}

export function issueRefreshToken(params: {
  accountId: string;
  role: AuthenticatedRole;
  username: string;
  name: string;
  schoolId?: string;
}): string {
  const plainToken = `rf_${crypto.randomBytes(36).toString('base64url')}`;
  const db = readDb();
  const now = new Date();
  const exp = new Date(now.getTime() + REFRESH_TTL_MS).toISOString();
  db.refreshTokens = [
    ...(db.refreshTokens || []).filter((r) => Date.parse(r.expiresAt) > Date.now()).slice(-200),
    {
      id: makeId('rft'),
      tokenHash: hashRefreshTokenValue(plainToken),
      accountId: params.accountId,
      role: params.role,
      username: params.username,
      name: params.name,
      schoolId: params.schoolId,
      expiresAt: exp,
      createdAt: now.toISOString(),
    },
  ];
  writeDb(db);
  return plainToken;
}

export function rotateRefreshToken(rawToken: string): {
  ok: boolean;
  token?: string;
  refreshToken?: string;
  expiresAt?: string;
  role?: AuthenticatedRole;
  userId?: string;
  username?: string;
  userName?: string;
  error?: string;
} {
  if (!rawToken || typeof rawToken !== 'string') {
    return { ok: false, error: 'Refresh token is required.' };
  }
  const db = readDb();
  const incomingHash = hashRefreshTokenValue(rawToken);
  const idx = (db.refreshTokens || []).findIndex((r) => r.tokenHash === incomingHash);
  if (idx === -1) {
    return { ok: false, error: 'Invalid refresh token.' };
  }

  const record = db.refreshTokens[idx];
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  if (record.revokedAt) {
    // Grace window (60s) for concurrent refreshes from multiple tabs / React StrictMode so valid users are never accidentally logged out
    const revokedMs = Date.parse(record.revokedAt);
    if (record.replacedByHash && Number.isFinite(revokedMs) && nowMs - revokedMs < 60_000) {
      const replacement = db.refreshTokens.find((r) => r.tokenHash === record.replacedByHash && !r.revokedAt);
      if (replacement && Date.parse(replacement.expiresAt) > nowMs) {
        const graceToken = issueSessionToken(replacement.role, replacement.schoolId, false, {
          sub: replacement.accountId,
          username: replacement.username,
          name: replacement.name,
          ownerVerified: replacement.role === 'national_admin' || replacement.role === 'director',
        });
        const graceParsed = verifySignedPayload<SessionPayload>(graceToken);
        return {
          ok: true,
          token: graceToken,
          expiresAt: graceParsed ? new Date(graceParsed.exp * 1000).toISOString() : undefined,
          role: replacement.role,
          userId: replacement.accountId,
          username: replacement.username,
          userName: replacement.name,
        };
      }
    }
    // Reuse detection outside grace window: revoke all refresh tokens for this account
    db.refreshTokens = db.refreshTokens.map((r) =>
      r.accountId === record.accountId && !r.revokedAt ? { ...r, revokedAt: nowIso } : r,
    );
    writeDb(db);
    return { ok: false, error: 'Refresh token already rotated or revoked.' };
  }
  if (Date.parse(record.expiresAt) < nowMs) {
    return { ok: false, error: 'Refresh token has expired.' };
  }

  const nextPlain = `rf_${crypto.randomBytes(36).toString('base64url')}`;
  const nextHash = hashRefreshTokenValue(nextPlain);
  db.refreshTokens[idx] = {
    ...record,
    revokedAt: nowIso,
    replacedByHash: nextHash,
  };
  db.refreshTokens.push({
    id: makeId('rft'),
    tokenHash: nextHash,
    accountId: record.accountId,
    role: record.role,
    username: record.username,
    name: record.name,
    schoolId: record.schoolId,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
    createdAt: nowIso,
  });
  writeDb(db);

  const token = issueSessionToken(record.role, record.schoolId, false, {
    sub: record.accountId,
    username: record.username,
    name: record.name,
    ownerVerified: record.role === 'national_admin' || record.role === 'director',
  });
  const parsed = verifySignedPayload<SessionPayload>(token);
  return {
    ok: true,
    token,
    refreshToken: nextPlain,
    expiresAt: parsed ? new Date(parsed.exp * 1000).toISOString() : undefined,
    role: record.role,
    userId: record.accountId,
    username: record.username,
    userName: record.name,
  };
}

export function revokeRefreshTokensForUser(accountId: string, rawRefreshToken?: string): void {
  const db = readDb();
  const nowIso = new Date().toISOString();
  const targetHash = rawRefreshToken ? hashRefreshTokenValue(rawRefreshToken) : null;
  db.refreshTokens = (db.refreshTokens || []).map((r) => {
    if (r.revokedAt) return r;
    if (targetHash && r.tokenHash === targetHash) return { ...r, revokedAt: nowIso };
    if (!targetHash && r.accountId === accountId) return { ...r, revokedAt: nowIso };
    return r;
  });
  writeDb(db);
}

export function touchSessionDevice(session: SessionPayload, userAgent?: string) {
  const existing = activeSessionsMap.get(session.jti);
  if (!existing) {
    activeSessionsMap.set(session.jti, {
      jti: session.jti,
      sub: session.sub,
      username: session.username,
      userName: session.name,
      role: session.role,
      deviceLabel: detectDeviceLabel(userAgent),
      issuedAt: new Date((session.iat || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
      expiresAt: new Date(session.exp * 1000).toISOString(),
      active: true,
    });
  } else if (userAgent && existing.deviceLabel === 'Web / API Client') {
    existing.deviceLabel = detectDeviceLabel(userAgent);
  }
}

export function listActiveSessions(sub?: string, includeAll = false): DeviceSessionInfo[] {
  const db = readDb();
  const revokedSet = new Set((db.revokedTokens || []).map((r) => r.jti));
  const nowMs = Date.now();
  const items: DeviceSessionInfo[] = [];
  for (const s of activeSessionsMap.values()) {
    if (Date.parse(s.expiresAt) < nowMs) continue;
    if (revokedSet.has(s.jti)) continue;
    if (!s.active) continue;
    if (includeAll || !sub || s.sub === sub) {
      items.push(s);
    }
  }
  return items.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

export function revokeSessionById(
  jti: string,
  requester: SessionPayload,
): { ok: boolean; error?: string } {
  const session = activeSessionsMap.get(jti);
  const isNationalAdmin = CROSS_SCHOOL_ROLES.has(requester.role);
  if (session && !isNationalAdmin && session.sub !== requester.sub) {
    return { ok: false, error: 'You may only revoke your own active device sessions.' };
  }
  const db = readDb();
  const now = Math.floor(Date.now() / 1000);
  const activeRevocations = (db.revokedTokens || []).filter((rev) => rev.exp >= now);
  if (!activeRevocations.some((rev) => rev.jti === jti)) {
    activeRevocations.push({
      jti,
      exp: session ? Math.floor(Date.parse(session.expiresAt) / 1000) : now + 60 * 60 * 12,
    });
  }
  db.revokedTokens = activeRevocations;
  writeDb(db);
  if (session) {
    session.active = false;
  }
  return { ok: true };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

export function extractSessionFromRequest(req: Request): SessionPayload | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const parsed = verifySessionToken(token);
  if (parsed) {
    touchSessionDevice(parsed, req.headers['user-agent']);
  }
  return parsed;
}

const SEEDED_USER_IDS = new Set([
  'usr-admin',
  'usr-director',
  'usr-teacher',
  'usr-student',
  'usr-parent',
  'usr-citizen',
  'usr-farmer',
  'usr-entrepreneur',
  'usr-researcher',
]);

const WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password123!',
  'password!1',
  'password!123',
  'password@123',
  'passw0rd123!',
  'p@ssword123',
  'p@ssw0rd123',
  '1234567890',
  '1234567890!',
  'abc1234567!',
  'qwerty1234',
  'qwerty123!',
  'qwerty@123',
  'admin12345',
  'admin1234!',
  'admin@1234',
  'admin@12345',
  'admin!12345',
  'letmein123',
  'letmein123!',
  'welcome123',
  'welcome123!',
  'ethiopia123',
  'ethiopia123!',
  'uemsx12345',
  'uemsx12345!',
]);

export function hasClaimedOwnerAccount(db = readDb()): boolean {
  return (db.userAccounts || []).some(
    (u) => !SEEDED_USER_IDS.has(u.id) && u.role === 'national_admin',
  );
}

export function validateStrongPassword(password: string, username?: string): string | null {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter (A-Z).';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter (a-z).';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number (0-9).';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one symbol (for example !, @, #, $, %).';
  }
  const lower = password.toLowerCase();
  if (WEAK_PASSWORDS.has(lower)) {
    return 'This password is too common. Please choose a stronger, unique password.';
  }
  if (username) {
    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length >= 3 && lower.includes(cleanUser)) {
      return 'Password must not contain your username.';
    }
  }
  return null;
}

export function getAuthConfigurationStatus(req: Request) {
  const envPasscode = getEnvPasscode();
  const db = readDb();
  const configured = Boolean(envPasscode) || Boolean(db.adminCredential);
  const hasOwnerAccount = hasClaimedOwnerAccount(db);
  const hasUserAccounts = (db.userAccounts || []).some((u) => !SEEDED_USER_IDS.has(u.id));
  const hasRegisteredAccounts = configured || hasOwnerAccount || hasUserAccounts;
  const session = extractSessionFromRequest(req);
  const matchedAccount = session
    ? db.userAccounts.find((u) => u.id === session.sub || u.username === session.username)
    : undefined;

  return {
    configured,
    envManaged: Boolean(envPasscode),
    authenticated: Boolean(session),
    mfaEnabled: Boolean(db.mfaCredential?.enabled),
    ownerVerified: Boolean(session && (session.role === 'national_admin' || session.ownerVerified)),
    hasRegisteredAccounts,
    hasUserAccounts,
    hasOwnerAccount,
    setupTokenRequired: Boolean((process.env.ESNX_OWNER_SETUP_TOKEN || '').trim()),
    role: session ? session.role : ('viewer' as const),
    userId: session?.sub,
    userName: session ? session.name : 'Workspace Preview',
    username: session?.username,
    schoolId: session?.schoolId,
    parentUserId: session?.parentUserId,
    preferredLanguage: matchedAccount?.preferredLanguage,
    expiresAt: session ? new Date(session.exp * 1000).toISOString() : undefined,
  };
}

export function setupInitialAdminPasscode(passcode: string): { ok: boolean; token?: string; error?: string } {
  if (getEnvPasscode()) {
    return { ok: false, error: 'Admin passcode is managed via server environment.' };
  }
  const db = readDb();
  if (db.adminCredential) {
    return { ok: false, error: 'Admin passcode is already claimed.' };
  }
  const trimmed = passcode.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    return { ok: false, error: 'Passcode must be between 6 and 128 characters.' };
  }
  const { salt, hash } = hashSecret(trimmed);
  db.adminCredential = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  writeDb(db);
  return { ok: true, token: issueSessionToken('national_admin') };
}

export function authenticateAdminPasscode(passcode: string): {
  ok: boolean;
  token?: string;
  mfaRequired?: boolean;
  challengeToken?: string;
  expiresAt?: string;
  error?: string;
} {
  const trimmed = passcode.trim();
  if (!trimmed) {
    return { ok: false, error: 'Passcode is required.' };
  }
  const lockRemainingMs = checkLoginLocked('admin:passcode');
  if (lockRemainingMs > 0) {
    const mins = Math.ceil(lockRemainingMs / 60_000);
    return {
      ok: false,
      error: `Too many failed administrator passcode attempts. Please wait ${mins} minute(s).`,
    };
  }
  const envPasscode = getEnvPasscode();
  const db = readDb();

  if (envPasscode) {
    if (!constantTimeCompareString(trimmed, envPasscode)) {
      const fail = recordFailedLogin('admin:passcode');
      if (fail.locked) {
        appendAudit(db, 'unknown', 'viewer', 'security.passcode_locked', 'auth', 'national_admin', `${fail.attempts} failed attempts`);
        writeDb(db);
      }
      return {
        ok: false,
        error: fail.locked
          ? 'Temporarily locked after repeated failed attempts. Please wait 15 minutes.'
          : 'Invalid administrator passcode.',
      };
    }
  } else {
    if (!db.adminCredential) {
      return { ok: false, error: 'Administrator passcode has not been claimed yet.' };
    }
    const valid = verifySecret(trimmed, db.adminCredential.salt, db.adminCredential.hash);
    if (!valid) {
      const fail = recordFailedLogin('admin:passcode');
      if (fail.locked) {
        appendAudit(db, 'unknown', 'viewer', 'security.passcode_locked', 'auth', 'national_admin', `${fail.attempts} failed attempts`);
        writeDb(db);
      }
      return {
        ok: false,
        error: fail.locked
          ? 'Temporarily locked after repeated failed attempts. Please wait 15 minutes.'
          : 'Invalid administrator passcode.',
      };
    }
  }
  failedLoginTracker.delete('admin:passcode');

  if (db.mfaCredential?.enabled && db.mfaCredential.secretEncrypted) {
    const now = Math.floor(Date.now() / 1000);
    const challenge: MfaChallengePayload = {
      purpose: 'mfa_login_challenge',
      sub: 'uems-national_admin',
      username: 'national.admin',
      name: 'National Administrator',
      role: 'national_admin',
      iat: now,
      exp: now + 300,
    };
    return {
      ok: true,
      mfaRequired: true,
      challengeToken: signPayload(challenge),
    };
  }

  const token = issueSessionToken('national_admin');
  const parsed = verifySignedPayload<SessionPayload>(token);
  return {
    ok: true,
    token,
    expiresAt: parsed ? new Date(parsed.exp * 1000).toISOString() : undefined,
  };
}

export function registerUserAccount(
  input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
    phone?: string;
    role: AuthenticatedRole;
    schoolId?: string;
  },
  options?: { allowPrivileged?: boolean; isOneTimeOwnerClaim?: boolean },
): {
  ok: boolean;
  status?: number;
  account?: UserAccountRecord;
  token?: string;
  expiresAt?: string;
  error?: string;
} {
  const username = (input.username || '').trim().toLowerCase();
  const email = (input.email || '').trim().toLowerCase();
  const phone = (input.phone || '').trim() || undefined;
  const fullName = (input.fullName || '').trim();
  const password = input.password || '';

  if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
    return {
      ok: false,
      status: 400,
      error: 'Username must be at least 3 characters (letters, numbers, dot, underscore, or dash).',
    };
  }
  const passwordError = validateStrongPassword(password, username);
  if (passwordError) {
    return { ok: false, status: 400, error: passwordError };
  }
  if (!fullName || !email || !email.includes('@')) {
    return { ok: false, status: 400, error: 'Full name and valid email address are required.' };
  }
  if (!VALID_ROLES.includes(input.role)) {
    return { ok: false, status: 400, error: 'Invalid role selected.' };
  }

  const db = readDb();
  const ownerAlreadyExists = hasClaimedOwnerAccount(db);
  if (options?.isOneTimeOwnerClaim && ownerAlreadyExists) {
    return {
      ok: false,
      status: 403,
      error: 'The application owner account has already been created. Sign in with your username and password.',
    };
  }
  if (PRIVILEGED_ROLES.has(input.role) && !options?.allowPrivileged && !(options?.isOneTimeOwnerClaim && input.role === 'national_admin' && !ownerAlreadyExists)) {
    return {
      ok: false,
      status: 403,
      error: 'Self-registration cannot grant Global Super Admin or administrative privileges.',
    };
  }
  const duplicate = db.userAccounts.find(
    (u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email,
  );
  if (duplicate) {
    return {
      ok: false,
      status: 409,
      error: `Duplicate user account blocked: username "${duplicate.username}" or email "${duplicate.email}" already exists.`,
    };
  }

  const { salt, hash } = hashSecret(password);
  const nowIso = new Date().toISOString();
  const account: UserAccountRecord = {
    id: makeId('usr'),
    username,
    fullName,
    email,
    phone,
    role: input.role,
    schoolId: CROSS_SCHOOL_ROLES.has(input.role) ? undefined : input.schoolId || 'sch-001',
    status: 'active',
    mfaEnabled: false,
    salt,
    hash,
    createdAt: nowIso.slice(0, 10),
  };

  db.userAccounts.unshift(account);
  db.userProfiles.unshift({
    id: makeId('prof'),
    accountId: account.id,
    username: account.username,
    fullName: account.fullName,
    role: account.role,
    region: 'Addis Ababa / Finfinne',
    sectorFocus: 'National Digital Services',
    bio: `${account.role.replace(/_/g, ' ')} account on Ethiopia Smart Nation X (ESN-X).`,
    skillsSummary: 'Digital Participation',
    consentProfileSharing: false,
    consentSkillsPassport: false,
    dataMinimizationEnabled: true,
    verificationStatus: 'unverified',
    updatedAt: nowIso.slice(0, 10),
  });
  appendAudit(
    db,
    fullName,
    input.role,
    'auth.account_registered',
    'user_account',
    account.id,
    `${username} (${input.role})`,
    account.schoolId,
  );
  writeDb(db);

  const token = issueSessionToken(account.role, account.schoolId, false, {
    sub: account.id,
    username: account.username,
    name: account.fullName,
    ownerVerified: account.role === 'national_admin',
  });
  const parsed = verifySignedPayload<SessionPayload>(token);

  return {
    ok: true,
    account,
    token,
    expiresAt: parsed ? new Date(parsed.exp * 1000).toISOString() : undefined,
  };
}

export function setupOwnerWithPasswordOnly(password: string): {
  ok: boolean;
  status?: number;
  account?: UserAccountRecord;
  token?: string;
  expiresAt?: string;
  error?: string;
} {
  const db = readDb();
  if (hasClaimedOwnerAccount(db)) {
    return {
      ok: false,
      status: 403,
      error: 'The application owner account has already been created. Please sign in with your password.',
    };
  }
  return registerUserAccount(
    {
      username: 'esnx_owner_01',
      password,
      fullName: 'Application Owner',
      email: 'owner@esnx.local',
      role: 'national_admin',
    },
    { isOneTimeOwnerClaim: true },
  );
}

export function authenticateOwnerWithPasswordOnly(
  password: string,
  meta?: { ip?: string; userAgent?: string },
): ReturnType<typeof authenticateUsernamePassword> {
  if (!password) {
    return { ok: false, status: 400, error: 'Password is required.' };
  }
  const db = readDb();
  const ownerAccount = (db.userAccounts || []).find(
    (u) => !SEEDED_USER_IDS.has(u.id) && u.role === 'national_admin',
  );
  if (ownerAccount) {
    const ownerRes = authenticateUsernamePassword(ownerAccount.username, password, meta);
    if (ownerRes.ok || ownerRes.status === 429) {
      return ownerRes;
    }
  }
  // Allow entering the previously configured server/admin passcode on Password Only
  const hasPreviousPasscode = Boolean(getEnvPasscode()) || Boolean(db.adminCredential);
  if (hasPreviousPasscode) {
    const passcodeRes = authenticateAdminPasscode(password);
    if (passcodeRes.ok) {
      return {
        ok: true,
        token: passcodeRes.token,
        mfaRequired: passcodeRes.mfaRequired,
        challengeToken: passcodeRes.challengeToken,
        expiresAt: passcodeRes.expiresAt,
        userId: 'uems-national_admin',
        role: 'national_admin',
        username: 'owner',
        userName: 'Application Owner',
      };
    }
    const isLocked =
      typeof passcodeRes.error === 'string' &&
      /too many failed|temporarily locked/i.test(passcodeRes.error);
    return {
      ok: false,
      status: isLocked ? 429 : 401,
      error: passcodeRes.error || 'Invalid password.',
    };
  }
  if (!ownerAccount) {
    return {
      ok: false,
      status: 404,
      error: 'No owner account has been created yet. Create your owner password first.',
    };
  }
  return { ok: false, status: 401, error: 'Invalid password.' };
}

export function authenticateUsernamePassword(
  usernameRaw: string,
  password: string,
  meta?: { ip?: string; userAgent?: string },
): {
  ok: boolean;
  status?: number;
  token?: string;
  userId?: string;
  role?: AuthenticatedRole;
  username?: string;
  userName?: string;
  preferredLanguage?: string;
  expiresAt?: string;
  mfaRequired?: boolean;
  challengeToken?: string;
  retryAfterSeconds?: number;
  error?: string;
} {
  const username = usernameRaw.trim().toLowerCase();
  const ip = (meta?.ip || 'unknown').slice(0, 64);
  const ua = (meta?.userAgent || 'web-client').slice(0, 120);
  const genericError = 'Invalid username or password.';

  if (!username || !password) {
    return { ok: false, status: 400, error: 'Username and password are required.' };
  }
  if (isIpLoginRateLimited(ip)) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: 60,
      error: 'Too many sign-in attempts from this network. Please wait and try again.',
    };
  }

  const policy = getLockoutPolicy();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const db = readDb();
  const idx = db.userAccounts.findIndex(
    (u) => u.username.toLowerCase() === username || u.email.toLowerCase() === username,
  );

  if (idx === -1) {
    recordIpLoginFailure(ip);
    totalFailedLoginCount += 1;
    appendAudit(db, 'unknown', 'viewer', 'auth.failed', 'auth', maskIdentifierValue(username), `ip=${ip}`);
    writeDb(db);
    return { ok: false, status: 401, error: genericError };
  }

  const account = db.userAccounts[idx];
  const ownerAccount = isOwnerAccount(account);

  // Blocked check (non-owner only; owner can NEVER be permanently blocked by account escalation)
  if (!ownerAccount && (account.blockedAt || account.status === 'blocked')) {
    recordIpLoginFailure(ip);
    totalFailedLoginCount += 1;
    appendAudit(db, maskIdentifierValue(account.username), account.role, 'auth.failed', 'user_account', account.id, `blocked ip=${ip}`, account.schoolId);
    writeDb(db);
    return { ok: false, status: 401, error: genericError };
  }

  // Active temporary lock check (persists across restarts)
  if (account.lockedUntil && Date.parse(account.lockedUntil) > nowMs) {
    const remainingMs = Date.parse(account.lockedUntil) - nowMs;
    const mins = Math.ceil(remainingMs / 60_000);
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      error: `Account temporarily locked due to repeated failed attempts. Please wait ${mins} minute(s).`,
    };
  }

  if (!verifySecret(password, account.salt, account.hash)) {
    recordIpLoginFailure(ip);
    totalFailedLoginCount += 1;
    if (policy.enabled) {
      const stage = Number(account.securityStage || 0);
      const nextFailures = Number(account.failedLoginCount || 0) + 1;

      if (ownerAccount) {
        if (nextFailures >= policy.stage1Max) {
          const lockedUntil = new Date(nowMs + policy.stage1Mins * 60_000).toISOString();
          const nextStage = Math.min(stage + 1, 3);
          db.userAccounts[idx] = {
            ...account,
            failedLoginCount: 0,
            lockedUntil,
            securityStage: nextStage,
          };
          appendAudit(
            db,
            maskIdentifierValue(account.username),
            account.role,
            'auth.locked',
            'user_account',
            account.id,
            `owner_temp_cooldown stage=${nextStage} mins=${policy.stage1Mins} ip=${ip}`,
            account.schoolId,
          );
          enqueueSecurityAlert(db, {
            dedupeKey: `owner-lock:${account.id}:${nowIso.slice(0, 13)}`,
            eventType: 'auth.owner.suspicious',
            severity: 'critical',
            recipient: account.email,
            subject: 'Owner Sign-In Protection Triggered',
            body: `Repeated failed sign-in attempts for ${maskIdentifierValue(account.username)} at ${nowIso} from IP ${ip} (${ua}). Temporary ${policy.stage1Mins}m cooldown applied; owner recovery remains available.`,
          });
          writeDb(db);
          return {
            ok: false,
            status: 429,
            retryAfterSeconds: policy.stage1Mins * 60,
            error: `Account temporarily locked after repeated failed attempts. Please wait ${policy.stage1Mins} minute(s) or use an owner recovery code.`,
          };
        }
        db.userAccounts[idx] = { ...account, failedLoginCount: nextFailures, lockedUntil: undefined };
        appendAudit(db, maskIdentifierValue(account.username), account.role, 'auth.failed', 'user_account', account.id, `stage=${stage} failures=${nextFailures} ip=${ip}`, account.schoolId);
        writeDb(db);
        return { ok: false, status: 401, error: genericError };
      }

      // Non-owner staged escalation: 3 -> 20m, 2 -> 60m, 2 -> 1440m, 3 -> blocked pending admin review
      let lockMinutes = 0;
      let nextStage = stage;
      let shouldBlock = false;
      if (stage === 0 && nextFailures >= policy.stage1Max) {
        lockMinutes = policy.stage1Mins;
        nextStage = 1;
      } else if (stage === 1 && nextFailures >= policy.stage2Max) {
        lockMinutes = policy.stage2Mins;
        nextStage = 2;
      } else if (stage === 2 && nextFailures >= policy.stage3Max) {
        lockMinutes = policy.stage3Mins;
        nextStage = 3;
      } else if (stage >= 3 && nextFailures >= policy.finalMax) {
        shouldBlock = true;
      }

      if (shouldBlock) {
        db.userAccounts[idx] = {
          ...account,
          failedLoginCount: nextFailures,
          lockedUntil: undefined,
          blockedAt: nowIso,
          status: 'blocked',
        };
        appendAudit(
          db,
          maskIdentifierValue(account.username),
          account.role,
          'auth.blocked',
          'user_account',
          account.id,
          `blocked_admin_review stage=${stage} failures=${nextFailures} ip=${ip}`,
          account.schoolId,
        );
        enqueueSecurityAlert(db, {
          dedupeKey: `blocked:${account.id}`,
          eventType: 'auth.blocked',
          severity: 'critical',
          recipient: process.env.SECURITY_ALERT_EMAIL || account.email,
          subject: 'User Account Blocked Pending Admin Review',
          body: `Account ${maskIdentifierValue(account.username)} was blocked after repeated failed sign-in attempts at ${nowIso} from IP ${ip} (${ua}). Review and unblock from Owner Security Controls.`,
        });
        writeDb(db);
        return { ok: false, status: 401, error: genericError };
      }

      if (lockMinutes > 0) {
        const lockedUntil = new Date(nowMs + lockMinutes * 60_000).toISOString();
        db.userAccounts[idx] = {
          ...account,
          failedLoginCount: 0,
          securityStage: nextStage,
          lockedUntil,
        };
        appendAudit(
          db,
          maskIdentifierValue(account.username),
          account.role,
          'auth.locked',
          'user_account',
          account.id,
          `stage=${nextStage} mins=${lockMinutes} ip=${ip}`,
          account.schoolId,
        );
        writeDb(db);
        return {
          ok: false,
          status: 429,
          retryAfterSeconds: lockMinutes * 60,
          error: `Account temporarily locked for ${lockMinutes} minute(s) after repeated failed attempts.`,
        };
      }

      db.userAccounts[idx] = { ...account, failedLoginCount: nextFailures, lockedUntil: undefined };
      appendAudit(db, maskIdentifierValue(account.username), account.role, 'auth.failed', 'user_account', account.id, `stage=${stage} failures=${nextFailures} ip=${ip}`, account.schoolId);
      writeDb(db);
    }
    return { ok: false, status: 401, error: genericError };
  }

  if (account.status !== 'active') {
    return { ok: false, status: 401, error: genericError };
  }

  // Successful sign-in resets the staged lockout sequence
  if (account.failedLoginCount || account.lockedUntil || account.securityStage) {
    db.userAccounts[idx] = {
      ...account,
      failedLoginCount: 0,
      lockedUntil: undefined,
      securityStage: 0,
    };
    writeDb(db);
  }

  if (account.role === 'national_admin' && db.mfaCredential?.enabled && db.mfaCredential.secretEncrypted) {
    const now = Math.floor(Date.now() / 1000);
    const challenge: MfaChallengePayload = {
      purpose: 'mfa_login_challenge',
      sub: account.id,
      username: account.username,
      name: account.fullName,
      role: account.role,
      schoolId: account.schoolId,
      iat: now,
      exp: now + 300,
    };
    return {
      ok: true,
      mfaRequired: true,
      challengeToken: signPayload(challenge),
    };
  }

  const token = issueSessionToken(account.role, account.schoolId, false, {
    sub: account.id,
    username: account.username,
    name: account.fullName,
    parentUserId: account.parentUserId,
    studentId: account.studentId,
    ownerVerified: account.role === 'national_admin' || account.role === 'director',
    deviceLabel: detectDeviceLabel(meta?.userAgent),
  });
  const parsed = verifySignedPayload<SessionPayload>(token);

  return {
    ok: true,
    token,
    userId: account.id,
    role: account.role,
    username: account.username,
    userName: account.fullName,
    preferredLanguage: account.preferredLanguage,
    expiresAt: parsed ? new Date(parsed.exp * 1000).toISOString() : undefined,
  };
}

export function requestPasswordReset(
  usernameOrEmail: string,
  meta?: { ip?: string; userAgent?: string },
): {
  ok: true;
  message: string;
} {
  const genericMessage =
    'If an eligible account matches, a single-use reset link is queued for delivery through your verified email or SMS channel.';
  const clean = (usernameOrEmail || '').trim().toLowerCase();
  const ip = (meta?.ip || 'unknown').slice(0, 64);
  if (!clean || isIpLoginRateLimited(ip)) {
    return { ok: true, message: genericMessage };
  }
  const db = readDb();
  const idx = db.userAccounts.findIndex(
    (u) => u.username.toLowerCase() === clean || u.email.toLowerCase() === clean,
  );
  if (idx === -1) {
    return { ok: true, message: genericMessage };
  }
  const targetAccount = db.userAccounts[idx];
  const policy = getLockoutPolicy();
  const nowIso = new Date().toISOString();
  const rawToken = `RST-${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + policy.resetExpireMins * 60_000).toISOString();

  // Store ONLY the hash in persistent passwordResetTokens table (single-use, 15m expiry)
  if (!Array.isArray(db.passwordResetTokens)) db.passwordResetTokens = [];
  db.passwordResetTokens = db.passwordResetTokens.map((t) =>
    t.userId === targetAccount.id && !t.usedAt ? { ...t, usedAt: nowIso } : t,
  );
  db.passwordResetTokens.unshift({
    id: makeId('prt'),
    userId: targetAccount.id,
    tokenHash,
    expiresAt,
    createdAt: nowIso,
  });
  db.passwordResetTokens = db.passwordResetTokens.slice(0, 500);

  appendAudit(
    db,
    maskIdentifierValue(targetAccount.username),
    targetAccount.role,
    'auth.reset.requested',
    'user_account',
    targetAccount.id,
    `ip=${ip} owner=${isOwnerAccount(targetAccount)}`,
    targetAccount.schoolId,
  );
  enqueueSecurityAlert(db, {
    dedupeKey: `reset:${targetAccount.id}:${nowIso.slice(0, 16)}`,
    eventType: 'auth.reset.requested',
    severity: isOwnerAccount(targetAccount) ? 'critical' : 'info',
    recipient: targetAccount.email,
    subject: 'Password Reset Requested',
    body: `A single-use password reset token (${policy.resetExpireMins}m expiry) was requested for ${maskIdentifierValue(targetAccount.username)} at ${nowIso} from IP ${ip}. Raw tokens are never exposed in API responses or logs.`,
  });
  writeDb(db);

  // NEVER return raw resetToken in API response or UI
  return { ok: true, message: genericMessage };
}

export function confirmPasswordReset(
  resetToken: string,
  newPassword: string,
  meta?: { ip?: string },
): { ok: boolean; status?: number; error?: string } {
  const ip = (meta?.ip || 'unknown').slice(0, 64);
  const token = (resetToken || '').trim();
  if (isIpLoginRateLimited(ip)) {
    return {
      ok: false,
      status: 429,
      error: 'Too many failed reset attempts. Please wait and try again.',
    };
  }
  if (!token) {
    return { ok: false, status: 400, error: 'Invalid or expired reset token.' };
  }
  const tokenHash = sha256Hex(token);
  const db = readDb();
  const tokens = Array.isArray(db.passwordResetTokens) ? db.passwordResetTokens : [];
  const tIdx = tokens.findIndex(
    (t) => !t.usedAt && constantTimeCompareString(t.tokenHash, tokenHash),
  );
  if (tIdx === -1) {
    recordIpLoginFailure(ip);
    return { ok: false, status: 400, error: 'Invalid or expired reset token.' };
  }
  const record = tokens[tIdx];
  const nowIso = new Date().toISOString();
  if (Date.parse(record.expiresAt) < Date.now()) {
    tokens[tIdx] = { ...record, usedAt: nowIso };
    db.passwordResetTokens = tokens;
    writeDb(db);
    return { ok: false, status: 400, error: 'Invalid or expired reset token.' };
  }
  const uIdx = db.userAccounts.findIndex((u) => u.id === record.userId);
  if (uIdx === -1) {
    return { ok: false, status: 400, error: 'Invalid or expired reset token.' };
  }
  const account = db.userAccounts[uIdx];
  const pwErr = validateStrongPassword(newPassword, account.username);
  if (pwErr) {
    return { ok: false, status: 400, error: pwErr };
  }

  const { salt, hash } = hashSecret(newPassword);
  db.userAccounts[uIdx] = {
    ...account,
    salt,
    hash,
    failedLoginCount: 0,
    lockedUntil: undefined,
    securityStage: 0,
    resetTokenHash: undefined,
    resetTokenExpiresAt: undefined,
    lastPasswordResetAt: nowIso.slice(0, 10),
  };
  tokens[tIdx] = { ...record, usedAt: nowIso };
  db.passwordResetTokens = tokens;
  revokeAllUserAccessAndRefresh(db, account.id);
  appendAudit(
    db,
    maskIdentifierValue(account.username),
    account.role,
    'auth.reset.completed',
    'user_account',
    account.id,
    `ip=${ip}`,
    account.schoolId,
  );
  enqueueSecurityAlert(db, {
    dedupeKey: `reset-done:${account.id}:${nowIso.slice(0, 16)}`,
    eventType: 'auth.reset.completed',
    severity: 'warning',
    recipient: account.email,
    subject: 'Password Changed via Reset',
    body: `Password was updated and all prior sessions revoked for ${maskIdentifierValue(account.username)} at ${nowIso} from IP ${ip}.`,
  });
  writeDb(db);

  return { ok: true };
}

export function requestUsernameHelp(
  emailOrPhone: string,
  meta?: { ip?: string },
): { ok: true; message: string } {
  const genericMessage =
    'If a verified contact matches, a masked username hint is queued for delivery through your email or SMS channel.';
  const clean = (emailOrPhone || '').trim().toLowerCase();
  const ip = (meta?.ip || 'unknown').slice(0, 64);
  if (!clean || isIpLoginRateLimited(ip)) {
    return { ok: true, message: genericMessage };
  }
  const db = readDb();
  const account = db.userAccounts.find(
    (u) => u.email.toLowerCase() === clean || (u.phone && u.phone.trim().toLowerCase() === clean),
  );
  if (account) {
    const nowIso = new Date().toISOString();
    const masked = maskIdentifierValue(account.username);
    appendAudit(
      db,
      masked,
      account.role,
      'auth.username_help.requested',
      'user_account',
      account.id,
      `ip=${ip}`,
      account.schoolId,
    );
    enqueueSecurityAlert(db, {
      dedupeKey: `username-help:${account.id}:${nowIso.slice(0, 13)}`,
      eventType: 'auth.username_help',
      severity: 'info',
      recipient: account.email || account.phone || 'verified-contact',
      subject: 'ESN-X Username Hint',
      body: `Masked username hint: ${masked}. Requested at ${nowIso} from IP ${ip}.`,
    });
    writeDb(db);
  }
  return { ok: true, message: genericMessage };
}

export function generateOwnerRecoveryCodes(session: SessionPayload): {
  ok: boolean;
  status?: number;
  codes?: string[];
  error?: string;
} {
  if (session.role !== 'national_admin' || !session.ownerVerified) {
    return { ok: false, status: 403, error: 'Only the verified application owner can generate recovery codes.' };
  }
  const db = readDb();
  const account = db.userAccounts.find(
    (u) => u.id === session.sub || (session.username && u.username.toLowerCase() === session.username.toLowerCase()),
  );
  if (!account) {
    return { ok: false, status: 404, error: 'Owner account not found.' };
  }
  const nowIso = new Date().toISOString();
  const plainCodes = Array.from({ length: 8 }, () =>
    `ESNX-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
  );
  if (!Array.isArray(db.ownerRecoveryCodes)) db.ownerRecoveryCodes = [];
  db.ownerRecoveryCodes = [
    ...db.ownerRecoveryCodes.map((c) => (c.userId === account.id && !c.usedAt ? { ...c, usedAt: nowIso } : c)),
    ...plainCodes.map((code) => ({
      id: makeId('orc'),
      userId: account.id,
      codeHash: sha256Hex(code),
      createdAt: nowIso,
    })),
  ];
  appendAudit(db, account.fullName, account.role, 'auth.owner.recovery_codes_generated', 'user_account', account.id, `count=${plainCodes.length}`);
  writeDb(db);
  return { ok: true, codes: plainCodes };
}

export function recoverOwnerWithCode(
  input: { username: string; recoveryCode: string; newPassword: string },
  meta?: { ip?: string },
): { ok: boolean; status?: number; token?: string; refreshToken?: string; error?: string } {
  const ip = (meta?.ip || 'unknown').slice(0, 64);
  if (isIpLoginRateLimited(ip)) {
    return { ok: false, status: 429, error: 'Too many recovery attempts from this network. Please wait.' };
  }
  const username = (input.username || '').trim().toLowerCase();
  const code = (input.recoveryCode || '').trim().toUpperCase();
  const newPassword = input.newPassword || '';
  if (!username || !code || !newPassword) {
    return { ok: false, status: 400, error: 'Username, recovery code, and new password are required.' };
  }
  const db = readDb();
  const uIdx = db.userAccounts.findIndex((u) => u.username.toLowerCase() === username || u.email.toLowerCase() === username);
  if (uIdx === -1 || !isOwnerAccount(db.userAccounts[uIdx])) {
    recordIpLoginFailure(ip);
    return { ok: false, status: 401, error: 'Invalid recovery credentials.' };
  }
  const account = db.userAccounts[uIdx];
  const codeHash = sha256Hex(code);
  const codes = Array.isArray(db.ownerRecoveryCodes) ? db.ownerRecoveryCodes : [];
  const cIdx = codes.findIndex(
    (c) => c.userId === account.id && !c.usedAt && constantTimeCompareString(c.codeHash, codeHash),
  );
  if (cIdx === -1) {
    recordIpLoginFailure(ip);
    appendAudit(db, maskIdentifierValue(account.username), account.role, 'auth.owner.recovery', 'user_account', account.id, `failed ip=${ip}`);
    writeDb(db);
    return { ok: false, status: 401, error: 'Invalid recovery credentials.' };
  }
  const pwErr = validateStrongPassword(newPassword, account.username);
  if (pwErr) {
    return { ok: false, status: 400, error: pwErr };
  }
  const nowIso = new Date().toISOString();
  const { salt, hash } = hashSecret(newPassword);
  codes[cIdx] = { ...codes[cIdx], usedAt: nowIso };
  db.ownerRecoveryCodes = codes;
  db.userAccounts[uIdx] = {
    ...account,
    salt,
    hash,
    failedLoginCount: 0,
    lockedUntil: undefined,
    blockedAt: undefined,
    securityStage: 0,
    status: 'active',
    lastPasswordResetAt: nowIso.slice(0, 10),
  };
  revokeAllUserAccessAndRefresh(db, account.id);
  appendAudit(db, account.fullName, account.role, 'auth.owner.recovery', 'user_account', account.id, `success ip=${ip}`);
  enqueueSecurityAlert(db, {
    dedupeKey: `owner-recovery:${account.id}:${nowIso.slice(0, 16)}`,
    eventType: 'auth.owner.recovery',
    severity: 'critical',
    recipient: account.email,
    subject: 'Owner Recovery Code Used',
    body: `An offline single-use recovery code restored access and reset the password for ${maskIdentifierValue(account.username)} at ${nowIso} from IP ${ip}.`,
  });
  writeDb(db);

  const token = issueSessionToken(account.role, account.schoolId, true, {
    sub: account.id,
    username: account.username,
    name: account.fullName,
    ownerVerified: true,
  });
  const refreshToken = issueRefreshToken({
    accountId: account.id,
    role: account.role,
    username: account.username,
    name: account.fullName,
    schoolId: account.schoolId,
  });
  return { ok: true, token, refreshToken };
}

export function listBlockedAccountsForReview() {
  const db = readDb();
  return db.userAccounts
    .filter((u) => Boolean(u.blockedAt) || u.status === 'blocked' || (u.lockedUntil && Date.parse(u.lockedUntil) > Date.now()))
    .map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      status: u.status,
      securityStage: Number(u.securityStage || 0),
      blockedAt: u.blockedAt,
      lockedUntil: u.lockedUntil,
      isOwner: isOwnerAccount(u),
    }));
}

export function unblockUserAccountByAdmin(
  targetUserId: string,
  admin: SessionPayload,
): { ok: boolean; status?: number; username?: string; error?: string } {
  const db = readDb();
  const idx = db.userAccounts.findIndex((u) => u.id === targetUserId);
  if (idx === -1) {
    return { ok: false, status: 404, error: 'Account not found.' };
  }
  const account = db.userAccounts[idx];
  db.userAccounts[idx] = {
    ...account,
    status: 'active',
    blockedAt: undefined,
    lockedUntil: undefined,
    failedLoginCount: 0,
    securityStage: 0,
  };
  appendAudit(db, admin.name, admin.role, 'auth.account.unblocked', 'user_account', account.id, `unblocked ${account.username}`, account.schoolId);
  writeDb(db);
  return { ok: true, username: account.username };
}

export function listSecurityAlertsForOwner() {
  const db = readDb();
  return (db.securityAlertsOutbox || []).slice(0, 50);
}

export function changeOwnCredentials(
  session: SessionPayload,
  input: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  },
): {
  ok: boolean;
  status?: number;
  token?: string;
  refreshToken?: string;
  username?: string;
  userName?: string;
  expiresAt?: string;
  error?: string;
} {
  const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : '';
  const rawNewUsername = typeof input.newUsername === 'string' ? input.newUsername.trim().toLowerCase() : '';
  const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';

  if (!currentPassword) {
    return { ok: false, status: 400, error: 'Current password is required.' };
  }
  if (!rawNewUsername && !newPassword) {
    return { ok: false, status: 400, error: 'Provide a new username or a new password to update.' };
  }

  const lockKey = `credchange:${session.sub}`;
  const lockRemainingMs = checkLoginLocked(lockKey);
  if (lockRemainingMs > 0) {
    const mins = Math.ceil(lockRemainingMs / 60_000);
    return {
      ok: false,
      status: 429,
      error: `Too many incorrect password attempts. Please wait ${mins} minute(s).`,
    };
  }

  const db = readDb();
  const idx = db.userAccounts.findIndex(
    (u) => u.id === session.sub || (session.username && u.username.toLowerCase() === session.username.toLowerCase()),
  );
  if (idx === -1) {
    return { ok: false, status: 404, error: 'No account record found for this session.' };
  }

  const account = db.userAccounts[idx];
  if (!verifySecret(currentPassword, account.salt, account.hash)) {
    const fail = recordFailedLogin(lockKey);
    if (fail.locked) {
      appendAudit(db, account.fullName, account.role, 'security.credential_change_locked', 'user_account', account.id, `${fail.attempts} failed attempts`, account.schoolId);
      writeDb(db);
    }
    return {
      ok: false,
      status: fail.locked ? 429 : 401,
      error: fail.locked
        ? 'Temporarily locked after repeated incorrect password attempts.'
        : 'Current password is incorrect.',
    };
  }
  failedLoginTracker.delete(lockKey);

  const nextUsername = rawNewUsername || account.username;
  if (rawNewUsername) {
    if (nextUsername.length < 3 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
      return {
        ok: false,
        status: 400,
        error: 'Username must be at least 3 characters (letters, numbers, dot, underscore, or dash).',
      };
    }
    const conflict = db.userAccounts.find(
      (u, i) => i !== idx && u.username.toLowerCase() === nextUsername,
    );
    if (conflict) {
      return { ok: false, status: 409, error: `Username "${nextUsername}" is already taken.` };
    }
  }

  let nextSalt = account.salt;
  let nextHash = account.hash;
  if (newPassword) {
    const pwErr = validateStrongPassword(newPassword, nextUsername);
    if (pwErr) {
      return { ok: false, status: 400, error: pwErr };
    }
    if (verifySecret(newPassword, account.salt, account.hash)) {
      return { ok: false, status: 400, error: 'New password must be different from your current password.' };
    }
    const hashed = hashSecret(newPassword);
    nextSalt = hashed.salt;
    nextHash = hashed.hash;
  }

  const nowIso = new Date().toISOString();
  db.userAccounts[idx] = {
    ...account,
    username: nextUsername,
    salt: nextSalt,
    hash: nextHash,
    lastPasswordResetAt: newPassword ? nowIso.slice(0, 10) : account.lastPasswordResetAt,
  };
  const profIdx = db.userProfiles.findIndex((p) => p.accountId === account.id);
  if (profIdx !== -1) {
    db.userProfiles[profIdx] = { ...db.userProfiles[profIdx], username: nextUsername, updatedAt: nowIso.slice(0, 10) };
  }
  appendAudit(
    db,
    account.fullName,
    account.role,
    'auth.credentials_changed',
    'user_account',
    account.id,
    `Updated ${rawNewUsername ? 'username' : ''}${rawNewUsername && newPassword ? ' and ' : ''}${newPassword ? 'password' : ''}`,
    account.schoolId,
  );
  writeDb(db);

  // Revoke prior refresh tokens and current access token, then issue a fresh valid session
  revokeRefreshTokensForUser(account.id);
  const oldSession = activeSessionsMap.get(session.jti);
  if (oldSession) oldSession.active = false;
  const freshDb = readDb();
  const nowSec = Math.floor(Date.now() / 1000);
  freshDb.revokedTokens = [
    ...(freshDb.revokedTokens || []).filter((r) => r.exp >= nowSec),
    { jti: session.jti, exp: session.exp || nowSec + 3600 },
  ];
  writeDb(freshDb);

  const token = issueSessionToken(account.role, account.schoolId, Boolean(session.mfaVerified), {
    sub: account.id,
    username: nextUsername,
    name: account.fullName,
    parentUserId: account.parentUserId,
    studentId: account.studentId,
    ownerVerified: account.role === 'national_admin' || account.role === 'director',
  });
  const refreshToken = issueRefreshToken({
    accountId: account.id,
    role: account.role,
    username: nextUsername,
    name: account.fullName,
    schoolId: account.schoolId,
  });
  const parsed = verifySignedPayload<SessionPayload>(token);
  return {
    ok: true,
    token,
    refreshToken,
    username: nextUsername,
    userName: account.fullName,
    expiresAt: parsed ? new Date(parsed.exp * 1000).toISOString() : undefined,
  };
}

export function beginMfaEnrollment(): { secretBase32: string; otpauthUri: string; currentCode: string } {
  const db = readDb();
  const secretBase32 = generateBase32Secret();
  db.mfaCredential = {
    enabled: Boolean(db.mfaCredential?.enabled),
    secretEncrypted: db.mfaCredential?.secretEncrypted,
    pendingSecretEncrypted: encryptSensitiveField(secretBase32),
    enrolledAt: db.mfaCredential?.enrolledAt,
  };
  writeDb(db);
  return {
    secretBase32,
    otpauthUri: buildOtpAuthUri(secretBase32),
    currentCode: generateTotpCode(secretBase32),
  };
}

export function confirmMfaEnrollment(code: string): { ok: boolean; error?: string } {
  const db = readDb();
  const pendingEnc = db.mfaCredential?.pendingSecretEncrypted;
  if (!pendingEnc) {
    return { ok: false, error: 'No pending MFA enrollment found. Start MFA setup first.' };
  }
  const secretBase32 = decryptSensitiveField(pendingEnc);
  if (!secretBase32 || !verifyTotpCode(secretBase32, code)) {
    return { ok: false, error: 'Invalid 6-digit authenticator code.' };
  }
  db.mfaCredential = {
    enabled: true,
    secretEncrypted: encryptSensitiveField(secretBase32),
    enrolledAt: new Date().toISOString(),
  };
  writeDb(db);
  return { ok: true };
}

export function verifyMfaChallenge(challengeToken: string, code: string): {
  ok: boolean;
  token?: string;
  role?: AuthenticatedRole;
  expiresAt?: string;
  error?: string;
} {
  const challenge = verifySignedPayload<MfaChallengePayload>(challengeToken);
  const now = Math.floor(Date.now() / 1000);
  if (!challenge || challenge.purpose !== 'mfa_login_challenge' || challenge.exp < now) {
    return { ok: false, error: 'MFA challenge expired. Please sign in again.' };
  }
  const db = readDb();
  if (!db.mfaCredential?.enabled || !db.mfaCredential.secretEncrypted) {
    return { ok: false, error: 'MFA is not active on this workspace.' };
  }
  const secretBase32 = decryptSensitiveField(db.mfaCredential.secretEncrypted);
  if (!secretBase32 || !verifyTotpCode(secretBase32, code)) {
    return { ok: false, error: 'Invalid 6-digit authenticator code.' };
  }
  const role = VALID_ROLES.includes(challenge.role) ? challenge.role : 'national_admin';
  const token = issueSessionToken(role, challenge.schoolId, true, {
    sub: challenge.sub,
    username: challenge.username,
    name: challenge.name,
    parentUserId: challenge.parentUserId,
    studentId: challenge.studentId,
    ownerVerified: true,
  });
  const parsed = verifySignedPayload<SessionPayload>(token);
  return {
    ok: true,
    token,
    role,
    expiresAt: parsed ? new Date(parsed.exp * 1000).toISOString() : undefined,
  };
}

export function disableMfaEnrollment(code: string): { ok: boolean; error?: string } {
  const db = readDb();
  if (!db.mfaCredential?.enabled || !db.mfaCredential.secretEncrypted) {
    return { ok: false, error: 'MFA is not enabled.' };
  }
  const secretBase32 = decryptSensitiveField(db.mfaCredential.secretEncrypted);
  if (!secretBase32 || !verifyTotpCode(secretBase32, code)) {
    return { ok: false, error: 'Valid 6-digit MFA code required to disable MFA.' };
  }
  db.mfaCredential = null;
  writeDb(db);
  return { ok: true };
}

export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const session = extractSessionFromRequest(req);
  if (!session) {
    sendLocalizedError(req, res, 401, 'ERR_AUTH_REQUIRED');
    return;
  }
  req.user = session;
  next();
}

export function allow(...roles: AuthenticatedRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || (req.user.role !== 'national_admin' && !roles.includes(req.user.role))) {
      sendLocalizedError(req, res, 403, 'ERR_FORBIDDEN');
      return;
    }
    next();
  };
}

export function requireVerifiedGlobalOwner(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'national_admin' || !req.user.ownerVerified) {
    res.status(403).json({
      error: 'Only the verified Global Super Administrator (platform owner) is authorized to perform this operation.',
    });
    return;
  }
  next();
}

export function verifySensitiveActionPassword(
  session: SessionPayload,
  passwordOrPasscode: string,
): { ok: boolean; error?: string } {
  const candidate = typeof passwordOrPasscode === 'string' ? passwordOrPasscode.trim() : '';
  if (!candidate) {
    return { ok: false, error: 'Administrator password or passcode verification is required.' };
  }
  const lockKey = `sensitive:${session.sub}`;
  const lockRemainingMs = checkLoginLocked(lockKey);
  if (lockRemainingMs > 0) {
    const mins = Math.ceil(lockRemainingMs / 60_000);
    return { ok: false, error: `Too many failed verification attempts. Please wait ${mins} minute(s).` };
  }
  const db = readDb();

  // Check named user account hash if session maps to a persisted user account
  if (session.username) {
    const account = db.userAccounts.find(
      (u) => u.username.toLowerCase() === session.username!.toLowerCase(),
    );
    if (account && account.salt && account.hash) {
      if (verifySecret(candidate, account.salt, account.hash)) {
        failedLoginTracker.delete(lockKey);
        return { ok: true };
      }
    }
  }

  // Also check Global Super Admin passcode (env override first, then claimed hash)
  if (session.role === 'national_admin' && session.ownerVerified) {
    const envPasscode = getEnvPasscode();
    if (envPasscode && constantTimeCompareString(candidate, envPasscode)) {
      failedLoginTracker.delete(lockKey);
      return { ok: true };
    }
    if (!envPasscode && db.adminCredential) {
      if (verifySecret(candidate, db.adminCredential.salt, db.adminCredential.hash)) {
        failedLoginTracker.delete(lockKey);
        return { ok: true };
      }
    }
  }

  recordFailedLogin(lockKey);
  return { ok: false, error: 'Invalid administrator password or passcode.' };
}

export function verifySensitiveActionMfa(
  mfaCode: string,
): { ok: boolean; status?: number; error?: string } {
  const db = readDb();
  if (!db.mfaCredential?.enabled || !db.mfaCredential.secretEncrypted) {
    return {
      ok: false,
      status: 428,
      error:
        'Multi-Factor Authentication (MFA/TOTP) must be enrolled and active before permanently deleting any student record.',
    };
  }
  const secretBase32 = decryptSensitiveField(db.mfaCredential.secretEncrypted);
  if (!secretBase32 || !verifyTotpCode(secretBase32, String(mfaCode || ''))) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid 6-digit MFA authenticator code.',
    };
  }
  return { ok: true };
}


