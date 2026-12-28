import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import JSZip from 'jszip';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-protect-zip-'));
const TEST_PASSCODE = 'SuperTestPass!2026';

let server: Server;
let zipServer: Server;
let baseUrl = '';
let zipBaseUrl = '';

let superAdminToken = '';
let schoolAdminToken = '';
let teacherToken = '';
let studentToken = '';
let schoolId = '';
let mfaSecretBase32 = '';
let authMod: typeof import('../server/src/auth.ts');
let dbMod: typeof import('../server/src/db.ts');

async function jsonReq<T = Record<string, any>>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  // Mount sourceZipRouter while cwd is the actual repository root
  const { sourceZipRouter } = await import('../server/src/routes/sourceZip.ts');
  const zipApp = express();
  zipApp.use('/api', sourceZipRouter);
  await new Promise<void>((resolve) => {
    zipServer = zipApp.listen(0, '127.0.0.1', () => {
      const addr = zipServer.address();
      if (addr && typeof addr === 'object') zipBaseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  // Switch to isolated temp dir for DB tests
  process.chdir(tempDir);
  const { apiRouter } = await import('../server/src/index.ts');
  dbMod = await import('../server/src/db.ts');
  authMod = await import('../server/src/auth.ts');

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  // Claim admin passcode for password verification tests
  const claimed = authMod.setupInitialAdminPasscode(TEST_PASSCODE);
  assert.equal(claimed.ok, true);
  superAdminToken = claimed.token!;

  const db = dbMod.readDb();
  schoolId = db.schools[0].id;
  schoolAdminToken = authMod.issueSessionToken('school_admin', schoolId, false, {
    sub: 'usr-sadmin-1',
    name: 'School Admin Test',
    ownerVerified: false,
  });
  teacherToken = authMod.issueSessionToken('teacher', schoolId, false, {
    sub: 'usr-teacher-1',
    name: 'Teacher Test',
    ownerVerified: false,
  });
  studentToken = authMod.issueSessionToken('student', schoolId, false, {
    sub: 'usr-student-1',
    name: 'Student Test',
    studentId: db.students[0].id,
    ownerVerified: false,
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await new Promise<void>((resolve) => zipServer.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Permanent Student Registration Protection & Admin Authorization System', () => {
  let createdStudentId = '';
  let createdStudentCode = '';
  let deletionRequestId = '';
  let preDeleteBackupId = '';

  it('registers a student permanently with SHA-256 integrity hash and creates an automatic encrypted backup', async () => {
    const res = await jsonReq('/students', {
      method: 'POST',
      token: superAdminToken,
      body: {
        schoolId,
        fullName: 'Bontu Tolosa Gemechu',
        gradeLevel: 'Grade 11',
        section: 'S1',
        guardianName: 'Tolosa Gemechu',
        guardianPhone: '+251911000111',
        gender: 'Female',
      },
    });
    assert.equal(res.status, 201);
    assert.ok(res.data.student?.id);
    assert.ok(res.data.student?.integrityHash);
    assert.equal(res.data.student?.protectedFieldsLocked, true);
    createdStudentId = res.data.student.id;
    createdStudentCode = res.data.student.studentCode;

    const ov = await jsonReq('/student-protection/overview', { token: superAdminToken });
    assert.equal(ov.status, 200);
    assert.ok(ov.data.encryptedBackups.length >= 1);
    assert.equal(ov.data.encryptedBackups[0].encryptionAlg, 'AES-256-GCM');
  });

  it('blocks unauthorized deletion attempts by teacher, student, and school_admin and alerts Global Super Admin', async () => {
    for (const [roleLabel, token] of [
      ['teacher', teacherToken],
      ['student', studentToken],
      ['school_admin', schoolAdminToken],
    ] as const) {
      const del = await jsonReq(`/students/${createdStudentId}`, {
        method: 'DELETE',
        token,
      });
      assert.equal(del.status, 403, `${roleLabel} must be blocked from deleting student`);
    }

    const ov = await jsonReq('/student-protection/overview', { token: superAdminToken });
    assert.equal(ov.status, 200);
    assert.ok(ov.data.summary.blockedAttemptsCount >= 3);
    assert.ok(
      ov.data.auditEntries.some(
        (e: any) => e.action === 'UNAUTHORIZED_DELETE_BLOCKED' && e.studentId === createdStudentId,
      ),
    );
  });

  it('blocks limited admin from tampering with immutable protected student fields', async () => {
    const patch = await jsonReq(`/students/${createdStudentId}`, {
      method: 'PATCH',
      token: schoolAdminToken,
      body: { fullName: 'Tampered Name' },
    });
    assert.equal(patch.status, 403);
    const db = dbMod.readDb();
    const stu = db.students.find((s) => s.id === createdStudentId);
    assert.equal(stu?.fullName, 'Bontu Tolosa Gemechu');
  });

  it('converts direct DELETE by Global Super Admin into a safe soft-archive (never hard-deletes)', async () => {
    const del = await jsonReq(`/students/${createdStudentId}`, {
      method: 'DELETE',
      token: superAdminToken,
    });
    assert.equal(del.status, 200);
    assert.equal(del.data.permanentlyDeleted, false);
    assert.equal(del.data.archived, true);
    assert.equal(del.data.student.status, 'Archived');

    const db = dbMod.readDb();
    assert.ok(db.students.some((s) => s.id === createdStudentId));
  });

  it('restores an archived student back to Active status by Global Super Admin', async () => {
    const restored = await jsonReq(`/student-protection/students/${createdStudentId}/restore`, {
      method: 'POST',
      token: superAdminToken,
      body: { reason: 'Restored after audit confirmation' },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.student.status, 'Active');
    assert.equal(restored.data.student.isArchived, false);
  });

  it('enforces two-step deletion approval with mandatory password + MFA + confirm phrase + pre-delete encrypted backup', async () => {
    // Step 1: submit deletion request (auto soft-archives student)
    const step1 = await jsonReq(`/student-protection/students/${createdStudentId}/deletion-request`, {
      method: 'POST',
      token: schoolAdminToken,
      body: { reason: 'Duplicate verified record created during test import.' },
    });
    assert.equal(step1.status, 201);
    assert.equal(step1.data.permanentlyDeleted, false);
    assert.equal(step1.data.student.status, 'Archived');
    deletionRequestId = step1.data.request.id;

    // Enroll TOTP MFA for Global Super Admin
    const enroll = await jsonReq('/student-protection/mfa/enroll', {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(enroll.status, 200);
    mfaSecretBase32 = enroll.data.secretBase32;

    const verifyEnroll = await jsonReq('/student-protection/mfa/verify-enroll', {
      method: 'POST',
      token: superAdminToken,
      body: { code: authMod.generateTotpCode(mfaSecretBase32) },
    });
    assert.equal(verifyEnroll.status, 200);

    // School admin cannot approve Step 2
    const blockedApprove = await jsonReq(
      `/student-protection/deletion-requests/${deletionRequestId}/approve-permanent-delete`,
      {
        method: 'POST',
        token: schoolAdminToken,
        body: {
          confirmPhrase: `PERMANENTLY DELETE ${createdStudentCode}`,
          password: TEST_PASSCODE,
          mfaCode: authMod.generateTotpCode(mfaSecretBase32),
          reason: 'Attempting unauthorized final approval',
        },
      },
    );
    assert.equal(blockedApprove.status, 403);

    // Wrong MFA code rejected
    const badMfa = await jsonReq(
      `/student-protection/deletion-requests/${deletionRequestId}/approve-permanent-delete`,
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          confirmPhrase: `PERMANENTLY DELETE ${createdStudentCode}`,
          password: TEST_PASSCODE,
          mfaCode: '000000',
          reason: 'Testing wrong MFA guard check',
        },
      },
    );
    assert.equal(badMfa.status, 401);

    // Valid Global Super Admin + Phrase + Password + MFA succeeds and creates encrypted backup
    const approved = await jsonReq(
      `/student-protection/deletion-requests/${deletionRequestId}/approve-permanent-delete`,
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          confirmPhrase: `PERMANENTLY DELETE ${createdStudentCode}`,
          password: TEST_PASSCODE,
          mfaCode: authMod.generateTotpCode(mfaSecretBase32),
          reason: 'Authorized permanent deletion after verification',
        },
      },
    );
    assert.equal(approved.status, 200);
    assert.equal(approved.data.permanentlyDeleted, true);
    assert.ok(approved.data.snapshotBackup?.id);
    preDeleteBackupId = approved.data.snapshotBackup.id;

    // Verify record removed from live table
    assert.ok(!dbMod.readDb().students.some((s) => s.id === createdStudentId));
  });

  it('verifies AES-256-GCM encrypted backup integrity and recovers the deleted student cleanly', async () => {
    const verify = await jsonReq(`/student-protection/backups/${preDeleteBackupId}/verify`, {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.data.valid, true);

    const restore = await jsonReq(`/student-protection/backups/${preDeleteBackupId}/restore`, {
      method: 'POST',
      token: superAdminToken,
      body: { password: TEST_PASSCODE, reason: 'Testing full recovery from vault' },
    });
    assert.equal(restore.status, 200);
    assert.ok(restore.data.restoredStudentsCount >= 1);
    assert.ok(dbMod.readDb().students.some((s) => s.id === createdStudentId));

    const integrity = await jsonReq('/student-protection/verify-integrity', {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(integrity.status, 200);
    assert.equal(integrity.data.mismatchCount, 0);
  });
});

describe('ETHIOPIA SMART NATIONS X Source ZIP Packaging API', () => {
  it('enforces authorizeStudentDeletion policy guard directly', async () => {
    const { authorizeStudentDeletion, getStudentProtectionPolicy } = await import(
      '../server/src/config/studentProtection.ts'
    );
    const policy = getStudentProtectionPolicy();
    assert.equal(policy.permanentRegistration, true);
    assert.equal(policy.unauthorizedDeletion, false);
    assert.equal(policy.softDelete, true);
    assert.equal(policy.requireMFA, true);

    assert.throws(
      () => authorizeStudentDeletion({ role: 'school_admin', mfaVerified: true }, 'stu-1', 'reason'),
      /ACCESS DENIED/,
    );
    assert.throws(
      () => authorizeStudentDeletion({ role: 'GLOBAL_SUPER_ADMIN', mfaVerified: false }, 'stu-1', 'reason'),
      /MFA VERIFICATION REQUIRED/,
    );
    assert.throws(
      () => authorizeStudentDeletion({ role: 'GLOBAL_SUPER_ADMIN', mfaVerified: true }, '', 'reason'),
      /STUDENT ID AND REASON REQUIRED/,
    );
    const ok = authorizeStudentDeletion(
      { role: 'GLOBAL_SUPER_ADMIN', mfaVerified: true },
      'stu-1',
      'Verified duplicate record',
    );
    assert.equal(ok.authorized, true);
  });

  it('validates strict production secrets and mounts all 001-018 SQL migrations in docker-compose.yml', async () => {
    const { validateProductionSecrets } = await import('../server/src/config/secrets.ts');
    assert.throws(
      () => validateProductionSecrets({ STRICT_PRODUCTION_SECRETS: 'true' }),
      /PRODUCTION_SECRET_ERROR/,
    );
    const valid = validateProductionSecrets({
      STRICT_PRODUCTION_SECRETS: 'true',
      SESSION_SECRET: 'test-session-secret',
      UEMS_FIELD_ENCRYPTION_KEY: 'test-field-encryption-key-32-chars',
      UEMS_NID_HMAC_PEPPER: 'test-nid-pepper',
      JWT_SECRET: 'test-jwt',
      REFRESH_SECRET: 'test-refresh',
    });
    assert.equal(valid.missing.length, 0);

    const composeText = fs.readFileSync(path.join(origCwd, 'docker-compose.yml'), 'utf-8');
    const migrations = fs
      .readdirSync(path.join(origCwd, 'server/sql/migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort();
    assert.equal(migrations.length, 18);
    for (const file of migrations) {
      assert.ok(composeText.includes(file), `docker-compose.yml must mount migration ${file}`);
    }
  });

  it('returns live source manifest with documentation and security exclusions', async () => {
    const res = await fetch(`${zipBaseUrl}/system/source-manifest`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.projectName, 'ETHIOPIA SMART NATIONS X');
    assert.equal(data.archiveFilename, 'ETHIOPIA-SMART-NATIONS-X-source.zip');
    assert.ok(data.fileCount > 20);
    assert.ok(data.generatedDocs.includes('ETHIOPIA-SMART-NATIONS-X-DOCUMENTATION.md'));
    assert.ok(data.generatedDocs.includes('INSTALLATION.md'));
    assert.ok(data.generatedDocs.includes('STUDENT_PROTECTION_ARCHITECTURE.md'));
  });

  it('generates a valid downloadable source ZIP archive excluding secrets and runtime data', async () => {
    const res = await fetch(`${zipBaseUrl}/system/source-zip`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/zip');
    const arrayBuf = await res.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuf);
    const names = Object.keys(zip.files);

    assert.ok(names.some((n) => n.endsWith('/package.json')));
    assert.ok(names.some((n) => n.endsWith('/server.ts')));
    assert.ok(names.some((n) => n.endsWith('/src/App.tsx')));
    assert.ok(names.some((n) => n.endsWith('/ETHIOPIA-SMART-NATIONS-X-DOCUMENTATION.md')));
    assert.ok(names.some((n) => n.endsWith('/STUDENT_PROTECTION_ARCHITECTURE.md')));

    // Confirm sensitive/runtime paths are strictly excluded
    assert.equal(names.some((n) => n.includes('/node_modules/')), false);
    assert.equal(names.some((n) => n.includes('/data/')), false);
    assert.equal(names.some((n) => /\/\.env$/.test(n)), false);
  });

  it('generates a flat GitHub-root ZIP with all required Render/GitHub files at root', async () => {
    const res = await fetch(`${zipBaseUrl}/system/github-root-zip`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/zip');
    const arrayBuf = await res.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuf);
    const names = new Set(Object.keys(zip.files));

    for (const requiredRoot of [
      'frontend.Dockerfile',
      'Dockerfile',
      'package.json',
      'server.ts',
      'vite.config.ts',
      'tsconfig.json',
      '.gitignore',
      '.env.example',
      'docker-compose.yml',
      'firebase-applet-config.json',
      'firebase-blueprint.json',
      'firestore.rules',
      'metadata.json',
      'BUILD-APK-AFAAN-OROMOO.md',
      'DATABASE_PERSISTENCE_POSTGRESQL.md',
      'SUPER_SMART_APPLICATION_SPEC.md',
      'ETHIOPIA-SMART-NATIONS-X-DOCUMENTATION.md',
      'INSTALLATION.md',
      'CROSS_PLATFORM_PWA_GUIDE.md',
      'STUDENT_PROTECTION_ARCHITECTURE.md',
      'src/App.tsx',
      'server/src/index.ts',
      'server/src/postgres.ts',
      'server/src/postgresStore.ts',
      'server/sql/run-migrations.mjs',
      'server/sql/migrations/018_app_state_persistence.sql',
      'server/src/scripts/importJsonToPostgres.ts',
      'public/icon.svg',
      'docs/API.md',
      'mobile/android/build.gradle.kts',
      'services/drogon_infinity/CMakeLists.txt',
      'tests/student_persistence_and_sync.test.ts',
    ]) {
      assert.ok(names.has(requiredRoot), `Expected flat ZIP root to contain ${requiredRoot}`);
    }

    assert.equal([...names].some((n) => n.startsWith('node_modules/') || n.startsWith('data/')), false);
    assert.equal(names.has('.env'), false);
  });
});
