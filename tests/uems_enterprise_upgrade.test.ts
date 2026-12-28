import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-enterprise-upgrade-test-'));

let server: Server;
let baseUrl = '';
let ownerToken = '';
let nonOwnerAdminToken = '';
let schoolAdminToken = '';
let teacherToken = '';
let school1Id = '';
let school2Id = '';
let studentId = '';
let staffCode = '';
let dbModuleRef: typeof import('../server/src/db.ts');

async function reqJson<T = Record<string, unknown>>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; headers: Headers; data: T; text: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = {} as T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    // non-JSON response (e.g., file download)
  }
  return { status: res.status, headers: res.headers, data, text };
}

before(async () => {
  process.chdir(tempDir);
  const { apiRouter } = await import('../server/src/index.ts');
  const dbModule = await import('../server/src/db.ts');
  const authModule = await import('../server/src/auth.ts');
  dbModuleRef = dbModule;

  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  dbModule.resetDbCacheForTests();
  const db = dbModule.readDb();
  school1Id = db.schools[0].id;
  school2Id = db.schools[1]?.id || 'sch-other';
  studentId = db.students[0].id;
  staffCode = db.teachers[0]?.staffCode || 'TCH-001';

  ownerToken = authModule.issueSessionToken('national_admin', undefined, true, {
    sub: 'ent-owner-1',
    name: 'Global Platform Owner',
    username: 'uems.owner',
    ownerVerified: true,
  });
  nonOwnerAdminToken = authModule.issueSessionToken('national_admin', undefined, true, {
    sub: 'ent-nonowner-1',
    name: 'Regional Delegate Admin',
    username: 'delegate.admin',
    ownerVerified: false,
  });
  schoolAdminToken = authModule.issueSessionToken('school_admin', school1Id, false, {
    sub: 'ent-schooladmin-1',
    name: 'School 1 Admin',
    username: 'school1.admin',
    ownerVerified: false,
  });
  teacherToken = authModule.issueSessionToken('teacher', school1Id, false, {
    sub: 'ent-teacher-1',
    name: 'Teacher Gemechu',
    username: 'teacher.gemechu',
    ownerVerified: false,
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('UEMS Enterprise — Cybersecurity, Auth Hardening & Audit Hash Chain', () => {
  it('blocks self-registration privilege escalation to national_admin', async () => {
    const attempt = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        username: 'attacker.user',
        fullName: 'Attacker Account',
        email: 'attacker@example.org',
        password: 'StrongPassword#2026',
        role: 'national_admin',
      },
    });
    assert.equal(attempt.status, 403);
  });

  it('triggers temporary login lockout after 5 consecutive invalid attempts', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 6; i += 1) {
      const res = await reqJson('/api/auth/login', {
        method: 'POST',
        body: {
          username: 'lockout.target.user',
          password: 'WrongPassword!123',
        },
      });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);

    const monitoring = await reqJson<{
      security: { failedLoginAttempts: number; lockedAccountsCount: number; auditChain: { valid: boolean } };
      ownerVerified: boolean;
    }>('/api/enterprise/monitoring', { token: ownerToken });
    assert.equal(monitoring.status, 200);
    assert.equal(monitoring.data.ownerVerified, true);
    assert.ok(monitoring.data.security.failedLoginAttempts >= 5);
    assert.ok(monitoring.data.security.lockedAccountsCount >= 1);
    assert.equal(monitoring.data.security.auditChain.valid, true);
  });

  it('verifies immutable SHA-256 audit hash chain and detects tampering', async () => {
    const db = dbModuleRef.readDb();
    dbModuleRef.appendAudit(
      db,
      'Global Platform Owner',
      'national_admin',
      'enterprise.audit_self_check',
      'security',
      'chain-check',
      'Initial hash-chained verification entry',
      'national',
    );
    dbModuleRef.writeDb(db);

    const okCheck = await reqJson<{ valid: boolean; checkedEntries: number }>(
      '/api/enterprise/audit/verify',
      { token: ownerToken },
    );
    assert.equal(okCheck.status, 200);
    assert.equal(okCheck.data.valid, true);
    assert.ok(okCheck.data.checkedEntries >= 1);

    const tamperedLogs = db.auditLogs.map((entry, idx) =>
      idx === 0 ? { ...entry, action: 'tampered.action' } : entry,
    );
    const tampered = dbModuleRef.verifyAuditChain(tamperedLogs);
    assert.equal(tampered.valid, false);
  });
});

