import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-id-ble-test-'));

let server: Server;
let baseUrl = '';
let ownerToken = '';
let teacherToken = '';
let studentToken = '';
let seededStudentId = '';
let seededStudentId2 = '';
let seededStudentUuid = '';
let seededSubjectId = '';
let seededSchoolId = '';

async function reqJson<T = Record<string, unknown>>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T; rawText: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const rawText = await res.text();
  let data = {} as T;
  try {
    data = JSON.parse(rawText) as T;
  } catch {
    // Non-JSON (e.g. CSV export)
  }
  return { status: res.status, data, rawText };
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
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
      }
      resolve();
    });
  });

  const setupRes = await reqJson<{ token?: string }>('/auth/setup', {
    method: 'POST',
    body: { passcode: 'OwnerPass#2026' },
  });
  ownerToken =
    setupRes.data.token ||
    authModule.issueSessionToken('national_admin', undefined, false, {
      sub: 'usr-owner',
      name: 'Barsiisaa Mitiku Mamo Nagari',
      username: 'national.admin',
      ownerVerified: true,
    });

  const db = dbModule.readDb();
  seededSchoolId = db.students[0]?.schoolId || db.schools[0]?.id || 'sch-001';
  seededStudentId = db.students[0].id;
  seededStudentUuid = db.students[0].studentUuid;
  seededStudentId2 =
    db.students.find((s) => s.schoolId === seededSchoolId && s.id !== seededStudentId)?.id || db.students[1]?.id || seededStudentId;
  seededSubjectId = db.subjects[0]?.id || 'sub-001';

  teacherToken = authModule.issueSessionToken('teacher', seededSchoolId, false, {
    sub: 'usr-teacher',
    name: 'Classroom Teacher',
    username: 'teacher.ble',
  });
  studentToken = authModule.issueSessionToken('student', seededSchoolId, false, {
    sub: 'usr-student',
    name: 'Enrolled Student',
    username: 'student.ble',
    studentId: seededStudentId,
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Owner Authority, Unified Auth, ID Cards, Gold/Navy Certificates & Smart 20m BLE Attendance', () => {
  it('allows pure username + password registration, logout, login, and password reset in one unified flow', async () => {
    const reg = await reqJson<{
      token?: string;
      account?: { username: string; role: string };
    }>('/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Chaltu Gemechu',
        username: 'chaltu.gemechu',
        password: 'StrongPassword#123',
        email: 'chaltu@uems.edu',
        role: 'teacher',
        schoolId: seededSchoolId,
      },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.account?.username, 'chaltu.gemechu');

    const logoutRes = await reqJson('/v1/auth/logout', {
      method: 'POST',
      token: reg.data.token,
      body: {},
    });
    assert.equal(logoutRes.status, 200);

    // Pure username + password login
    const loginRes = await reqJson<{ token?: string; username?: string }>('/v1/auth/login', {
      method: 'POST',
      body: { username: 'chaltu.gemechu', password: 'StrongPassword#123' },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.data.token);
    assert.equal(loginRes.data.username, 'chaltu.gemechu');

    // Forgot password request + confirm + login with reset password
    const resetReq = await reqJson<{ ok?: boolean; resetToken?: string }>('/v1/auth/password-reset/request', {
      method: 'POST',
      body: { usernameOrEmail: 'chaltu.gemechu' },
    });
    assert.equal(resetReq.status, 200);
    assert.ok(resetReq.data.resetToken);

    const resetConf = await reqJson('/v1/auth/password-reset/confirm', {
      method: 'POST',
      body: {
        resetToken: resetReq.data.resetToken,
        newPassword: 'UpdatedPassword#456',
      },
    });
    assert.equal(resetConf.status, 200);

    const loginAfterReset = await reqJson<{ token?: string }>('/v1/auth/login', {
      method: 'POST',
      body: { username: 'chaltu.gemechu', password: 'UpdatedPassword#456' },
    });
    assert.equal(loginAfterReset.status, 200);
    assert.ok(loginAfterReset.data.token);
  });

  it('grants Application Owner unrestricted direct edit & certificate printing while keeping RBAC strict for other roles', async () => {
    const issueRes = await reqJson<{
      certificate: { id: string; certificateNumber: string; verificationCode: string };
    }>('/certificates/issue', {
      method: 'POST',
      token: ownerToken,
      body: {
        studentId: seededStudentId,
        certificateType: 'graduation_certificate',
        title: 'Gold & Navy Distinction Diploma',
        requireApprovalWorkflow: true,
      },
    });
    assert.equal(issueRes.status, 201);
    const certId = issueRes.data.certificate.id;

    // Student & Teacher must be blocked from direct PATCH /certificates/:id
    const stuEdit = await reqJson(`/certificates/${certId}`, {
      method: 'PATCH',
      token: studentToken,
      body: { title: 'Tampered Title' },
    });
    assert.equal(stuEdit.status, 403);

    const tchEdit = await reqJson(`/certificates/${certId}`, {
      method: 'PATCH',
      token: teacherToken,
      body: { title: 'Teacher Direct Tamper' },
    });
    assert.equal(tchEdit.status, 403);

    // Owner has unrestricted direct edit permission
    const ownerEdit = await reqJson<{
      certificate: { title: string; correctionReason?: string; history?: Array<{ action: string }> };
    }>(`/certificates/${certId}`, {
      method: 'PATCH',
      token: ownerToken,
      body: {
        title: 'Gold & Navy Honors Diploma (Owner Verified)',
        reason: 'Official owner typographic seal correction',
      },
    });
    assert.equal(ownerEdit.status, 200);
    assert.equal(ownerEdit.data.certificate.title, 'Gold & Navy Honors Diploma (Owner Verified)');

    // Owner can progress multi-tier verification stage & inspect official document unblocked
    const verifyStage = await reqJson<{ certificate: { approvalStage: string } }>(
      `/certificates/${certId}/verify-stage`,
      {
        method: 'POST',
        token: ownerToken,
        body: { stage: 'central_verified' },
      },
    );
    assert.equal(verifyStage.status, 200);
    assert.equal(verifyStage.data.certificate.approvalStage, 'central_verified');

    // Fresh student without any prior document approval: owner accesses directly (200), teacher blocked (403)
    const freshStuRes = await reqJson<{ student: { id: string } }>('/students', {
      method: 'POST',
      token: ownerToken,
      body: {
        schoolId: seededSchoolId,
        fullName: 'Abdisa Daba Test',
        gender: 'M',
        gradeLevel: 'Grade 11',
        section: 'B',
        guardianName: 'Daba Tufa',
      },
    });
    assert.equal(freshStuRes.status, 201);
    const freshStuId = freshStuRes.data.student.id;

    const ownerDoc = await reqJson<{ documentType: string; student?: { id: string } }>(
      `/students/${freshStuId}/documents/certificate`,
      { token: ownerToken },
    );
    assert.equal(ownerDoc.status, 200);
    assert.equal(ownerDoc.data.documentType, 'certificate');
    assert.equal(ownerDoc.data.student?.id, freshStuId);

    const teacherDocWithoutApproval = await reqJson(
      `/students/${freshStuId}/documents/certificate`,
      { token: teacherToken },
    );
    assert.equal(teacherDocWithoutApproval.status, 403);

    // Public QR verification returns safe non-PII credential details
    const verifyPublic = await reqJson<{ verified: boolean; certificate: { title: string } }>(
      `/certificates/verify/${issueRes.data.certificate.verificationCode}`,
    );
    assert.equal(verifyPublic.status, 200);
    assert.equal(verifyPublic.data.verified, true);
  });

  it('supports CR80 ID batch generation, duplicate ID detection hold, and identity appeal approval', async () => {
    // Batch CR80 generation for A4 print sheet
    const batchRes = await reqJson<{ idCards: Array<{ id: string; cardNumber: string }> }>(
      '/id-cards/batch-generate',
      {
        method: 'POST',
        token: ownerToken,
        body: { schoolId: seededSchoolId },
      },
    );
    assert.equal(batchRes.status, 201);
    assert.ok(batchRes.data.idCards.length >= 1);

    // Pre-registration duplicate ID check detects seeded student
    const { readDb } = await import('../server/src/db.ts');
    const seededStudent = readDb().students[0];
    const dupRes = await reqJson<{ duplicate: boolean; suspiciousDuplicate: boolean }>(
      '/students/check-duplicate-id',
      {
        method: 'POST',
        token: ownerToken,
        body: {
          studentCode: seededStudent.studentCode,
          fullName: seededStudent.fullName,
          guardianName: seededStudent.guardianName,
        },
      },
    );
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.data.duplicate, true);
    assert.equal(dupRes.data.suspiciousDuplicate, true);

    // Suspicious registration with holdForReview pauses in Probation & creates fraud incident
    const holdRes = await reqJson<{
      pausedForReview: boolean;
      student: { id: string; status: string };
      fraudIncident: { id: string };
    }>('/students', {
      method: 'POST',
      token: ownerToken,
      body: {
        schoolId: seededSchoolId,
        fullName: seededStudent.fullName,
        gender: seededStudent.gender,
        gradeLevel: seededStudent.gradeLevel,
        section: seededStudent.section,
        guardianName: seededStudent.guardianName,
        holdForReview: true,
      },
    });
    assert.equal(holdRes.status, 202);
    assert.equal(holdRes.data.pausedForReview, true);
    assert.equal(holdRes.data.student.status, 'Probation');

    // Submit & approve Identity Correction Appeal -> clears incident and reactivates student
    const appealSub = await reqJson<{ appeal: { id: string; status: string } }>('/identity/appeals', {
      method: 'POST',
      token: studentToken,
      body: {
        studentId: holdRes.data.student.id,
        incidentId: holdRes.data.fraudIncident.id,
        appealType: 'paused_registration',
        requestedChange: 'Confirm distinct twin sibling enrollment',
        evidenceNote: 'Verified birth certificate & parent National ID submitted',
      },
    });
    assert.equal(appealSub.status, 201);
    assert.equal(appealSub.data.appeal.status, 'pending');

    const appealRev = await reqJson<{ appeal: { status: string } }>(
      `/identity/appeals/${appealSub.data.appeal.id}/review`,
      {
        method: 'POST',
        token: ownerToken,
        body: { status: 'approved', decisionNote: 'Birth records confirmed twin enrollment' },
      },
    );
    assert.equal(appealRev.status, 200);
    assert.equal(appealRev.data.appeal.status, 'approved');
    const updatedStu = readDb().students.find((s) => s.id === holdRes.data.student.id);
    assert.equal(updatedStu?.status, 'Active');
  });

  it('enforces Smart 20m BLE Attendance OFF-by-default privacy, calibration, collision guard, audio cues, audit corrections, and CSV export', async () => {
    const dbMod = await import('../server/src/db.ts');
    const stu = dbMod.readDb().students.find((s) => s.id === seededStudentId)!;

    // 1. Calibrate 20m zone
    const calRes = await reqJson<{ calibration: { nominalRadiusMeters: number } }>(
      '/smart-attendance/calibrations',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId: seededSchoolId,
          roomOrZoneName: 'Block A - Room 101',
          nominalRadiusMeters: 20,
          txPowerDbm: -59,
          rssiThresholdPresentDbm: -76,
          rssiThresholdUncertainDbm: -88,
        },
      },
    );
    assert.equal(calRes.status, 200);
    assert.equal(calRes.data.calibration.nominalRadiusMeters, 20);

    // 2. Issue rotating student BLE token & confirm multi-student device binding collision returns 409
    const tok1 = await reqJson<{ token: { tokenPublicId: string } }>('/smart-attendance/tokens/rotate', {
      method: 'POST',
      token: teacherToken,
      body: { studentId: seededStudentId, boundDeviceLabel: 'Android-BLE-Unique-01' },
    });
    assert.equal(tok1.status, 201);

    if (seededStudentId2 !== seededStudentId) {
      const collisionRes = await reqJson('/smart-attendance/tokens/rotate', {
        method: 'POST',
        token: teacherToken,
        body: { studentId: seededStudentId2, boundDeviceLabel: 'Android-BLE-Unique-01' },
      });
      assert.equal(collisionRes.status, 409);
    }

    // 3. Create session -> MUST be OFF ('idle') by default and block BLE scans until started
    const sessRes = await reqJson<{ session: { id: string; status: string } }>(
      '/smart-attendance/sessions',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId: seededSchoolId,
          gradeLevel: stu.gradeLevel,
          section: stu.section,
          subjectId: seededSubjectId,
        },
      },
    );
    assert.equal(sessRes.status, 201);
    assert.equal(sessRes.data.session.status, 'idle');
    const sessionId = sessRes.data.session.id;

    const blockedWhileOff = await reqJson(`/smart-attendance/sessions/${sessionId}/ble-detect`, {
      method: 'POST',
      token: teacherToken,
      body: { tokenPublicId: tok1.data.token.tokenPublicId, rssiDbm: -62 },
    });
    assert.equal(blockedWhileOff.status, 409);

    // 4. Turn ON attendance manually
    const startRes = await reqJson<{ session: { status: string } }>(
      `/smart-attendance/sessions/${sessionId}/control`,
      {
        method: 'POST',
        token: teacherToken,
        body: { action: 'start' },
      },
    );
    assert.equal(startRes.status, 200);
    assert.equal(startRes.data.session.status, 'active');

    // Out-of-zone signal (< -88 dBm) drops cleanly without storing trace
    const outRes = await reqJson<{ ignoredOutOfZone: boolean }>(
      `/smart-attendance/sessions/${sessionId}/ble-detect`,
      {
        method: 'POST',
        token: teacherToken,
        body: { tokenPublicId: tok1.data.token.tokenPublicId, rssiDbm: -95 },
      },
    );
    assert.equal(outRes.status, 202);
    assert.equal(outRes.data.ignoredOutOfZone, true);

    // Boundary signal (-82 dBm) triggers privacy-safe Audio Alert CUE with zero student name PII
    const boundaryRes = await reqJson<{
      entry: { requiresTeacherConfirmation: boolean; signalConfidence: string };
      audioAlert: { id: string; anonymousCueCode: string; message: string };
    }>(`/smart-attendance/sessions/${sessionId}/ble-detect`, {
      method: 'POST',
      token: teacherToken,
      body: { tokenPublicId: tok1.data.token.tokenPublicId, rssiDbm: -82 },
    });
    assert.equal(boundaryRes.status, 201);
    assert.equal(boundaryRes.data.entry.requiresTeacherConfirmation, true);
    assert.ok(boundaryRes.data.audioAlert.anonymousCueCode.startsWith('CUE-'));
    assert.ok(!boundaryRes.data.audioAlert.message.includes(stu.fullName));

    // Acknowledge audio alert
    const ackRes = await reqJson(`/smart-attendance/audio-alerts/${boundaryRes.data.audioAlert.id}/ack`, {
      method: 'POST',
      token: teacherToken,
      body: {},
    });
    assert.equal(ackRes.status, 200);

    // Teacher manual confirmation & audit correction
    const corrRes = await reqJson<{
      entry: { status: string; verifiedIdentity: boolean; auditHistory: Array<{ reason: string }> };
    }>(`/smart-attendance/sessions/${sessionId}/entries`, {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId: seededStudentId,
        status: 'Present',
        reason: 'Visually verified seated in row 3',
      },
    });
    assert.equal(corrRes.status, 200);
    assert.equal(corrRes.data.entry.verifiedIdentity, true);
    assert.equal(corrRes.data.entry.auditHistory.length, 2);

    // Export CSV sheet
    const csvRes = await reqJson(`/smart-attendance/sessions/${sessionId}/export`, {
      token: teacherToken,
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.rawText.includes(stu.studentCode));

    // Ensure owner also still holds valid seeded UUID linkage
    assert.ok(seededStudentUuid.length > 0);
  });
});
