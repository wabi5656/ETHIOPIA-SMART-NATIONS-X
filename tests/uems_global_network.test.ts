import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-global-network-test-'));

let server: Server;
let baseUrl = '';
let adminToken = '';
let teacherToken = '';
let studentToken = '';
let citizenToken = '';
let schoolId = '';
let studentId = '';
let studentName = '';

async function reqJson<T = Record<string, unknown>>(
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
  const text = await res.text();
  let data = {} as T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    // non-JSON
  }
  return { status: res.status, data };
}

before(async () => {
  process.chdir(tempDir);
  const { apiRouter } = await import('../server/src/index.ts');
  const dbModule = await import('../server/src/db.ts');
  const authModule = await import('../server/src/auth.ts');

  const app = express();
  app.use(express.json({ limit: '2mb' }));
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
  schoolId = db.schools[0].id;
  studentId = db.students[0].id;
  studentName = db.students[0].fullName;

  adminToken = authModule.issueSessionToken('national_admin', undefined, false, {
    sub: 'glb-admin-1',
    name: 'Global National Admin',
    username: 'glb.admin',
  });
  teacherToken = authModule.issueSessionToken('teacher', schoolId, false, {
    sub: 'glb-teacher-1',
    name: 'Global Teacher Tolosa',
    username: 'glb.teacher',
  });
  studentToken = authModule.issueSessionToken('student', schoolId, false, {
    sub: 'glb-student-1',
    name: studentName,
    username: 'glb.student',
    studentId,
  });
  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'glb-citizen-1',
    name: 'Global Citizen Chaltu',
    username: 'glb.citizen',
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('UEMS ∞ GLOBAL — Overview & Multi-Region Control Plane', () => {
  it('returns 7 divisions, 20 AI roles, 7 regions, and honest runtimeDisclosure', async () => {
    const res = await reqJson<{
      divisions: Array<{ code: string; name: string }>;
      aiRoles: Array<{ id: number; name: string; taskType: string }>;
      regions: Array<{ id: string; status: string }>;
      runtimeDisclosure: string;
    }>('/api/global-network/overview');

    assert.equal(res.status, 200);
    assert.equal(res.data.divisions.length, 7);
    assert.equal(res.data.aiRoles.length, 20);
    assert.equal(res.data.regions.length, 7);
    assert.match(res.data.runtimeDisclosure, /single-node/i);
  });

  it('enforces global admin RBAC on region policy updates', async () => {
    const teacherAttempt = await reqJson('/api/global-network/regions/middle-east', {
      method: 'PUT',
      token: teacherToken,
      body: { crossRegionExchange: false },
    });
    assert.equal(teacherAttempt.status, 403);

    const citizenAttempt = await reqJson('/api/global-network/regions/middle-east', {
      method: 'PUT',
      token: citizenToken,
      body: { crossRegionExchange: false },
    });
    assert.equal(citizenAttempt.status, 403);

    const adminUpdate = await reqJson<{
      region: { id: string; crossRegionExchange: boolean; targetRtoMinutes: number };
    }>('/api/global-network/regions/middle-east', {
      method: 'PUT',
      token: adminToken,
      body: {
        crossRegionExchange: false,
        targetRtoMinutes: 45,
        dataResidencyPolicy: 'Strict GCC residency with opt-in exchange.',
      },
    });
    assert.equal(adminUpdate.status, 200);
    assert.equal(adminUpdate.data.region.id, 'middle-east');
    assert.equal(adminUpdate.data.region.crossRegionExchange, false);
    assert.equal(adminUpdate.data.region.targetRtoMinutes, 45);
  });
});

describe('UEMS ∞ GLOBAL — Institutional Directory & Verifiable Credentials', () => {
  it('registers institution, blocks duplicate code (409), and verifies by global admin', async () => {
    const createPayload = {
      institutionCode: 'KE-STRATH-01',
      name: 'Strathmore STEM Academy',
      institutionType: 'university',
      countryCode: 'KE',
      countryName: 'Kenya',
      regionId: 'africa',
      city: 'Nairobi',
      websiteUrl: 'https://example.edu/strathmore',
    };

    const created = await reqJson<{
      institution: { id: string; institutionCode: string; verificationStatus: string };
    }>('/api/global-network/institutions', {
      method: 'POST',
      token: adminToken,
      body: createPayload,
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.institution.verificationStatus, 'pending');

    const dup = await reqJson('/api/global-network/institutions', {
      method: 'POST',
      token: adminToken,
      body: createPayload,
    });
    assert.equal(dup.status, 409);

    const verified = await reqJson<{
      institution: { verificationStatus: string; verifiedBy: string };
    }>(`/api/global-network/institutions/${created.data.institution.id}/verify`, {
      method: 'POST',
      token: adminToken,
      body: { status: 'verified' },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.data.institution.verificationStatus, 'verified');
    assert.ok(verified.data.institution.verifiedBy);
  });

  it('issues, verifies, detects tampering, and revokes W3C-compatible verifiable credentials', async () => {
    const issued = await reqJson<{
      credential: {
        id: string;
        credentialCode: string;
        title: string;
        signatureHex: string;
        status: string;
      };
    }>('/api/global-network/credentials/issue', {
      method: 'POST',
      token: teacherToken,
      body: {
        subjectId: studentId,
        subjectName: studentName,
        credentialType: 'EducationPassport',
        title: 'Global Grade 12 STEM Passport',
        regionId: 'africa',
      },
    });
    assert.equal(issued.status, 201);
    assert.equal(issued.data.credential.status, 'active');
    const vc = issued.data.credential;

    const validCheck = await reqJson<{ valid: boolean; signatureValid: boolean; revoked: boolean }>(
      '/api/global-network/credentials/verify',
      {
        method: 'POST',
        body: { credentialCode: vc.credentialCode },
      },
    );
    assert.equal(validCheck.status, 200);
    assert.equal(validCheck.data.valid, true);
    assert.equal(validCheck.data.signatureValid, true);
    assert.equal(validCheck.data.revoked, false);

    const tamperedCheck = await reqJson<{ valid: boolean; signatureValid: boolean }>(
      '/api/global-network/credentials/verify',
      {
        method: 'POST',
        body: {
          envelope: {
            ...vc,
            title: 'Tampered Honors Diploma',
          },
        },
      },
    );
    assert.equal(tamperedCheck.status, 200);
    assert.equal(tamperedCheck.data.valid, false);
    assert.equal(tamperedCheck.data.signatureValid, false);

    const revoked = await reqJson<{ credential: { status: string } }>(
      `/api/global-network/credentials/${vc.id}/revoke`,
      {
        method: 'POST',
        token: adminToken,
        body: { reason: 'Superseded by updated record' },
      },
    );
    assert.equal(revoked.status, 200);
    assert.equal(revoked.data.credential.status, 'revoked');

    const postRevoke = await reqJson<{ valid: boolean; revoked: boolean }>(
      '/api/global-network/credentials/verify',
      {
        method: 'POST',
        body: { credentialCode: vc.credentialCode },
      },
    );
    assert.equal(postRevoke.status, 200);
    assert.equal(postRevoke.data.valid, false);
    assert.equal(postRevoke.data.revoked, true);
  });
});

describe('UEMS ∞ GLOBAL — Interoperability, Webhooks, Privacy & Analytics', () => {
  it('enforces RBAC on OneRoster projections and exposes OpenAPI 3.1 + LTI metadata', async () => {
    const citizenOrgs = await reqJson('/api/global-network/oneroster/orgs', { token: citizenToken });
    assert.equal(citizenOrgs.status, 403);

    const citizenUsers = await reqJson('/api/global-network/oneroster/users', { token: citizenToken });
    assert.equal(citizenUsers.status, 403);

    const staffOrgs = await reqJson<{ orgs: Array<{ sourcedId: string }> }>(
      '/api/global-network/oneroster/orgs',
      { token: teacherToken },
    );
    assert.equal(staffOrgs.status, 200);
    assert.ok(staffOrgs.data.orgs.length >= 1);

    const adminUsers = await reqJson<{ users: Array<{ role: string }> }>(
      '/api/global-network/oneroster/users',
      { token: adminToken },
    );
    assert.equal(adminUsers.status, 200);
    assert.ok(adminUsers.data.users.length >= 1);

    const openapi = await reqJson<{ openapi: string; paths: Record<string, unknown> }>(
      '/api/global-network/openapi.json',
    );
    assert.equal(openapi.status, 200);
    assert.equal(openapi.data.openapi, '3.1.0');
    assert.ok(openapi.data.paths['/global-network/credentials/verify']);

    const lti = await reqJson<{ standard: string; issuer: string }>(
      '/api/global-network/lti/metadata',
    );
    assert.equal(lti.status, 200);
    assert.match(lti.data.standard, /LTI 1\.3/);
    assert.ok(lti.data.issuer);
  });

  it('blocks SSRF webhook targets, hashes signing secret, and allows deletion', async () => {
    for (const badUrl of [
      'http://example.org/hook',
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
    ]) {
      const blocked = await reqJson('/api/global-network/webhooks', {
        method: 'POST',
        token: adminToken,
        body: { label: 'Bad Hook', targetUrl: badUrl },
      });
      assert.equal(blocked.status, 400, `Expected SSRF block for ${badUrl}`);
    }

    const created = await reqJson<{
      webhook: { id: string; signingSecretHash?: string; secretPrefix: string };
      signingSecretShownOnce: string;
    }>('/api/global-network/webhooks', {
      method: 'POST',
      token: adminToken,
      body: {
        label: 'Partner SIS Sync',
        targetUrl: 'https://example.org/uems-webhook',
        eventTopics: ['credential.issued'],
      },
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.signingSecretShownOnce.startsWith('whsec_'));
    assert.equal(created.data.webhook.signingSecretHash, undefined);

    const list = await reqJson<{
      webhooks: Array<{ id: string; signingSecretHash?: string }>;
    }>('/api/global-network/webhooks', { token: adminToken });
    assert.equal(list.status, 200);
    const saved = list.data.webhooks.find((w) => w.id === created.data.webhook.id);
    assert.ok(saved);
    assert.equal(saved.signingSecretHash, undefined);

    const wsAdmin = await reqJson<{
      globalNetwork?: { webhooks?: Array<{ id: string; signingSecretHash?: string }> };
    }>('/api/workspace', { token: adminToken });
    assert.equal(wsAdmin.status, 200);
    const wsHook = wsAdmin.data.globalNetwork?.webhooks?.find((w) => w.id === created.data.webhook.id);
    if (wsHook?.signingSecretHash !== undefined) {
      assert.equal(wsHook.signingSecretHash, '[REDACTED]');
    }

    const del = await reqJson<{ ok: boolean; deletedId: string }>(
      `/api/global-network/webhooks/${created.data.webhook.id}`,
      { method: 'DELETE', token: adminToken },
    );
    assert.equal(del.status, 200);
    assert.equal(del.data.ok, true);
  });

  it('enforces minor-protection consent guard, exports personal data, and records retention request', async () => {
    const blockedMinor = await reqJson('/api/global-network/privacy/consent', {
      method: 'PUT',
      token: studentToken,
      body: {
        isMinor: true,
        allowCrossRegionExchange: true,
        guardianVerified: false,
      },
    });
    assert.equal(blockedMinor.status, 403);

    const allowedMinor = await reqJson<{
      consent: { allowCrossRegionExchange: boolean; guardianVerified: boolean };
    }>('/api/global-network/privacy/consent', {
      method: 'PUT',
      token: studentToken,
      body: {
        isMinor: true,
        allowCrossRegionExchange: true,
        guardianVerified: true,
        dataResidencyRegion: 'africa',
      },
    });
    assert.equal(allowedMinor.status, 200);
    assert.equal(allowedMinor.data.consent.allowCrossRegionExchange, true);

    const exportBundle = await reqJson<{
      dataController: string;
      accountSummary: { userId: string };
    }>('/api/global-network/privacy/export-me', { token: studentToken });
    assert.equal(exportBundle.status, 200);
    assert.equal(exportBundle.data.dataController, 'UEMS ∞ GLOBAL');
    assert.equal(exportBundle.data.accountSummary.userId, 'glb-student-1');

    const retention = await reqJson<{ request: { id: string; status: string } }>(
      '/api/global-network/privacy/retention-requests',
      {
        method: 'POST',
        token: studentToken,
        body: { requestType: 'export', reason: 'University transfer copy requested' },
      },
    );
    assert.equal(retention.status, 201);
    assert.equal(retention.data.request.status, 'submitted');

    // Citizen workspace projection must not expose other users' consents or webhooks
    const wsCitizen = await reqJson<{
      globalNetwork?: {
        webhooks?: unknown[];
        privacyConsents?: Array<{ userId: string }>;
      };
    }>('/api/workspace', { token: citizenToken });
    assert.equal(wsCitizen.status, 200);
    assert.equal((wsCitizen.data.globalNetwork?.webhooks || []).length, 0);
    assert.equal(
      (wsCitizen.data.globalNetwork?.privacyConsents || []).some((c) => c.userId === 'glb-student-1'),
      false,
    );
  });

  it('returns k-thresholded anonymized analytics without student PII', async () => {
    const res = await reqJson<{
      privacyPolicy: string;
      globalSummary: { totalInstitutions: number; totalCountries: number };
      byRegion: Array<{ regionId: string; privacySuppressed: boolean; verifiedInstitutions: number | null }>;
    }>('/api/global-network/analytics/summary');

    assert.equal(res.status, 200);
    assert.match(res.data.privacyPolicy, /k=2/);
    assert.ok(res.data.globalSummary.totalInstitutions >= 1);
    assert.ok(res.data.byRegion.length === 7);
    assert.ok(res.data.byRegion.some((r) => typeof r.privacySuppressed === 'boolean'));
    const bodyText = JSON.stringify(res.data);
    assert.equal(bodyText.includes(studentName), false, 'Analytics must never leak student PII');
  });
});
