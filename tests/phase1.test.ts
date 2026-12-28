import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { WebSocket } from 'ws';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-x-test-'));

let server: Server;
let baseUrl = '';
let adminToken = '';

let dbModule: typeof import('../server/src/db.ts');
let authModule: typeof import('../server/src/auth.ts');
let rateLimitModule: typeof import('../server/src/middleware/rateLimit.ts');

async function jsonRequest<T = Record<string, unknown>>(
  route: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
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
  dbModule = await import('../server/src/db.ts');
  authModule = await import('../server/src/auth.ts');
  rateLimitModule = await import('../server/src/middleware/rateLimit.ts');
  const { apiRouter } = await import('../server/src/index.ts');
  const { attachWebSocketServer } = await import('../server/src/ws/signaling.ts');

  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      attachWebSocketServer(server);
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

describe('UEMS X Prototype — Full 12-Workflow Security, Identity, Academic, QR, Sync & RBAC Suite', () => {
  it('1. Encrypts National IDs with AES-256-GCM and verifies scrypt secrets', () => {
    const rawNid = 'ETN-2026-884120';
    const encrypted = dbModule.encryptSensitiveField(rawNid);
    assert.notEqual(encrypted, rawNid);
    assert.equal(dbModule.decryptSensitiveField(encrypted), rawNid);
    assert.equal(dbModule.maskIdentifier(rawNid), 'ETN-****-4120');

    const { salt, hash } = dbModule.hashSecret('UEMS-Strong-Pass-2026');
    assert.equal(dbModule.verifySecret('UEMS-Strong-Pass-2026', salt, hash), true);
    assert.equal(dbModule.verifySecret('wrong-pass', salt, hash), false);
  });

  it('2. Supports username/password registration, duplicate user block, password reset, logout revocation, and TOTP MFA', async () => {
    // Register a new teacher user account
    const regUser = await jsonRequest<{ token?: string; account?: { username: string; role: string } }>(
      '/auth/register',
      {
        method: 'POST',
        body: {
          username: 'abebe.bekele',
          password: 'Password#2026',
          fullName: 'Abebe Bekele',
          email: 'abebe.bekele@uems.edu',
          role: 'teacher',
        },
      },
    );
    assert.equal(regUser.status, 201);
    assert.ok(regUser.data.token);
    const teacherToken = regUser.data.token!;

    // Duplicate username/email registration must return 409 Conflict
    const dupUser = await jsonRequest<{ error?: string }>('/auth/register', {
      method: 'POST',
      body: {
        username: 'abebe.bekele',
        password: 'Password#2026',
        fullName: 'Abebe Duplicate',
        email: 'abebe.bekele@uems.edu',
        role: 'teacher',
      },
    });
    assert.equal(dupUser.status, 409);

    // Password reset request + confirm flow
    const resetReq = await jsonRequest<{ ok: boolean; resetToken?: string }>(
      '/auth/password-reset/request',
      {
        method: 'POST',
        body: { usernameOrEmail: 'abebe.bekele' },
      },
    );
    assert.equal(resetReq.status, 200);
    assert.ok(resetReq.data.resetToken);

    const resetConfirm = await jsonRequest<{ ok: boolean }>('/auth/password-reset/confirm', {
      method: 'POST',
      body: { resetToken: resetReq.data.resetToken, newPassword: 'NewPassword#2026' },
    });
    assert.equal(resetConfirm.status, 200);

    // Login with updated username/password succeeds
    const credLogin = await jsonRequest<{ token?: string; expiresAt?: string }>('/auth/login', {
      method: 'POST',
      body: { username: 'abebe.bekele', password: 'NewPassword#2026' },
    });
    assert.equal(credLogin.status, 200);
    assert.ok(credLogin.data.token);
    assert.ok(credLogin.data.expiresAt);

    // Logout revokes token server-side so subsequent use returns 401
    const logoutRes = await jsonRequest<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      token: teacherToken,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.data.loggedOut, true);

    const revokedUse = await jsonRequest('/academic/subjects', {
      method: 'POST',
      token: teacherToken,
      body: { code: 'REV-1', name: 'Revoked Test' },
    });
    assert.equal(revokedUse.status, 401);

    // Admin passcode bootstrap + TOTP MFA enrollment and 2-step login
    const setup = await jsonRequest<{ token?: string }>('/auth/setup', {
      method: 'POST',
      body: { passcode: 'AdminSecure#2026' },
    });
    assert.equal(setup.status, 200);
    assert.ok(setup.data.token);
    adminToken = setup.data.token!;

    const enroll = await jsonRequest<{
      secretBase32: string;
      otpauthUri: string;
      currentCode: string;
    }>('/auth/mfa/enroll', {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(enroll.status, 200);
    assert.match(enroll.data.otpauthUri, /^otpauth:\/\/totp\/UEMS%20X:/);

    const confirm = await jsonRequest<{ ok: boolean; mfaEnabled: boolean }>('/auth/mfa/verify-enroll', {
      method: 'POST',
      token: adminToken,
      body: { code: enroll.data.currentCode },
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.data.mfaEnabled, true);

    const loginStep1 = await jsonRequest<{ mfaRequired?: boolean; challengeToken?: string }>(
      '/auth/login',
      {
        method: 'POST',
        body: { passcode: 'AdminSecure#2026' },
      },
    );
    assert.equal(loginStep1.status, 200);
    assert.equal(loginStep1.data.mfaRequired, true);
    assert.ok(loginStep1.data.challengeToken);

    const validCode = authModule.generateTotpCode(enroll.data.secretBase32);
    const loginStep2 = await jsonRequest<{ token?: string }>('/auth/mfa/verify', {
      method: 'POST',
      body: { challengeToken: loginStep1.data.challengeToken, code: validCode },
    });
    assert.equal(loginStep2.status, 200);
    assert.ok(loginStep2.data.token);
    adminToken = loginStep2.data.token!;
  });

  it('3. Registers multi-tier institutions, blocks duplicate school codes, and edits contact details', async () => {
    const createSchool = await jsonRequest<{ school?: { id: string; institutionTier: string } }>(
      '/schools',
      {
        method: 'POST',
        token: adminToken,
        body: {
          schoolCode: 'ETH-PHD-099',
          name: 'Oromia Institute of Technology & PhD Studies',
          institutionTier: 'phd',
          region: 'Oromia',
          zone: 'Adama',
          woreda: 'Adama',
          city: 'Adama',
          contactPhone: '+251 22 111 4400',
          contactEmail: 'info@oit.edu.et',
        },
      },
    );
    assert.equal(createSchool.status, 201);
    assert.equal(createSchool.data.school?.institutionTier, 'phd');

    // Duplicate school code blocked
    const dupSchool = await jsonRequest('/schools', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolCode: 'ETH-PHD-099',
        name: 'Duplicate Code School',
        institutionTier: 'secondary',
        region: 'Oromia',
        zone: 'Adama',
      },
    });
    assert.equal(dupSchool.status, 409);

    // School editing succeeds
    const editSchool = await jsonRequest<{ school?: { contactPhone?: string } }>(
      `/schools/${createSchool.data.school!.id}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { contactPhone: '+251 22 999 0000' },
      },
    );
    assert.equal(editSchool.status, 200);
    assert.equal(editSchool.data.school?.contactPhone, '+251 22 999 0000');
  });

  it('4. Enforces One-Student-One-Profile UUID, Fayda adapter honesty, duplicate NID block & Temporary ID upgrade', async () => {
    const nid = 'ETN-2026-773311';
    const first = await jsonRequest<{
      student?: { studentUuid: string; nationalIdMasked?: string };
      identity?: { faydaAdapterStatus?: string };
    }>('/identity/profiles', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolId: 'sch-001',
        fullName: 'Lensa Tolasa',
        dateOfBirth: '2008-05-14',
        gender: 'Female',
        gradeLevel: 'Grade 11',
        guardianName: 'Tolasa Gemechu',
        nationalIdNumber: nid,
        consentRecorded: true,
      },
    });
    assert.equal(first.status, 201);
    assert.ok(first.data.student?.studentUuid);
    assert.equal(first.data.student?.nationalIdMasked, 'ETN-****-3311');
    assert.equal(first.data.identity?.faydaAdapterStatus, 'not_configured');

    const dup = await jsonRequest<{ error?: string }>('/identity/profiles', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolId: 'sch-002',
        fullName: 'Lensa Tolasa Duplicate',
        gender: 'Female',
        gradeLevel: 'Grade 11',
        guardianName: 'Tolasa Gemechu',
        nationalIdNumber: nid,
        consentRecorded: true,
      },
    });
    assert.equal(dup.status, 409);

    const temp = await jsonRequest<{
      student?: { studentUuid: string; temporaryEduId?: string };
    }>('/identity/profiles', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolId: 'sch-001',
        fullName: 'Gadaa Dibaba',
        gender: 'Male',
        gradeLevel: 'Grade 10',
        guardianName: 'Dibaba Merga',
        consentRecorded: true,
      },
    });
    assert.equal(temp.status, 201);
    const originalUuid = temp.data.student!.studentUuid;
    assert.match(temp.data.student!.temporaryEduId || '', /^TMP-ET-\d{4}-\d{6}$/);

    const upgraded = await jsonRequest<{
      student?: { studentUuid: string; identityType?: string; nationalIdMasked?: string };
    }>(`/identity/profiles/${originalUuid}/upgrade-nid`, {
      method: 'POST',
      token: adminToken,
      body: { nationalIdNumber: 'ETN-2026-559900' },
    });
    assert.equal(upgraded.status, 200);
    assert.equal(upgraded.data.student?.studentUuid, originalUuid);
    assert.equal(upgraded.data.student?.identityType, 'national_id');

    // Digital Passport endpoint lookup
    const passport = await jsonRequest<{ passport: { student: { studentUuid: string } } }>(
      `/identity/passport/${originalUuid}`,
      { token: adminToken },
    );
    assert.equal(passport.status, 200);
    assert.equal(passport.data.passport.student.studentUuid, originalUuid);
  });

  it('5. Assigns sections, promotes across 19 education levels keeping history, and transfers schools', async () => {
    const sec = await jsonRequest<{ section?: { id: string; gradeLevel: string } }>(
      '/academic/sections',
      {
        method: 'POST',
        token: adminToken,
        body: { schoolId: 'sch-001', gradeLevel: 'PhD', sectionName: 'Research-A', capacity: 25 },
      },
    );
    assert.equal(sec.status, 201);
    assert.equal(sec.data.section?.gradeLevel, 'PhD');

    const customSec = await jsonRequest<{
      section?: { id: string; schoolId: string; schoolName?: string; gradeLevel: string };
    }>('/academic/sections', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolName: 'Adama Model Academy',
        gradeLevel: 'Grade 10',
        sectionName: 'B',
        capacity: 42,
      },
    });
    assert.equal(customSec.status, 201);
    assert.equal(customSec.data.section?.schoolName, 'Adama Model Academy');

    const wsAfterCustom = await jsonRequest<{ schools: { id: string; name: string }[] }>(
      '/workspace',
      { token: adminToken },
    );
    assert.ok(
      wsAfterCustom.data.schools.some(
        (s) => s.id === customSec.data.section?.schoolId && s.name === 'Adama Model Academy',
      ),
    );

    const wsBefore = await jsonRequest<{
      students: { id: string; studentUuid: string; schoolId: string }[];
    }>('/workspace', { token: adminToken });
    const stu = wsBefore.data.students.find((s) => s.schoolId === 'sch-001');
    assert.ok(stu);

    // Promote student keeping history
    const promo = await jsonRequest<{
      student: { gradeLevel: string; educationHistory?: unknown[] };
    }>(`/students/${stu.id}/promote`, {
      method: 'POST',
      token: adminToken,
      body: { nextGradeLevel: "Master's Degree", nextSection: 'M1' },
    });
    assert.equal(promo.status, 200);
    assert.equal(promo.data.student.gradeLevel, "Master's Degree");
    assert.ok((promo.data.student.educationHistory?.length || 0) >= 1);

    // Cross-tier transfer preserving Student UUID and appending history
    const reqTransfer = await jsonRequest<{ transfer?: { id: string } }>('/identity/transfers', {
      method: 'POST',
      token: adminToken,
      body: {
        studentUuid: stu.studentUuid,
        toSchoolId: 'sch-004',
        targetGrade: "Master's Degree Year 1",
        transferReason: 'University postgraduate progression',
      },
    });
    assert.equal(reqTransfer.status, 201);

    const approve = await jsonRequest<{ transfer?: { status: string } }>(
      `/identity/transfers/${reqTransfer.data.transfer!.id}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approved' },
      },
    );
    assert.equal(approve.status, 200);
    assert.equal(approve.data.transfer?.status, 'approved');
  });

  it('6. Executes examination workflow: create -> marks + auto grade -> approve -> publish + audit log', async () => {
    const createExam = await jsonRequest<{ examination?: { id: string; status: string } }>(
      '/examinations',
      {
        method: 'POST',
        token: adminToken,
        body: {
          schoolId: 'sch-001',
          title: 'National Physics Midterm',
          subjectId: 'sub-phys',
          gradeLevel: 'Grade 11',
          semester: 'Semester 1',
          examDate: '2026-11-15',
          maxScore: 100,
        },
      },
    );
    assert.equal(createExam.status, 201);
    const examId = createExam.data.examination!.id;

    // Publishing before approval must fail (400)
    const prematurePublish = await jsonRequest(`/examinations/${examId}/publish`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(prematurePublish.status, 400);

    const recordMark = await jsonRequest<{
      mark?: { score: number; letterGrade?: string };
    }>(`/examinations/${examId}/marks`, {
      method: 'POST',
      token: adminToken,
      body: { studentId: 'stu-001', score: 94 },
    });
    assert.equal(recordMark.status, 200);
    assert.equal(recordMark.data.mark?.letterGrade, 'A+');

    const approveExam = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/approve`,
      { method: 'POST', token: adminToken },
    );
    assert.equal(approveExam.status, 200);
    assert.equal(approveExam.data.examination?.status, 'approved');

    const publishExam = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/publish`,
      { method: 'POST', token: adminToken },
    );
    assert.equal(publishExam.status, 200);
    assert.equal(publishExam.data.examination?.status, 'published');
  });

  it('7. Issues HMAC-signed QR Digital Certificates, verifies authenticity publicly, and blocks unauthorized roles', async () => {
    // Student role cannot issue a certificate (403 Forbidden)
    const studentTokenRes = await jsonRequest<{ token: string }>('/auth/switch-role', {
      method: 'POST',
      token: adminToken,
      body: { role: 'student' },
    });
    assert.equal(studentTokenRes.status, 200);
    const studentToken = studentTokenRes.data.token;

    const unauthIssue = await jsonRequest('/certificates/issue', {
      method: 'POST',
      token: studentToken,
      body: {
        studentId: 'stu-001',
        certificateType: 'graduation_certificate',
        title: 'Unauthorized Fake Certificate',
      },
    });
    assert.equal(unauthIssue.status, 403);

    // Authorized Admin issues certificate -> publicly verified via QR verification code
    const issue = await jsonRequest<{
      certificate?: { id: string; verificationCode: string; status: string };
    }>('/certificates/issue', {
      method: 'POST',
      token: adminToken,
      body: {
        studentId: 'stu-001',
        certificateType: 'graduation_certificate',
        title: 'Secondary School Graduation Certificate',
      },
    });
    assert.equal(issue.status, 201);
    const code = issue.data.certificate!.verificationCode;

    const verify = await jsonRequest<{ verified: boolean; status: string }>(
      `/certificates/verify/${code}`,
    );
    assert.equal(verify.status, 200);
    assert.equal(verify.data.verified, true);
    assert.equal(verify.data.status, 'valid');
  });

  it('8. Processes offline encrypted sync batch and detects duplicate National ID / duplicate record conflicts', async () => {
    const syncRes = await jsonRequest<{
      syncedCount: number;
      conflictCount: number;
      results: { status: string }[];
    }>('/sync/batch', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [
          {
            clientId: 'cli-1',
            type: 'attendance',
            payload: { studentId: 'stu-001', date: '2026-12-01', status: 'Present' },
          },
          {
            clientId: 'cli-2',
            type: 'student',
            payload: {
              fullName: 'Offline Duplicate NID',
              gradeLevel: 'Grade 10',
              nationalIdNumber: 'ETN-2026-773311', // Already registered in test 4 -> conflict!
            },
          },
        ],
      },
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.data.syncedCount, 1);
    assert.equal(syncRes.data.conflictCount, 1);
  });

  it('9. Enforces scholarships workflow and honest AI Assistant GEMINI_API_KEY configuration check', async () => {
    const apply = await jsonRequest<{ application?: { id: string; status: string } }>(
      '/scholarships/apply',
      {
        method: 'POST',
        token: adminToken,
        body: {
          programId: 'schl-01',
          studentId: 'stu-002',
          statement: 'Top STEM ranking across Grade 10 and 11.',
        },
      },
    );
    assert.equal(apply.status, 201);

    const review = await jsonRequest<{ application?: { status: string } }>(
      `/scholarships/applications/${apply.data.application!.id}/review`,
      { method: 'POST', token: adminToken, body: { decision: 'approved' } },
    );
    assert.equal(review.status, 200);
    assert.equal(review.data.application?.status, 'approved');

    // If GEMINI_API_KEY is absent, /api/ai/assist must return 503 rather than faking an AI response
    if (!process.env.GEMINI_API_KEY) {
      const aiRes = await jsonRequest<{ error?: string }>('/ai/assist', {
        method: 'POST',
        token: adminToken,
        body: {
          taskType: 'lesson_explanation',
          language: 'om',
          subject: 'Physics',
          prompt: 'Explain Newton laws clearly',
        },
      });
      assert.equal(aiRes.status, 503);
      assert.match(aiRes.data.error || '', /GEMINI_API_KEY/i);
    }
  });

  it('10. Enforces two-step payment verification before school approval (separation of duties)', async () => {
    const reg = await jsonRequest<{
      student: { id: string; status: string };
      payment: { id: string };
    }>('/student/register', {
      method: 'POST',
      body: {
        schoolId: 'sch-001',
        fullName: 'Hawi Kifle',
        gender: 'Female',
        gradeLevel: 'Grade 9',
        guardianName: 'Kifle Benti',
        bankName: 'Commercial Bank of Ethiopia',
        paymentReference: 'CBE-TXN-2026-9091',
        consentRecorded: true,
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.student.status, 'pending_payment');

    const prematureApprove = await jsonRequest('/registrations/student/' + reg.data.student.id + '/approve', {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(prematureApprove.status, 400);

    const verify = await jsonRequest('/payments/' + reg.data.payment.id + '/verify', {
      method: 'POST',
      token: adminToken,
      body: { decision: 'verify' },
    });
    assert.equal(verify.status, 200);

    const approve = await jsonRequest<{ student: { status: string } }>(
      '/registrations/student/' + reg.data.student.id + '/approve',
      { method: 'POST', token: adminToken },
    );
    assert.equal(approve.status, 200);
    assert.equal(approve.data.student.status, 'Active');
  });

  it('11. Verifies HMAC-SHA256 biometric events, prevents replay, and revokes on consent withdrawal', async () => {
    const bioStu = await jsonRequest<{ student: { id: string } }>('/students', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolId: 'sch-001',
        fullName: 'Biometric Gate Student',
        gender: 'Female',
        gradeLevel: 'Grade 10',
        guardianName: 'Guardian Test',
      },
    });
    assert.equal(bioStu.status, 201);
    const bioStudentId = bioStu.data.student.id;

    const dev = await jsonRequest<{ deviceTokenOnce: string }>('/biometric/devices', {
      method: 'POST',
      token: adminToken,
      body: {
        schoolId: 'sch-001',
        deviceCode: 'TEST-BIO-01',
        deviceName: 'Test Gate Scanner',
        deviceType: 'fingerprint',
      },
    });
    assert.equal(dev.status, 201);
    const deviceToken = dev.data.deviceTokenOnce;

    const consent = await jsonRequest<{ consent: { id: string } }>('/biometric/consents', {
      method: 'POST',
      token: adminToken,
      body: {
        studentId: bioStudentId,
        guardianName: 'Guardian Test',
        consentMethod: 'signed_form',
      },
    });
    assert.equal(consent.status, 201);

    const enroll = await jsonRequest('/biometric/enrollments', {
      method: 'POST',
      token: adminToken,
      body: {
        studentId: bioStudentId,
        method: 'fingerprint',
        vendorReference: 'FP-TEST-8812',
      },
    });
    assert.equal(enroll.status, 201);

    const payloadObj = {
      eventId: 'evt-test-1001',
      method: 'fingerprint',
      vendorReference: 'FP-TEST-8812',
      status: 'Present',
    };
    const rawBody = JSON.stringify(payloadObj);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac('sha256', deviceToken).update(`${ts}.${rawBody}`).digest('hex');

    const eventRes = await fetch(`${baseUrl}/biometric/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Code': 'TEST-BIO-01',
        'X-Device-Token': deviceToken,
        'X-Device-Timestamp': ts,
        'X-Device-Signature': sig,
      },
      body: rawBody,
    });
    assert.equal(eventRes.status, 201);

    const replayRes = await fetch(`${baseUrl}/biometric/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Code': 'TEST-BIO-01',
        'X-Device-Token': deviceToken,
        'X-Device-Timestamp': ts,
        'X-Device-Signature': sig,
      },
      body: rawBody,
    });
    assert.equal(replayRes.status, 409);

    const withdraw = await jsonRequest<{ revokedEnrollments: number }>(
      `/biometric/consents/${consent.data.consent.id}/withdraw`,
      { method: 'POST', token: adminToken },
    );
    assert.equal(withdraw.status, 200);
    assert.ok(withdraw.data.revokedEnrollments >= 1);
  });

  it('12. Enforces API rate limiting middleware returning 429 on burst abuse', async () => {
    rateLimitModule.resetRateLimiterForTests();
    const limiter = rateLimitModule.createRateLimiter({
      windowMs: 10_000,
      maxRequests: 2,
      keyPrefix: 'test',
    });
    const appTest = express();
    appTest.use(limiter);
    appTest.get('/ping', (_req, res) => res.json({ ok: true }));

    let limitSrv: Server | null = null;
    await new Promise<void>((resolve) => {
      limitSrv = appTest.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = limitSrv!.address() as { port: number };
    const r1 = await fetch(`http://127.0.0.1:${addr.port}/ping`);
    const r2 = await fetch(`http://127.0.0.1:${addr.port}/ping`);
    const r3 = await fetch(`http://127.0.0.1:${addr.port}/ping`);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    await new Promise<void>((resolve) => {
      limitSrv!.closeAllConnections?.();
      limitSrv!.close(() => resolve());
    });
  });

  it('13. Lists 15 ESN-X services, issues Temporary Service IDs, and blocks automated denial of essential public services', async () => {
    const dir = await jsonRequest<{ services: { id: string; sector: string }[]; total: number }>(
      '/esnx/services',
    );
    assert.equal(dir.status, 200);
    assert.equal(dir.data.total, 15);

    const submit = await jsonRequest<{
      request?: { id: string; trackingCode: string; temporaryServiceId: string; status: string };
    }>('/esnx/services/srv-03/request', {
      method: 'POST',
      body: {
        applicantName: 'Tolera Gadisa',
        applicantRegion: 'Oromia — Jimma',
        summary: 'Maternal primary clinic checkup scheduling for rural household.',
      },
    });
    assert.equal(submit.status, 201);
    assert.match(submit.data.request?.temporaryServiceId || '', /^TMP-ESN-\d{4}-\d{6}$/);
    const reqId = submit.data.request!.id;

    // Automated or unilateral denial must be rejected (400)
    const deniedAttempt = await jsonRequest<{ error?: string }>(
      `/esnx/service-requests/${reqId}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { status: 'denied' },
      },
    );
    assert.equal(deniedAttempt.status, 400);
    assert.match(deniedAttempt.data.error || '', /prohibited/i);

    const approveReq = await jsonRequest<{ request?: { status: string } }>(
      `/esnx/service-requests/${reqId}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { status: 'approved', reviewNote: 'Clinic appointment confirmed by officer.' },
      },
    );
    assert.equal(approveReq.status, 200);
    assert.equal(approveReq.data.request?.status, 'approved');
  });

  it('14. Updates Smart Agriculture market prices (DEMO DATA) and publishes regional advisories', async () => {
    const priceRes = await jsonRequest<{
      price?: { commodity: string; priceEtb: number; sourceLabel: string };
    }>('/esnx/agriculture/prices', {
      method: 'POST',
      token: adminToken,
      body: {
        commodity: 'Magna White Teff',
        category: 'Grain',
        marketName: 'Adama Central Market',
        region: 'Oromia',
        unit: '100 kg (Quintal)',
        priceEtb: 12950,
      },
    });
    assert.equal(priceRes.status, 200);
    assert.equal(priceRes.data.price?.priceEtb, 12950);
    assert.equal(priceRes.data.price?.sourceLabel, 'DEMO DATA');

    const advRes = await jsonRequest<{ advisory?: { id: string; sourceLabel: string } }>(
      '/esnx/agriculture/advisories',
      {
        method: 'POST',
        token: adminToken,
        body: {
          title: 'Bale Highland Wheat Rust Scouting',
          region: 'Oromia — Bale',
          cropFocus: 'Bread Wheat',
          severity: 'watch',
          summary: 'Cool morning dew observed across Bale plateau demonstration plots.',
          recommendedAction: 'Coordinate weekly field agent leaf inspection.',
        },
      },
    );
    assert.equal(advRes.status, 201);
    assert.equal(advRes.data.advisory?.sourceLabel, 'DEMO DATA');
  });

  it('15. Posts Employment & Skills opportunities, submits applications, and processes human officer review', async () => {
    const postOpp = await jsonRequest<{ opportunity?: { id: string; status: string } }>(
      '/esnx/employment/opportunities',
      {
        method: 'POST',
        token: adminToken,
        body: {
          title: 'Agri-Data & Soil Sensor Technician',
          organization: 'Oromia Agricultural Transformation Desk',
          category: 'Agriculture & Agri-Tech',
          opportunityType: 'apprenticeship',
          region: 'Oromia — Adama',
          salaryOrStipendEtb: 12500,
          slots: 20,
        },
      },
    );
    assert.equal(postOpp.status, 201);
    const oppId = postOpp.data.opportunity!.id;

    const applyRes = await jsonRequest<{ application?: { id: string; status: string } }>(
      `/esnx/employment/${oppId}/apply`,
      {
        method: 'POST',
        body: {
          applicantName: 'Abdisa Fufa',
          region: 'Oromia — Adama',
          contactInfo: 'abdisa.fufa@uems.edu',
          skillSummary: 'TVET Level IV ICT & Embedded Telemetry graduate via UEMS X.',
        },
      },
    );
    assert.equal(applyRes.status, 201);
    assert.equal(applyRes.data.application?.status, 'submitted');

    const reviewApp = await jsonRequest<{ application?: { status: string } }>(
      `/esnx/employment/applications/${applyRes.data.application!.id}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { status: 'shortlisted', reviewNote: 'Verified TVET credentials.' },
      },
    );
    assert.equal(reviewApp.status, 200);
    assert.equal(reviewApp.data.application?.status, 'shortlisted');
  });

  it('16. Enforces ESN-X AI uncertainty policy and broadcasts/marks-read national notifications', async () => {
    if (!process.env.GEMINI_API_KEY) {
      const predictive = await jsonRequest<{
        error?: string;
        oversightPolicy?: { domain: string; humanReviewRequired: boolean; uncertaintyNote?: string };
      }>('/ai/assist', {
        method: 'POST',
        token: adminToken,
        body: {
          taskType: 'predictive_analytics',
          language: 'am',
          subject: 'Regional Grain Forecast',
          prompt: 'Analyze seasonal cereal trend uncertainties',
        },
      });
      assert.equal(predictive.status, 503);
      assert.equal(predictive.data.oversightPolicy?.domain, 'economy');
      assert.equal(predictive.data.oversightPolicy?.humanReviewRequired, true);
      assert.match(predictive.data.oversightPolicy?.uncertaintyNote || '', /uncertainty/i);
    }

    const broadcast = await jsonRequest<{ notification?: { id: string; read: boolean } }>(
      '/esnx/notifications',
      {
        method: 'POST',
        token: adminToken,
        body: {
          title: 'EDRMC Seasonal Preparedness Test Bulletin',
          message: 'Regional woredas confirm preparedness stock levels.',
          recipientRole: 'national_admin',
          schoolId: 'national',
        },
      },
    );
    assert.equal(broadcast.status, 201);
    assert.equal(broadcast.data.notification?.read, false);

    const markRead = await jsonRequest<{ notification?: { read: boolean } }>(
      `/notifications/${broadcast.data.notification!.id}/read`,
      { method: 'POST', token: adminToken },
    );
    assert.equal(markRead.status, 200);
    assert.equal(markRead.data.notification?.read, true);
  });

  it('17. Enforces SSRF-safe validation and reachability checks on configurable Application Access Link', async () => {
    const initial = await jsonRequest<{ appLinkConfig: { url: string; status: string } }>(
      '/esnx/app-link',
    );
    assert.equal(initial.status, 200);
    assert.equal(
      initial.data.appLinkConfig.url,
      'https://wabi5656.github.io/ETHIOPIA-SMART-NATIONS-X/',
    );

    const ssrfTargets = [
      'http://127.0.0.1:3000/api/workspace',
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost:8080',
      'file:///etc/passwd',
    ];
    for (const url of ssrfTargets) {
      const blocked = await jsonRequest<{ error?: string }>('/esnx/app-link', {
        method: 'PATCH',
        token: adminToken,
        body: { url, label: 'Unsafe URL' },
      });
      assert.equal(blocked.status, 400, `Expected SSRF block for ${url}`);
    }

    const validateBlocked = await jsonRequest('/esnx/app-link/validate', {
      method: 'POST',
      token: adminToken,
      body: { url: 'http://10.0.0.5/internal' },
    });
    assert.equal(validateBlocked.status, 400);
  });

  it('18. Supports citizen/farmer self-registration, consent-gated profiles & Skills Passports, and strict RBAC workspace isolation', async () => {
    const reg = await jsonRequest<{
      account: { id: string; role: string; username: string };
    }>('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Biftu Chala',
        username: 'biftu.citizen',
        email: 'biftu.citizen@esnx.et',
        password: 'CitizenPass!2026',
        role: 'citizen',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.account.role, 'citizen');

    const login = await jsonRequest<{ token: string }>('/auth/login', {
      method: 'POST',
      body: { username: 'biftu.citizen', password: 'CitizenPass!2026' },
    });
    assert.equal(login.status, 200);
    const citizenToken = login.data.token;

    const saveProfile = await jsonRequest<{
      profile: { region: string; consentProfileSharing: boolean; dataMinimizationEnabled: boolean };
    }>('/esnx/profiles/me', {
      method: 'POST',
      token: citizenToken,
      body: {
        region: 'Oromia',
        sectorFocus: 'Water & Environmental Protection',
        bio: 'Community water quality volunteer.',
        skillsSummary: 'Hydrology sampling, community alert reporting',
        consentProfileSharing: false,
        consentSkillsPassport: true,
        dataMinimizationEnabled: true,
      },
    });
    assert.equal(saveProfile.status, 200);
    assert.equal(saveProfile.data.profile.consentProfileSharing, false);

    // Non-consented profile must be hidden from anonymous directory queries
    const publicProfiles = await jsonRequest<{ profiles: { username: string }[] }>('/esnx/profiles');
    assert.equal(publicProfiles.status, 200);
    assert.ok(!publicProfiles.data.profiles.some((p) => p.username === 'biftu.citizen'));

    const passportRes = await jsonRequest<{
      passport: { passportCode: string; consentGranted: boolean; skills: string[] };
    }>('/esnx/skills-passport/consent', {
      method: 'POST',
      token: citizenToken,
      body: {
        consentGranted: true,
        educationLevel: 'TVET Level IV',
        verifiedCredentialsSummary: 'Water Quality & GIS Monitoring Certificate',
        skills: 'Water Testing, Community Organizing',
      },
    });
    assert.equal(passportRes.status, 200);
    assert.equal(passportRes.data.passport.consentGranted, true);

    // Citizen workspace must exclude school students & auditLogs
    const citizenWs = await jsonRequest<{
      students: unknown[];
      auditLogs: unknown[];
    }>('/workspace', { token: citizenToken });
    assert.equal(citizenWs.status, 200);
    assert.equal(citizenWs.data.students.length, 0);
    assert.equal(citizenWs.data.auditLogs.length, 0);
  });

  it('19. Executes Innovation, Public Projects, Smart Water Monitor, Citizen Feedback, and X-Connect Marketplace workflows', async () => {
    const innov = await jsonRequest<{ listing: { code: string; sourceLabel: string } }>(
      '/esnx/innovations',
      {
        method: 'POST',
        token: adminToken,
        body: {
          track: 'innovation',
          title: 'Solar Drip Irrigation Telemetry',
          organization: 'Adama AgriTech Lab',
          region: 'Oromia',
          sector: 'Agriculture & Agri-Tech',
          stage: 'Prototype',
          summary: 'Low-cost soil moisture solar telemetry controller for smallholder plots.',
          fundingNeededEtb: 450000,
        },
      },
    );
    assert.equal(innov.status, 201);
    assert.equal(innov.data.listing.sourceLabel, 'DEMO DATA');

    const proj = await jsonRequest<{ project: { projectCode: string; progressPct: number } }>(
      '/esnx/projects',
      {
        method: 'POST',
        token: adminToken,
        body: {
          title: 'Hawassa Smart Solar Streetlight Corridor',
          sector: 'Smart City & Urban Development',
          region: 'Sidama',
          implementingAgency: 'Sidama Urban Bureau',
          budgetEtb: 18500000,
          progressPct: 45,
          status: 'in_progress',
        },
      },
    );
    assert.equal(proj.status, 201);
    assert.equal(proj.data.project.progressPct, 45);

    const water = await jsonRequest<{ report: { id: string; status: string } }>(
      '/esnx/water-reports',
      {
        method: 'POST',
        body: {
          stationOrSite: 'Ziway Borehole #4',
          region: 'Oromia',
          resourceType: 'Community Borehole',
          qualityStatus: 'advisory',
          issueSummary: 'Turbidity increased slightly after seasonal rain.',
          reportedBy: 'Biftu Chala',
        },
      },
    );
    assert.equal(water.status, 201);

    const waterResolve = await jsonRequest<{ report: { status: string } }>(
      `/esnx/water-reports/${water.data.report.id}/resolve`,
      { method: 'POST', token: adminToken, body: { status: 'resolved' } },
    );
    assert.equal(waterResolve.status, 200);
    assert.equal(waterResolve.data.report.status, 'resolved');

    const feedback = await jsonRequest<{ feedback: { id: string; status: string } }>(
      '/esnx/feedback',
      {
        method: 'POST',
        body: {
          category: 'suggestion',
          sector: 'Transportation & Logistics',
          region: 'Addis Ababa / Finfinne',
          submitterName: 'Biftu Chala',
          subject: 'Add Afaan Oromoo & Amharic signage at Bole Bus Hub',
          details: 'Clear trilingual wayfinding signs improve daily commuter access.',
        },
      },
    );
    assert.equal(feedback.status, 201);

    const respond = await jsonRequest<{ feedback: { status: string; officerResponse: string } }>(
      `/esnx/feedback/${feedback.data.feedback.id}/respond`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          status: 'resolved',
          officerResponse: 'Forwarded to City Transport Signage Team for Q2 rollout.',
        },
      },
    );
    assert.equal(respond.status, 200);
    assert.equal(respond.data.feedback.status, 'resolved');

    const product = await jsonRequest<{ product: { sku: string; sourceLabel: string } }>(
      '/esnx/products',
      {
        method: 'POST',
        token: adminToken,
        body: {
          name: 'Sidama Washed Specialty Coffee',
          producerName: 'Bona Zuria Cooperative',
          category: 'Agri-Produce',
          region: 'Sidama',
          unit: '10 kg Bag',
          priceEtb: 6400,
        },
      },
    );
    assert.equal(product.status, 201);
    assert.equal(product.data.product.sourceLabel, 'DEMO DATA');
  });

  it('20. Exposes updated ESN-X A-Z collections, API docs, and admin account lock controls', async () => {
    const docs = await jsonRequest<{ service: string; endpoints: { path: string }[] }>('/system/api-docs');
    assert.equal(docs.status, 200);
    assert.ok(docs.data.endpoints.some((e) => e.path.includes('/api/esnx/app-link')));
    assert.ok(docs.data.endpoints.some((e) => e.path.includes('/api/esnx/feedback')));

    const ws = await jsonRequest<{
      appLinkConfig: { url: string };
      innovationListings: unknown[];
      publicProjects: unknown[];
      waterReports: unknown[];
      citizenFeedback: unknown[];
      localProducts: unknown[];
      tourismSites: unknown[];
      userAccounts: { id: string; username: string }[];
    }>('/workspace', { token: adminToken });
    assert.equal(ws.status, 200);
    assert.ok(ws.data.innovationListings.length >= 1);
    assert.ok(ws.data.publicProjects.length >= 1);
    assert.ok(ws.data.waterReports.length >= 1);
    assert.ok(ws.data.citizenFeedback.length >= 1);
    assert.ok(ws.data.localProducts.length >= 1);
    assert.ok(ws.data.tourismSites.length >= 1);

    const citizenAcc = ws.data.userAccounts.find((a) => a.username === 'biftu.citizen');
    assert.ok(citizenAcc);
    const lockRes = await jsonRequest<{ status: string }>(
      `/esnx/accounts/${citizenAcc.id}/status`,
      { method: 'POST', token: adminToken, body: { status: 'locked' } },
    );
    assert.equal(lockRes.status, 200);
    assert.equal(lockRes.data.status, 'locked');
  });

  it('21. Returns localized backend errors via Accept-Language (om, am, en) and manages extensible language packs & overrides', async () => {
    const omInvalid = await jsonRequest<{ code?: string; error?: string }>('/auth/login', {
      method: 'POST',
      headers: { 'Accept-Language': 'om' },
      body: { username: 'unknown.user.x', password: 'bad' },
    });
    assert.equal(omInvalid.status, 401);
    assert.equal(omInvalid.data.code, 'ERR_INVALID_CREDENTIALS');
    assert.match(omInvalid.data.error || '', /Maqaan fayyadamaa|Iccitiin/i);

    const amInvalid = await jsonRequest<{ code?: string; error?: string }>('/auth/login', {
      method: 'POST',
      headers: { 'Accept-Language': 'am' },
      body: { username: 'unknown.user.x', password: 'bad' },
    });
    assert.equal(amInvalid.status, 401);
    assert.match(amInvalid.data.error || '', /የተሳሳተ|ይለፍ ቃል/);

    const prefRes = await jsonRequest<{ ok: boolean; preferredLanguage: string }>('/esnx/preferences', {
      method: 'POST',
      token: adminToken,
      body: { preferredLanguage: 'om' },
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.data.preferredLanguage, 'om');

    const langRes = await jsonRequest<{ language: { code: string; name: string } }>('/esnx/i18n/languages', {
      method: 'POST',
      token: adminToken,
      body: {
        code: 'so',
        name: 'Af-Soomaali',
        nativeName: 'Af-Soomaali',
        direction: 'ltr',
        translations: { 'common.save': 'Kaydi' },
      },
    });
    assert.equal(langRes.status, 201);
    assert.equal(langRes.data.language.code, 'so');

    const ovRes = await jsonRequest<{ override: { lang: string; key: string; value: string } }>(
      '/esnx/i18n/overrides',
      {
        method: 'POST',
        token: adminToken,
        body: {
          lang: 'om',
          key: 'common.tagline',
          value: 'ITOOPHIYAA TOKKO — DIRREE DIJITAAALAA TOKKO',
        },
      },
    );
    assert.equal(ovRes.status, 201);
    assert.equal(ovRes.data.override.lang, 'om');
  });

  it('22. Reports live Server Status, manages device sessions with revocation, and enforces Call X safety, recording consent & honest PSTN 501', async () => {
    const statusRes = await jsonRequest<{
      apiGateway: { status: string; port: number };
      database: { status: string; recordCounts: { users: number } };
      sessions: { activeCount: number; items: { jti: string }[] };
      telecomGateway: { status: string };
    }>('/system/server-status', { token: adminToken });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.apiGateway.status, 'online');
    assert.equal(statusRes.data.database.status, 'healthy');
    assert.ok(statusRes.data.sessions.activeCount >= 1);
    assert.equal(statusRes.data.telecomGateway.status, 'not_configured');

    // Register & login secondary user so we can test session revocation and Call X messaging
    await jsonRequest('/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Chaltu Bekele',
        username: 'chaltu.callx',
        email: 'chaltu.callx@esnx.et',
        password: 'CallXPass!2026',
        role: 'citizen',
      },
    });
    const loginChaltu = await jsonRequest<{ token: string; userId: string }>('/auth/login', {
      method: 'POST',
      body: { username: 'chaltu.callx', password: 'CallXPass!2026' },
    });
    assert.equal(loginChaltu.status, 200);
    const chaltuToken = loginChaltu.data.token;
    const chaltuId = loginChaltu.data.userId;

    const sessionsRes = await jsonRequest<{ sessions: { jti: string }[]; currentJti: string }>(
      '/auth/sessions',
      { token: chaltuToken },
    );
    assert.equal(sessionsRes.status, 200);
    assert.ok(sessionsRes.data.sessions.some((s) => s.jti === sessionsRes.data.currentJti));

    // Consent-required call recording guard
    const unconsentedRec = await jsonRequest<{ code?: string }>('/callx/calls', {
      method: 'POST',
      token: adminToken,
      body: {
        calleeAccountId: chaltuId,
        callType: 'voice',
        recordingRequested: true,
        recordingConsentGiven: false,
      },
    });
    assert.equal(unconsentedRec.status, 400);
    assert.equal(unconsentedRec.data.code, 'ERR_CONSENT_REQUIRED');

    // Honest Telecom PSTN gateway guard
    const pstnRes = await jsonRequest<{ code?: string }>('/callx/dial-pstn', {
      method: 'POST',
      token: adminToken,
      headers: { 'Accept-Language': 'om' },
      body: { phoneNumber: '+251911223344' },
    });
    assert.equal(pstnRes.status, 501);
    assert.equal(pstnRes.data.code, 'ERR_TELECOM_NOT_CONFIGURED');

    // Group creation + block safety check
    const grpRes = await jsonRequest<{ group: { id: string } }>('/callx/groups', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Oromia Agri Cooperative Call Group', region: 'Oromia' },
    });
    assert.equal(grpRes.status, 201);

    const blockRes = await jsonRequest('/callx/safety', {
      method: 'POST',
      token: adminToken,
      body: { targetAccountId: chaltuId, action: 'block', reason: 'Test spam block' },
    });
    assert.equal(blockRes.status, 201);

    const blockedMsg = await jsonRequest('/callx/messages', {
      method: 'POST',
      token: chaltuToken,
      body: { toAccountId: 'uems-national_admin', content: 'Should be blocked' },
    });
    assert.equal(blockedMsg.status, 403);

    await jsonRequest('/callx/safety', {
      method: 'POST',
      token: adminToken,
      body: { targetAccountId: chaltuId, action: 'unblock' },
    });

    // Revoke secondary user session and confirm 401 afterwards
    const revokeRes = await jsonRequest(`/auth/sessions/${sessionsRes.data.currentJti}/revoke`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(revokeRes.status, 200);

    const afterRevoke = await jsonRequest('/auth/sessions', { token: chaltuToken });
    assert.equal(afterRevoke.status, 401);
  });

  it('23. Rejects unauthenticated WebSocket /ws upgrades and delivers real-time chat messages across authenticated peers', async () => {
    const wsBase = baseUrl.replace(/^http/, 'ws').replace(/\/api$/, '/ws');

    await assert.rejects(
      () =>
        new Promise<void>((resolve, reject) => {
          const badWs = new WebSocket(wsBase);
          badWs.on('open', () => {
            badWs.close();
            resolve();
          });
          badWs.on('error', (err) => reject(err));
          badWs.on('unexpected-response', (_req, res) => {
            reject(new Error(`HTTP ${res.statusCode}`));
          });
        }),
    );

    const ws = new WebSocket(`${wsBase}?token=${encodeURIComponent(adminToken)}`);
    const receivedFrames: Array<{ type: string; message?: { content: string } }> = [];

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('WebSocket handshake/message timeout')), 4000);
      ws.on('message', (raw) => {
        const frame = JSON.parse(raw.toString('utf8')) as { type: string; message?: { content: string } };
        receivedFrames.push(frame);
        if (frame.type === 'ws:connected') {
          ws.send(
            JSON.stringify({
              type: 'chat:send',
              toAccountId: 'uems-national_admin',
              content: 'Akkam jirtu! Live ESN-X WebSocket test.',
            }),
          );
        } else if (frame.type === 'chat:message') {
          clearTimeout(timeout);
          resolve();
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    ws.close();
    assert.ok(receivedFrames.some((f) => f.type === 'ws:connected'));
    assert.ok(
      receivedFrames.some(
        (f) => f.type === 'chat:message' && f.message?.content === 'Akkam jirtu! Live ESN-X WebSocket test.',
      ),
    );
  });
});
