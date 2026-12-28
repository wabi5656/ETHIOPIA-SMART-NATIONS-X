import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-exam-auth-test-'));

let server: Server;
let baseUrl = '';
let superAdminToken = '';
let generalAdminToken = '';
let schoolAdminSch1Token = '';
let studentToken = '';
let citizenToken = '';
let seededSubjectId = '';
let seededStudentId = '';
let seededTeacherId = '';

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

  const claim = await jsonRequest<{ token?: string }>('/auth/setup', {
    method: 'POST',
    body: { passcode: 'OwnerMaster#2026' },
  });
  if (claim.status === 200 && claim.data.token) {
    superAdminToken = claim.data.token;
  } else {
    superAdminToken = authModule.issueSessionToken('national_admin', undefined, false, {
      sub: 'usr-owner',
      name: 'Barsiisaa Mitiku Mamo Nagari',
      username: 'national.admin',
      ownerVerified: true,
    });
  }

  const db = dbModule.readDb();
  const studentObj = db.students[0];
  seededStudentId = studentObj.id;
  seededSubjectId = db.subjects[0]?.id || 'subj-001';
  seededTeacherId = db.teachers[0]?.id || 'tch-001';

  generalAdminToken = authModule.issueSessionToken('regional_admin', 'sch-001', false, {
    sub: 'usr-general-admin',
    name: 'General Regional Admin',
    username: 'regional.admin',
  });

  schoolAdminSch1Token = authModule.issueSessionToken('school_admin', 'sch-001', false, {
    sub: 'usr-sch1-admin',
    name: 'School 1 Admin',
    username: 'school1.admin',
  });

  studentToken = authModule.issueSessionToken('student', studentObj.schoolId, false, {
    sub: 'usr-stu-1',
    name: studentObj.fullName,
    username: 'student.one',
    studentId: studentObj.id,
  });

  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'usr-cit-1',
    name: 'Citizen Chaltu',
    username: 'citizen.chaltu',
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

