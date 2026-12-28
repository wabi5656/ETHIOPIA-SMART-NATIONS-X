import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-x-super-eco-test-'));

let server: Server;
let baseUrl = '';
let adminToken = '';
let teacherToken = '';
let studentToken = '';
let citizenToken = '';
let schoolId = '';
let studentId = '';
let studentName = '';
let campusLat = 9.0192;
let campusLon = 38.7525;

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
  const geo = db.superEcosystem?.campusGeofences.find((g) => g.schoolId === schoolId);
  if (geo) {
    campusLat = geo.latitude;
    campusLon = geo.longitude;
  }

  adminToken = authModule.issueSessionToken('national_admin', undefined, false, {
    sub: 'eco-admin-1',
    name: 'National Super Admin',
    username: 'eco.admin',
  });
  teacherToken = authModule.issueSessionToken('teacher', schoolId, false, {
    sub: 'eco-teacher-1',
    name: 'Teacher Tolosa',
    username: 'eco.teacher',
  });
  studentToken = authModule.issueSessionToken('student', schoolId, false, {
    sub: 'eco-student-1',
    name: studentName,
    username: 'eco.student',
    studentId,
  });
  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'eco-citizen-1',
    name: 'Citizen Chaltu',
    username: 'eco.citizen',
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('UEMS X Super Ecosystem — Overview, Benchmark & Universal Search', () => {
  it('returns all 24 connected systems and honest single-node benchmark metrics', async () => {
    const res = await reqJson<{
      systems: Array<{ id: number; name: string }>;
      benchmark: { readStoreMs: number; scalabilityHonestyNote: string };
      architectureMatrix: Array<{ layer: string; status: string }>;
    }>('/api/super-ecosystem/overview', { token: adminToken });

    assert.equal(res.status, 200);
    assert.equal(res.data.systems.length, 24);
    assert.equal(typeof res.data.benchmark.readStoreMs, 'number');
    assert.match(res.data.benchmark.scalabilityHonestyNote, /UNLIMITED capacity is a target/i);
    assert.ok(res.data.architectureMatrix.some((m) => m.status === 'running_in_sandbox'));
  });

  it('universal search respects RBAC: citizen cannot discover private student records', async () => {
    const query = encodeURIComponent(studentName.split(' ')[0]);
    const citizenRes = await reqJson<{ results: Array<{ entityType: string }> }>(
      `/api/super-ecosystem/search?q=${query}`,
      { token: citizenToken },
    );
    assert.equal(citizenRes.status, 200);
    assert.equal(
      citizenRes.data.results.some((r) => r.entityType === 'student'),
      false,
      'Citizen search must never leak student records',
    );

    const staffRes = await reqJson<{ results: Array<{ entityType: string }> }>(
      `/api/super-ecosystem/search?q=${query}`,
      { token: teacherToken },
    );
    assert.equal(staffRes.status, 200);
    assert.equal(
      staffRes.data.results.some((r) => r.entityType === 'student'),
      true,
      'Authorized school teacher should find own-school student',
    );
  });
});

