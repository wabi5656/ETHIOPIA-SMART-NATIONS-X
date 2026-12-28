import express, { type NextFunction, type Response } from 'express';
import {
  allow,
  authenticate,
  extractSessionFromRequest,
  type AuthRequest,
  type SessionPayload,
} from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb } from '../db.ts';
import { broadcastGlobalEvent } from '../ws/signaling.ts';
import { getModuleCategory, MODULE_ROUTE_MAP } from '../../../src/utils/routeMap.ts';
import type { ModuleKey } from '../../../src/types/uems.ts';
import type {
  EffectiveMenuAccessResponse,
  MenuAccessMode,
  MenuPermissionRule,
  MenuPermissionSnapshot,
  MenuPermissionState,
} from '../../../src/types/menuControl.ts';

export const menuControlRouter = express.Router();

export const PLATFORM_SYNC_TARGETS = [
  'Android APK',
  'iOS',
  'PWA',
  'Windows',
  'Linux',
  'macOS',
];

// Permanently locked Super Admin menus — ordinary users can never access or disable them.
const PROTECTED_ADMIN_ONLY_MENUS = new Set<ModuleKey>(['menu-control']);

// Default Category B (Admin Only) menus on first initialization.
// Super Admin can check/uncheck any of these (except protectedAdminOnly menus) anytime.
const DEFAULT_ADMIN_ONLY_MENUS = new Set<ModuleKey>([
  'menu-control',
  'admin-accounts',
  'admin-reports',
  'admin-settings',
  'master-governance',
  'security',
  'data-management',
  'backup-recovery',
  'online-data-storage',
  'command-center',
  'system-testing',
  'devops-center',
  'server-status',
  'zip-center',
  'all-app-zip',
  'github-center',
  'app-analyzer',
  'offline-dev-studio',
  'developer-master-spec',
  'developer-portal',
  'enterprise-control',
  'radar-security',
  'public-safety-vault',
  'safety-radar-v135',
  'school-intelligence-v2',
]);

const MENU_DESCRIPTIONS: Partial<Record<ModuleKey, string>> = {
  dashboard: 'Main smart app drawer launcher and home overview.',
  'menu-control': 'Super Admin master console for controlling menu access, permissions, snapshots, and audit logs.',
  'admin-accounts': 'Create, edit, lock, and assign roles to user and administrator accounts.',
  'admin-reports': 'Executive reports, exports, and system-wide operational analytics.',
  'admin-settings': 'Global workspace settings, policies, and system configuration.',
  'master-governance': 'Multi-level admin hierarchy, approvals, and lifecycle governance.',
  security: 'MFA/TOTP, session auditing, and security configuration.',
  'data-management': 'Import, export, and inspect structured workspace records.',
  'backup-recovery': 'Encrypted snapshots, rolling backups, and disaster recovery.',
  'online-data-storage': 'Cloud record vault and shared administrator storage.',
  'command-center': 'Live national command overview and operational status.',
  'system-testing': 'Isolated sandbox diagnostics and release checks.',
  'devops-center': 'Build checks, deployment readiness, and environment tools.',
  'server-status': 'Server uptime, memory, and API health monitor.',
  'zip-center': 'Upload, inspect, and manage packaged app archives.',
  'all-app-zip': 'Full source package archive center.',
  'github-center': 'Repository sync and Android CI/CD workflow reference.',
  'app-update': 'Version notes and cross-platform update hub.',
  'install-hub': 'One-click PWA installer and platform installation instructions.',
  'smart-education-x': 'Multilingual digital learning library, lessons, and assessments.',
  'qr-attendance-x': 'Rotating QR code classroom attendance and verification.',
  'smart-mark-list': 'Unified class roster mark entry table with instant search, bulk save, validation, Excel export, and printable report cards.',
  'school-intelligence-v2': 'Automated school attendance, planning, and academic supervision.',
  'safety-radar-v135': 'Authorized school and community safety alert radar.',
  'esnx-v3-brain': 'Guided problem-to-solution assistance across national services.',
  'global-mobility-x': 'Multi-mode transport planning, route comparison, and fleet status.',
  'ethio-smart-transit': 'Distance-based fare calculator and overcharge reporting.',
  'cost-of-living-tenant': 'Essential market price comparison and tenant protection tools.',
  'ethio-job-radar': 'Verified employment listings and career opportunities.',
  'smart-call-x': 'Audio/video calling, group messaging, and conferencing.',
  'smart-health-hub': 'Health resources, service directories, and clinic guidance.',
  'national-services': 'Citizen government services directory and requests.',
  'support-center': 'Helpdesk tickets, guides, and issue tracking.',
  'about-legal': 'Platform overview, privacy notice, and terms of use.',
  notifications: 'Real-time alerts, announcements, and inbox updates.',
  settings: 'Language, offline mode, low-data mode, and sync preferences.',
};

