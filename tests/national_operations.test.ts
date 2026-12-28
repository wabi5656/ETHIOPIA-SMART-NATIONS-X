import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-nat-ops-test-'));

let server: Server;
let baseUrl = '';
let dbModule: typeof import('../server/src/db.ts');
let authModule: typeof import('../server/src/auth.ts');

async function jsonRequest<T = Record<string, unknown>>(
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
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
  process.chdir(tempDir);
  dbModule = await import('../server/src/db.ts');
  authModule = await import('../server/src/auth.ts');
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

describe('National Operations Coordination API (/api/national-operations)', () => {
  let citizenToken = '';
  let adminToken = '';
  let createdId = '';

  it('blocks unauthenticated requests with 401', async () => {
    const res = await jsonRequest('/national-operations');
    assert.equal(res.status, 401);
  });

  it('registers a citizen and issues a national admin token', async () => {
    const reg = await jsonRequest<{ token: string }>('/auth/register', {
      method: 'POST',
      body: {
        username: 'ops.citizen',
        email: 'ops.citizen@esnx.test',
        password: 'Oromia#Field!2026',
        fullName: 'Tola Gemechu',
        role: 'citizen',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.data));
    citizenToken = reg.data.token;

    adminToken = authModule.issueSessionToken('national_admin', undefined, true, {
      sub: 'admin-ops-test',
      name: 'National Coordinator',
      username: 'coord.admin',
    });
  });

  it('validates required fields and supported sectors', async () => {
    const badSector = await jsonRequest('/national-operations', {
      method: 'POST',
      token: citizenToken,
      body: {
        sector: 'unknown-sector',
        title: 'Test',
        description: 'Desc',
        region: 'Oromia',
        location: 'Adama',
      },
    });
    assert.equal(badSector.status, 400);

    const missingFields = await jsonRequest('/national-operations', {
      method: 'POST',
      token: citizenToken,
      body: { sector: 'water', title: 'Only title' },
    });
    assert.equal(missingFields.status, 400);
  });

  it('creates an operational record starting as submitted and audits it', async () => {
    const res = await jsonRequest<{
      record: { id: string; status: string; sector: string; priority: string };
    }>('/national-operations', {
      method: 'POST',
      token: citizenToken,
      body: {
        sector: 'water',
        title: 'Rural borehole pump inspection',
        description: 'Pump pressure dropped in kebele 02.',
        region: 'Oromia',
        location: 'East Shewa - Adama',
        priority: 'high',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.record.status, 'submitted');
    assert.equal(res.data.record.sector, 'water');
    assert.equal(res.data.record.priority, 'high');
    createdId = res.data.record.id;

    const db = dbModule.readDb();
    assert.ok(
      db.auditLogs.some((a) => a.action === 'national_operations.created' && a.entityId === createdId),
    );
  });

  it('blocks non-admin status transitions with 403', async () => {
    const res = await jsonRequest(`/national-operations/${createdId}/status`, {
      method: 'PATCH',
      token: citizenToken,
      body: { status: 'approved' },
    });
    assert.equal(res.status, 403);
  });

  it('allows national_admin to update status, filters list, and persists across cache reset', async () => {
    const update = await jsonRequest<{ record: { status: string; reviewedByName: string } }>(
      `/national-operations/${createdId}/status`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'in_progress', note: 'Dispatched regional water engineers.' },
      },
    );
    assert.equal(update.status, 200);
    assert.equal(update.data.record.status, 'in_progress');
    assert.equal(update.data.record.reviewedByName, 'National Coordinator');

    // Simulate server restart by clearing cached DB
    dbModule.resetDbCacheForTests();

    const list = await jsonRequest<{
      records: Array<{ id: string; status: string }>;
      summary: { total: number; byStatus: Record<string, number> };
      sectors: string[];
    }>('/national-operations?sector=water&status=in_progress', {
      token: adminToken,
    });
    assert.equal(list.status, 200);
    assert.equal(list.data.sectors.length, 18);
    assert.equal(list.data.records.length, 1);
    assert.equal(list.data.records[0].id, createdId);
    assert.equal(list.data.summary.byStatus.in_progress, 1);

    const db = dbModule.readDb();
    assert.ok(
      db.auditLogs.some(
        (a) => a.action === 'national_operations.status_changed' && a.entityId === createdId,
      ),
    );
  });
});