describe('UEMS Enterprise — Multi-Tenant Admin Isolation, Profile Controls & Backups', () => {
  it('blocks school_admin from assigning top-level institution_admin or touching another school', async () => {
    const escalateTier = await reqJson('/api/enterprise/institution-admins', {
      method: 'POST',
      token: schoolAdminToken,
      body: {
        schoolId: school1Id,
        username: 'fake.head',
        fullName: 'Unauthorized Head',
        adminTier: 'institution_admin',
      },
    });
    assert.equal(escalateTier.status, 403);

    const crossSchool = await reqJson('/api/enterprise/institution-admins', {
      method: 'POST',
      token: schoolAdminToken,
      body: {
        schoolId: school2Id,
        username: 'other.school.asst',
        fullName: 'Cross Tenant Assistant',
        adminTier: 'assistant_admin',
      },
    });
    assert.equal(crossSchool.status, 403);

    const allowedOwner = await reqJson<{ admin: { id: string; adminTier: string } }>(
      '/api/enterprise/institution-admins',
      {
        method: 'POST',
        token: ownerToken,
        body: {
          schoolId: school1Id,
          username: 'real.school.head',
          fullName: 'Authorized School Head',
          adminTier: 'institution_admin',
        },
      },
    );
    assert.equal(allowedOwner.status, 201);
    assert.equal(allowedOwner.data.admin.adminTier, 'institution_admin');
  });

  it('restricts profile menu permission toggles strictly to verified Global Platform Owner', async () => {
    const nonOwnerAttempt = await reqJson('/api/enterprise/profile-menu-permissions/backup_recovery', {
      method: 'PUT',
      token: nonOwnerAdminToken,
      body: { enabledGlobally: false },
    });
    assert.equal(nonOwnerAttempt.status, 403);

    const ownerUpdate = await reqJson<{ permission: { menuKey: string; enabledGlobally: boolean } }>(
      '/api/enterprise/profile-menu-permissions/backup_recovery',
      {
        method: 'PUT',
        token: ownerToken,
        body: { enabledGlobally: false },
      },
    );
    assert.equal(ownerUpdate.status, 200);
    assert.equal(ownerUpdate.data.permission.enabledGlobally, false);
  });

  it('creates and SHA-256 verifies an enterprise backup snapshot', async () => {
    const nonOwnerCreate = await reqJson('/api/enterprise/backups/create', {
      method: 'POST',
      token: nonOwnerAdminToken,
      body: { label: 'Unauthorized Snapshot' },
    });
    assert.equal(nonOwnerCreate.status, 403);

    const created = await reqJson<{ backup: { id: string; sha256Hash: string } }>(
      '/api/enterprise/backups/create',
      {
        method: 'POST',
        token: ownerToken,
        body: { label: 'Automated Test Snapshot' },
      },
    );
    assert.equal(created.status, 201);
    assert.ok(created.data.backup.sha256Hash.length === 64);

    const verified = await reqJson<{ valid: boolean; expectedHash: string; computedHash: string }>(
      `/api/enterprise/backups/${created.data.backup.id}/verify`,
      {
        method: 'POST',
        token: ownerToken,
      },
    );
    assert.equal(verified.status, 200);
    assert.equal(verified.data.valid, true);
    assert.equal(verified.data.expectedHash, verified.data.computedHash);
  });
});

describe('UEMS Enterprise — Employee ID Verification, Smart Documents & Transcript Drafts', () => {
  it('returns masked preview for Official Employee ID without auto-activating account', async () => {
    const res = await reqJson<{
      found: boolean;
      requiresAdminVerification: boolean;
      securityNotice: string;
      profilePreview: { maskedEmail: string; maskedPhone: string; employeeId: string };
    }>('/api/enterprise/employee-id/verify', {
      method: 'POST',
      body: { employeeId: staffCode },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.found, true);
    assert.equal(res.data.requiresAdminVerification, true);
    assert.match(res.data.securityNotice, /does not activate an account/i);
    assert.match(res.data.profilePreview.maskedEmail, /\*\*\*/);
  });

  it('rejects unsafe extensions, flags duplicate SHA-256 checksums, enforces safe download headers, and never auto-approves transcripts', async () => {
    const rejected = await reqJson('/api/enterprise/documents', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Malware Test',
        fileName: 'payload.exe',
        mimeType: 'application/octet-stream',
      },
    });
    assert.equal(rejected.status, 400);

    const sampleText = 'Student: Chaltu Bekele\nGrade: 11\nMathematics: 94\nPhysics: 89\n';
    const contentBase64 = Buffer.from(sampleText, 'utf-8').toString('base64');

    const first = await reqJson<{
      document: { id: string; version: number };
      duplicateDetected: boolean;
    }>('/api/enterprise/documents', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Official Transcript Copy',
        fileName: 'transcript-chaltu.txt',
        mimeType: 'text/plain',
        category: 'transcript',
        contentBase64,
      },
    });
    assert.equal(first.status, 201);
    assert.equal(first.data.duplicateDetected, false);

    const dup = await reqJson<{ duplicateDetected: boolean; duplicateDocumentId: string }>(
      '/api/enterprise/documents',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          title: 'Duplicate Upload Copy',
          fileName: 'transcript-chaltu-dup.txt',
          mimeType: 'text/plain',
          category: 'transcript',
          contentBase64,
        },
      },
    );
    assert.equal(dup.status, 201);
    assert.equal(dup.data.duplicateDetected, true);
    assert.equal(dup.data.duplicateDocumentId, first.data.document.id);

    const download = await reqJson(`/api/enterprise/documents/${first.data.document.id}/download`, {
      token: teacherToken,
    });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition') || '', /^attachment;/i);
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff');

    const extract = await reqJson<{
      autoApproved: boolean;
      verificationStatus: string;
      draft: { requiresHumanVerification: boolean; subjects: Array<{ subject: string; score: string }> };
    }>(`/api/enterprise/documents/${first.data.document.id}/extract-transcript`, {
      method: 'POST',
      token: teacherToken,
      body: {},
    });
    assert.equal(extract.status, 200);
    assert.equal(extract.data.autoApproved, false);
    assert.equal(extract.data.draft.requiresHumanVerification, true);
    assert.equal(extract.data.verificationStatus, 'pending_verification');
    assert.ok(extract.data.draft.subjects.length >= 2);
  });
});

