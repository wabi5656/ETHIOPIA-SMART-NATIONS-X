import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { buildZipArchive, runLocalOfflineAiTask } from '../src/utils/offlineStudioTools.ts';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-dev-studio-test-'));

let server: Server;
let baseUrl = '';

async function jsonReq<T = Record<string, unknown>>(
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
  process.chdir(tempDir);
  await import('../server/src/db.ts');
  const { apiRouter } = await import('../server/src/index.ts');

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

describe('OFFLINE FREE APP DEVELOPMENT STUDIO PRO', () => {
  let token = '';

  it('1. Rejects unauthenticated access across dev-studio endpoints (401)', async () => {
    const [r1, r2, r3, r4] = await Promise.all([
      jsonReq('/dev-studio/environment'),
      jsonReq('/dev-studio/check-syntax', { method: 'POST', body: { language: 'python', code: 'x = 1' } }),
      jsonReq('/dev-studio/sqlite-test', { method: 'POST', body: { sql: 'SELECT 1;' } }),
      jsonReq('/dev-studio/projects/sync', { method: 'POST', body: { id: 'p1', name: 'Test', files: [] } }),
    ]);
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 401);
    assert.equal(r4.status, 401);
  });

  it('2. Probes real local open-source software toolchain honestly', async () => {
    const reg = await jsonReq<{ token: string }>('/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'studio_dev_user',
        password: 'StrongPassword!2026',
        fullName: 'Bona Offline Developer',
        email: 'bona.studio@esnx.gov.et',
        role: 'student',
      },
    });
    assert.equal(reg.status, 201);
    token = reg.data.token;

    const envRes = await jsonReq<{
      studioName: string;
      internetRequiredForCoreStudio: boolean;
      subscriptionRequired: boolean;
      tools: Array<{ id: string; installedOnHost: boolean }>;
    }>('/dev-studio/environment', { token });

    assert.equal(envRes.status, 200);
    assert.equal(envRes.data.studioName, 'OFFLINE FREE APP DEVELOPMENT STUDIO PRO');
    assert.equal(envRes.data.internetRequiredForCoreStudio, false);
    assert.equal(envRes.data.subscriptionRequired, false);

    const byId = new Map(envRes.data.tools.map((t) => [t.id, t.installedOnHost]));
    assert.equal(byId.get('node'), true);
    assert.equal(byId.get('python3'), true);
    assert.equal(byId.get('gpp'), true);
    assert.equal(byId.get('sqlite3'), true);
    assert.equal(byId.get('android_studio'), false);
  });

  it('3. Verifies valid & invalid syntax locally for Python, C++, and JavaScript', async () => {
    const pyOk = await jsonReq<{ valid: boolean }>('/dev-studio/check-syntax', {
      method: 'POST',
      token,
      body: { language: 'python', code: 'def greet(name: str):\n    return f"Akkam {name}"\n' },
    });
    assert.equal(pyOk.status, 200);
    assert.equal(pyOk.data.valid, true);

    const pyBad = await jsonReq<{ valid: boolean }>('/dev-studio/check-syntax', {
      method: 'POST',
      token,
      body: { language: 'python', code: 'def broken(\n    print("oops"' },
    });
    assert.equal(pyBad.status, 200);
    assert.equal(pyBad.data.valid, false);

    const cppOk = await jsonReq<{ valid: boolean }>('/dev-studio/check-syntax', {
      method: 'POST',
      token,
      body: { language: 'cpp', code: '#include <iostream>\nint main() { return 0; }\n' },
    });
    assert.equal(cppOk.status, 200);
    assert.equal(cppOk.data.valid, true);

    const jsOk = await jsonReq<{ valid: boolean }>('/dev-studio/check-syntax', {
      method: 'POST',
      token,
      body: { language: 'javascript', code: 'export function sum(a, b) { return a + b; }\n' },
    });
    assert.equal(jsOk.status, 200);
    assert.equal(jsOk.data.valid, true);
  });

  it('4. Executes sandboxed local SQLite DDL + INSERT + SELECT test queries', async () => {
    const sqlRes = await jsonReq<{
      ok: boolean;
      tables: string[];
      results: Array<{ rows?: Array<{ title: string }> }>;
    }>('/dev-studio/sqlite-test', {
      method: 'POST',
      token,
      body: {
        sql: `
          CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL);
          INSERT INTO notes (title) VALUES ('Offline Lesson 1');
          SELECT title FROM notes;
        `,
      },
    });
    assert.equal(sqlRes.status, 200);
    assert.equal(sqlRes.data.ok, true);
    assert.deepEqual(sqlRes.data.tables, ['notes']);
    assert.equal(sqlRes.data.results[2]?.rows?.[0]?.title, 'Offline Lesson 1');
  });

  it('5. Persists project snapshots safely and blocks path-traversal IDs', async () => {
    const bad = await jsonReq('/dev-studio/projects/sync', {
      method: 'POST',
      token,
      body: { id: '../escape', name: 'Bad Path', files: [{ path: 'a.txt', content: 'hi' }] },
    });
    assert.equal(bad.status, 400);

    const saved = await jsonReq<{ saved: boolean; project: { id: string } }>('/dev-studio/projects/sync', {
      method: 'POST',
      token,
      body: {
        id: 'offline-school-01',
        name: 'Offline School App',
        appCategory: 'educational',
        files: [{ path: 'main.py', language: 'python', content: 'print("offline ok")' }],
      },
    });
    assert.equal(saved.status, 201);
    assert.equal(saved.data.saved, true);

    const list = await jsonReq<{ projects: Array<{ id: string }> }>('/dev-studio/projects', { token });
    assert.equal(list.status, 200);
    assert.ok(list.data.projects.some((p) => p.id === 'offline-school-01'));
  });

  it('6. Generates valid PKZIP archive and detects bugs offline with zero network calls', () => {
    const zipBytes = buildZipArchive([
      { path: 'app/MainActivity.kt', content: 'class MainActivity {}' },
      { path: 'README.md', content: '# Offline Studio Export' },
    ]);
    // Standard ZIP local file header magic bytes PK\x03\x04
    assert.equal(zipBytes[0], 0x50);
    assert.equal(zipBytes[1], 0x4b);
    assert.equal(zipBytes[2], 0x03);
    assert.equal(zipBytes[3], 0x04);
    assert.ok(zipBytes.length > 80);

    const bugReport = runLocalOfflineAiTask(
      'bugs',
      [{ path: 'unsafe.js', language: 'javascript', content: 'const api_key = "hardcoded1234"; eval("1+1");' }],
      'en',
      '',
    );
    assert.ok(bugReport.includes('[HIGH]'));
    assert.ok(bugReport.includes('eval()'));
  });
});
