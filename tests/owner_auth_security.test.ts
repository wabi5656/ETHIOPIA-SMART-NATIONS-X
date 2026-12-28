import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-owner-auth-test-'));

let server: Server;
let baseUrl = '';
let dbModule: typeof import('../server/src/db.ts');
let rateLimitModule: typeof import('../server/src/middleware/rateLimit.ts');

async function jsonRequest<T = Record<string, unknown>>(
  route: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  process.chdir(tempDir);
  dbModule = await import('../server/src/db.ts');
  rateLimitModule = await import('../server/src/middleware/rateLimit.ts');
  const { apiRouter } = await import('../server/src/index.ts');

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => {
    if (server) {
      server.closeAllConnections?.();
      server.close(() => resolve());
    } else {
      resolve();
    }
  });
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Owner Account Lifecycle & Password Hardening Suite', () => {
  const ownerUsername = 'esnx.owner';
  const initialPassword = 'Oromia#Strong!2026';
  const updatedUsername = 'abbaa.esnx.2026';
  const updatedPassword = 'Finfinne$Vault!2027';

  let ownerToken = '';
  let secondToken = '';

  it('1. Reports hasOwnerAccount=false before first-time claim and rejects weak passwords', async () => {
    const statusBefore = await jsonRequest<{ hasOwnerAccount: boolean; authenticated: boolean }>(
      '/auth/status',
    );
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.data.hasOwnerAccount, false);
    assert.equal(statusBefore.data.authenticated, false);

    const weakPasswords = [
      'short1!A',          // too short
      'alllowercase123!',  // missing uppercase
      'ALLUPPERCASE123!',  // missing lowercase
      'NoNumbersHere!!A',  // missing digit
      'NoSymbolsHere123A', // missing symbol
      'Esnx.owner!123A',   // contains username
      'Password123!',      // weak common pattern
    ];

    for (const bad of weakPasswords) {
      const res = await jsonRequest<{ error?: string }>('/auth/register', {
        method: 'POST',
        body: {
          fullName: 'App Owner',
          username: ownerUsername,
          email: 'owner@esnx.gov.et',
          password: bad,
          claimOwner: true,
        },
      });
      assert.equal(res.status, 400, `Expected weak password rejection for "${bad}"`);
    }
  });

  it('2. Allows one-time owner account creation with 256-bit random salt scrypt hash and never exposes plaintext', async () => {
    const reg = await jsonRequest<{
      token?: string;
      account?: { username: string; role: string; passwordHash?: string; passwordSalt?: string };
    }>('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Ethiopia Smart Nations Owner',
        username: ownerUsername,
        email: 'owner@esnx.gov.et',
        password: initialPassword,
        claimOwner: true,
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.account?.role, 'national_admin');
    assert.equal(reg.data.account?.passwordHash, undefined);
    assert.equal(reg.data.account?.passwordSalt, undefined);
    assert.ok(!JSON.stringify(reg.data).includes(initialPassword));
    ownerToken = reg.data.token!;

    const statusAfter = await jsonRequest<{ hasOwnerAccount: boolean }>('/auth/status');
    assert.equal(statusAfter.status, 200);
    assert.equal(statusAfter.data.hasOwnerAccount, true);

    const storePath = path.join(tempDir, 'data', 'uems-store.json');
    const rawStore = fs.readFileSync(storePath, 'utf8');
    assert.ok(!rawStore.includes(initialPassword), 'Plaintext password must never be saved to disk');
    const parsed = JSON.parse(rawStore) as {
      userAccounts: { username: string; role: string; salt: string; hash: string }[];
    };
    const storedOwner = parsed.userAccounts.find((u) => u.username === ownerUsername);
    assert.ok(storedOwner);
    assert.equal(storedOwner.role, 'national_admin');
    assert.equal(storedOwner.salt.length, 64, 'Expected 32-byte (64 hex char) random salt');
    assert.equal(storedOwner.hash.length, 128, 'Expected 64-byte (128 hex char) scrypt hash');
  });

  it('3. Permanently blocks duplicate owner claim and returns generic reset/username-help responses with zero token leaks', async () => {
    const secondClaim = await jsonRequest<{ error?: string }>('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Attacker Admin',
        username: 'attacker.admin',
        email: 'attacker@example.com',
        password: 'Attacker#Strong!2026',
        claimOwner: true,
      },
    });
    assert.equal(secondClaim.status, 403);

    const resetOwner = await jsonRequest<{ ok?: boolean; resetToken?: string; message?: string }>(
      '/auth/password-reset/request',
      {
        method: 'POST',
        body: { usernameOrEmail: ownerUsername },
      },
    );
    const resetMissing = await jsonRequest<{ ok?: boolean; resetToken?: string; message?: string }>(
      '/auth/password-reset/request',
      {
        method: 'POST',
        body: { usernameOrEmail: 'does.not.exist@example.com' },
      },
    );
    assert.equal(resetOwner.status, 200);
    assert.equal(resetMissing.status, 200);
    assert.equal(resetOwner.data.resetToken, undefined);
    assert.equal(resetMissing.data.resetToken, undefined);
    assert.equal(resetOwner.data.message, resetMissing.data.message);

    const helpKnown = await jsonRequest<{ ok?: boolean; message?: string }>('/auth/username-help', {
      method: 'POST',
      body: { emailOrPhone: 'owner@esnx.gov.et' },
    });
    const helpUnknown = await jsonRequest<{ ok?: boolean; message?: string }>('/auth/username-help', {
      method: 'POST',
      body: { emailOrPhone: 'nobody@example.com' },
    });
    assert.equal(helpKnown.status, 200);
    assert.equal(helpUnknown.status, 200);
    assert.ok(!JSON.stringify(helpKnown.data).includes(ownerUsername));
    assert.equal(helpKnown.data.message, helpUnknown.data.message);
  });

  it('4. Logout revokes token, and owner signs back in using ONLY username + password even after simulated restart', async () => {
    const logoutRes = await jsonRequest<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      token: ownerToken,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.data.loggedOut, true);

    const revokedCheck = await jsonRequest('/auth/sessions', { token: ownerToken });
    assert.equal(revokedCheck.status, 401);

    // Simulate a server restart by clearing any in-memory DB cache
    dbModule.resetDbCacheForTests?.();

    const relogin = await jsonRequest<{
      token?: string;
      role?: string;
      account?: { username: string };
    }>('/auth/login', {
      method: 'POST',
      body: { username: ownerUsername, password: initialPassword },
    });
    assert.equal(relogin.status, 200);
    assert.ok(relogin.data.token);
    assert.equal(relogin.data.role, 'national_admin');
    secondToken = relogin.data.token!;
  });

  it('5. Authenticated change-credentials requires current password, enforces strength, updates username+password, and revokes old token', async () => {
    const wrongCurrent = await jsonRequest<{ error?: string }>('/auth/change-credentials', {
      method: 'POST',
      token: secondToken,
      body: {
        currentPassword: 'Wrong#Password!2026',
        newUsername: updatedUsername,
        newPassword: updatedPassword,
      },
    });
    assert.equal(wrongCurrent.status, 401);

    const weakNew = await jsonRequest<{ error?: string }>('/auth/change-credentials', {
      method: 'POST',
      token: secondToken,
      body: {
        currentPassword: initialPassword,
        newPassword: 'weak',
      },
    });
    assert.equal(weakNew.status, 400);

    const samePassword = await jsonRequest<{ error?: string }>('/auth/change-credentials', {
      method: 'POST',
      token: secondToken,
      body: {
        currentPassword: initialPassword,
        newPassword: initialPassword,
      },
    });
    assert.equal(samePassword.status, 400);

    const changed = await jsonRequest<{
      ok?: boolean;
      token?: string;
      username?: string;
    }>('/auth/change-credentials', {
      method: 'POST',
      token: secondToken,
      body: {
        currentPassword: initialPassword,
        newUsername: updatedUsername,
        newPassword: updatedPassword,
      },
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.data.ok, true);
    assert.equal(changed.data.username, updatedUsername);
    assert.ok(changed.data.token);

    // Old session token must be revoked immediately after credential change
    const oldSessionCheck = await jsonRequest('/auth/sessions', { token: secondToken });
    assert.equal(oldSessionCheck.status, 401);

    // Old password and old username must fail
    const oldLogin = await jsonRequest('/auth/login', {
      method: 'POST',
      body: { username: ownerUsername, password: initialPassword },
    });
    assert.equal(oldLogin.status, 401);

    // New username + new password succeed after simulated restart
    dbModule.resetDbCacheForTests?.();
    const newLogin = await jsonRequest<{ token?: string; role?: string }>('/auth/login', {
      method: 'POST',
      body: { username: updatedUsername, password: updatedPassword },
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.data.token);
    assert.equal(newLogin.data.role, 'national_admin');
  });

  it('6. Owner triggers temporary cooldown after 3 failures, is NEVER permanently blocked, and recovers via offline recovery code', async () => {
    const authMod = await import('../server/src/auth.ts');
    authMod.resetIpLoginRateLimitForTests();
    rateLimitModule.resetRateLimiterForTests();

    const loginRes = await jsonRequest<{ token?: string }>('/auth/login', {
      method: 'POST',
      body: { username: updatedUsername, password: updatedPassword },
    });
    assert.equal(loginRes.status, 200);
    const activeOwnerToken = loginRes.data.token!;

    const genRes = await jsonRequest<{ ok?: boolean; codes?: string[] }>('/auth/owner-recovery/generate', {
      method: 'POST',
      token: activeOwnerToken,
    });
    assert.equal(genRes.status, 200);
    assert.equal(genRes.data.codes?.length, 8);
    const singleUseCode = genRes.data.codes![0];

    // 3 wrong attempts trigger temporary cooldown (429), not permanent block
    assert.equal(
      (await jsonRequest('/auth/login', { method: 'POST', body: { username: updatedUsername, password: 'Wrong#1!2026' } })).status,
      401,
    );
    assert.equal(
      (await jsonRequest('/auth/login', { method: 'POST', body: { username: updatedUsername, password: 'Wrong#2!2026' } })).status,
      401,
    );
    assert.equal(
      (await jsonRequest('/auth/login', { method: 'POST', body: { username: updatedUsername, password: 'Wrong#3!2026' } })).status,
      429,
    );

    // Owner is still locked out of normal login during cooldown, but offline recovery code immediately restores access
    const recoveredPassword = 'Recovered$Owner!2028';
    const recRes = await jsonRequest<{ ok?: boolean; token?: string }>('/auth/owner-recovery/recover', {
      method: 'POST',
      body: {
        username: updatedUsername,
        recoveryCode: singleUseCode,
        newPassword: recoveredPassword,
      },
    });
    assert.equal(recRes.status, 200);
    assert.ok(recRes.data.token);

    // Recovery code is strictly single-use
    const reuseRes = await jsonRequest('/auth/owner-recovery/recover', {
      method: 'POST',
      body: {
        username: updatedUsername,
        recoveryCode: singleUseCode,
        newPassword: 'Another#Strong!2029',
      },
    });
    assert.equal(reuseRes.status, 401);

    // Owner signs in cleanly with the recovered password
    const postRecoverLogin = await jsonRequest<{ token?: string }>('/auth/login', {
      method: 'POST',
      body: { username: updatedUsername, password: recoveredPassword },
    });
    assert.equal(postRecoverLogin.status, 200);
    ownerToken = postRecoverLogin.data.token!;

    // Owner alert outbox must have recorded alerts with no raw password leakage
    const alertsRes = await jsonRequest<{ alerts?: Array<{ body: string }> }>('/auth/security/alerts', {
      token: ownerToken,
    });
    assert.equal(alertsRes.status, 200);
    assert.ok((alertsRes.data.alerts?.length || 0) >= 1);
    assert.ok(!JSON.stringify(alertsRes.data).includes(recoveredPassword));
  });

  it('7. Non-owner follows exact 3 / 2 / 2 / 3 staged lockout across restarts until blocked, then owner unblocks', async () => {
    const authMod = await import('../server/src/auth.ts');
    authMod.resetIpLoginRateLimitForTests();
    rateLimitModule.resetRateLimiterForTests();

    const userName = 'citizen.locktest';
    const userPw = 'Citizen#Safe!2026';
    const reg = await jsonRequest<{ account?: { id: string } }>('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Lock Test Citizen',
        username: userName,
        email: 'locktest@example.org',
        password: userPw,
        role: 'citizen',
      },
    });
    assert.equal(reg.status, 201);
    const userId = reg.data.account!.id;

    // Helper to expire temporary lockedUntil directly in store to advance stage
    const expireLock = () => {
      const d = dbModule.readDb();
      const target = d.userAccounts.find((u) => u.id === userId)!;
      target.lockedUntil = new Date(Date.now() - 1000).toISOString();
      dbModule.writeDb(d);
      dbModule.resetDbCacheForTests?.();
      authMod.resetIpLoginRateLimitForTests();
    };

    // Stage 0 -> 3 fails -> 20m lock
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#1!' } })).status, 401);
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#2!' } })).status, 401);
    const s1 = await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#3!' } });
    assert.equal(s1.status, 429);
    assert.equal(dbModule.readDb().userAccounts.find((u) => u.id === userId)?.securityStage, 1);

    // Stage 1 -> 2 fails -> 60m lock (persisted across restart)
    expireLock();
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#4!' } })).status, 401);
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#5!' } })).status, 429);
    assert.equal(dbModule.readDb().userAccounts.find((u) => u.id === userId)?.securityStage, 2);

    // Stage 2 -> 2 fails -> 24h lock
    expireLock();
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#6!' } })).status, 401);
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#7!' } })).status, 429);
    assert.equal(dbModule.readDb().userAccounts.find((u) => u.id === userId)?.securityStage, 3);

    // Stage 3 -> 3 fails -> blocked pending admin review
    expireLock();
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#8!' } })).status, 401);
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#9!' } })).status, 401);
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: 'Bad#10!' } })).status, 401);
    const blockedState = dbModule.readDb().userAccounts.find((u) => u.id === userId)!;
    assert.equal(blockedState.status, 'blocked');
    assert.ok(blockedState.blockedAt);

    // Correct password fails while blocked
    assert.equal((await jsonRequest('/auth/login', { method: 'POST', body: { username: userName, password: userPw } })).status, 401);

    // Owner views blocked account and unblocks it
    const blockedList = await jsonRequest<{ accounts?: Array<{ id: string }> }>('/auth/security/blocked-accounts', {
      token: ownerToken,
    });
    assert.equal(blockedList.status, 200);
    assert.ok(blockedList.data.accounts?.some((a) => a.id === userId));

    const unblockRes = await jsonRequest<{ ok?: boolean }>(`/auth/security/unblock/${userId}`, {
      method: 'POST',
      token: ownerToken,
    });
    assert.equal(unblockRes.status, 200);
    assert.equal(unblockRes.data.ok, true);

    // User can sign back in after owner unblock
    authMod.resetIpLoginRateLimitForTests();
    const afterUnblock = await jsonRequest<{ token?: string }>('/auth/login', {
      method: 'POST',
      body: { username: userName, password: userPw },
    });
    assert.equal(afterUnblock.status, 200);
    assert.ok(afterUnblock.data.token);
  });
});
