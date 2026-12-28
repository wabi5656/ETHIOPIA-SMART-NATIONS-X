import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-analyzer-test-'));

let server: Server;
let baseUrl = '';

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

describe('APPLICATION COMPLETE ANALYSIS & EXPLANATION AI PRO API', () => {
  let userToken = '';
  let liveReport: Record<string, unknown> | null = null;

  it('1. Denies unauthenticated access (401) across all analyzer endpoints', async () => {
    const r1 = await jsonReq('/analyzer/inspect-workspace');
    const r2 = await jsonReq('/analyzer/inspect-custom', {
      method: 'POST',
      body: { files: [{ path: 'App.tsx', content: 'export const x = 1;' }] },
    });
    const r3 = await jsonReq('/analyzer/ai-synthesize', {
      method: 'POST',
      body: { language: 'en', report: {} },
    });
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 401);
  });

  it('2. Registers user and inspects live workspace repository accurately without exposing secrets', async () => {
    const reg = await jsonReq<{ token: string }>('/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'analyzer_auditor',
        password: 'StrongPassword!2026',
        fullName: 'Lensa Auditor',
        email: 'lensa@esnx.gov.et',
        role: 'administrator',
      },
    });
    assert.equal(reg.status, 201);
    userToken = reg.data.token;

    process.chdir(origCwd);
    let inspectRes: {
      status: number;
      data: {
        report: {
          systemName: string;
          inspectionMode: string;
          architecture: {
            totalFilesScanned: number;
            databaseTablesDetected: string[];
            apiEndpointsDetected: string[];
          };
          techInspection: Array<{ id: string; status: string; evidenceFiles: string[] }>;
          documentationPack: Record<string, string>;
          finalReport13Sections: Array<{ index: number; titleEn: string; titleOm: string }>;
        };
      };
    };
    try {
      inspectRes = await jsonReq('/analyzer/inspect-workspace', { token: userToken });
    } finally {
      process.chdir(tempDir);
    }

    assert.equal(inspectRes.status, 200);
    const report = inspectRes.data.report;
    liveReport = report as unknown as Record<string, unknown>;

    assert.equal(report.systemName, 'APPLICATION COMPLETE ANALYSIS & EXPLANATION AI PRO');
    assert.equal(report.inspectionMode, 'workspace_live');
    assert.ok(report.architecture.totalFilesScanned >= 25);
    assert.ok(report.architecture.databaseTablesDetected.length >= 10);
    assert.ok(report.architecture.apiEndpointsDetected.length >= 10);

    const statusById = new Map(report.techInspection.map((t) => [t.id, t.status]));
    for (const confirmedId of ['python', 'javascript', 'html_css', 'kotlin', 'react', 'nodejs', 'postgresql', 'cloud', 'api_sec', 'c', 'cpp', 'flutter', 'firebase']) {
      assert.equal(statusById.get(confirmedId), 'confirmed', `Expected ${confirmedId} to be confirmed`);
    }
    for (const absentId of ['mysql']) {
      assert.equal(statusById.get(absentId), 'not_detected', `Expected ${absentId} to be honestly marked not_detected`);
    }

    assert.equal(report.finalReport13Sections.length, 13);
    assert.ok(report.finalReport13Sections.every((s, idx) => s.index === idx + 1 && s.titleEn.length > 0 && s.titleOm.length > 0));
    assert.equal(Object.keys(report.documentationPack).length, 10);
    assert.ok(Object.values(report.documentationPack).every((v) => typeof v === 'string' && v.length > 20));

    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes('uems-store.json'), false);
    assert.equal(serialized.includes('StrongPassword!2026'), false);
  });

  it('3. Inspects uploaded custom Android/iOS/Flutter/C++ bundle and marks unprovided stacks unavailable', async () => {
    const bad = await jsonReq('/analyzer/inspect-custom', {
      method: 'POST',
      token: userToken,
      body: { files: [] },
    });
    assert.equal(bad.status, 400);

    const res = await jsonReq<{
      report: {
        inspectionMode: string;
        identification: { applicationName: string; operatingSystems: string[] };
        techInspection: Array<{ id: string; status: string }>;
      };
    }>('/analyzer/inspect-custom', {
      method: 'POST',
      token: userToken,
      body: {
        projectName: 'Oromia Field Mobile Suite',
        targetPlatform: 'Android / iOS / Native Engine',
        description: 'Mobile field companion app',
        files: [
          { path: 'android/MainActivity.kt', content: 'package et.esnx.field\nclass MainActivity {}' },
          { path: 'ios/ContentView.swift', content: 'import SwiftUI\nstruct ContentView {}' },
          { path: 'pubspec.yaml', content: 'name: oromia_field\ndependencies:\n  flutter:\n    sdk: flutter' },
          { path: 'native/dsp_filter.cpp', content: '#include <vector>\nint filter_signal() { return 0; }' },
        ],
      },
    });

    assert.equal(res.status, 200);
    assert.equal(res.data.report.inspectionMode, 'custom_bundle');
    assert.equal(res.data.report.identification.applicationName, 'Oromia Field Mobile Suite');
    assert.ok(res.data.report.identification.operatingSystems.includes('iOS / iPadOS'));
    assert.ok(res.data.report.identification.operatingSystems.includes('Android (SDK 26–35)'));

    const statusById = new Map(res.data.report.techInspection.map((t) => [t.id, t.status]));
    assert.equal(statusById.get('kotlin'), 'confirmed');
    assert.equal(statusById.get('flutter'), 'confirmed');
    assert.equal(statusById.get('cpp'), 'confirmed');
    assert.equal(statusById.get('postgresql'), 'unavailable');
    assert.equal(statusById.get('python'), 'unavailable');
    assert.equal(statusById.get('firebase'), 'unavailable');
  });

  it('4. Validates AI synthesis payload and returns honest 503 when GEMINI_API_KEY is absent', async () => {
    const missingPayload = await jsonReq('/analyzer/ai-synthesize', {
      method: 'POST',
      token: userToken,
      body: { language: 'om', report: {} },
    });
    assert.equal(missingPayload.status, 400);

    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const noKey = await jsonReq<{ code: string }>('/analyzer/ai-synthesize', {
        method: 'POST',
        token: userToken,
        body: {
          language: 'om',
          report: liveReport,
          question: 'Explain security status in Afaan Oromoo.',
        },
      });
      assert.equal(noKey.status, 503);
      assert.equal(noKey.data.code, 'ERR_GEMINI_KEY_MISSING');
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});
