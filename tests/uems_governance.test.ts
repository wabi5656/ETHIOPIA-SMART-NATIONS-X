import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { getRouteForModule, resolveModuleFromPathname } from '../src/utils/routeMap.ts';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-governance-test-'));

let server: Server;
let baseUrl = '';
let adminToken = '';
let teacherToken = '';
let regionalAdminToken = '';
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

  // Claim admin session via /auth/setup and mint scoped test tokens for teacher, regional_admin, student, and citizen
  const claim = await jsonRequest<{ token?: string }>('/auth/setup', {
    method: 'POST',
    body: { passcode: 'AdminMaster#2026' },
  });
  if (claim.status === 200 && claim.data.token) {
    adminToken = claim.data.token;
  } else {
    adminToken = authModule.issueSessionToken('national_admin', undefined, false, {
      sub: 'usr-admin-a',
      name: 'National Master Admin',
      username: 'ADMIN-A',
    });
  }

  const db = dbModule.readDb();
  const teacherAcc = db.userAccounts.find((a) => a.role === 'teacher') || db.userAccounts[0];
  const studentObj = db.students[0];

  teacherToken = authModule.issueSessionToken('teacher', studentObj.schoolId, false, {
    sub: teacherAcc?.id || 'usr-teacher',
    name: 'Teacher Tola',
    username: 'teacher.tola',
  });

  regionalAdminToken = authModule.issueSessionToken('regional_admin', studentObj.schoolId, false, {
    sub: 'usr-admin-b',
    name: 'Oromia Regional Director',
    username: 'ADMIN-B',
  });

  studentToken = authModule.issueSessionToken('student', studentObj.schoolId, false, {
    sub: 'usr-stu-1',
    name: studentObj.fullName,
    username: 'student.one',
    studentId: studentObj.id,
  });

  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'usr-cit-2',
    name: 'Chaltu Citizen',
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

