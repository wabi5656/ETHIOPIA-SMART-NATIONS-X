import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-beh-xbiz-2050-'));

let server: Server;
let baseUrl = '';
let adminToken = '';
let teacherToken = '';
let citizenToken = '';
let seededStudentId = '';
let seededSchoolId = '';
let positiveCategoryId = '';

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
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  const db = dbModule.readDb();
  const stu = db.students[0];
  seededStudentId = stu.id;
  seededSchoolId = stu.schoolId;
  positiveCategoryId =
    db.studentBehaviourSuite?.categories.find((c) => c.type === 'positive')?.id || 'bcat-pos-1';

  adminToken = authModule.issueSessionToken('national_admin', undefined, false, {
    sub: 'usr-admin-test',
    name: 'Director Kebede',
    username: 'national.admin',
    ownerVerified: true,
  });

  teacherToken = authModule.issueSessionToken('teacher', seededSchoolId, false, {
    sub: 'usr-teacher-test',
    name: 'Teacher Chaltu',
    username: 'teacher.chaltu',
  });

  citizenToken = authModule.issueSessionToken('student', seededSchoolId, false, {
    sub: 'usr-citizen-test',
    name: 'Bontu Entrepreneur',
    username: 'citizen.bontu',
    studentId: stu.id,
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

describe('Student Behaviour Direct Stamp, Auto-Positive Narrative & 1,000 ETB Removal Fee v2.0', () => {
  let stampedPositiveId = '';
  let stampedConcernId = '';
  let pendingRecordId = '';
  let removalRequestId = '';
  let issuedCertCode = '';
  let improvementCategoryId = '';

  it('omits confidential studentBehaviourSuite from unauthenticated public /api/workspace', async () => {
    const ws = await jsonReq('/workspace');
    assert.equal(ws.status, 200);
    assert.equal(ws.data.studentBehaviourSuite, undefined);
  });

  it('directly stamps positive behaviour to Certificate, Report Card & Transcript with auto-positive narrative & notifies authorized recipients', async () => {
    const dbModule = await import('../server/src/db.ts');
    const dbBefore = dbModule.readDb();
    improvementCategoryId =
      dbBefore.studentBehaviourSuite?.categories.find((c) => c.type === 'improvement')?.id || 'bcat-imp-1';
    const notifCountBefore = dbBefore.notifications.length;

    const res = await jsonReq(`/students/${seededStudentId}/behaviour-records`, {
      method: 'POST',
      token: teacherToken,
      body: {
        categoryId: positiveCategoryId,
        description: 'Assisted classmates with mathematics lab preparation and maintained punctual attendance.',
        incidentContext: 'Grade 11 Mathematics Lab',
        teacherRecommendation: 'Commended for leadership and teamwork.',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.record.status, 'approved');
    assert.equal(res.data.record.directPublished, true);
    assert.deepEqual(res.data.record.publishedTo, ['certificate', 'report_card', 'transcript']);
    assert.equal(res.data.record.removalFeeEtb, 1000);
    assert.match(String(res.data.record.autoPositiveNarrative), /positive conduct/i);
    assert.ok(res.data.certificate);
    assert.match(String(res.data.certificate.certificateNumber), /^CERT-CHR-/);
    assert.match(String(res.data.certificate.verificationCode), /^CHR-/);
    assert.equal(String(res.data.certificate.signatureHash).length, 64);

    stampedPositiveId = res.data.record.id;
    issuedCertCode = res.data.certificate.verificationCode;

    const dbAfter = dbModule.readDb();
    assert.ok(dbAfter.notifications.length > notifCountBefore);
    const mirrored = dbAfter.behaviourNotes.find((n) => n.linkedBehaviourRecordId === stampedPositiveId);
    assert.ok(mirrored);
    assert.equal(mirrored.includeInOfficialDocs, true);
    assert.equal(mirrored.directPublished, true);
    assert.ok(mirrored.autoPositiveStatement);
  });

  it('directly stamps an improvement concern, blocks teacher removal (HTTP 403), and validates 1,000 ETB student removal fee', async () => {
    const recRes = await jsonReq(`/students/${seededStudentId}/behaviour-records`, {
      method: 'POST',
      token: teacherToken,
      body: {
        categoryId: improvementCategoryId,
        description: 'Late arrival to homeroom assembly recorded twice this week.',
        incidentContext: 'Morning Homeroom Check-In',
        evidenceSummary: 'Homeroom attendance sheet #12',
      },
    });
    assert.equal(recRes.status, 201);
    assert.equal(recRes.data.record.status, 'approved');
    assert.equal(recRes.data.record.directPublished, true);
    stampedConcernId = recRes.data.record.id;

    // Teacher CANNOT remove stamped behaviour record
    const teacherRemove = await jsonReq(`/behaviour-records/${stampedConcernId}/remove`, {
      method: 'POST',
      token: teacherToken,
      body: { reason: 'Teacher trying to delete' },
    });
    assert.equal(teacherRemove.status, 403);

    // Student attempting < 1,000 ETB gets HTTP 400
    const lowFee = await jsonReq(`/behaviour-records/${stampedConcernId}/removal-request`, {
      method: 'POST',
      token: citizenToken,
      body: {
        amountEtb: 500,
        paymentMethod: 'Telebirr',
        transactionReference: 'TLB-LOW-001',
      },
    });
    assert.equal(lowFee.status, 400);
    assert.match(String(lowFee.data.error), /1000 ETB/i);

    // Student submitting 1,000 ETB payment reference succeeds as pending_verification
    const fullFee = await jsonReq(`/behaviour-records/${stampedConcernId}/removal-request`, {
      method: 'POST',
      token: citizenToken,
      body: {
        amountEtb: 1000,
        payerName: 'Bontu Entrepreneur',
        paymentMethod: 'Commercial Bank of Ethiopia (CBE)',
        transactionReference: 'FT26354ABCD99',
        reason: 'Paid 1,000 ETB fee to clear behaviour note after counselling.',
      },
    });
    assert.equal(fullFee.status, 201);
    assert.equal(fullFee.data.removalRequest.status, 'pending_verification');
    assert.equal(fullFee.data.removalRequest.amountEtb, 1000);
    removalRequestId = fullFee.data.removalRequest.id;

    // Teacher / Student CANNOT verify & remove payment
    const teacherVerify = await jsonReq(`/behaviour/removal-requests/${removalRequestId}/verify-and-remove`, {
      method: 'POST',
      token: teacherToken,
      body: { decision: 'verify_and_remove' },
    });
    assert.equal(teacherVerify.status, 403);

    const studentVerify = await jsonReq(`/behaviour/removal-requests/${removalRequestId}/verify-and-remove`, {
      method: 'POST',
      token: citizenToken,
      body: { decision: 'verify_and_remove' },
    });
    assert.equal(studentVerify.status, 403);
  });

  it('Owner/Admin verifies 1,000 ETB payment, logs Finance income, removes record from all official docs, and prevents double-verification (HTTP 409)', async () => {
    const dbModule = await import('../server/src/db.ts');
    const finBefore = dbModule.readDb().financeTransactions.length;

    const verifyRes = await jsonReq(`/behaviour/removal-requests/${removalRequestId}/verify-and-remove`, {
      method: 'POST',
      token: adminToken,
      body: {
        decision: 'verify_and_remove',
        adminNote: 'Confirmed CBE receipt FT26354ABCD99.',
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.removalRequest.status, 'verified_and_removed');
    assert.equal(verifyRes.data.record.status, 'removed');

    const dbAfter = dbModule.readDb();
    assert.equal(dbAfter.financeTransactions.length, finBefore + 1);
    assert.equal(dbAfter.financeTransactions[0].amount, 1000);
    assert.equal(dbAfter.financeTransactions[0].category, 'Behaviour Removal Fee');
    const removedMirror = dbAfter.behaviourNotes.find((n) => n.linkedBehaviourRecordId === stampedConcernId);
    assert.ok(removedMirror);
    assert.equal(removedMirror.includeInOfficialDocs, false);

    // Re-verifying the same request is blocked with HTTP 409
    const doubleVerify = await jsonReq(`/behaviour/removal-requests/${removalRequestId}/verify-and-remove`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'verify_and_remove' },
    });
    assert.equal(doubleVerify.status, 409);

    // After concern removal, conduct-summary automatically restores positive conduct narrative
    const summary = await jsonReq(`/students/${seededStudentId}/conduct-summary`, { token: adminToken });
    assert.equal(summary.status, 200);
    assert.equal(summary.data.improvementCount, 0);
    assert.match(String(summary.data.autoPositiveNarrative), /positive conduct/i);
  });

  it('preserves pending gate when forcePending=true and verifies public QR without leaking removed records', async () => {
    const pendRes = await jsonReq(`/students/${seededStudentId}/behaviour-records`, {
      method: 'POST',
      token: teacherToken,
      body: {
        categoryId: positiveCategoryId,
        description: 'Submitted with explicit pending mode for administrative check.',
        incidentContext: 'Library Study Session',
        forcePending: true,
      },
    });
    assert.equal(pendRes.status, 201);
    assert.equal(pendRes.data.record.status, 'pending');
    pendingRecordId = pendRes.data.record.id;

    const refused = await jsonReq(`/students/${seededStudentId}/character-certificates/generate`, {
      method: 'POST',
      token: adminToken,
      body: { recordIds: [pendingRecordId] },
    });
    assert.equal(refused.status, 400);

    const verify = await jsonReq(`/character-certificates/verify/${issuedCertCode}`);
    assert.equal(verify.status, 200);
    assert.equal(verify.data.verified, true);
    assert.equal(JSON.stringify(verify.data).includes(stampedConcernId), false);

    const logs = await jsonReq('/behaviour/audit-logs', { token: adminToken });
    assert.equal(logs.status, 200);
    assert.ok(logs.data.auditLogs.length >= 4);
  });
});

describe('X-BUSINESS 2.0 Global Employment & Business Engine', () => {
  it('rejects expired vacancy deadlines as active (HTTP 400)', async () => {
    const res = await jsonReq('/xbusiness/jobs', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Expired Role',
        companyName: 'Test Corp',
        applicationDeadline: '2020-01-01',
      },
    });
    assert.equal(res.status, 400);
    assert.match(String(res.data.error), /deadline/i);
  });

  it('runs qualification-based AI job matching with explanations', async () => {
    const res = await jsonReq('/xbusiness/match', {
      method: 'POST',
      body: {
        skills: 'TypeScript, React, SQL',
        experienceYears: 2,
        preferredLocations: 'Addis Ababa',
      },
    });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.recommendations));
    assert.ok(res.data.recommendations.length >= 1);
    assert.equal(typeof res.data.recommendations[0].score, 'number');
    assert.ok(res.data.recommendations[0].explanation.length >= 1);
  });

  it('decrements marketplace inventory on order and NEVER counts job applications as placements', async () => {
    const beforeOv = await jsonReq('/xbusiness/overview');
    assert.equal(beforeOv.status, 200);
    const activeJob = beforeOv.data.activeJobs[0];
    assert.ok(activeJob);

    const appRes = await jsonReq(`/xbusiness/jobs/${activeJob.id}/apply`, {
      method: 'POST',
      token: citizenToken,
      body: { coverNote: 'Applying with verified qualifications.' },
    });
    assert.equal(appRes.status, 201);

    const afterAppOv = await jsonReq('/xbusiness/overview');
    assert.equal(
      afterAppOv.data.intelligence.totalApplicationsSubmitted,
      beforeOv.data.intelligence.totalApplicationsSubmitted + 1,
    );
    assert.equal(
      afterAppOv.data.intelligence.verifiedEmploymentPlacements,
      beforeOv.data.intelligence.verifiedEmploymentPlacements,
    );

    const listingRes = await jsonReq('/xbusiness/marketplace', {
      method: 'POST',
      token: citizenToken,
      body: { title: 'Ethiopian Roasted Coffee Pack', priceEtb: 1200, stockQty: 5, scope: 'national' },
    });
    assert.equal(listingRes.status, 201);

    const orderRes = await jsonReq('/xbusiness/orders', {
      method: 'POST',
      token: adminToken,
      body: { listingId: listingRes.data.listing.id, quantity: 2 },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.data.listing.stockQty, 3);
    assert.equal(orderRes.data.order.totalEtb, 2400);
  });

  it('serves /api/ai/customer with honest mode label', async () => {
    const res = await jsonReq('/ai/customer', {
      method: 'POST',
      body: { message: 'How do I safely apply for a job?' },
    });
    assert.equal(res.status, 200);
    assert.ok(typeof res.data.reply === 'string' && res.data.reply.length > 10);
    assert.ok(['live-ai', 'faq-fallback'].includes(String(res.data.mode)));
  });

  it('serves /api/ai/business (X BUSINESS 2.0 Jobs & Commerce AI) with draft plan & safety notice', async () => {
    const res = await jsonReq('/ai/business', {
      method: 'POST',
      body: {
        goal: 'Sell handmade crafts',
        market: 'Ethiopia',
        platform: 'Telegram',
        language: 'Afaan Oromoo',
        offer: 'Handmade leather bags',
      },
    });
    assert.equal(res.status, 200);
    assert.ok(typeof res.data.plan === 'string' && res.data.plan.length > 40);
    assert.ok(['live-ai', 'starter-template'].includes(String(res.data.mode)));
    assert.match(String(res.data.safetyNotice), /no social account/i);
  });

  it('deliberately returns HTTP 501 on /api/payments/checkout until a payment provider is integrated', async () => {
    const res = await jsonReq('/payments/checkout', {
      method: 'POST',
      token: citizenToken,
      body: { amountEtb: 100 },
    });
    assert.equal(res.status, 501);
    assert.match(String(res.data.error), /payments are not enabled/i);
  });
});

describe('Ethiopia 2050 (X-1.0) National Intelligent Development Ecosystem', () => {
  it('returns 17 master modules and displays DATA NOT AVAILABLE for unconnected indicators', async () => {
    const res = await jsonReq('/ethiopia2050/overview');
    assert.equal(res.status, 200);
    assert.equal(res.data.masterModules.length, 17);
    assert.ok(
      res.data.indicators.some(
        (i: { verifiedValue: string }) => i.verifiedValue === 'DATA NOT AVAILABLE',
      ),
    );
  });

  it('returns automated quality control checks', async () => {
    const res = await jsonReq('/ethiopia2050/quality-control');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.checks));
    assert.ok(res.data.checks.length >= 5);
  });

  it('supports anonymous multilingual citizen feedback with tracking code', async () => {
    const res = await jsonReq('/ethiopia2050/citizen-feedback', {
      method: 'POST',
      body: {
        summary: 'Please expand clean water access near rural schools.',
        language: 'om',
        anonymous: true,
        sector: 'Water',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.feedback.submitterName, 'Anonymous Citizen');
    assert.match(String(res.data.feedback.trackingCode), /^ETH-CFB-/);
  });

  it('AI Command Centre cites data sources and includes human review notice', async () => {
    const res = await jsonReq('/ethiopia2050/ai-command', {
      method: 'POST',
      body: { question: 'What sectors have live verified data vs unconnected ministry feeds?' },
    });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.citations) && res.data.citations.length >= 2);
    assert.match(String(res.data.humanReviewNotice), /human/i);
    assert.match(String(res.data.answer), /DATA NOT AVAILABLE/);
  });
});