// Map sensitive API route prefixes to the ModuleKey that controls them.
// Public/auth/health/workspace/menu-control endpoints are intentionally excluded so users can always sign in and load their allowed UI.
const API_PREFIX_TO_MODULE: Array<{ prefix: string; menuKey: ModuleKey }> = [
  { prefix: '/esnx/accounts', menuKey: 'admin-accounts' },
  { prefix: '/backups', menuKey: 'backup-recovery' },
  { prefix: '/backup', menuKey: 'backup-recovery' },
  { prefix: '/source-zip', menuKey: 'zip-center' },
  { prefix: '/devops', menuKey: 'devops-center' },
  { prefix: '/app-analyzer', menuKey: 'app-analyzer' },
  { prefix: '/dev-studio', menuKey: 'offline-dev-studio' },
  { prefix: '/system-testing', menuKey: 'system-testing' },
  { prefix: '/safety-radar', menuKey: 'safety-radar-v135' },
  { prefix: '/school-v2', menuKey: 'school-intelligence-v2' },
  { prefix: '/qr-attendance', menuKey: 'qr-attendance-x' },
  { prefix: '/smart-education-v12', menuKey: 'smart-education-x' },
  { prefix: '/smart-radar-v13', menuKey: 'smart-radar-x' },
  { prefix: '/esnx-v3', menuKey: 'esnx-v3-brain' },
  { prefix: '/mobility-v10', menuKey: 'global-mobility-x' },
  { prefix: '/transit', menuKey: 'ethio-smart-transit' },
  { prefix: '/cost-of-living', menuKey: 'cost-of-living-tenant' },
  { prefix: '/tenant-protection', menuKey: 'cost-of-living-tenant' },
  { prefix: '/job-radar', menuKey: 'ethio-job-radar' },
  { prefix: '/life-engine', menuKey: 'life-transformation-engine' },
  { prefix: '/device-protect', menuKey: 'device-protect-x' },
  { prefix: '/public-safety', menuKey: 'public-safety-vault' },
  { prefix: '/fayida-koo', menuKey: 'fayida-koo' },
  { prefix: '/enterprise', menuKey: 'enterprise-control' },
  { prefix: '/xbusiness', menuKey: 'xbusiness' },
  { prefix: '/ethiopia-2050', menuKey: 'ethiopia-2050' },
  { prefix: '/student-behaviour', menuKey: 'student-behaviour' },
  { prefix: '/uems-infinity', menuKey: 'uems-infinity' },
  { prefix: '/super-ecosystem', menuKey: 'super-ecosystem' },
  { prefix: '/global-network', menuKey: 'global-network' },
  { prefix: '/governance/modules', menuKey: 'master-governance' },
  { prefix: '/master/', menuKey: 'master-governance' },
];

// Public read endpoints inside gated modules that must stay reachable for app overview / smoke checks.
const EXEMPT_PUBLIC_PATHS = new Set<string>([
  '/esnx-v3/public-overview',
  '/safety-radar/public-status',
  '/school-v2/national-overview',
  '/menu-permissions/effective',
  '/governance/my-access',
]);