describe('UEMS X Super Ecosystem — Library, Marketplace, Research & Careers', () => {
  it('Digital Library creates, borrows (decrements copies), blocks duplicate loan, and returns (increments copies)', async () => {
    const created = await reqJson<{ item: { id: string; availableCopies: number } }>(
      '/api/super-ecosystem/library',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId,
          title: 'Afaan Oromoo Chemistry Lab Guide',
          author: 'Biiroo Barnootaa',
          language: 'om',
          mediaFormat: 'ebook',
          totalCopies: 3,
        },
      },
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.item.availableCopies, 3);
    const itemId = created.data.item.id;

    const borrowed = await reqJson<{ loan: { id: string }; item: { availableCopies: number } }>(
      `/api/super-ecosystem/library/${itemId}/borrow`,
      { method: 'POST', token: studentToken },
    );
    assert.equal(borrowed.status, 201);
    assert.equal(borrowed.data.item.availableCopies, 2);

    const dupBorrow = await reqJson(`/api/super-ecosystem/library/${itemId}/borrow`, {
      method: 'POST',
      token: studentToken,
    });
    assert.equal(dupBorrow.status, 409);

    const returned = await reqJson<{ item: { availableCopies: number } }>(
      `/api/super-ecosystem/library/${borrowed.data.loan.id}/return`,
      { method: 'POST', token: studentToken },
    );
    assert.equal(returned.status, 200);
    assert.equal(returned.data.item.availableCopies, 3);
  });

  it('Marketplace submits listing, approves by admin, and places order', async () => {
    const sub = await reqJson<{ listing: { id: string; status: string } }>(
      '/api/super-ecosystem/marketplace',
      {
        method: 'POST',
        token: citizenToken,
        body: {
          schoolId,
          title: 'Scientific Calculator FX-991ES',
          description: 'Dual-power calculator approved for national exams.',
          category: 'devices',
          priceEtb: 1200,
          stockQty: 5,
        },
      },
    );
    assert.equal(sub.status, 201);
    assert.equal(sub.data.listing.status, 'pending_approval');

    const appr = await reqJson<{ listing: { status: string } }>(
      `/api/super-ecosystem/marketplace/${sub.data.listing.id}/approve`,
      { method: 'POST', token: adminToken, body: { decision: 'approved' } },
    );
    assert.equal(appr.status, 200);
    assert.equal(appr.data.listing.status, 'approved');

    const ord = await reqJson<{ order: { totalEtb: number }; listing: { stockQty: number } }>(
      `/api/super-ecosystem/marketplace/${sub.data.listing.id}/order`,
      { method: 'POST', token: studentToken, body: { quantity: 2 } },
    );
    assert.equal(ord.status, 201);
    assert.equal(ord.data.order.totalEtb, 2400);
    assert.equal(ord.data.listing.stockQty, 3);
  });

  it('Research Center submits and peer-reviews/publishes paper', async () => {
    const sub = await reqJson<{ project: { id: string; status: string } }>(
      '/api/super-ecosystem/research',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId,
          title: 'Mother-Tongue Science Assessment Outcomes',
          abstract: 'Evaluating comprehension gains in Grade 9 Physics.',
          discipline: 'Science Education',
          authors: 'Teacher Tolosa, Barsiisaa Mitiku',
        },
      },
    );
    assert.equal(sub.status, 201);
    assert.equal(sub.data.project.status, 'submitted');

    const pub = await reqJson<{ project: { status: string; publishedAt: string } }>(
      `/api/super-ecosystem/research/${sub.data.project.id}/review`,
      { method: 'POST', token: adminToken, body: { status: 'published', reviewNote: 'Verified methodology.' } },
    );
    assert.equal(pub.status, 200);
    assert.equal(pub.data.project.status, 'published');
    assert.ok(pub.data.project.publishedAt);
  });

  it('Career Connect posts opportunity and blocks duplicate application (409)', async () => {
    const opp = await reqJson<{ opportunity: { id: string } }>(
      '/api/super-ecosystem/careers',
      {
        method: 'POST',
        token: adminToken,
        body: {
          title: 'TVET Robotics Lab Intern',
          organization: 'Oromia Innovation Lab',
          opportunityType: 'internship',
          region: 'Oromia',
          stipendEtb: 4500,
        },
      },
    );
    assert.equal(opp.status, 201);

    const first = await reqJson(`/api/super-ecosystem/careers/${opp.data.opportunity.id}/apply`, {
      method: 'POST',
      token: studentToken,
      body: {
        educationSummary: 'Grade 12 Natural Science',
        motivation: 'Hands-on interest in sensors and embedded electronics.',
      },
    });
    assert.equal(first.status, 201);

    const dup = await reqJson(`/api/super-ecosystem/careers/${opp.data.opportunity.id}/apply`, {
      method: 'POST',
      token: studentToken,
      body: {
        educationSummary: 'Grade 12 Natural Science',
        motivation: 'Second attempt should be blocked.',
      },
    });
    assert.equal(dup.status, 409);
  });
});

