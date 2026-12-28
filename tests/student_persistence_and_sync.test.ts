import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-persist-test-'));
const TEST_PASSCODE = 'PersistTest!2026';

let server: Server;
let baseUrl = '';
let adminToken = '';
let refreshToken = '';
let schoolId = '';
let school2Id = '';
let otherSchoolToken = '';
let dbMod: typeof import('../server/src/db.ts');
let authMod: typeof import('../server/src/auth.ts');

async function jsonReq<T = Record<string, any>>(
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<{ status: number; data: T; requestId: string | null }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data, requestId: res.headers.get('x-request-id') };
}

before(async () => {
  process.chdir(tempDir);
  const { apiRouter } = await import('../server/src/index.ts');
  dbMod = await import('../server/src/db.ts');
  authMod = await import('../server/src/auth.ts');

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  // Setup admin account
  const setup = await jsonReq('/auth/setup', {
    method: 'POST',
    body: { passcode: TEST_PASSCODE },
  });
  assert.equal(setup.status, 200);
  adminToken = setup.data.token;
  refreshToken = setup.data.refreshToken;

  const db = dbMod.readDb();
  schoolId = db.schools[0].id;
  school2Id = db.schools[1]?.id || 'sch-002';

  otherSchoolToken = authMod.issueSessionToken('registrar', school2Id, false, {
    sub: 'other-school-admin',
    name: 'Other School Registrar',
    ownerVerified: false,
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Student Registration Persistence, Logout, Restart & Offline Sync', () => {
  let registeredStudentId = '';
  let registeredStudentUuid = '';
  let registeredStudentCode = '';

  it('commits online student registration to disk with requestId and savedToServer flag', async () => {
    const res = await jsonReq('/students', {
      method: 'POST',
      token: adminToken,
      headers: { 'Idempotency-Key': 'idem-test-001' },
      body: {
        fullName: 'Caaltuu Gammachuu',
        gradeLevel: 'Grade 10',
        section: 'A',
        guardianName: 'Gammachuu Tolaa',
        guardianPhone: '+251911223344',
        email: 'caaltuu.g@example.edu',
        gender: 'Female',
        schoolId,
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.equal(res.data.savedToServer, true);
    assert.ok(res.data.requestId);
    assert.equal(res.requestId, res.data.requestId);
    assert.ok(res.data.student?.id);

    registeredStudentId = res.data.student.id;
    registeredStudentUuid = res.data.student.studentUuid;
    registeredStudentCode = res.data.student.studentCode;

    // Verify directly on disk file
    const diskRaw = fs.readFileSync(dbMod.DB_FILE, 'utf-8');
    const diskJson = JSON.parse(diskRaw);
    assert.ok(
      diskJson.students.some((s: { id: string }) => s.id === registeredStudentId),
      'Student must be written to authoritative disk store immediately',
    );
  });

  it('prevents duplicate registration on Idempotency-Key replay', async () => {
    const replay = await jsonReq('/students', {
      method: 'POST',
      token: adminToken,
      headers: { 'Idempotency-Key': 'idem-test-001' },
      body: {
        fullName: 'Caaltuu Gammachuu',
        gradeLevel: 'Grade 10',
        section: 'A',
        guardianName: 'Gammachuu Tolaa',
        email: 'caaltuu.g@example.edu',
        schoolId,
      },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.idempotentReplay, true);
    assert.equal(replay.data.student.id, registeredStudentId);

    const db = dbMod.readDb();
    const matches = db.students.filter((s) => s.studentUuid === registeredStudentUuid);
    assert.equal(matches.length, 1);
  });

  it('preserves all student records after logout and returns them on re-login from a new session', async () => {
    // Logout
    const logoutRes = await jsonReq('/v1/auth/logout', {
      method: 'POST',
      token: adminToken,
      body: { refreshToken },
    });
    assert.equal(logoutRes.status, 200);

    // Revoked token must now be rejected
    const denied = await jsonReq('/students', {
      method: 'POST',
      token: adminToken,
      body: { fullName: 'Should Fail', gradeLevel: 'Grade 9', guardianName: 'Test' },
    });
    assert.equal(denied.status, 401);

    // Login again (simulating another device / fresh browser session)
    const loginRes = await jsonReq('/auth/login', {
      method: 'POST',
      body: { passcode: TEST_PASSCODE },
    });
    assert.equal(loginRes.status, 200);
    adminToken = loginRes.data.token;
    refreshToken = loginRes.data.refreshToken;

    const workspace = await jsonReq('/workspace', {
      token: adminToken,
    });
    assert.equal(workspace.status, 200);
    const found = workspace.data.students.find((s: { id: string }) => s.id === registeredStudentId);
    assert.ok(found, 'Registered student must appear after logout -> re-login');
    assert.equal(found.studentCode, registeredStudentCode);
  });

  it('retains registered student across simulated server restart', async () => {
    dbMod.resetDbCacheForTests();
    const workspace = await jsonReq('/workspace', {
      token: adminToken,
    });
    assert.equal(workspace.status, 200);
    assert.ok(
      workspace.data.students.some((s: { id: string }) => s.id === registeredStudentId),
      'Student must survive full cache reset / server restart from disk',
    );
  });

  it('prevents unauthorized unauthenticated creation and isolates cross-school reads', async () => {
    const unauth = await jsonReq('/students', {
      method: 'POST',
      body: { fullName: 'No Auth', gradeLevel: 'Grade 8', guardianName: 'Parent' },
    });
    assert.equal(unauth.status, 401);

    const otherWorkspace = await jsonReq('/workspace', {
      token: otherSchoolToken,
    });
    assert.equal(otherWorkspace.status, 200);
    const leaked = otherWorkspace.data.students.some((s: { id: string }) => s.id === registeredStudentId);
    assert.equal(leaked, false, 'Student from another school must not leak to unauthorized registrar');
  });

  it('syncs offline student batch idempotently and flags conflicts without discarding valid items', async () => {
    const offlineClientId = 'off-persist-stu-001';
    const invalidClientId = 'off-persist-bad-002';
    const dupCodeClientId = 'off-persist-dup-003';

    const syncRes = await jsonReq('/sync/batch', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [
          {
            clientId: offlineClientId,
            type: 'student',
            payload: {
              fullName: 'Tolaa Badasaa',
              gradeLevel: 'Grade 11',
              section: 'B',
              guardianName: 'Badasaa Dhiinsaa',
              schoolId,
            },
          },
          {
            clientId: invalidClientId,
            type: 'student',
            payload: { fullName: '', gradeLevel: '' },
          },
          {
            clientId: dupCodeClientId,
            type: 'student',
            payload: {
              fullName: 'Duplicate Code',
              gradeLevel: 'Grade 10',
              studentCode: registeredStudentCode,
              schoolId,
            },
          },
        ],
      },
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.data.syncedCount, 1);
    assert.equal(syncRes.data.errorCount, 1);
    assert.equal(syncRes.data.conflictCount, 2);

    const byId = new Map<string, any>(syncRes.data.results.map((r: any) => [r.clientId, r]));
    assert.equal(byId.get(offlineClientId).status, 'synced');
    assert.ok(byId.get(offlineClientId).serverId);
    assert.equal(byId.get(invalidClientId).status, 'error');
    assert.equal(byId.get(dupCodeClientId).status, 'conflict');

    // Replaying the same clientId must NOT create a duplicate student
    const replayRes = await jsonReq('/sync/batch', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [
          {
            clientId: offlineClientId,
            type: 'student',
            payload: {
              fullName: 'Tolaa Badasaa',
              gradeLevel: 'Grade 11',
              section: 'B',
              guardianName: 'Badasaa Dhiinsaa',
              schoolId,
            },
          },
        ],
      },
    });
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.data.duplicateCount, 1);
    assert.equal(replayRes.data.syncedCount, 0);
    assert.equal(replayRes.data.results[0].duplicatePrevented, true);

    const db = dbMod.readDb();
    assert.equal(db.students.filter((s) => s.fullName === 'Tolaa Badasaa').length, 1);
  });

  it('recovers from corrupt store file using rolling .bak without overwriting with seed defaults', () => {
    const dbBefore = dbMod.readDb();
    const expectedCount = dbBefore.students.length;
    assert.ok(fs.existsSync(`${dbMod.DB_FILE}.bak`), 'Rolling .bak backup must exist after commits');

    // Ensure rolling .bak includes registeredStudentId by performing one clean write
    dbMod.writeDb(dbBefore);
    const bakJson = JSON.parse(fs.readFileSync(`${dbMod.DB_FILE}.bak`, 'utf-8'));
    assert.ok(bakJson.students.some((s: { id: string }) => s.id === registeredStudentId));

    // Corrupt primary store file
    fs.writeFileSync(dbMod.DB_FILE, '{CORRUPT JSON', 'utf-8');
    dbMod.resetDbCacheForTests();

    const recovered = dbMod.readDb();
    assert.equal(recovered.students.length, expectedCount);
    assert.ok(recovered.students.some((s) => s.id === registeredStudentId));

    const corruptCopies = fs
      .readdirSync(dbMod.DATA_DIR)
      .filter((name) => name.includes('.corrupt-') && name.endsWith('.bak'));
    assert.ok(corruptCopies.length >= 1, 'Corrupt store file must be preserved for forensic inspection');
  });
});