function sanitizeText(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function humanizeMenuKey(key: ModuleKey): string {
  return key
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function buildDefaultMenuPermissionState(): MenuPermissionState {
  const now = new Date().toISOString();
  const allKeys = Object.keys(MODULE_ROUTE_MAP) as ModuleKey[];
  const rules: MenuPermissionRule[] = allKeys.map((menuKey) => {
    const protectedAdminOnly = PROTECTED_ADMIN_ONLY_MENUS.has(menuKey);
    const isAdminOnly = protectedAdminOnly || DEFAULT_ADMIN_ONLY_MENUS.has(menuKey);
    return {
      menuKey,
      name: humanizeMenuKey(menuKey),
      description:
        MENU_DESCRIPTIONS[menuKey] ||
        `ESN-X module mapped to ${MODULE_ROUTE_MAP[menuKey]}.`,
      category: getModuleCategory(menuKey),
      routePath: MODULE_ROUTE_MAP[menuKey],
      enabled: true,
      userAccessChecked: !isAdminOnly,
      accessMode: isAdminOnly ? 'admin_only' : 'all_users',
      allowedUsernames: [],
      allowedAccountIds: [],
      protectedAdminOnly,
      updatedBy: 'System Initialization',
      updatedAt: now,
    };
  });
  return {
    version: 1,
    updatedBy: 'System Initialization',
    updatedAt: now,
    rules,
    snapshots: [],
  };
}

/**
 * Ensures stored menu permissions always contain every registered ModuleKey
 * (when new modules are added to MODULE_ROUTE_MAP, they appear automatically
 * without wiping existing Super Admin decisions).
 */
export function ensureMenuPermissionState(db: ReturnType<typeof readDb>): MenuPermissionState {
  const now = new Date().toISOString();
  const existing = db.menuPermissionState;
  if (!existing || !Array.isArray(existing.rules) || existing.rules.length === 0) {
    const created = buildDefaultMenuPermissionState();
    db.menuPermissionState = created;
    return created;
  }

  const byKey = new Map<ModuleKey, MenuPermissionRule>();
  for (const r of existing.rules) {
    if (MODULE_ROUTE_MAP[r.menuKey]) {
      const protectedAdminOnly = PROTECTED_ADMIN_ONLY_MENUS.has(r.menuKey);
      const userAccessChecked = protectedAdminOnly ? false : Boolean(r.userAccessChecked);
      const accessMode: MenuAccessMode = protectedAdminOnly
        ? 'admin_only'
        : !userAccessChecked
          ? 'admin_only'
          : r.accessMode === 'selected_users'
            ? 'selected_users'
            : 'all_users';
      byKey.set(r.menuKey, {
        ...r,
        routePath: MODULE_ROUTE_MAP[r.menuKey],
        enabled: protectedAdminOnly ? true : Boolean(r.enabled),
        userAccessChecked,
        accessMode,
        allowedUsernames: Array.isArray(r.allowedUsernames) ? r.allowedUsernames : [],
        allowedAccountIds: Array.isArray(r.allowedAccountIds) ? r.allowedAccountIds : [],
        protectedAdminOnly,
      });
    }
  }

  const allKeys = Object.keys(MODULE_ROUTE_MAP) as ModuleKey[];
  for (const menuKey of allKeys) {
    if (!byKey.has(menuKey)) {
      const protectedAdminOnly = PROTECTED_ADMIN_ONLY_MENUS.has(menuKey);
      const isAdminOnly = protectedAdminOnly || DEFAULT_ADMIN_ONLY_MENUS.has(menuKey);
      byKey.set(menuKey, {
        menuKey,
        name: humanizeMenuKey(menuKey),
        description:
          MENU_DESCRIPTIONS[menuKey] ||
          `ESN-X module mapped to ${MODULE_ROUTE_MAP[menuKey]}.`,
        category: getModuleCategory(menuKey),
        routePath: MODULE_ROUTE_MAP[menuKey],
        enabled: true,
        userAccessChecked: !isAdminOnly,
        accessMode: isAdminOnly ? 'admin_only' : 'all_users',
        allowedUsernames: [],
        allowedAccountIds: [],
        protectedAdminOnly,
        updatedBy: existing.updatedBy || 'System Sync',
        updatedAt: now,
      });
    }
  }

  const reconciled: MenuPermissionState = {
    version: Math.max(1, Number(existing.version || 1)),
    updatedBy: existing.updatedBy || 'Super Admin',
    updatedAt: existing.updatedAt || now,
    rules: allKeys.map((k) => byKey.get(k)!),
    snapshots: Array.isArray(existing.snapshots) ? existing.snapshots.slice(0, 20) : [],
  };
  db.menuPermissionState = reconciled;
  return reconciled;
}

export function evaluateMenuAccess(
  state: MenuPermissionState,
  menuKey: ModuleKey,
  user?: Pick<SessionPayload, 'sub' | 'username' | 'role'> | null,
): { allowed: boolean; reason: string } {
  // Super Admin always retains full access to every menu and admin console
  if (user?.role === 'national_admin') {
    return { allowed: true, reason: 'super_admin' };
  }

  const rule = state.rules.find((r) => r.menuKey === menuKey);
  if (!rule) {
    if (PROTECTED_ADMIN_ONLY_MENUS.has(menuKey)) {
      return { allowed: false, reason: 'protected_admin_only' };
    }
    return { allowed: true, reason: 'default_allow' };
  }

  if (rule.protectedAdminOnly) {
    return { allowed: false, reason: 'protected_admin_only' };
  }
  if (!rule.enabled) {
    return { allowed: false, reason: 'disabled_by_admin' };
  }
  if (!rule.userAccessChecked || rule.accessMode === 'admin_only') {
    return { allowed: false, reason: 'admin_only' };
  }
  if (rule.accessMode === 'all_users') {
    return { allowed: true, reason: 'authorized_all_users' };
  }

  // Category A — Selected users only
  if (!user) {
    return { allowed: false, reason: 'selected_users_login_required' };
  }
  const uname = (user.username || '').trim().toLowerCase();
  const uid = (user.sub || '').trim();
  const matchUser =
    rule.allowedAccountIds.includes(uid) ||
    (uname.length > 0 && rule.allowedUsernames.some((u) => u.trim().toLowerCase() === uname));

  return matchUser
    ? { allowed: true, reason: 'authorized_selected_user' }
    : { allowed: false, reason: 'not_in_selected_users' };
}

export function computeEffectiveMenuAccess(
  state: MenuPermissionState,
  user?: Pick<SessionPayload, 'sub' | 'username' | 'role'> | null,
): EffectiveMenuAccessResponse {
  const allowedMenus: ModuleKey[] = [];
  const deniedMenus: ModuleKey[] = [];
  const disabledMenus: ModuleKey[] = [];
  const menuReasons: Partial<Record<ModuleKey, string>> = {};
  const isSuperAdmin = user?.role === 'national_admin';

  for (const rule of state.rules) {
    if (!rule.enabled) {
      disabledMenus.push(rule.menuKey);
    }
    const verdict = evaluateMenuAccess(state, rule.menuKey, user);
    menuReasons[rule.menuKey] = verdict.reason;
    if (verdict.allowed) {
      allowedMenus.push(rule.menuKey);
    } else {
      deniedMenus.push(rule.menuKey);
    }
  }

  return {
    version: state.version,
    updatedAt: state.updatedAt,
    isSuperAdmin,
    role: user?.role || 'viewer',
    allowedMenus,
    deniedMenus,
    disabledMenus,
    menuReasons,
    platformSyncTargets: PLATFORM_SYNC_TARGETS,
    syncSource: 'server_db_websocket',
  };
}

function createSnapshotFromState(state: MenuPermissionState, savedBy: string, summary: string): MenuPermissionSnapshot {
  return {
    id: makeId('msnap'),
    version: state.version,
    savedBy,
    savedAt: new Date().toISOString(),
    summary: summary.slice(0, 220),
    rules: state.rules.map((r) => ({
      ...r,
      allowedUsernames: [...r.allowedUsernames],
      allowedAccountIds: [...r.allowedAccountIds],
    })),
  };
}

function normalizeIncomingRule(
  raw: Record<string, unknown>,
  existing: MenuPermissionRule,
  actorName: string,
  now: string,
): MenuPermissionRule {
  if (existing.protectedAdminOnly) {
    return {
      ...existing,
      enabled: true,
      userAccessChecked: false,
      accessMode: 'admin_only',
      allowedUsernames: [],
      allowedAccountIds: [],
      updatedBy: actorName,
      updatedAt: now,
    };
  }

  const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : existing.enabled;
  const userAccessChecked =
    typeof raw.userAccessChecked === 'boolean' ? raw.userAccessChecked : existing.userAccessChecked;
  const requestedMode = sanitizeText(raw.accessMode, 32);
  const accessMode: MenuAccessMode = !userAccessChecked
    ? 'admin_only'
    : requestedMode === 'selected_users'
      ? 'selected_users'
      : 'all_users';
  const allowedUsernames = Array.isArray(raw.allowedUsernames)
    ? Array.from(
        new Set(
          raw.allowedUsernames
            .map((v) => sanitizeText(v, 80).toLowerCase())
            .filter(Boolean)
            .slice(0, 200),
        ),
      )
    : existing.allowedUsernames;
  const allowedAccountIds = Array.isArray(raw.allowedAccountIds)
    ? Array.from(
        new Set(
          raw.allowedAccountIds
            .map((v) => sanitizeText(v, 80))
            .filter(Boolean)
            .slice(0, 200),
        ),
      )
    : existing.allowedAccountIds;

  return {
    ...existing,
    name: sanitizeText(raw.name, 120) || existing.name,
    description: sanitizeText(raw.description, 300) || existing.description,
    enabled,
    userAccessChecked,
    accessMode,
    allowedUsernames: accessMode === 'selected_users' ? allowedUsernames : [],
    allowedAccountIds: accessMode === 'selected_users' ? allowedAccountIds : [],
    updatedBy: actorName,
    updatedAt: now,
  };
}

/**
 * Backend enforcement middleware:
 * Blocks non-Super-Admin requests to APIs belonging to menus that are
 * disabled, Admin-only (unchecked), or restricted to other selected users.
 */
export function enforceMenuPermissionMiddleware(req: AuthRequest, res: Response, next: NextFunction): void {
  const reqPath = (req.path || '').toLowerCase();

  // Always exempt auth, health, workspace bootstrap, and public overview routes
  if (
    reqPath === '/health' ||
    reqPath === '/workspace' ||
    reqPath.startsWith('/auth/') ||
    reqPath.startsWith('/v1/auth/') ||
    reqPath.startsWith('/system/') ||
    reqPath.startsWith('/menu-permissions/') ||
    EXEMPT_PUBLIC_PATHS.has(reqPath)
  ) {
    next();
    return;
  }

  const matched = API_PREFIX_TO_MODULE.find((entry) => reqPath.startsWith(entry.prefix));
  if (!matched) {
    next();
    return;
  }

  const session = req.user || extractSessionFromRequest(req);
  if (session?.role === 'national_admin') {
    next();
    return;
  }

  const db = readDb();
  const state = ensureMenuPermissionState(db);
  const verdict = evaluateMenuAccess(state, matched.menuKey, session);
  if (!verdict.allowed) {
    appendAudit(
      db,
      session?.name || 'Anonymous Visitor',
      session?.role || 'viewer',
      'menu_control.access_denied',
      'menu_permission',
      matched.menuKey,
      `${req.method} ${req.originalUrl} denied (${verdict.reason})`,
    );
    writeDb(db);
    res.status(403).json({
      error: 'This menu or service is restricted by the Super Administrator.',
      code: 'ERR_MENU_ACCESS_DENIED',
      menuKey: matched.menuKey,
      reason: verdict.reason,
    });
    return;
  }

  next();
}

function broadcastMenuUpdate(state: MenuPermissionState, actorName: string) {
  try {
    broadcastGlobalEvent({
      type: 'menu_permissions:updated',
      version: state.version,
      updatedAt: state.updatedAt,
      updatedBy: actorName,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Non-fatal if WebSocket server isn't attached (e.g. unit tests)
  }
}

// =====================================================================
// 1. PUBLIC / USER EFFECTIVE MENU PERMISSIONS (Cross-Platform Sync)
// =====================================================================
menuControlRouter.get('/menu-permissions/effective', (req: AuthRequest, res) => {
  const session = extractSessionFromRequest(req);
  const db = readDb();
  const state = ensureMenuPermissionState(db);
  const effective = computeEffectiveMenuAccess(state, session);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('ETag', `"menu-v${state.version}-${effective.role}"`);
  res.json(effective);
});

// =====================================================================
// 2. SUPER ADMIN MENU CONTROL DASHBOARD APIs (Strictly national_admin)
// =====================================================================
menuControlRouter.get(
  '/menu-permissions/admin',
  authenticate,
  allow('national_admin'),
  (_req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureMenuPermissionState(db);
    const selectableUsers = (db.userAccounts || []).map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      role: u.role,
      status: u.status,
    }));
    const auditLogs = (db.auditLogs || [])
      .filter((l) => String(l.action || '').startsWith('menu_control.'))
      .slice(0, 80);
    res.json({
      state,
      selectableUsers,
      auditLogs,
      platformSyncTargets: PLATFORM_SYNC_TARGETS,
    });
  },
);

menuControlRouter.put(
  '/menu-permissions/admin',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const incomingRules = req.body?.rules;
    if (!Array.isArray(incomingRules) || incomingRules.length === 0) {
      res.status(400).json({ error: 'A non-empty rules array is required.' });
      return;
    }

    const db = readDb();
    const state = ensureMenuPermissionState(db);
    const now = new Date().toISOString();
    const actorName = req.user!.name || req.user!.username || 'Super Admin';
    const note = sanitizeText(req.body?.note, 180) || 'Batch menu permission update';

    const existingMap = new Map(state.rules.map((r) => [r.menuKey, r]));
    const changedKeys: string[] = [];

    for (const item of incomingRules) {
      if (!item || typeof item !== 'object') continue;
      const raw = item as Record<string, unknown>;
      const key = sanitizeText(raw.menuKey, 64) as ModuleKey;
      const existing = existingMap.get(key);
      if (!existing) continue;
      const next = normalizeIncomingRule(raw, existing, actorName, now);
      const changed =
        next.enabled !== existing.enabled ||
        next.userAccessChecked !== existing.userAccessChecked ||
        next.accessMode !== existing.accessMode ||
        next.name !== existing.name ||
        next.description !== existing.description ||
        next.allowedUsernames.join(',') !== existing.allowedUsernames.join(',') ||
        next.allowedAccountIds.join(',') !== existing.allowedAccountIds.join(',');
      if (changed) {
        existingMap.set(key, next);
        changedKeys.push(key);
      }
    }

    if (changedKeys.length > 0) {
      const snapshot = createSnapshotFromState(
        state,
        actorName,
        `Before v${state.version + 1}: ${changedKeys.slice(0, 6).join(', ')}${changedKeys.length > 6 ? ` (+${changedKeys.length - 6} more)` : ''}`,
      );
      state.snapshots = [snapshot, ...state.snapshots].slice(0, 20);
      state.version += 1;
      state.updatedBy = actorName;
      state.updatedAt = now;
      state.rules = state.rules.map((r) => existingMap.get(r.menuKey) || r);
      db.menuPermissionState = state;

      appendAudit(
        db,
        actorName,
        req.user!.role,
        'menu_control.saved',
        'menu_permission',
        `v${state.version}`,
        `${note} — changed ${changedKeys.length} menu(s): ${changedKeys.slice(0, 12).join(', ')}`,
      );
      writeDb(db);
      broadcastMenuUpdate(state, actorName);
    }

    res.json({
      saved: true,
      changedCount: changedKeys.length,
      changedKeys,
      state,
    });
  },
);