describe('UEMS X Super Ecosystem — Transport, Open Innovation, GPS & Offline Attendance', () => {
  it('Smart Transport logs boarding/alighting and creates a parent notification', async () => {
    const route = await reqJson<{ route: { id: string; routeCode: string } }>(
      '/api/super-ecosystem/transport/routes',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId,
          routeCode: 'BUS-TST-99',
          routeName: 'Test Campus Express',
          driverName: 'Ato Kebede',
          vehiclePlate: 'OR-3-99001',
          capacity: 36,
          stops: 'Central Park, Gate B',
        },
      },
    );
    assert.equal(route.status, 201);

    const board = await reqJson<{
      log: { parentNotified: boolean; eventType: string };
      parentNotification: { recipientRole: string; relatedStudentId: string };
    }>(`/api/super-ecosystem/transport/routes/${route.data.route.id}/board`, {
      method: 'POST',
      token: teacherToken,
      body: { studentId, eventType: 'boarded', stopName: 'Central Park' },
    });
    assert.equal(board.status, 201);
    assert.equal(board.data.log.parentNotified, true);
    assert.equal(board.data.parentNotification.recipientRole, 'parent');
    assert.equal(board.data.parentNotification.relatedStudentId, studentId);
  });

  it('Open Innovation enforces one vote per user (409 on repeat vote)', async () => {
    const prop = await reqJson<{ proposal: { id: string; voterUserIds: string[] } }>(
      '/api/super-ecosystem/innovation',
      {
        method: 'POST',
        token: citizenToken,
        body: {
          title: 'Braille Tactile Map Kits for Schools',
          category: 'accessibility',
          problemStatement: 'Geography maps lack tactile versions for blind learners.',
          proposedSolution: '3D-print low-cost Ethiopian regional tactile maps.',
        },
      },
    );
    assert.equal(prop.status, 201);
    assert.equal(prop.data.proposal.voterUserIds.length, 1);

    const vote1 = await reqJson<{ voteCount: number }>(
      `/api/super-ecosystem/innovation/${prop.data.proposal.id}/vote`,
      { method: 'POST', token: teacherToken },
    );
    assert.equal(vote1.status, 200);
    assert.equal(vote1.data.voteCount, 2);

    const voteDup = await reqJson(
      `/api/super-ecosystem/innovation/${prop.data.proposal.id}/vote`,
      { method: 'POST', token: teacherToken },
    );
    assert.equal(voteDup.status, 409);
  });

  it('GPS check-in verifies inside campus radius (201 + parent alert) and ignores outside (202)', async () => {
    const inside = await reqJson<{
      verified: boolean;
      parentNotification: { recipientRole: string };
    }>('/api/smart-attendance/gps-checkin', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId,
        latitude: campusLat + 0.0005,
        longitude: campusLon + 0.0005,
        eventId: `GPS-IN-${crypto.randomUUID()}`,
      },
    });
    assert.equal(inside.status, 201);
    assert.equal(inside.data.verified, true);
    assert.equal(inside.data.parentNotification.recipientRole, 'parent');

    const outside = await reqJson<{ verified: boolean; ignoredOutOfGeofence: boolean }>(
      '/api/smart-attendance/gps-checkin',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          studentId,
          latitude: campusLat + 0.5,
          longitude: campusLon + 0.5,
          eventId: `GPS-OUT-${crypto.randomUUID()}`,
        },
      },
    );
    assert.equal(outside.status, 202);
    assert.equal(outside.data.verified, false);
    assert.equal(outside.data.ignoredOutOfGeofence, true);
  });

  it('Offline attendance batch sync deduplicates replayed eventIds', async () => {
    const evId = `OFF-SYNC-${crypto.randomUUID()}`;
    const res = await reqJson<{ synced: number; deduplicated: number; rejected: number }>(
      '/api/smart-attendance/offline-sync',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          events: [
            { eventId: evId, studentId, status: 'Present', deviceId: 'TABLET-RURAL-1' },
            { eventId: evId, studentId, status: 'Present', deviceId: 'TABLET-RURAL-1' },
          ],
        },
      },
    );
    assert.equal(res.status, 200);
    assert.equal(res.data.synced, 1);
    assert.equal(res.data.deduplicated, 1);
    assert.equal(res.data.rejected, 0);
  });

  it('Expanded AI endpoint accepts new UEMS X task types & Tigrinya language validation', async () => {
    // Pass a short prompt (< 4 chars) to verify taskType + language pass validation cleanly without burning tokens
    const res = await reqJson<{ error: string }>('/api/ai/assist', {
      method: 'POST',
      token: teacherToken,
      body: {
        taskType: 'assessment_generation',
        language: 'ti',
        subject: 'Physics',
        prompt: 'ab',
      },
    });
    assert.equal(res.status, 400);
    assert.match(res.data.error, /at least 4 characters/i);

    const badTask = await reqJson<{ error: string }>('/api/ai/assist', {
      method: 'POST',
      token: teacherToken,
      body: { taskType: 'unknown_task', prompt: 'valid prompt here' },
    });
    assert.equal(badTask.status, 400);
    assert.match(badTask.data.error, /multilingual_translation/);
  });
});