describe('UEMS Enterprise — Smart Attendance ID Security & Developer Portal Pipeline', () => {
  it('flags identity mismatches neutrally without auto-blocking and updates investigation workflow', async () => {
    const mismatch = await reqJson<{
      verified: boolean;
      status: string;
      autoBlockedOrAccused: boolean;
      audioMessage: { en: string; om: string; am: string };
      investigation: { id: string; status: string };
    }>('/api/enterprise/attendance/check-identity', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId,
        classroomName: 'Grade 10 - Room A',
        schoolId: school1Id,
        detectedIssueType: 'card_owner_mismatch',
      },
    });
    assert.equal(mismatch.status, 202);
    assert.equal(mismatch.data.verified, false);
    assert.equal(mismatch.data.status, 'PENDING_IDENTITY_VERIFICATION');
    assert.equal(mismatch.data.autoBlockedOrAccused, false);
    assert.ok(mismatch.data.audioMessage.en && mismatch.data.audioMessage.om && mismatch.data.audioMessage.am);
    assert.equal(mismatch.data.investigation.status, 'new_alert');

    const updated = await reqJson<{ investigation: { status: string; investigationResult: string } }>(
      `/api/enterprise/identity-investigations/${mismatch.data.investigation.id}`,
      {
        method: 'PATCH',
        token: schoolAdminToken,
        body: { status: 'resolved', investigationResult: 'Student picked up sibling card accidentally.' },
      },
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.data.investigation.status, 'resolved');
  });

  it('enforces owner-gated 10-stage developer release pipeline, emits multilingual notification, and supports safe rollback', async () => {
    const created = await reqJson<{ feature: { id: string; stage: string } }>(
      '/api/enterprise/developer/features',
      {
        method: 'POST',
        token: schoolAdminToken,
        body: {
          featureCode: 'SMART-QUIZ-LAB',
          name: 'Smart Quiz Lab',
          description: 'Interactive classroom quiz sync with offline caching.',
          versionNumber: '1.2.0',
          previousVersion: '1.1.0',
          targetScope: 'all_users',
        },
      },
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.feature.stage, 'feature_submitted');

    const featId = created.data.feature.id;

    // Non-owner cannot advance to production/final approval stages
    const blockedFinal = await reqJson(`/api/enterprise/developer/features/${featId}/advance`, {
      method: 'POST',
      token: nonOwnerAdminToken,
      body: { targetStage: 'final_approval' },
    });
    assert.equal(blockedFinal.status, 403);

    const blockedActivate = await reqJson(`/api/enterprise/developer/features/${featId}/advance`, {
      method: 'POST',
      token: nonOwnerAdminToken,
      body: { targetStage: 'feature_activation' },
    });
    assert.equal(blockedActivate.status, 403);

    // Verified Global Owner activates the feature
    const activated = await reqJson<{ feature: { stage: string; activationStatus: string } }>(
      `/api/enterprise/developer/features/${featId}/advance`,
      {
        method: 'POST',
        token: ownerToken,
        body: { targetStage: 'feature_activation', note: 'Approved after full review.' },
      },
    );
    assert.equal(activated.status, 200);
    assert.equal(activated.data.feature.stage, 'feature_activation');
    assert.equal(activated.data.feature.activationStatus, 'active');

    // Multilingual notification generated
    const db = dbModuleRef.readDb();
    assert.ok(db.notifications.some((n) => n.title.includes('Smart Quiz Lab')));

    // Safe rollback succeeds
    const rolledBack = await reqJson<{ feature: { activationStatus: string } }>(
      `/api/enterprise/developer/features/${featId}/rollback`,
      {
        method: 'POST',
        token: ownerToken,
        body: { reason: 'Post-release smoke test revert', force: true },
      },
    );
    assert.equal(rolledBack.status, 200);
    assert.equal(rolledBack.data.feature.activationStatus, 'rolled_back');

    const explore = await reqJson<{ features: Array<{ featureCode: string }> }>(
      '/api/enterprise/developer/explore?q=Smart%20Quiz',
    );
    assert.equal(explore.status, 200);
    assert.ok(explore.data.features.some((f) => f.featureCode === 'SMART-QUIZ-LAB'));
  });
});