menuControlRouter.patch(
  '/menu-permissions/admin/:menuKey',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const menuKey = sanitizeText(req.params.menuKey, 64) as ModuleKey;
    const db = readDb();
    const state = ensureMenuPermissionState(db);
    const idx = state.rules.findIndex((r) => r.menuKey === menuKey);
    if (idx === -1) {
      res.status(404).json({ error: 'Unknown menu key.' });
      return;
    }

    const existing = state.rules[idx];
    if (existing.protectedAdminOnly) {
      res.status(400).json({
        error: 'This menu is permanently locked as Admin Only to protect Super Admin control.',
      });
      return;
    }

    const now = new Date().toISOString();
    const actorName = req.user!.name || req.user!.username || 'Super Admin';
    const next = normalizeIncomingRule(req.body || {}, existing, actorName, now);

    const snapshot = createSnapshotFromState(state, actorName, `Before updating ${menuKey} (v${state.version})`);
    state.snapshots = [snapshot, ...state.snapshots].slice(0, 20);
    state.rules[idx] = next;
    state.version += 1;
    state.updatedBy = actorName;
    state.updatedAt = now;
    db.menuPermissionState = state;

    appendAudit(
      db,
      actorName,
      req.user!.role,
      'menu_control.rule_updated',
      'menu_permission',
      menuKey,
      `enabled=${next.enabled}, userAccess=${next.userAccessChecked}, mode=${next.accessMode}, selectedUsers=${next.allowedUsernames.length}`,
    );
    writeDb(db);
    broadcastMenuUpdate(state, actorName);

    res.json({ rule: next, state });
  },
);

