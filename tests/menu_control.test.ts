import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-menu-control-test-'));

let server: ReturnType<express.Express['listen']>;
let baseUrl = '';
let superAdminToken = '';
let ordinaryUserToken = '';
let listedUserToken = '';
let listedUserId = '';
let lastSuperAdminId = '';

let issueSessionToken: typeof import('../server/src/auth.ts').issueSessionToken;
let issueRefreshToken: typeof import('../server/src/auth.ts').issueRefreshToken;
let rotateRefreshToken: typeof import('../server/src/auth.ts').rotateRefreshToken;
let readDb: typeof import('../server/src/db.ts').readDb;
let writeDb: typeof import('../server/src/db.ts').writeDb;
let resetDbCacheForTests: typeof import('../server/src/db.ts').resetDbCacheForTests;

async function apiJson(
  urlPath: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

before(async () => {
  process.chdir(tempDir);
  const dbMod = await import('../server/src/db.ts');
  const authMod = await import('../server/src/auth.ts');
  const menuMod = await import('../server/src/routes/menuControl.ts');
  const esnxMod = await import('../server/src/routes/esnx.ts');

  readDb = dbMod.readDb;
  writeDb = dbMod.writeDb;
  resetDbCacheForTests = dbMod.resetDbCacheForTests;
  issueSessionToken = authMod.issueSessionToken;
  issueRefreshToken = authMod.issueRefreshToken;
  rotateRefreshToken = authMod.rotateRefreshToken;

  resetDbCacheForTests();
  const db = readDb();

  // Seed one active Super Admin and two ordinary users in the isolated test DB.
  const now = new Date().toISOString();
  lastSuperAdminId = 'acc-super-only';
  listedUserId = 'acc-listed-user';
  db.userAccounts = [
    {
      id: lastSuperAdminId,
      username: 'superowner',
      fullName: 'Abebe Bikila National Super Admin',
      role: 'national_admin',
      status: 'active',
      passwordHash: 'test-hash-not-used',
      createdAt: now,
      updatedAt: now,
    } as never,
    {
      id: listedUserId,
      username: 'selam_user',
      fullName: 'Selamawit Tesfaye',
      role: 'student',
      status: 'active',
      passwordHash: 'test-hash-not-used',
      createdAt: now,
      updatedAt: now,
    } as never,
    {
      id: 'acc-other-user',
      username: 'chala_user',
      fullName: 'Chala Gemechu',
      role: 'student',
      status: 'active',
      passwordHash: 'test-hash-not-used',
      createdAt: now,
      updatedAt: now,
    } as never,
  ];
  writeDb(db);

  superAdminToken = issueSessionToken('national_admin', undefined, true, {
    sub: lastSuperAdminId,
    username: 'superowner',
    name: 'Abebe Bikila National Super Admin',
    ownerVerified: true,
  });
  listedUserToken = issueSessionToken('student', 'sch-001', false, {
    sub: listedUserId,
    username: 'selam_user',
    name: 'Selamawit Tesfaye',
  });
  ordinaryUserToken = issueSessionToken('student', 'sch-001', false, {
    sub: 'acc-other-user',
    username: 'chala_user',
    name: 'Chala Gemechu',
  });

  const app = express();
  app.use(express.json());
  app.use('/api', menuMod.menuControlRouter);
  app.use('/api', menuMod.enforceMenuPermissionMiddleware);
  // Sample guarded module endpoints mirroring server/src/index.ts prefix enforcement
  app.get('/api/transit/ping', (_req, res) => res.json({ ok: true, module: 'ethio-smart-transit' }));
  app.get('/api/safety-radar/ping', (_req, res) => res.json({ ok: true, module: 'safety-radar-v135' }));
  app.get('/api/safety-radar/public-status', (_req, res) => res.json({ ok: true, public: true }));
  app.use('/api', esnxMod.esnxRouter);

  server = app.listen(0);
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(() => {
  if (server) server.close();
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Master Admin Menu Control System & Session Stability', () => {
  it('1. Admin checks a menu -> ordinary users can see and access it', async () => {
    const patchRes = await apiJson('/api/menu-permissions/admin/safety-radar-v135', {
      method: 'PATCH',
      token: superAdminToken,
      body: { enabled: true, userAccessChecked: true, accessMode: 'all_users' },
    });
    assert.equal(patchRes.status, 200);

    const eff = await apiJson('/api/menu-permissions/effective', { token: ordinaryUserToken });
    assert.equal(eff.status, 200);
    assert.ok((eff.data.allowedMenus as string[]).includes('safety-radar-v135'));

    const api = await apiJson('/api/safety-radar/ping', { token: ordinaryUserToken });
    assert.equal(api.status, 200);
    assert.equal(api.data.ok, true);
  });

  it('2. Admin unchecks a menu -> ordinary users are hidden & blocked with 403', async () => {
    const patchRes = await apiJson('/api/menu-permissions/admin/ethio-smart-transit', {
      method: 'PATCH',
      token: superAdminToken,
      body: { enabled: true, userAccessChecked: false, accessMode: 'admin_only' },
    });
    assert.equal(patchRes.status, 200);

    const eff = await apiJson('/api/menu-permissions/effective', { token: ordinaryUserToken });
    assert.equal(eff.status, 200);
    assert.ok(!(eff.data.allowedMenus as string[]).includes('ethio-smart-transit'));
    assert.ok((eff.data.deniedMenus as string[]).includes('ethio-smart-transit'));

    const api = await apiJson('/api/transit/ping', { token: ordinaryUserToken });
    assert.equal(api.status, 403);
    assert.equal(api.data.code, 'ERR_MENU_ACCESS_DENIED');

    // Public status endpoint remains reachable
    const pub = await apiJson('/api/safety-radar/public-status');
    assert.equal(pub.status, 200);
  });

  it('3. Admin-only menus remain visible and accessible to Super Admin', async () => {
    const eff = await apiJson('/api/menu-permissions/effective', { token: superAdminToken });
    assert.equal(eff.status, 200);
    assert.equal(eff.data.isSuperAdmin, true);
    assert.ok((eff.data.allowedMenus as string[]).includes('ethio-smart-transit'));
    assert.ok((eff.data.allowedMenus as string[]).includes('menu-control'));

    const api = await apiJson('/api/transit/ping', { token: superAdminToken });
    assert.equal(api.status, 200);
    assert.equal(api.data.ok, true);
  });

  it('4. Selected-user grant allows listed user and blocks revoked/unlisted user with 403', async () => {
    const patchRes = await apiJson('/api/menu-permissions/admin/ethio-smart-transit', {
      method: 'PATCH',
      token: superAdminToken,
      body: {
        enabled: true,
        userAccessChecked: true,
        accessMode: 'selected_users',
        allowedAccountIds: [listedUserId],
        allowedUsernames: ['selam_user'],
      },
    });
    assert.equal(patchRes.status, 200);

    const allowedApi = await apiJson('/api/transit/ping', { token: listedUserToken });
    assert.equal(allowedApi.status, 200);

    const deniedApi = await apiJson('/api/transit/ping', { token: ordinaryUserToken });
    assert.equal(deniedApi.status, 403);
    assert.equal(deniedApi.data.code, 'ERR_MENU_ACCESS_DENIED');
  });

  it('5. Changes persist across DB reload (login/logout) and snapshot restore rolls back cleanly', async () => {
    const adminBefore = await apiJson('/api/menu-permissions/admin', { token: superAdminToken });
    assert.equal(adminBefore.status, 200);
    const stateBefore = adminBefore.data.state as {
      version: number;
      snapshots: Array<{ id: string; version: number }>;
    };
    assert.ok(stateBefore.snapshots.length > 0);

    // Simulate server restart / fresh session reading persisted disk store
    resetDbCacheForTests();
    const afterReload = await apiJson('/api/menu-permissions/effective', { token: listedUserToken });
    assert.equal(afterReload.status, 200);
    assert.ok((afterReload.data.allowedMenus as string[]).includes('ethio-smart-transit'));

    // Restore previous snapshot (when ethio-smart-transit was admin_only)
    const restoreRes = await apiJson('/api/menu-permissions/admin/restore/previous', {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(restoreRes.status, 200);

    const afterRestore = await apiJson('/api/transit/ping', { token: listedUserToken });
    assert.equal(afterRestore.status, 403);
  });

  it('6. Ordinary users cannot modify permissions, menu-control stays locked, and last Super Admin cannot be demoted or locked', async () => {
    const unauthAdmin = await apiJson('/api/menu-permissions/admin');
    assert.equal(unauthAdmin.status, 401);

    const userAdminGet = await apiJson('/api/menu-permissions/admin', { token: ordinaryUserToken });
    assert.equal(userAdminGet.status, 403);

    const userAdminMut = await apiJson('/api/menu-permissions/admin/ethio-smart-transit', {
      method: 'PATCH',
      token: ordinaryUserToken,
      body: { enabled: true, userAccessChecked: true, accessMode: 'all_users' },
    });
    assert.equal(userAdminMut.status, 403);

    const lockBypass = await apiJson('/api/menu-permissions/admin/menu-control', {
      method: 'PATCH',
      token: superAdminToken,
      body: { enabled: false, userAccessChecked: true, accessMode: 'all_users' },
    });
    assert.equal(lockBypass.status, 400);

    // Cannot demote or lock the last active Super Admin
    const demoteRes = await apiJson(`/api/esnx/accounts/${lastSuperAdminId}`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { role: 'student' },
    });
    assert.equal(demoteRes.status, 409);
    assert.equal(demoteRes.data.code, 'ERR_LAST_SUPER_ADMIN');

    const lockRes = await apiJson(`/api/esnx/accounts/${lastSuperAdminId}/status`, {
      method: 'POST',
      token: superAdminToken,
      body: { status: 'locked' },
    });
    assert.equal(lockRes.status, 409);
    assert.equal(lockRes.data.code, 'ERR_LAST_SUPER_ADMIN');
  });

  it('7. Concurrent refresh token rotation within 60s grace window does not auto-logout the user', () => {
    const initialRefresh = issueRefreshToken({
      accountId: listedUserId,
      role: 'student',
      username: 'selam_user',
      name: 'Selamawit Tesfaye',
    });

    const first = rotateRefreshToken(initialRefresh);
    assert.equal(first.ok, true);
    assert.ok(first.token);
    assert.ok(first.refreshToken);

    // Simulate a second tab / StrictMode mount replaying the just-rotated token immediately
    const secondConcurrent = rotateRefreshToken(initialRefresh);
    assert.equal(secondConcurrent.ok, true);
    assert.ok(secondConcurrent.token);

    // And the newly issued replacement refresh token remains valid (NOT revoked!)
    const third = rotateRefreshToken(first.refreshToken!);
    assert.equal(third.ok, true);
    assert.ok(third.token);
  });
});