describe('UEMS Full Examination Administration, Attempt Lifecycle & Owner Profile Authorization', () => {
  it('exposes auth status with hasRegisteredAccounts and ownerVerified for Super Admin', async () => {
    const anonStatus = await jsonRequest<{
      configured?: boolean;
      hasRegisteredAccounts?: boolean;
      ownerVerified?: boolean;
    }>('/auth/status');
    assert.equal(anonStatus.status, 200);
    assert.equal(anonStatus.data.hasRegisteredAccounts, true);
    assert.equal(anonStatus.data.ownerVerified, false);

    const ownerStatus = await jsonRequest<{
      authenticated?: boolean;
      role?: string;
      ownerVerified?: boolean;
    }>('/auth/status', { token: superAdminToken });
    assert.equal(ownerStatus.status, 200);
    assert.equal(ownerStatus.data.authenticated, true);
    assert.equal(ownerStatus.data.role, 'national_admin');
    assert.equal(ownerStatus.data.ownerVerified, true);
  });

  it('allows Super & General Admins unrestricted cross-school exam creation, editing, override publish, reopen, cancel, archive, soft-delete, restore, and confirmed purge', async () => {
    // 1. General Admin creates an exam across into sch-002 (Private School) with immediate attempt registration
    const created = await jsonRequest<{
      examination?: { id: string; schoolId: string; institutionLevel?: string; status: string };
      attempt?: { id: string; participantId: string; attemptNumber: number };
    }>('/examinations', {
      method: 'POST',
      token: generalAdminToken,
      body: {
        title: 'National Cross-School STEM Assessment',
        subjectId: seededSubjectId,
        gradeLevel: 'Grade 11',
        semester: 'Semester 2',
        examDate: '2026-06-15',
        maxScore: 100,
        schoolId: 'sch-002',
        institutionLevel: 'private_school',
        targetRole: 'all',
        participantId: seededStudentId,
        participantType: 'student',
        score: 91,
      },
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.examination?.id);
    assert.equal(created.data.examination?.schoolId, 'sch-002');
    assert.equal(created.data.examination?.institutionLevel, 'private_school');
    assert.ok(created.data.attempt?.id);

    const examId = created.data.examination!.id;

    // 2. Publishing draft WITHOUT overrideApproval still enforces workflow guard (400)
    const blockedPub = await jsonRequest(`/examinations/${examId}/publish`, {
      method: 'POST',
      token: generalAdminToken,
    });
    assert.equal(blockedPub.status, 400);

    // 3. Super Admin can edit examination EVEN AFTER attempt exists
    const edited = await jsonRequest<{ examination?: { title: string; maxScore: number } }>(
      `/examinations/${examId}`,
      {
        method: 'PATCH',
        token: superAdminToken,
        body: {
          title: 'National Cross-School STEM Assessment (Revised)',
          maxScore: 120,
          reason: 'Adjusted rubric after initial attempt',
        },
      },
    );
    assert.equal(edited.status, 200);
    assert.equal(edited.data.examination?.title, 'National Cross-School STEM Assessment (Revised)');
    assert.equal(edited.data.examination?.maxScore, 120);

    // 4. Super Admin publishes directly using overrideApproval: true
    const overridePub = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/publish`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { overrideApproval: true },
      },
    );
    assert.equal(overridePub.status, 200);
    assert.equal(overridePub.data.examination?.status, 'published');

    // 5. Reopen -> Cancel -> Archive -> Soft Delete -> Restore
    const reopened = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/reopen`,
      {
        method: 'POST',
        token: generalAdminToken,
        body: { reason: 'Reopen for makeup candidates' },
      },
    );
    assert.equal(reopened.status, 200);
    assert.equal(reopened.data.examination?.status, 'reopened');

    const cancelled = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/cancel`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { reason: 'Rescheduled session' },
      },
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.examination?.status, 'cancelled');

    const archived = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/archive`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { reason: 'End of cycle archive' },
      },
    );
    assert.equal(archived.status, 200);
    assert.equal(archived.data.examination?.status, 'archived');

    const softDeleted = await jsonRequest<{ deleted?: boolean; permanent?: boolean; examination?: { status: string } }>(
      `/examinations/${examId}`,
      {
        method: 'DELETE',
        token: superAdminToken,
        body: { permanent: false, reason: 'Moved to trash' },
      },
    );
    assert.equal(softDeleted.status, 200);
    assert.equal(softDeleted.data.permanent, false);
    assert.equal(softDeleted.data.examination?.status, 'deleted');

    const restored = await jsonRequest<{ examination?: { status: string } }>(
      `/examinations/${examId}/restore`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { reason: 'Restored after audit verification' },
      },
    );
    assert.equal(restored.status, 200);
    assert.equal(restored.data.examination?.status, 'reopened');

    // 6. Permanent deletion requires explicit confirmPermanentDelete: true
    const purgeMissingConfirm = await jsonRequest(`/examinations/${examId}`, {
      method: 'DELETE',
      token: superAdminToken,
      body: { permanent: true },
    });
    assert.equal(purgeMissingConfirm.status, 400);

    const purged = await jsonRequest<{ deleted?: boolean; permanent?: boolean }>(`/examinations/${examId}`, {
      method: 'DELETE',
      token: superAdminToken,
      body: { permanent: true, confirmPermanentDelete: true, reason: 'Cleanup test exam' },
    });
    assert.equal(purged.status, 200);
    assert.equal(purged.data.deleted, true);
    assert.equal(purged.data.permanent, true);
  });

  it('supports unlimited examination attempts, reopening/editing approved attempts, teacher attempts, and full audit history', async () => {
    const examRes = await jsonRequest<{ examination?: { id: string } }>('/examinations', {
      method: 'POST',
      token: superAdminToken,
      body: {
        title: 'Biology Mastery Exam',
        subjectId: seededSubjectId,
        gradeLevel: 'Grade 11',
        semester: 'Semester 1',
        examDate: '2026-06-20',
        maxScore: 100,
        schoolId: 'sch-002',
      },
    });
    assert.equal(examRes.status, 201);
    const examId = examRes.data.examination!.id;

    // Attempt #1 for stu-001
    const att1 = await jsonRequest<{ attempt?: { id: string; attemptNumber: number; status: string } }>(
      `/examinations/${examId}/attempts`,
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          participantId: seededStudentId,
          participantType: 'student',
          score: 76,
          status: 'submitted',
          reason: 'First sitting',
        },
      },
    );
    assert.equal(att1.status, 201);
    assert.equal(att1.data.attempt?.attemptNumber, 1);
    const att1Id = att1.data.attempt!.id;

    // Approve Attempt #1
    const approved1 = await jsonRequest<{ attempt?: { status: string } }>(
      `/examination-attempts/${att1Id}/approve`,
      {
        method: 'POST',
        token: generalAdminToken,
        body: { reason: 'Initial grading approved' },
      },
    );
    assert.equal(approved1.status, 200);
    assert.equal(approved1.data.attempt?.status, 'approved');

    // Attempt #2 for SAME student stu-001 MUST NOT be blocked by Attempt #1 approval!
    const att2 = await jsonRequest<{ attempt?: { id: string; attemptNumber: number; status: string } }>(
      `/examinations/${examId}/attempts`,
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          participantId: seededStudentId,
          participantType: 'student',
          score: 89,
          status: 'submitted',
          reason: 'Authorized retake session',
        },
      },
    );
    assert.equal(att2.status, 201);
    assert.equal(att2.data.attempt?.attemptNumber, 2);

    // Teacher attempt registration
    const teacherAtt = await jsonRequest<{ attempt?: { id: string; participantType: string } }>(
      `/examinations/${examId}/attempts`,
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          participantId: seededTeacherId,
          participantType: 'teacher',
          score: 95,
          status: 'approved',
          reason: 'Teacher licensing evaluation',
        },
      },
    );
    assert.equal(teacherAtt.status, 201);
    assert.equal(teacherAtt.data.attempt?.participantType, 'teacher');

    // Reopen Attempt #1 -> Edit score -> Reject -> Re-approve -> Soft Delete -> Restore
    const reopened = await jsonRequest<{ attempt?: { status: string } }>(
      `/examination-attempts/${att1Id}/reopen`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { reason: 'Rechecking Section B essay' },
      },
    );
    assert.equal(reopened.status, 200);
    assert.equal(reopened.data.attempt?.status, 'reopened');

    const edited = await jsonRequest<{ attempt?: { score: number; status: string } }>(
      `/examination-attempts/${att1Id}`,
      {
        method: 'PATCH',
        token: generalAdminToken,
        body: { score: 84, status: 'submitted', reason: 'Updated score after re-mark' },
      },
    );
    assert.equal(edited.status, 200);
    assert.equal(edited.data.attempt?.score, 84);

    const rejected = await jsonRequest<{ attempt?: { status: string } }>(
      `/examination-attempts/${att1Id}/reject`,
      {
        method: 'POST',
        token: generalAdminToken,
        body: { reason: 'Verification hold' },
      },
    );
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.attempt?.status, 'rejected');

    const softDel = await jsonRequest<{ attempt?: { status: string } }>(
      `/examination-attempts/${att1Id}`,
      {
        method: 'DELETE',
        token: superAdminToken,
        body: { permanent: false, reason: 'Temporary archive' },
      },
    );
    assert.equal(softDel.status, 200);
    assert.equal(softDel.data.attempt?.status, 'deleted');

    const restored = await jsonRequest<{ attempt?: { status: string } }>(
      `/examination-attempts/${att1Id}/restore`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { reason: 'Restored after committee clearance' },
      },
    );
    assert.equal(restored.status, 200);
    assert.equal(restored.data.attempt?.status, 'reopened');

    // Check full chronological history log
    const historyRes = await jsonRequest<{ history?: Array<{ action: string; reason?: string }> }>(
      `/examination-attempts/${att1Id}/history`,
      { token: superAdminToken },
    );
    assert.equal(historyRes.status, 200);
    const actions = (historyRes.data.history || []).map((h) => h.action);
    assert.ok(actions.includes('SUBMITTED'));
    assert.ok(actions.includes('APPROVED'));
    assert.ok(actions.includes('REOPENED'));
    assert.ok(actions.includes('EDITED'));
    assert.ok(actions.includes('REJECTED'));
    assert.ok(actions.includes('DELETED'));
    assert.ok(actions.includes('RESTORED'));

    // Permanent delete requires confirmation flag
    const missingConfirm = await jsonRequest(`/examination-attempts/${att1Id}`, {
      method: 'DELETE',
      token: superAdminToken,
      body: { permanent: true },
    });
    assert.equal(missingConfirm.status, 400);

    const purged = await jsonRequest<{ deleted?: boolean; permanent?: boolean }>(
      `/examination-attempts/${att1Id}`,
      {
        method: 'DELETE',
        token: superAdminToken,
        body: { permanent: true, confirmPermanentDelete: true, reason: 'Purge test attempt' },
      },
    );
    assert.equal(purged.status, 200);
    assert.equal(purged.data.permanent, true);
  });

  it('enforces RBAC boundaries for students and school-scoped administrators', async () => {
    const examRes = await jsonRequest<{ examination?: { id: string } }>('/examinations', {
      method: 'POST',
      token: superAdminToken,
      body: {
        title: 'Sch-002 Restricted Exam',
        subjectId: seededSubjectId,
        gradeLevel: 'Grade 11',
        semester: 'Semester 1',
        examDate: '2026-06-25',
        maxScore: 100,
        schoolId: 'sch-002',
      },
    });
    assert.equal(examRes.status, 201);
    const sch2ExamId = examRes.data.examination!.id;

    // School Admin from sch-001 is blocked from modifying sch-002 exam
    const crossSchoolBlocked = await jsonRequest(`/examinations/${sch2ExamId}`, {
      method: 'PATCH',
      token: schoolAdminSch1Token,
      body: { title: 'Unauthorized Cross-School Edit' },
    });
    assert.equal(crossSchoolBlocked.status, 403);

    // Student cannot approve or delete attempts or edit exams
    const studentEditBlocked = await jsonRequest(`/examinations/${sch2ExamId}`, {
      method: 'PATCH',
      token: studentToken,
      body: { title: 'Student Hack' },
    });
    assert.equal(studentEditBlocked.status, 403);

    const studentAttempt = await jsonRequest<{ attempt?: { id: string } }>(
      `/examinations/${sch2ExamId}/attempts`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { participantId: seededStudentId, participantType: 'student', score: 80 },
      },
    );
    assert.equal(studentAttempt.status, 201);
    const attemptId = studentAttempt.data.attempt!.id;

    const studentApproveBlocked = await jsonRequest(`/examination-attempts/${attemptId}/approve`, {
      method: 'POST',
      token: studentToken,
    });
    assert.equal(studentApproveBlocked.status, 403);

    const studentDeleteBlocked = await jsonRequest(`/examination-attempts/${attemptId}`, {
      method: 'DELETE',
      token: studentToken,
    });
    assert.equal(studentDeleteBlocked.status, 403);
  });

  it('grants Application Owner unrestricted profile & account editing while blocking standard citizens', async () => {
    const workspaceRes = await jsonRequest<{
      userAccounts?: Array<{ id: string; username: string; role: string }>;
      userProfiles?: Array<{ id: string; userId: string; fullName: string }>;
    }>('/workspace', { token: superAdminToken });
    assert.equal(workspaceRes.status, 200);
    const targetAccount = (workspaceRes.data.userAccounts || []).find((a) => a.role !== 'national_admin');
    const targetProfile = (workspaceRes.data.userProfiles || []).find((p) => p.userId !== 'usr-admin-a');
    assert.ok(targetAccount);
    assert.ok(targetProfile);

    // Citizen blocked from editing another user's account or profile
    const citizenAccBlocked = await jsonRequest(`/esnx/accounts/${targetAccount!.id}`, {
      method: 'PATCH',
      token: citizenToken,
      body: { fullName: 'Blocked Edit' },
    });
    assert.equal(citizenAccBlocked.status, 403);

    const citizenProfBlocked = await jsonRequest(`/esnx/profiles/${targetProfile!.id}`, {
      method: 'PATCH',
      token: citizenToken,
      body: { region: 'Addis Ababa' },
    });
    assert.equal(citizenProfBlocked.status, 403);

    // Application Owner (national_admin) edits any account and any profile freely
    const ownerAccEdit = await jsonRequest<{ account?: { fullName: string; status: string } }>(
      `/esnx/accounts/${targetAccount!.id}`,
      {
        method: 'PATCH',
        token: superAdminToken,
        body: { fullName: 'Owner Updated Account Name', status: 'active' },
      },
    );
    assert.equal(ownerAccEdit.status, 200);
    assert.equal(ownerAccEdit.data.account?.fullName, 'Owner Updated Account Name');

    const ownerProfEdit = await jsonRequest<{
      profile?: { region: string; verificationStatus: string };
    }>(`/esnx/profiles/${targetProfile!.id}`, {
      method: 'PATCH',
      token: superAdminToken,
      body: {
        region: 'Oromia · Nekemte',
        verificationStatus: 'verified_account',
      },
    });
    assert.equal(ownerProfEdit.status, 200);
    assert.equal(ownerProfEdit.data.profile?.region, 'Oromia · Nekemte');
    assert.equal(ownerProfEdit.data.profile?.verificationStatus, 'verified_account');
  });
});