menuControlRouter.post(
  '/menu-permissions/admin/restore/:snapshotId',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureMenuPermissionState(db);
    const targetId = sanitizeText(req.params.snapshotId, 80);
    const snapshot =
      targetId === 'previous'
        ? state.snapshots[0]
        : state.snapshots.find((s) => s.id === targetId);
    if (!snapshot) {
      res.status(404).json({ error: 'No matching previous permission snapshot found to restore.' });
      return;
    }

    const now = new Date().toISOString();
    const actorName = req.user!.name || req.user!.username || 'Super Admin';
    const backupCurrent = createSnapshotFromState(
      state,
      actorName,
      `Backup before restoring snapshot v${snapshot.version}`,
    );

    state.rules = snapshot.rules.map((r) => ({
      ...r,
      protectedAdminOnly: PROTECTED_ADMIN_ONLY_MENUS.has(r.menuKey),
      enabled: PROTECTED_ADMIN_ONLY_MENUS.has(r.menuKey) ? true : r.enabled,
      userAccessChecked: PROTECTED_ADMIN_ONLY_MENUS.has(r.menuKey) ? false : r.userAccessChecked,
      accessMode: PROTECTED_ADMIN_ONLY_MENUS.has(r.menuKey) ? 'admin_only' : r.accessMode,
      allowedUsernames: [...r.allowedUsernames],
      allowedAccountIds: [...r.allowedAccountIds],
      updatedBy: actorName,
      updatedAt: now,
    }));
    state.snapshots = [backupCurrent, ...state.snapshots].slice(0, 20);
    state.version += 1;
    state.updatedBy = actorName;
    state.updatedAt = now;
    db.menuPermissionState = state;

    appendAudit(
      db,
      actorName,
      req.user!.role,
      'menu_control.restored',
      'menu_permission',
      snapshot.id,
      `Restored permission snapshot from v${snapshot.version} (${snapshot.savedAt}) into v${state.version}`,
    );
    writeDb(db);
    broadcastMenuUpdate(state, actorName);

    res.json({ restoredFromVersion: snapshot.version, state });
  },
);
