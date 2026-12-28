import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-v1-test-'));

let server: Server;
let baseUrl = '';

let dbModule: typeof import('../server/src/db.ts');

async function jsonReq<T = Record<string, unknown>>(
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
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
  const { apiRouter } = await import('../server/src/index.ts');
  const { attachWebSocketServer } = await import('../server/src/ws/signaling.ts');

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      attachWebSocketServer(server);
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

describe('ESN-X Phase 1 Unified Ecosystem — 15 End-to-End Scenarios (/api/v1/*)', () => {
  let userToken = '';
  let userRefreshToken = '';
  let userAccountId = '';
  let peerToken = '';
  let peerAccountId = '';
  let adminToken = '';
  let studentUuid = '';
  let portfolioVerificationCode = '';
  let callId = '';

  it('1. Registers a single user account and blocks raw National IDs as usernames', async () => {
    const blocked = await jsonReq('/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'FIN-123456789012',
        password: 'StrongPassWord!2026',
        fullName: 'Abdisa Test',
        role: 'student',
      },
    });
    assert.equal(blocked.status, 400);
    assert.equal(blocked.data.code, 'ERR_RAW_NID_USERNAME_FORBIDDEN');

    const reg = await jsonReq<{
      account: { id: string; username: string };
      token: string;
      refreshToken: string;
      authorizedServices: string[];
    }>('/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'chaltu_phase1',
        password: 'StrongPassWord!2026',
        fullName: 'Chaltu Bekele',
        email: 'chaltu.phase1@esnx.gov.et',
        role: 'student',
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.ok(reg.data.refreshToken);
    assert.deepEqual(reg.data.authorizedServices, [
      'national-identity',
      'uems-nsid',
      'global-passport',
      'smart-call-x',
    ]);
    userAccountId = reg.data.account.id;
    userToken = reg.data.token;
    userRefreshToken = reg.data.refreshToken;

    const peer = await jsonReq<{ account: { id: string }; token: string }>('/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'gemechu_peer',
        password: 'StrongPassWord!2026',
        fullName: 'Gemechu Tadesse',
        email: 'gemechu.peer@esnx.gov.et',
        role: 'citizen',
      },
    });
    assert.equal(peer.status, 201);
    peerToken = peer.data.token;
    peerAccountId = peer.data.account.id;
  });

  it('2. Logs in and rotates single-use refresh tokens (blocking replay)', async () => {
    const login = await jsonReq<{ token: string; refreshToken: string; authorizedServices: string[] }>(
      '/v1/auth/login',
      {
        method: 'POST',
        body: {
          username: 'chaltu_phase1',
          password: 'StrongPassWord!2026',
        },
      },
    );
    assert.equal(login.status, 200);
    assert.ok(login.data.token);
    assert.ok(login.data.refreshToken);
    userToken = login.data.token;
    const oldRefresh = login.data.refreshToken;

    const rotated = await jsonReq<{ token: string; refreshToken: string }>('/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: oldRefresh },
    });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.data.token);
    assert.notEqual(rotated.data.refreshToken, oldRefresh);
    userToken = rotated.data.token;
    userRefreshToken = rotated.data.refreshToken;

    // Reusing already rotated refresh token must fail
    const replay = await jsonReq('/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: oldRefresh },
    });
    assert.equal(replay.status, 401);

    // Re-login after replay revocation to hold clean tokens
    const relogin = await jsonReq<{ token: string; refreshToken: string }>('/v1/auth/login', {
      method: 'POST',
      body: { username: 'chaltu_phase1', password: 'StrongPassWord!2026' },
    });
    assert.equal(relogin.status, 200);
    userToken = relogin.data.token;
    userRefreshToken = relogin.data.refreshToken;
    assert.ok(userRefreshToken);
  });

  it('3. Rejects invalid password with 401', async () => {
    const res = await jsonReq('/v1/auth/login', {
      method: 'POST',
      body: { username: 'chaltu_phase1', password: 'WrongPassword123!' },
    });
    assert.equal(res.status, 401);
  });

  it('4. Grants one login seamless access to all 4 ecosystem pillars', async () => {
    const me = await jsonReq<{ authorizedServices: string[] }>('/v1/users/me', { token: userToken });
    assert.equal(me.status, 200);
    assert.ok(me.data.authorizedServices.includes('national-identity'));
    assert.ok(me.data.authorizedServices.includes('uems-nsid'));
    assert.ok(me.data.authorizedServices.includes('global-passport'));
    assert.ok(me.data.authorizedServices.includes('smart-call-x'));

    const [idStatus, nsidStatus, universities, contacts] = await Promise.all([
      jsonReq('/v1/identity/fayda/adapter-status', { token: userToken }),
      jsonReq('/v1/education/nsid/adapter-status', { token: userToken }),
      jsonReq('/v1/passport/universities', { token: userToken }),
      jsonReq('/v1/communication/contacts', { token: userToken }),
    ]);
    assert.equal(idStatus.status, 200);
    assert.equal(nsidStatus.status, 200);
    assert.equal(universities.status, 200);
    assert.equal(contacts.status, 200);
  });

  it('5. Executes Fayda demo/test verification with explicit DEMO / TEST disclosure', async () => {
    const res = await jsonReq<{
      status: string;
      badge: string;
      simulated: boolean;
      maskedReference: string;
    }>('/v1/identity/fayda/demo-verify', {
      method: 'POST',
      token: userToken,
      body: { faydaReference: 'FAYDA-TEST-88442211' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'TEST VERIFIED');
    assert.equal(res.data.simulated, true);
    assert.ok(res.data.badge.includes('TEST VERIFIED'));
    assert.ok(!res.data.maskedReference.includes('88442211'));
  });

  it('6. Creates NSID student profile and blocks duplicate National IDs (409)', async () => {
    const created = await jsonReq<{ studentUuid: string; identitySeparatedFromStudentUuid: boolean }>(
      '/v1/education/students',
      {
        method: 'POST',
        token: userToken,
        body: {
          fullName: 'Chaltu Bekele Test',
          nationalId: 'ETN-PHASE1-992011',
          grade: 'University Year 2',
          educationLevel: 'University',
        },
      },
    );
    assert.equal(created.status, 201);
    assert.ok(created.data.studentUuid);
    assert.equal(created.data.identitySeparatedFromStudentUuid, true);
    studentUuid = created.data.studentUuid;

    const duplicate = await jsonReq<{ code: string }>('/v1/education/students', {
      method: 'POST',
      token: userToken,
      body: {
        fullName: 'Someone Else',
        nationalId: 'ETN-PHASE1-992011',
        grade: 'Grade 11',
      },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.data.code, 'ERR_DUPLICATE_NSID');
  });

  it('7. Issues Student UUID + Temporary Education ID without requiring National ID', async () => {
    const created = await jsonReq<{ studentUuid: string; temporaryEduId: string }>('/v1/education/students', {
      method: 'POST',
      token: peerToken,
      body: {
        fullName: 'Tolasa Without NID',
        grade: 'TVET Level III',
        educationLevel: 'TVET',
      },
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.studentUuid);
    assert.ok(created.data.temporaryEduId.startsWith('TMP-ET-'));

    const tempIdRes = await jsonReq<{ temporaryEduId: string }>('/v1/identity/temporary-id', {
      method: 'POST',
      token: peerToken,
    });
    assert.equal(tempIdRes.status, 201);
    assert.ok(tempIdRes.data.temporaryEduId.startsWith('TMP-ESN-'));
  });

  it('8. Retrieves Global Education Passport (KG-PhD), adds portfolio & exports W3C credential', async () => {
    const addPortfolio = await jsonReq<{ item: { verificationCode: string } }>('/v1/passport/portfolio', {
      method: 'POST',
      token: userToken,
      body: {
        studentUuid,
        itemType: 'international_course',
        title: 'Distributed Systems & Cloud Security',
        provider: 'Addis Ababa University / OpenCourseWare',
        educationLevel: 'University',
        credits: 4,
      },
    });
    assert.equal(addPortfolio.status, 201);
    portfolioVerificationCode = addPortfolio.data.item.verificationCode;

    const passport = await jsonReq<{ recognitionNotice: string; portfolio: unknown[] }>(
      `/v1/passport/${studentUuid}`,
      { token: userToken },
    );
    assert.equal(passport.status, 200);
    assert.ok(passport.data.recognitionNotice.includes('Receiving institutions determine international recognition'));
    assert.equal(passport.data.portfolio.length, 1);

    const w3c = await jsonReq<{ type: string[]; proof: { qrContainsPii: boolean } }>(
      `/v1/passport/${studentUuid}/export`,
      { token: userToken },
    );
    assert.equal(w3c.status, 200);
    assert.ok(w3c.data.type.includes('VerifiableCredential'));
    assert.ok(w3c.data.type.includes('GlobalEducationPassport'));
    assert.equal(w3c.data.proof.qrContainsPii, false);
  });

  it('9. Verifies QR credential code publicly without leaking confidential PII', async () => {
    const verify = await jsonReq<{
      valid: boolean;
      qrContainsPii: boolean;
      recognitionNotice: string;
      nationalId?: string;
      email?: string;
    }>(`/v1/passport/verify/${portfolioVerificationCode}`);
    assert.equal(verify.status, 200);
    assert.equal(verify.data.valid, true);
    assert.equal(verify.data.qrContainsPii, false);
    assert.equal(verify.data.nationalId, undefined);
    assert.equal(verify.data.email, undefined);
    assert.ok(verify.data.recognitionNotice.includes('Receiving institutions determine international recognition'));
  });

  it('10. Sends private message and retrieves thread strictly for participants', async () => {
    const sent = await jsonReq('/v1/communication/messages', {
      method: 'POST',
      token: userToken,
      body: {
        toAccountId: peerAccountId,
        content: 'Akkam Gemechu, private study passport link test.',
      },
    });
    assert.equal(sent.status, 201);

    const peerInbox = await jsonReq<{ messages: Array<{ content: string }> }>(
      `/v1/communication/messages?peerId=${userAccountId}`,
      { token: peerToken },
    );
    assert.equal(peerInbox.status, 200);
    assert.ok(peerInbox.data.messages.some((m) => m.content.includes('private study passport link test')));
  });

  it('11. Initiates and updates WebRTC call session with explicit offline/PSTN disclosures', async () => {
    const started = await jsonReq<{
      call: { id: string; status: string };
      offlineCallingSupported: boolean;
      pstnDisclosure: string;
    }>('/v1/communication/calls', {
      method: 'POST',
      token: userToken,
      body: { calleeAccountId: peerAccountId, callType: 'voice' },
    });
    assert.equal(started.status, 201);
    assert.equal(started.data.offlineCallingSupported, false);
    assert.ok(started.data.pstnDisclosure.includes('Telecom SIP Gateway'));
    callId = started.data.call.id;

    const ended = await jsonReq<{ call: { status: string } }>(`/v1/communication/calls/${callId}`, {
      method: 'PATCH',
      token: userToken,
      body: { status: 'ended' },
    });
    assert.equal(ended.status, 200);
    assert.equal(ended.data.call.status, 'ended');
  });

  it('12. Denies unauthenticated access (401) and unauthorized cross-user access (403)', async () => {
    const unauth = await jsonReq('/v1/users/me');
    assert.equal(unauth.status, 401);

    const crossPassport = await jsonReq(`/v1/passport/${studentUuid}`, { token: peerToken });
    assert.equal(crossPassport.status, 403);

    const nonAdminOverview = await jsonReq('/v1/admin/overview', { token: userToken });
    assert.equal(nonAdminOverview.status, 403);
  });

  it('13. Enforces Owner/Admin privacy boundary on private messages and calls', async () => {
    const setupAdmin = await jsonReq<{ token: string }>('/auth/setup', {
      method: 'POST',
      body: { passcode: 'AdminStrongPass2026' },
    });
    assert.equal(setupAdmin.status, 200);
    adminToken = setupAdmin.data.token;

    const overview = await jsonReq<{ privacyBoundary: string; moduleFlags: unknown[] }>('/v1/admin/overview', {
      token: adminToken,
    });
    assert.equal(overview.status, 200);
    assert.ok(overview.data.privacyBoundary.includes('strictly inaccessible'));
    assert.ok(overview.data.moduleFlags.length >= 4);

    // Admin probing private message/call endpoints must be blocked (403 ERR_PRIVACY_BOUNDARY)
    const blockedMsgs = await jsonReq<{ code: string }>('/v1/admin/private-messages', { token: adminToken });
    assert.equal(blockedMsgs.status, 403);
    assert.equal(blockedMsgs.data.code, 'ERR_PRIVACY_BOUNDARY');

    const blockedCalls = await jsonReq<{ code: string }>('/v1/admin/private-calls', { token: adminToken });
    assert.equal(blockedCalls.status, 403);
    assert.equal(blockedCalls.data.code, 'ERR_PRIVACY_BOUNDARY');

    // Admin querying communication messages must NOT return private messages between chaltu & gemechu
    const adminInbox = await jsonReq<{ messages: Array<{ content: string }> }>('/v1/communication/messages', {
      token: adminToken,
    });
    assert.equal(adminInbox.status, 200);
    assert.equal(
      adminInbox.data.messages.some((m) => m.content.includes('private study passport link test')),
      false,
    );
  });

  it('14. Persists users, students, and messages across DB cache reloads', () => {
    dbModule.resetDbCacheForTests();
    const reloaded = dbModule.readDb();
    assert.ok(reloaded.userAccounts.some((u) => u.username === 'chaltu_phase1'));
    assert.ok(reloaded.students.some((s) => s.studentUuid === studentUuid));
    assert.ok((reloaded.callxMessages || []).some((m) => m.content.includes('private study passport link test')));
  });

  it('15. Syncs offline pending message outbox from pending to delivered', async () => {
    const sync = await jsonReq<{
      synced: Array<{ clientTempId: string; id: string; deliveryStatus: string }>;
      syncedCount: number;
    }>('/v1/communication/messages/sync', {
      method: 'POST',
      token: userToken,
      body: {
        messages: [
          {
            clientTempId: 'offline-local-01',
            toAccountId: peerAccountId,
            content: 'Queued offline message synced cleanly on reconnect.',
          },
        ],
      },
    });
    assert.equal(sync.status, 200);
    assert.equal(sync.data.syncedCount, 1);
    assert.equal(sync.data.synced[0].clientTempId, 'offline-local-01');
    assert.equal(sync.data.synced[0].deliveryStatus, 'delivered');
  });
});
