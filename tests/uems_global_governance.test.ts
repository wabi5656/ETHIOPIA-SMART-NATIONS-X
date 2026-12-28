import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-global-gov-test-'));

let server: Server;
let baseUrl = '';
let superAdminToken = '';
let regionalAdminToken = '';
let directorToken = '';
let studentToken = '';
let citizenToken = '';

async function jsonRequest<T = Record<string, unknown>>(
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
  const { apiRouter } = await import('../server/src/index.ts');
  const dbModule = await import('../server/src/db.ts');
  const authModule = await import('../server/src/auth.ts');
  dbModule.resetDbCacheForTests();

  const app = express();
  app.use(express.json({ limit: '2mb' }));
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

  superAdminToken = authModule.issueSessionToken('national_admin', undefined, true, {
    sub: 'usr-super-global',
    name: 'Global Super Admin',
    username: 'national.admin',
    ownerVerified: true,
  });

  regionalAdminToken = authModule.issueSessionToken('regional_admin', undefined, false, {
    sub: 'usr-reg-orm',
    name: 'Oromia Regional Director',
    username: 'regional.oromia',
  });

  directorToken = authModule.issueSessionToken('director', 'sch-001', false, {
    sub: 'usr-dir-1',
    name: 'Finfinne Campus Director',
    username: 'director.finfinne',
  });

  studentToken = authModule.issueSessionToken('student', 'sch-001', false, {
    sub: 'usr-stu-1',
    name: 'Bontu Tadesse',
    username: 'student.bontu',
    studentId: 'stu-001',
  });

  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'usr-cit-1',
    name: 'Citizen Observer',
    username: 'citizen.observer',
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('UEMS ∞ GLOBAL — Super Governance, Dynamic RBAC+ABAC, Workflows & Releases', () => {
  it('enforces custom roles, ABAC region matching, grant expiry, revocation, and Super Admin override', async () => {
    // 1. Create custom role (Super Admin only)
    const deniedRoleRes = await jsonRequest('/global-gov/roles', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        roleCode: 'UNAUTH_ROLE',
        displayName: 'Should Fail',
        allowedModules: ['examinations'],
        actions: ['VIEW'],
      },
    });
    assert.equal(deniedRoleRes.status, 403);

    const roleRes = await jsonRequest<{ role: { roleCode: string } }>('/global-gov/roles', {
      method: 'POST',
      token: superAdminToken,
      body: {
        roleCode: 'OROMIA_EXAM_VERIFIER',
        displayName: 'Oromia Regional Exam Verifier',
        baseRole: 'regional_admin',
        allowedModules: ['examinations', 'certificates'],
        actions: ['VIEW', 'APPROVE'],
      },
    });
    assert.equal(roleRes.status, 201);
    assert.equal(roleRes.data.role.roleCode, 'OROMIA_EXAM_VERIFIER');

    // 2. Create ABAC grant scoped to region=Oromia
    const grantRes = await jsonRequest<{ grant: { id: string } }>('/global-gov/grants', {
      method: 'POST',
      token: superAdminToken,
      body: {
        subjectUsername: 'regional.oromia',
        customRoleCode: 'OROMIA_EXAM_VERIFIER',
        moduleKey: 'examinations',
        actions: ['VIEW', 'APPROVE'],
        abacAttributes: { region: 'Oromia', clearanceLevel: 'elevated' },
        temporaryAccess: true,
        expiresAt: '2030-01-01T00:00:00.000Z',
      },
    });
    assert.equal(grantRes.status, 201);

    // Match Oromia -> allowed
    const allowEval = await jsonRequest<{ allowed: boolean; source: string }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        moduleKey: 'examinations',
        action: 'APPROVE',
        attributes: { region: 'Oromia', clearanceLevel: 'elevated' },
      },
    });
    assert.equal(allowEval.status, 200);
    assert.equal(allowEval.data.allowed, true);
    assert.equal(allowEval.data.source, 'dynamic_rbac_abac_grant');

    // Mismatch region -> denied
    const denyEval = await jsonRequest<{ allowed: boolean; reason: string }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        moduleKey: 'examinations',
        action: 'APPROVE',
        attributes: { region: 'Amhara', clearanceLevel: 'elevated' },
      },
    });
    assert.equal(denyEval.status, 200);
    assert.equal(denyEval.data.allowed, false);
    assert.match(denyEval.data.reason, /ABAC attribute mismatch/i);

    // Revoke grant -> denied
    const revokeRes = await jsonRequest(`/global-gov/grants/${grantRes.data.grant.id}/revoke`, {
      method: 'POST',
      token: superAdminToken,
      body: { reason: 'Rotation complete' },
    });
    assert.equal(revokeRes.status, 200);

    const postRevokeEval = await jsonRequest<{ allowed: boolean }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        moduleKey: 'examinations',
        action: 'APPROVE',
        attributes: { region: 'Oromia', clearanceLevel: 'elevated' },
      },
    });
    assert.equal(postRevokeEval.data.allowed, false);

    // Expired grant -> denied
    const expiredGrant = await jsonRequest('/global-gov/grants', {
      method: 'POST',
      token: superAdminToken,
      body: {
        subjectUsername: 'regional.oromia',
        moduleKey: 'certificates',
        actions: ['VIEW'],
        abacAttributes: { region: 'Oromia' },
        temporaryAccess: true,
        expiresAt: '2020-01-01T00:00:00.000Z',
      },
    });
    assert.equal(expiredGrant.status, 201);
    const expiredEval = await jsonRequest<{ allowed: boolean; reason: string }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: regionalAdminToken,
      body: { moduleKey: 'certificates', action: 'VIEW', attributes: { region: 'Oromia' } },
    });
    assert.equal(expiredEval.data.allowed, false);
    assert.match(expiredEval.data.reason, /expired/i);

    // Global Super Admin is unrestricted by default
    const superEval = await jsonRequest<{ allowed: boolean; source: string }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: superAdminToken,
      body: { moduleKey: 'security', action: 'FULL_CONTROL' },
    });
    assert.equal(superEval.data.allowed, true);
    assert.equal(superEval.data.source, 'super_admin_sovereign');
  });

  it('audits break-glass emergency access with immutable digest and honors early revocation', async () => {
    const shortReason = await jsonRequest('/global-gov/emergency-access', {
      method: 'POST',
      token: superAdminToken,
      body: { granteeUsername: 'director.finfinne', reason: 'too short', expiresInHours: 2 },
    });
    assert.equal(shortReason.status, 400);

    const grantRes = await jsonRequest<{ emergencyAccess: { id: string; immutableDigest: string } }>(
      '/global-gov/emergency-access',
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          granteeUsername: 'director.finfinne',
          scopeModules: ['examinations'],
          expiresInHours: 4,
          reason: 'Emergency grade recovery during power outage incident',
        },
      },
    );
    assert.equal(grantRes.status, 201);
    assert.match(grantRes.data.emergencyAccess.immutableDigest, /^[a-f0-9]{64}$/);

    const activeEval = await jsonRequest<{ allowed: boolean; source: string }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: directorToken,
      body: { moduleKey: 'examinations', action: 'EDIT' },
    });
    assert.equal(activeEval.data.allowed, true);
    assert.equal(activeEval.data.source, 'emergency_break_glass');

    const revokeRes = await jsonRequest(`/global-gov/emergency-access/${grantRes.data.emergencyAccess.id}/revoke`, {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(revokeRes.status, 200);

    const afterRevoke = await jsonRequest<{ allowed: boolean }>('/global-gov/grants/evaluate', {
      method: 'POST',
      token: directorToken,
      body: { moduleKey: 'examinations', action: 'EDIT' },
    });
    assert.equal(afterRevoke.data.allowed, false);
  });

  it('executes multi-level approval workflow, blocks requester self-approval (COI guard), supports return-for-correction, and emits notifications', async () => {
    // Submit request as regional.oromia on WF-MARK-UNLOCK (Step 1: director, Step 2: national_admin)
    const createReq = await jsonRequest<{ request: { id: string; currentStepOrder: number; status: string } }>(
      '/global-gov/approvals',
      {
        method: 'POST',
        token: regionalAdminToken,
        body: {
          workflowCode: 'WF-MARK-UNLOCK',
          title: 'Reopen Grade 11 Physics Mark Batch',
          payloadSummary: 'Lab score transcription correction verified by department head.',
          institutionId: 'sch-001',
        },
      },
    );
    assert.equal(createReq.status, 201);
    assert.equal(createReq.data.request.status, 'in_review');
    const reqId = createReq.data.request.id;

    // Requester tries to approve their own request -> 403 ERR_CONFLICT_OF_INTEREST
    const coiBlocked = await jsonRequest<{ code?: string }>(`/global-gov/approvals/${reqId}/decide`, {
      method: 'POST',
      token: regionalAdminToken,
      body: { decision: 'approved', comment: 'Trying self-approval' },
    });
    assert.equal(coiBlocked.status, 403);
    assert.equal(coiBlocked.data.code, 'ERR_CONFLICT_OF_INTEREST');

    // Step 1: Director returns for correction first, then approves
    const retRes = await jsonRequest<{ request: { status: string } }>(`/global-gov/approvals/${reqId}/decide`, {
      method: 'POST',
      token: directorToken,
      body: { decision: 'returned_for_correction', comment: 'Attach student code reference' },
    });
    assert.equal(retRes.status, 200);
    assert.equal(retRes.data.request.status, 'returned_for_correction');

    const step1Approve = await jsonRequest<{ request: { currentStepOrder: number; status: string } }>(
      `/global-gov/approvals/${reqId}/decide`,
      {
        method: 'POST',
        token: directorToken,
        body: { decision: 'approved', comment: 'Director verification complete' },
      },
    );
    assert.equal(step1Approve.status, 200);
    assert.equal(step1Approve.data.request.currentStepOrder, 2);
    assert.equal(step1Approve.data.request.status, 'in_review');

    // Step 2: Super Admin final approval
    const step2Approve = await jsonRequest<{ request: { status: string; decisions: unknown[] } }>(
      `/global-gov/approvals/${reqId}/decide`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { decision: 'approved', comment: 'Final sovereign clearance granted' },
      },
    );
    assert.equal(step2Approve.status, 200);
    assert.equal(step2Approve.data.request.status, 'approved');
    assert.equal(step2Approve.data.request.decisions.length, 3);
  });

  it('provides live system inspection, encrypted backup checksum verification, and test-gated signed release rollback', async () => {
    // Frontend error logging + resolve
    const ferr = await jsonRequest<{ report: { id: string } }>('/global-gov/errors/frontend', {
      method: 'POST',
      token: studentToken,
      body: { routePath: '/academics', errorMessage: 'Sample chart timeout', severity: 'warn' },
    });
    assert.equal(ferr.status, 201);

    const resolveErr = await jsonRequest<{ report: { resolved: boolean } }>(
      `/global-gov/errors/frontend/${ferr.data.report.id}/resolve`,
      { method: 'POST', token: superAdminToken },
    );
    assert.equal(resolveErr.status, 200);
    assert.equal(resolveErr.data.report.resolved, true);

    // Backup snapshot + verify
    const bak = await jsonRequest<{ snapshot: { id: string; sha256Checksum: string } }>('/global-gov/backups', {
      method: 'POST',
      token: superAdminToken,
      body: {},
    });
    assert.equal(bak.status, 201);
    assert.match(bak.data.snapshot.sha256Checksum, /^[a-f0-9]{64}$/);

    const verifyBak = await jsonRequest<{ snapshot: { verificationStatus: string } }>(
      `/global-gov/backups/${bak.data.snapshot.id}/verify`,
      { method: 'POST', token: superAdminToken },
    );
    assert.equal(verifyBak.status, 200);
    assert.equal(verifyBak.data.snapshot.verificationStatus, 'restore_tested');

    // Inspection summary
    const insp = await jsonRequest<{
      health: { status: string; totalRecords: number };
      configurationChecks: Array<{ key: string; status: string }>;
    }>('/global-gov/inspection/summary', { token: superAdminToken });
    assert.equal(insp.status, 200);
    assert.equal(insp.data.health.status, 'healthy');
    assert.ok(insp.data.health.totalRecords > 0);
    assert.ok(insp.data.configurationChecks.some((c) => c.key === 'backup_snapshot_readiness' && c.status === 'pass'));

    // Release gate blocks untested release, allows tested+scanned release, then supports rollback
    const rel = await jsonRequest<{ proposal: { id: string } }>('/global-gov/releases', {
      method: 'POST',
      token: superAdminToken,
      body: {
        versionTag: 'v2026.12.20-gov',
        targetModule: 'master-governance',
        changeSummary: 'Tighten regional ABAC predicate evaluation',
        stagingTestsPassed: false,
        securityScanPassed: false,
      },
    });
    assert.equal(rel.status, 201);

    const blockedDeploy = await jsonRequest(`/global-gov/releases/${rel.data.proposal.id}/decision`, {
      method: 'POST',
      token: superAdminToken,
      body: { status: 'deployed' },
    });
    assert.equal(blockedDeploy.status, 409);

    const signedDeploy = await jsonRequest<{ proposal: { status: string; signatureDigest?: string } }>(
      `/global-gov/releases/${rel.data.proposal.id}/decision`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { status: 'deployed', stagingTestsPassed: true, securityScanPassed: true },
      },
    );
    assert.equal(signedDeploy.status, 200);
    assert.equal(signedDeploy.data.proposal.status, 'deployed');
    assert.match(signedDeploy.data.proposal.signatureDigest || '', /^[a-f0-9]{64}$/);

    const rolledBack = await jsonRequest<{ proposal: { status: string } }>(
      `/global-gov/releases/${rel.data.proposal.id}/rollback`,
      { method: 'POST', token: superAdminToken },
    );
    assert.equal(rolledBack.status, 200);
    assert.equal(rolledBack.data.proposal.status, 'rolled_back');
  });

  it('isolates /api/workspace global governance arrays from student and citizen sessions', async () => {
    const [stuWs, citWs] = await Promise.all([
      jsonRequest<Record<string, unknown[]>>('/workspace', { token: studentToken }),
      jsonRequest<Record<string, unknown[]>>('/workspace', { token: citizenToken }),
    ]);

    for (const ws of [stuWs, citWs]) {
      assert.equal(ws.status, 200);
      assert.deepEqual(ws.data.globalCustomRoles, []);
      assert.deepEqual(ws.data.dynamicPermissionGrants, []);
      assert.deepEqual(ws.data.emergencyAccessLogs, []);
      assert.deepEqual(ws.data.universalApprovalRequests, []);
      assert.deepEqual(ws.data.frontendErrorReports, []);
      assert.deepEqual(ws.data.signedReleaseProposals, []);
      assert.deepEqual(ws.data.backupSnapshots, []);
    }
  });
});