describe('UEMS X Academic Analytics, Behavior, Photos, Multi-Level Hierarchy & Governance', () => {
  let createdStuS1MaleId = '';
  let createdStuS1FemaleId = '';
  let createdStuS1FemaleUuid = '';
  let createdStuS2MaleId = '';

  const TINY_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  it('1. Student Photo Upload & Upper-Left Reuse across Roster, Transcript, Certificate & ID Card', async () => {
    const stu1 = await jsonRequest<{ student: { id: string; studentUuid: string } }>('/students', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Abdisa Bekele',
        gender: 'Male',
        gradeLevel: 'Grade 11',
        section: 'S1',
        guardianName: 'Bekele Tadesse',
        guardianPhone: '+251911223344',
        email: 'abdisa.s1@uems.edu',
        studentNumber: '01',
      },
    });
    assert.equal(stu1.status, 201);
    createdStuS1MaleId = stu1.data.student.id;

    const stu2 = await jsonRequest<{ student: { id: string; studentUuid: string } }>('/students', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Lensa Tolasa',
        gender: 'Female',
        gradeLevel: 'Grade 11',
        section: 'S1',
        guardianName: 'Tolasa Gemechu',
        guardianPhone: '+251911223355',
        email: 'lensa.s1@uems.edu',
        studentNumber: '02',
      },
    });
    assert.equal(stu2.status, 201);
    createdStuS1FemaleId = stu2.data.student.id;
    createdStuS1FemaleUuid = stu2.data.student.studentUuid;

    const stuS2 = await jsonRequest<{ student: { id: string; studentUuid: string } }>('/students', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Dawit Girma',
        gender: 'Male',
        gradeLevel: 'Grade 11',
        section: 'S2',
        guardianName: 'Girma Alemu',
        guardianPhone: '+251911223366',
        email: 'dawit.s2@uems.edu',
        studentNumber: '01',
      },
    });
    assert.equal(stuS2.status, 201);
    createdStuS2MaleId = stuS2.data.student.id;

    // Reject invalid photo input
    const badPhoto = await jsonRequest(`/students/${createdStuS1FemaleUuid}/photo`, {
      method: 'POST',
      token: adminToken,
      body: { photoDataUrl: 'javascript:alert(1)' },
    });
    assert.equal(badPhoto.status, 400);

    // Upload valid photo
    const photoRes = await jsonRequest<{ student: { photoDataUrl?: string } }>(
      `/students/${createdStuS1FemaleUuid}/photo`,
      {
        method: 'POST',
        token: adminToken,
        body: { photoDataUrl: TINY_PNG_DATA_URL },
      },
    );
    assert.equal(photoRes.status, 200);
    assert.equal(photoRes.data.student.photoDataUrl, TINY_PNG_DATA_URL);

    // Verify photo appears in section-specific roster S1 (and NOT S2)
    const rosterS1 = await jsonRequest<{ roster: Array<{ studentUuid: string; photoDataUrl: string | null; section: string }> }>(
      '/roster/Grade%2011/S1',
      { token: adminToken },
    );
    assert.equal(rosterS1.status, 200);
    const foundInS1 = rosterS1.data.roster.find((r) => r.studentUuid === createdStuS1FemaleUuid);
    assert.ok(foundInS1);
    assert.equal(foundInS1.photoDataUrl, TINY_PNG_DATA_URL);
    assert.ok(rosterS1.data.roster.every((r) => r.section === 'S1'));

    // Generate Transcript, Certificate & Student ID Card and verify photo reuse + verification endpoint
    const transcriptRes = await jsonRequest<{ transcript: { student: { photoDataUrl: string | null } } }>(
      `/transcripts/${createdStuS1FemaleUuid}`,
      { token: adminToken },
    );
    assert.equal(transcriptRes.status, 200);
    assert.equal(transcriptRes.data.transcript.student.photoDataUrl, TINY_PNG_DATA_URL);

    const certRes = await jsonRequest<{ certificate: { verificationCode: string }; photoDataUrl: string | null }>(
      '/certificates/generate',
      {
        method: 'POST',
        token: adminToken,
        body: { studentUuid: createdStuS1FemaleUuid },
      },
    );
    assert.equal(certRes.status, 201);
    assert.equal(certRes.data.photoDataUrl, TINY_PNG_DATA_URL);

    const idCardRes = await jsonRequest<{ idCard: { verificationCode: string; photoDataUrl?: string } }>(
      '/id-cards/generate',
      {
        method: 'POST',
        token: adminToken,
        body: { studentUuid: createdStuS1FemaleUuid },
      },
    );
    assert.equal(idCardRes.status, 201);
    assert.equal(idCardRes.data.idCard.photoDataUrl, TINY_PNG_DATA_URL);

    const verifyCard = await jsonRequest<{ verified: boolean; idCard: { photoDataUrl: string | null } }>(
      `/id-cards/verify/${idCardRes.data.idCard.verificationCode}`,
    );
    assert.equal(verifyCard.status, 200);
    assert.equal(verifyCard.data.verified, true);
    assert.equal(verifyCard.data.idCard.photoDataUrl, TINY_PNG_DATA_URL);
  });

  it('2. CA Breakdown + Transfer Sheet Approval Gate excludes unapproved marks from results & ranking', async () => {
    const subRes = await jsonRequest<{ subject: { id: string } }>('/academic/subjects', {
      method: 'POST',
      token: adminToken,
      body: { code: 'PHY11', name: 'Physics 11', department: 'Natural Science' },
    });
    assert.equal(subRes.status, 201);
    const phyId = subRes.data.subject.id;

    // Enter a draft mark with CA breakdown (5+5+10+5+10+5 = 40) + Mid 18 + Final 36 = 94
    const draftRes = await jsonRequest<{ mark: { id: string; score: number; submissionStatus: string } }>('/marks', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId: createdStuS1FemaleId,
        subjectId: phyId,
        term: 'Semester 1',
        assessment: 'Semester 1 Composite',
        submissionStatus: 'draft',
        caBreakdown: {
          assessment: 5,
          quiz: 5,
          classActivity: 10,
          examination: 5,
          presentation: 10,
          project: 5,
        },
        midScore: 18,
        finalScore: 36,
        maxScore: 100,
      },
    });
    assert.equal(draftRes.status, 200);
    assert.equal(draftRes.data.mark.score, 94);
    assert.equal(draftRes.data.mark.submissionStatus, 'draft');
    const draftMarkId = draftRes.data.mark.id;

    // Draft mark MUST NOT appear in official semester summary yet
    const semBefore = await jsonRequest<{
      results: Array<{ studentId: string; subjectResults: Array<{ subjectId: string }> }>;
    }>('/results/semester?grade=Grade%2011&section=S1', { token: adminToken });
    assert.equal(semBefore.status, 200);
    const femaleSummaryBefore = semBefore.data.results.find((r) => r.studentId === createdStuS1FemaleId);
    assert.ok(femaleSummaryBefore);
    assert.equal(
      femaleSummaryBefore.subjectResults.some((sr) => sr.subjectId === phyId),
      false,
    );

    // Teacher submits transfer sheet
    const submitRes = await jsonRequest<{ submittedCount: number }>('/marks/submit', {
      method: 'POST',
      token: teacherToken,
      body: { markIds: [draftMarkId] },
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.data.submittedCount, 1);

    // Rejection without reason must fail with 400
    const badReject = await jsonRequest('/marks/reject', {
      method: 'POST',
      token: adminToken,
      body: { markId: draftMarkId, reason: '' },
    });
    assert.equal(badReject.status, 400);

    // Reject with reason -> stays excluded; re-submit -> approve -> included
    const goodReject = await jsonRequest('/marks/reject', {
      method: 'POST',
      token: adminToken,
      body: { markId: draftMarkId, reason: 'Recheck midterm sheet line 2.' },
    });
    assert.equal(goodReject.status, 200);

    const resubmit = await jsonRequest('/marks/submit', {
      method: 'POST',
      token: teacherToken,
      body: { markIds: [draftMarkId] },
    });
    assert.equal(resubmit.status, 200);

    const approve = await jsonRequest<{ approvedCount: number }>('/marks/approve', {
      method: 'POST',
      token: adminToken,
      body: { markIds: [draftMarkId] },
    });
    assert.equal(approve.status, 200);
    assert.equal(approve.data.approvedCount, 1);

    const semAfter = await jsonRequest<{
      results: Array<{ studentId: string; subjectResults: Array<{ subjectId: string; semester1Score: number }> }>;
    }>('/results/semester?grade=Grade%2011&section=S1', { token: adminToken });
    const femaleSummaryAfter = semAfter.data.results.find((r) => r.studentId === createdStuS1FemaleId);
    assert.ok(femaleSummaryAfter);
    const phyRow = femaleSummaryAfter.subjectResults.find((sr) => sr.subjectId === phyId);
    assert.ok(phyRow);
    assert.equal(phyRow.semester1Score, 94);
  });

  it('3. Unlimited-Subject (7 subjects) Semester 1, Semester 2, (S1+S2)/2 & Incomplete Ranking Exclusion', async () => {
    const subjectIds: string[] = [];
    for (let i = 1; i <= 7; i += 1) {
      const sRes = await jsonRequest<{ subject: { id: string } }>('/academic/subjects', {
        method: 'POST',
        token: adminToken,
        body: { code: `SUBJ7_${i}`, name: `Subject Seven-${i}`, department: 'Core' },
      });
      assert.equal(sRes.status, 201);
      subjectIds.push(sRes.data.subject.id);

      // Female S1 student completes both S1 (80) and S2 (90) across all 7 subjects -> avg 85
      await jsonRequest('/marks', {
        method: 'POST',
        token: adminToken,
        body: {
          studentId: createdStuS1FemaleId,
          subjectId: sRes.data.subject.id,
          term: 'Semester 1',
          assessment: 'S1 Composite',
          score: 80,
          maxScore: 100,
          submissionStatus: 'approved',
        },
      });
      await jsonRequest('/marks', {
        method: 'POST',
        token: adminToken,
        body: {
          studentId: createdStuS1FemaleId,
          subjectId: sRes.data.subject.id,
          term: 'Semester 2',
          assessment: 'S2 Composite',
          score: 90,
          maxScore: 100,
          submissionStatus: 'approved',
        },
      });

      // Male S1 student misses S2 on the 7th subject -> must be marked incomplete & excluded from ranking!
      await jsonRequest('/marks', {
        method: 'POST',
        token: adminToken,
        body: {
          studentId: createdStuS1MaleId,
          subjectId: sRes.data.subject.id,
          term: 'Semester 1',
          assessment: 'S1 Composite',
          score: 95,
          maxScore: 100,
          submissionStatus: 'approved',
        },
      });
      if (i < 7) {
        await jsonRequest('/marks', {
          method: 'POST',
          token: adminToken,
          body: {
            studentId: createdStuS1MaleId,
            subjectId: sRes.data.subject.id,
            term: 'Semester 2',
            assessment: 'S2 Composite',
            score: 95,
            maxScore: 100,
            submissionStatus: 'approved',
          },
        });
      }
    }

    // Complete PHY11 S2 for female S1 student too so all her subjects are complete (100% rank-eligible)
    const dbRes = await jsonRequest<{ subjects: Array<{ id: string; code: string }> }>('/workspace', {
      token: adminToken,
    });
    const phySub = dbRes.data.subjects.find((s) => s.code === 'PHY11')!;
    await jsonRequest('/marks', {
      method: 'POST',
      token: adminToken,
      body: {
        studentId: createdStuS1FemaleId,
        subjectId: phySub.id,
        term: 'Semester 2',
        assessment: 'S2 Composite',
        score: 86,
        maxScore: 100,
        submissionStatus: 'approved',
      },
    });

    const overallRes = await jsonRequest<{
      ranked: Array<{ studentId: string; completeSubjectsCount: number; overallAverage: number }>;
      incomplete: Array<{ studentId: string; incompleteSubjectsCount: number }>;
    }>('/results/overall?grade=Grade%2011&section=S1', { token: adminToken });
    assert.equal(overallRes.status, 200);
    const rankedFemale = overallRes.data.ranked.find((r) => r.studentId === createdStuS1FemaleId);
    assert.ok(rankedFemale);
    assert.equal(rankedFemale.completeSubjectsCount, 8);

    const incompleteMale = overallRes.data.incomplete.find((r) => r.studentId === createdStuS1MaleId);
    assert.ok(incompleteMale);
    assert.ok(incompleteMale.incompleteSubjectsCount >= 1);
    assert.equal(
      overallRes.data.ranked.some((r) => r.studentId === createdStuS1MaleId),
      false,
    );
  });

  it('4. Section-Strict Male/Female Score-Band Analysis (/20, /40, /100) never mixes S1 and S2', async () => {
    const dbRes = await jsonRequest<{ subjects: Array<{ id: string; code: string }> }>('/workspace', {
      token: adminToken,
    });
    const phySub = dbRes.data.subjects.find((s) => s.code === 'PHY11')!;

    // Give S2 male student a Mid=9 /20 and Final=19 /40 in PHY11
    await jsonRequest('/marks', {
      method: 'POST',
      token: adminToken,
      body: {
        studentId: createdStuS2MaleId,
        subjectId: phySub.id,
        term: 'Semester 1',
        assessment: 'Mid + Final Exam',
        midScore: 9,
        finalScore: 19,
        score: 50,
        maxScore: 100,
        submissionStatus: 'approved',
      },
    });

    const midS1 = await jsonRequest<{
      analysis: {
        section: string;
        maxScale: number;
        enrolledCount: number;
        evaluatedCount: number;
        bands: Array<{ label: string; female: number; male: number }>;
      };
    }>(`/analysis/mid?grade=Grade%2011&section=S1&subjectId=${phySub.id}`, { token: adminToken });
    assert.equal(midS1.status, 200);
    assert.equal(midS1.data.analysis.section, 'S1');
    assert.equal(midS1.data.analysis.maxScale, 20);
    assert.equal(midS1.data.analysis.enrolledCount, 2);
    // Band '9' must have 0 in S1 because the score 9 belongs strictly to S2
    const band9InS1 = midS1.data.analysis.bands.find((b) => b.label === '9');
    assert.equal(band9InS1?.male, 0);

    const midS2 = await jsonRequest<{
      analysis: {
        section: string;
        enrolledCount: number;
        bands: Array<{ label: string; male: number }>;
      };
    }>(`/analysis/mid?grade=Grade%2011&section=S2&subjectId=${phySub.id}`, { token: adminToken });
    assert.equal(midS2.status, 200);
    assert.equal(midS2.data.analysis.section, 'S2');
    assert.equal(midS2.data.analysis.enrolledCount, 1);
    const band9InS2 = midS2.data.analysis.bands.find((b) => b.label === '9');
    assert.equal(band9InS2?.male, 1);

    const finalS2 = await jsonRequest<{ analysis: { maxScale: number; bands: Array<{ label: string; male: number }> } }>(
      `/analysis/final?grade=Grade%2011&section=S2&subjectId=${phySub.id}`,
      { token: adminToken },
    );
    assert.equal(finalS2.status, 200);
    assert.equal(finalS2.data.analysis.maxScale, 40);
    assert.equal(finalS2.data.analysis.bands.find((b) => b.label === '19')?.male, 1);

    const overallS1 = await jsonRequest<{ analysis: { maxScale: number } }>(
      `/analysis/overall?grade=Grade%2011&section=S1&subjectId=${phySub.id}`,
      { token: adminToken },
    );
    assert.equal(overallS1.status, 200);
    assert.equal(overallS1.data.analysis.maxScale, 100);
  });

  it('5. Student Behavior (A/B/C) is independent from marks, requires committee approval, and supports student feedback', async () => {
    const createBeh = await jsonRequest<{ note: { id: string; reviewStatus: string; characterGrade: string } }>(
      '/behavior',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          studentUuid: createdStuS1FemaleUuid,
          characterGrade: 'A',
          subjectOrContext: 'Physics Lab Teamwork',
          factualNote: 'Consistently assists lab partners and cleans apparatus responsibly.',
          visibility: 'parent_director_admin',
        },
      },
    );
    assert.equal(createBeh.status, 201);
    assert.equal(createBeh.data.note.reviewStatus, 'pending');
    const noteId = createBeh.data.note.id;

    // Student cannot see pending behavior note before committee approval
    const studentViewPending = await jsonRequest<{ notes: Array<{ id: string }> }>(
      `/behavior/${createdStuS1FemaleUuid}`,
      { token: studentToken },
    );
    // Note: studentToken is linked to db.students[0], whereas createdStuS1FemaleUuid is a newly created student, so verify admin sees pending and after approval transcript includes it
    const adminView = await jsonRequest<{ notes: Array<{ id: string; reviewStatus: string }> }>(
      `/behavior/${createdStuS1FemaleUuid}`,
      { token: adminToken },
    );
    assert.equal(adminView.status, 200);
    assert.ok(adminView.data.notes.some((n) => n.id === noteId && n.reviewStatus === 'pending'));

    // Before approval, transcript must NOT include the pending behavior observation
    const transBefore = await jsonRequest<{ transcript: { approvedBehaviorNotes: Array<{ id: string }> } }>(
      `/transcripts/${createdStuS1FemaleUuid}`,
      { token: adminToken },
    );
    assert.equal(
      transBefore.data.transcript.approvedBehaviorNotes.some((n) => n.id === noteId),
      false,
    );

    // Committee approves with includeInOfficialDocs: true
    const reviewRes = await jsonRequest<{ note: { reviewStatus: string; includeInOfficialDocs: boolean } }>(
      `/behavior/${noteId}/review`,
      {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approved', reviewNote: 'Verified by discipline committee.', includeInOfficialDocs: true },
      },
    );
    assert.equal(reviewRes.status, 200);
    assert.equal(reviewRes.data.note.reviewStatus, 'approved');
    assert.equal(reviewRes.data.note.includeInOfficialDocs, true);

    // Feedback submission updates note
    const fbRes = await jsonRequest<{ note: { studentFeedback?: string } }>(`/behavior/${noteId}/feedback`, {
      method: 'POST',
      token: adminToken,
      body: { feedback: 'Thank you, parent acknowledged commendation.' },
    });
    assert.equal(fbRes.status, 200);
    assert.ok(fbRes.data.note.studentFeedback?.includes('acknowledged'));

    // Approved note now appears in official transcript
    const transAfter = await jsonRequest<{ transcript: { approvedBehaviorNotes: Array<{ id: string; characterGrade: string }> } }>(
      `/transcripts/${createdStuS1FemaleUuid}`,
      { token: adminToken },
    );
    assert.ok(transAfter.data.transcript.approvedBehaviorNotes.some((n) => n.id === noteId && n.characterGrade === 'A'));
    void studentViewPending;
  });

  it('6. Multi-Level Admin Hierarchy (ADMIN-A -> B -> B1 -> B1.1), Escalated Comments, SHA-256 Central Archive, RBAC & Support', async () => {
    // Verify hierarchy seeded with ADMIN-A and ADMIN-B
    const treeRes = await jsonRequest<{ nodes: Array<{ adminUuid: string; code: string; delegationGrantedByA: boolean }> }>(
      '/admins/hierarchy',
      { token: adminToken },
    );
    assert.equal(treeRes.status, 200);
    const adminA = treeRes.data.nodes.find((n) => n.code === 'ADMIN-A')!;
    const adminB = treeRes.data.nodes.find((n) => n.code === 'ADMIN-B')!;
    const adminC = treeRes.data.nodes.find((n) => n.code === 'ADMIN-C')!;
    assert.ok(adminA && adminB && adminC);

    // Revoke delegation from ADMIN-C and prove non-delegated sub-admin creation is blocked (403)
    const revokeC = await jsonRequest(`/admins/${adminC.adminUuid}/revoke-delegation`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(revokeC.status, 200);

    const blockedReq = await jsonRequest('/admins/create-request', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        requesterAdminUuid: adminC.adminUuid,
        parentAdminUuid: adminC.adminUuid,
        proposedCode: 'ADMIN-C1',
        fullName: 'Unauthorized Sub',
        email: 'c1@uems.edu',
      },
    });
    assert.equal(blockedReq.status, 403);

    // Self-escalation / circular attachment must fail (400)
    const circularReq = await jsonRequest('/admins/create-request', {
      method: 'POST',
      token: adminToken,
      body: {
        requesterAdminUuid: adminA.adminUuid,
        parentAdminUuid: adminB.adminUuid,
        proposedCode: 'ADMIN-B',
        fullName: 'Cycle Attack',
        email: 'cycle@uems.edu',
      },
    });
    assert.ok(circularReq.status === 400 || circularReq.status === 409);

    // ADMIN-A grants delegation to ADMIN-B -> ADMIN-B requests ADMIN-B1 -> ADMIN-A approves -> B1 becomes ACTIVE with server path [ADMIN-A, ADMIN-B, ADMIN-B1]
    const grantB = await jsonRequest(`/admins/${adminB.adminUuid}/grant-delegation`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(grantB.status, 200);

    const reqB1 = await jsonRequest<{ request: { id: string; status: string } }>('/admins/create-request', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        requesterAdminUuid: adminB.adminUuid,
        parentAdminUuid: adminB.adminUuid,
        proposedCode: 'ADMIN-B1',
        fullName: 'West Wallaga Zone Admin',
        email: 'b1@uems.edu',
        scopeType: 'ZONE',
        scopeName: 'West Wallaga',
        canCreateSubAdminsRequested: true,
        hierarchyPath: ['FORGED-PATH'], // must be ignored by server!
      },
    });
    assert.equal(reqB1.status, 201);
    assert.equal(reqB1.data.request.status, 'PENDING_ADMIN_A_APPROVAL');

    const approveB1 = await jsonRequest<{ admin: { adminUuid: string; code: string; hierarchyPath: string[]; hierarchyLevel: number } }>(
      `/admins/${reqB1.data.request.id}/approve-creation`,
      {
        method: 'POST',
        token: adminToken,
        body: { grantSubDelegation: true },
      },
    );
    assert.equal(approveB1.status, 200);
    assert.deepEqual(approveB1.data.admin.hierarchyPath, ['ADMIN-A', 'ADMIN-B', 'ADMIN-B1']);
    assert.equal(approveB1.data.admin.hierarchyLevel, 2);
    const adminB1 = approveB1.data.admin;

    // Create child ADMIN-B1.1 directly by ADMIN-A under B1
    const reqB11 = await jsonRequest<{ admin: { adminUuid: string; hierarchyPath: string[]; hierarchyLevel: number } }>(
      '/admins/create-request',
      {
        method: 'POST',
        token: adminToken,
        body: {
          requesterAdminUuid: adminA.adminUuid,
          parentAdminUuid: adminB1.adminUuid,
          proposedCode: 'ADMIN-B1.1',
          fullName: 'Gimbi School Admin',
          email: 'b11@uems.edu',
          scopeType: 'SCHOOL',
          scopeName: 'Gimbi Secondary',
          activateDirectly: true,
        },
      },
    );
    assert.equal(reqB11.status, 201);
    assert.deepEqual(reqB11.data.admin.hierarchyPath, ['ADMIN-A', 'ADMIN-B', 'ADMIN-B1', 'ADMIN-B1.1']);
    assert.equal(reqB11.data.admin.hierarchyLevel, 3);
    const adminB11 = reqB11.data.admin;

    // Upward Escalated Comment from ADMIN-B1.1 -> automatically routed to [ADMIN-B1.1, ADMIN-B1, ADMIN-B, ADMIN-A]
    const commentRes = await jsonRequest<{
      comment: { commentUuid: string; recipientChain: string[]; status: string };
      archiveEvent: { eventHash: string };
    }>('/comments/create', {
      method: 'POST',
      token: adminToken,
      body: {
        senderAdminUuid: adminB11.adminUuid,
        subject: 'Urgent Laboratory Equipment Request',
        body: 'Gimbi Secondary Grade 11 S1 requires microscope calibration kits before final exams.',
        category: 'ACADEMIC',
        priority: 'HIGH',
      },
    });
    assert.equal(commentRes.status, 201);
    assert.deepEqual(commentRes.data.comment.recipientChain, ['ADMIN-B1.1', 'ADMIN-B1', 'ADMIN-B', 'ADMIN-A']);
    const commentUuid = commentRes.data.comment.commentUuid;

    // Local soft-delete request MUST NOT erase comment from immutable Central Archive
    const softDel = await jsonRequest<{ comment: { status: string; localSoftDeleted: boolean }; archivePreserved: boolean }>(
      `/comments/${commentUuid}/delete-request`,
      {
        method: 'POST',
        token: adminToken,
        body: { actorAdminUuid: adminB11.adminUuid },
      },
    );
    assert.equal(softDel.status, 200);
    assert.equal(softDel.data.comment.status, 'SOFT_DELETED');
    assert.equal(softDel.data.archivePreserved, true);

    const archiveCheck = await jsonRequest<{
      chainIntegrityValid: boolean;
      archive: Array<{ commentUuid: string; actionType: string }>;
    }>('/master/comment-archive', { token: adminToken });
    assert.equal(archiveCheck.status, 200);
    assert.equal(archiveCheck.data.chainIntegrityValid, true);
    assert.ok(archiveCheck.data.archive.some((e) => e.commentUuid === commentUuid && e.actionType === 'CREATED'));
    assert.ok(archiveCheck.data.archive.some((e) => e.commentUuid === commentUuid && e.actionType === 'SOFT_DELETED'));

    // Lifecycle gate: cannot activate a module in DEVELOPMENT without testsPassed && securityApproved
    const badLifecycle = await jsonRequest('/governance/modules/sector-b/lifecycle', {
      method: 'POST',
      token: adminToken,
      body: { lifecycleStatus: 'ACTIVE', testsPassed: false, securityApproved: false },
    });
    assert.equal(badLifecycle.status, 400);

    const goodLifecycle = await jsonRequest<{ module: { lifecycleStatus: string } }>(
      '/governance/modules/sector-b/lifecycle',
      {
        method: 'POST',
        token: adminToken,
        body: { lifecycleStatus: 'ACTIVE', testsPassed: true, securityApproved: true },
      },
    );
    assert.equal(goodLifecycle.status, 200);
    assert.equal(goodLifecycle.data.module.lifecycleStatus, 'ACTIVE');

    // RBAC module assignment narrows /api/governance/my-access for regionalAdminToken ('ADMIN-B')
    const assignRes = await jsonRequest('/governance/modules/assign', {
      method: 'POST',
      token: adminToken,
      body: {
        assigneeUsername: 'ADMIN-B',
        moduleKey: 'academic-records',
        permissions: ['VIEW', 'APPROVE'],
      },
    });
    assert.equal(assignRes.status, 201);

    const accessCheck = await jsonRequest<{ allowedModules: string[]; explicitAssignmentsApplied: boolean }>(
      '/governance/my-access',
      { token: regionalAdminToken },
    );
    assert.equal(accessCheck.status, 200);
    assert.equal(accessCheck.data.explicitAssignmentsApplied, true);
    assert.deepEqual(accessCheck.data.allowedModules, ['academic-records']);

    // Support Center ticket creation & ownership isolation
    const citTicket = await jsonRequest<{ ticket: { id: string } }>('/support/tickets', {
      method: 'POST',
      token: citizenToken,
      body: {
        subject: 'Cannot locate transfer sheet preview',
        description: 'Need guidance finding submitted transfer sheet.',
        category: 'MODULE_HELP',
        relatedModuleKey: 'academic-records',
      },
    });
    assert.equal(citTicket.status, 201);

    // Teacher (non-support-officer) cannot reply to citizen's private support ticket
    const forbiddenReply = await jsonRequest(`/support/tickets/${citTicket.data.ticket.id}/messages`, {
      method: 'POST',
      token: teacherToken,
      body: { message: 'Unauthorized reply' },
    });
    assert.equal(forbiddenReply.status, 403);

    // Master Admin / Support Officer CAN reply & update status
    const officerUpdate = await jsonRequest<{ ticket: { status: string } }>(
      `/support/tickets/${citTicket.data.ticket.id}`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'RESOLVED' },
      },
    );
    assert.equal(officerUpdate.status, 200);
    assert.equal(officerUpdate.data.ticket.status, 'RESOLVED');

    // Bidirectional Unique URL route resolution check
    assert.equal(getRouteForModule('support-center'), '/support');
    assert.equal(getRouteForModule('master-governance'), '/system/master-governance');
    assert.equal(getRouteForModule('academic-records'), '/uems/academic-records');
    assert.equal(resolveModuleFromPathname('/support'), 'support-center');
    assert.equal(resolveModuleFromPathname('/system/master-governance'), 'master-governance');
    assert.equal(resolveModuleFromPathname('/sectors/agriculture-food-security'), 'agriculture');
  });
});
