import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-national-fayidakoo-'));

let server: Server;
let baseUrl = '';
let superAdminToken = '';
let teacherToken = '';
let studentToken = '';
let seededStudentId = '';
let seededStudentUuid = '';
let seededStudentCode = '';
let seededStudentGrade = '';
let seededStudentSection = '';
let seededStudentSchoolId = '';
let seededSubjectId = '';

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
  const stu = db.students[0];
  seededStudentId = stu.id;
  seededStudentUuid = stu.studentUuid;
  seededStudentCode = stu.studentCode;
  seededStudentGrade = stu.gradeLevel;
  seededStudentSection = stu.section;
  seededStudentSchoolId = stu.schoolId;
  seededSubjectId = db.subjects[0]?.id || 'sub-001';

  teacherToken = authModule.issueSessionToken('teacher', seededStudentSchoolId, false, {
    sub: 'usr-teacher-test',
    name: 'Teacher Abebe',
    username: 'teacher.abebe',
  });

  studentToken = authModule.issueSessionToken('student', seededStudentSchoolId, false, {
    sub: 'usr-student-test',
    name: stu.fullName,
    username: 'student.test',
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

describe('UEMS National Edition & FAYIDA KOO End-to-End Verification', () => {
  it('syncs single-entry marks into MarkChangeHistory and two-sided Printable Report Card', async () => {
    const postRes = await jsonRequest<{ mark?: { id: string; score: number } }>('/marks', {
      method: 'POST',
      token: superAdminToken,
      body: {
        studentId: seededStudentId,
        subjectId: seededSubjectId,
        academicYear: '2026/2027',
        term: 'Semester 2',
        assessment: 'FINAL Exam Verification',
        score: 94,
        maxScore: 100,
        finalScore: 38,
        submissionStatus: 'approved',
      },
    });
    assert.equal(postRes.status, 200);
    assert.equal(postRes.data.mark?.score, 94);

    const histRes = await jsonRequest<{
      history: Array<{ studentId: string; newScore: number; changedBy: string; assessment: string }>;
    }>(`/marks/history?studentId=${encodeURIComponent(seededStudentId)}`, {
      token: superAdminToken,
    });
    assert.equal(histRes.status, 200);
    assert.ok(
      histRes.data.history.some(
        (h) => h.studentId === seededStudentId && h.newScore === 94 && h.assessment === 'FINAL Exam Verification',
      ),
    );

    const rcRes = await jsonRequest<{
      reportCard?: {
        verificationCode: string;
        student: { studentUuid: string; fullName: string };
        page1Academic: { overallAverage: number | null; subjects: unknown[]; finalResult: string };
        page2ConductAndApproval: {
          attendance: { attendancePercent: number };
          conductGrade: string;
          digitalStampRef: string;
        };
      };
    }>(`/report-cards/${encodeURIComponent(seededStudentUuid)}`, {
      token: superAdminToken,
    });
    assert.equal(rcRes.status, 200);
    assert.equal(rcRes.data.reportCard?.student.studentUuid, seededStudentUuid);
    assert.ok(rcRes.data.reportCard?.verificationCode.startsWith('RC-'));
    assert.ok(Array.isArray(rcRes.data.reportCard?.page1Academic.subjects));
    assert.ok(rcRes.data.reportCard?.page2ConductAndApproval.digitalStampRef.includes('UEMS-STAMP'));
  });

  it('strictly restricts Advanced Class Analysis to MED and FINAL normalized out of /100', async () => {
    const invalidRes = await jsonRequest<{ error?: string }>(
      `/analysis/class-med-final?examType=QUIZ&gradeLevel=${encodeURIComponent(seededStudentGrade)}&section=${encodeURIComponent(seededStudentSection)}`,
      { token: superAdminToken },
    );
    assert.equal(invalidRes.status, 400);
    assert.match(invalidRes.data.error || '', /MED and FINAL/i);

    for (const examType of ['MED', 'FINAL'] as const) {
      const okRes = await jsonRequest<{
        analysis?: {
          examType: string;
          normalizedScale: number;
          classAverage: number;
          gradeDistribution: Record<string, number>;
          students: unknown[];
        };
      }>(
        `/analysis/class-med-final?examType=${examType}&schoolId=${encodeURIComponent(seededStudentSchoolId)}&gradeLevel=${encodeURIComponent(seededStudentGrade)}&section=${encodeURIComponent(seededStudentSection)}`,
        { token: superAdminToken },
      );
      assert.equal(okRes.status, 200);
      assert.equal(okRes.data.analysis?.examType, examType);
      assert.equal(okRes.data.analysis?.normalizedScale, 100);
      assert.ok(typeof okRes.data.analysis?.classAverage === 'number');
      assert.ok('A' in (okRes.data.analysis?.gradeDistribution || {}));
    }
  });

  it('blocks duplicate Student ID and National ID registration and logs fraud incidents', async () => {
    const dupCodeRes = await jsonRequest<{ error?: string }>('/students', {
      method: 'POST',
      token: superAdminToken,
      body: {
        schoolId: seededStudentSchoolId,
        studentCode: seededStudentCode,
        fullName: 'Duplicate Attempt Learner',
        gradeLevel: seededStudentGrade,
        section: seededStudentSection,
        guardianName: 'Guardian Test',
        guardianPhone: '+251911000000',
        gender: 'Female',
      },
    });
    assert.equal(dupCodeRes.status, 409);

    const uniqueNid = 'ETH-9988776655';
    const firstStu = await jsonRequest<{ student?: { id: string } }>('/students', {
      method: 'POST',
      token: superAdminToken,
      body: {
        schoolId: seededStudentSchoolId,
        fullName: 'Unique Fayda Student',
        gradeLevel: seededStudentGrade,
        section: seededStudentSection,
        guardianName: 'Guardian Abebe',
        guardianPhone: '+251911000001',
        gender: 'Male',
        nationalIdNumber: uniqueNid,
      },
    });
    assert.equal(firstStu.status, 201);

    const dupNidRes = await jsonRequest<{ error?: string }>('/students', {
      method: 'POST',
      token: superAdminToken,
      body: {
        schoolId: seededStudentSchoolId,
        fullName: 'Second Learner Same Fayda',
        gradeLevel: seededStudentGrade,
        section: seededStudentSection,
        guardianName: 'Guardian Bekele',
        guardianPhone: '+251911000002',
        gender: 'Female',
        nationalIdNumber: uniqueNid,
      },
    });
    assert.equal(dupNidRes.status, 409);
  });

  it('enforces QR photo verification, blocks photo mismatch & impossible <5min multi-station scans, and allows human review', async () => {
    // 1. Verify-only returns student photo preview
    const verifyRes = await jsonRequest<{
      verified?: boolean;
      student?: { studentCode: string; fullName: string };
    }>('/biometric/qr-attendance', {
      method: 'POST',
      token: teacherToken,
      body: {
        scannedCode: seededStudentCode,
        stationCode: 'MAIN-GATE-01',
        mode: 'verify_only',
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.verified, true);
    assert.equal(verifyRes.data.student?.studentCode, seededStudentCode);

    // 2. Photo mismatch blocks attendance and logs incident
    const mismatchRes = await jsonRequest<{
      error?: string;
      fraudIncident?: { id: string; incidentType: string; status: string };
    }>('/biometric/qr-attendance', {
      method: 'POST',
      token: teacherToken,
      body: {
        scannedCode: seededStudentCode,
        stationCode: 'MAIN-GATE-01',
        mode: 'check_in',
        confirmPhotoMatch: false,
      },
    });
    assert.equal(mismatchRes.status, 409);
    assert.equal(mismatchRes.data.fraudIncident?.incidentType, 'photo_mismatch');
    assert.equal(mismatchRes.data.fraudIncident?.status, 'pending_human_review');
    const mismatchId = mismatchRes.data.fraudIncident!.id;

    // 3. Valid check-in succeeds on fresh student at Station A, then immediate Station B scan triggers impossible_multi_station
    const freshStu = await jsonRequest<{ student?: { studentCode: string } }>('/students', {
      method: 'POST',
      token: superAdminToken,
      body: {
        schoolId: seededStudentSchoolId,
        fullName: 'QR Gate Verification Student',
        gradeLevel: seededStudentGrade,
        section: seededStudentSection,
        guardianName: 'Guardian Lemma',
        guardianPhone: '+251911000010',
        gender: 'Female',
      },
    });
    assert.equal(freshStu.status, 201);
    const qrCode = freshStu.data.student!.studentCode;

    const okScan = await jsonRequest<{ ok?: boolean }>('/biometric/qr-attendance', {
      method: 'POST',
      token: teacherToken,
      body: {
        scannedCode: qrCode,
        stationCode: 'MAIN-GATE-01',
        mode: 'check_in',
        confirmPhotoMatch: true,
      },
    });
    assert.equal(okScan.status, 201);
    assert.equal(okScan.data.ok, true);

    const impossibleScan = await jsonRequest<{
      fraudIncident?: { incidentType: string };
    }>('/biometric/qr-attendance', {
      method: 'POST',
      token: teacherToken,
      body: {
        scannedCode: qrCode,
        stationCode: 'EAST-GATE-02',
        mode: 'check_in',
        confirmPhotoMatch: true,
      },
    });
    assert.equal(impossibleScan.status, 409);
    assert.equal(impossibleScan.data.fraudIncident?.incidentType, 'impossible_multi_station');

    // 4. Mandatory human review resolves pending incident
    const reviewRes = await jsonRequest<{ incident?: { status: string; reviewedBy: string } }>(
      `/biometric/fraud-incidents/${encodeURIComponent(mismatchId)}/review`,
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          status: 'cleared',
          resolutionNote: 'Verified student ID holder in principal office with guardian.',
        },
      },
    );
    assert.equal(reviewRes.status, 200);
    assert.equal(reviewRes.data.incident?.status, 'cleared');
  });

  it('runs Super Admin isolated System Testing Mode without mutating live production tables', async () => {
    const dbModule = await import('../server/src/db.ts');
    const beforeDb = dbModule.readDb();
    const beforeCounts = {
      students: beforeDb.students.length,
      marks: beforeDb.marks.length,
      attendance: beforeDb.attendance.length,
    };

    const runRes = await jsonRequest<{
      runLog?: { liveDbMutated: boolean; passedChecks: number; totalChecks: number };
    }>('/system-testing/run-sandbox', {
      method: 'POST',
      token: superAdminToken,
    });
    assert.equal(runRes.status, 200);
    assert.equal(runRes.data.runLog?.liveDbMutated, false);
    assert.equal(runRes.data.runLog?.passedChecks, runRes.data.runLog?.totalChecks);

    const afterDb = dbModule.readDb();
    assert.equal(afterDb.students.length, beforeCounts.students);
    assert.equal(afterDb.marks.length, beforeCounts.marks);
    assert.equal(afterDb.attendance.length, beforeCounts.attendance);

    const teacherForbidden = await jsonRequest('/system-testing/releases', {
      method: 'POST',
      token: teacherToken,
      body: { versionTag: 'v9', decision: 'APPROVED', note: 'Should fail RBAC' },
    });
    assert.equal(teacherForbidden.status, 403);

    const releaseOk = await jsonRequest<{ releaseDecision?: { decision: string } }>(
      '/system-testing/releases',
      {
        method: 'POST',
        token: superAdminToken,
        body: {
          versionTag: 'UEMS-NAT-2026.12',
          decision: 'APPROVED',
          note: 'All sandbox verification suites passed.',
        },
      },
    );
    assert.equal(releaseOk.status, 201);
    assert.equal(releaseOk.data.releaseDecision?.decision, 'APPROVED');
  });

  it('runs unified-auth FAYIDA KOO social, stories, communities, channels, file validation & moderation RBAC', async () => {
    const wsRes = await jsonRequest<{
      myProfile?: { accountId: string };
      channels: Array<{ id: string; polls: Array<{ id: string; options: Array<{ id: string }> }> }>;
    }>('/fayida-koo/workspace', { token: studentToken });
    assert.equal(wsRes.status, 200);
    assert.ok(wsRes.data.myProfile?.accountId);

    const postRes = await jsonRequest<{ post?: { id: string; hashtags: string[] } }>(
      '/fayida-koo/posts',
      {
        method: 'POST',
        token: studentToken,
        body: {
          postType: 'text',
          content: 'Exploring STEM collaboration on #FayidaKoo with #OromiaScholars',
        },
      },
    );
    assert.equal(postRes.status, 201);
    const postId = postRes.data.post!.id;
    assert.ok(postRes.data.post?.hashtags.includes('FayidaKoo'));

    const commentRes = await jsonRequest<{ comment?: { id: string } }>(
      `/fayida-koo/posts/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        token: teacherToken,
        body: { content: 'Great civic academic initiative!' },
      },
    );
    assert.equal(commentRes.status, 201);

    const storyRes = await jsonRequest<{ story?: { id: string; expiresAt: string } }>(
      '/fayida-koo/stories',
      {
        method: 'POST',
        token: studentToken,
        body: { caption: '24-hour science fair update!', accentTone: 'emerald' },
      },
    );
    assert.equal(storyRes.status, 201);

    // Private community creation -> student requests join -> admin approves
    const comRes = await jsonRequest<{ community?: { id: string } }>('/fayida-koo/communities', {
      method: 'POST',
      token: teacherToken,
      body: {
        name: 'Private STEM Olympiad Hub',
        description: 'Regional Olympiad preparation group.',
        category: 'STEM & Research',
        privacy: 'private',
      },
    });
    assert.equal(comRes.status, 201);
    const comId = comRes.data.community!.id;

    const joinReq = await jsonRequest<{ status?: string }>(`/fayida-koo/communities/${comId}/join`, {
      method: 'POST',
      token: studentToken,
    });
    assert.equal(joinReq.status, 200);
    assert.equal(joinReq.data.status, 'pending_approval');

    const approveMember = await jsonRequest<{ community?: { memberAccountIds: string[] } }>(
      `/fayida-koo/communities/${comId}/approve-member`,
      {
        method: 'POST',
        token: teacherToken,
        body: { accountId: 'usr-student-test' },
      },
    );
    assert.equal(approveMember.status, 200);
    assert.ok(approveMember.data.community?.memberAccountIds.includes('usr-student-test'));

    // File validation rejects .exe and accepts .pdf
    const badFile = await jsonRequest('/fayida-koo/files', {
      method: 'POST',
      token: teacherToken,
      body: { fileName: 'malware.exe', sizeKb: 100, downloadPermission: 'public' },
    });
    assert.equal(badFile.status, 400);

    const goodFile = await jsonRequest<{ file?: { fileExt: string } }>('/fayida-koo/files', {
      method: 'POST',
      token: teacherToken,
      body: { fileName: 'grade11-biology-notes.pdf', sizeKb: 320, downloadPermission: 'public' },
    });
    assert.equal(goodFile.status, 201);
    assert.equal(goodFile.data.file?.fileExt, 'pdf');

    // Report post & verify moderation RBAC (teacher cannot resolve, superAdmin can resolve)
    const repRes = await jsonRequest<{ report?: { id: string } }>(
      `/fayida-koo/posts/${encodeURIComponent(postId)}/report`,
      {
        method: 'POST',
        token: teacherToken,
        body: { reason: 'Testing moderation queue review' },
      },
    );
    assert.equal(repRes.status, 201);
    const reportId = repRes.data.report!.id;

    const teacherMod = await jsonRequest(`/fayida-koo/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      token: teacherToken,
      body: { decision: 'dismissed' },
    });
    assert.equal(teacherMod.status, 403);

    const adminMod = await jsonRequest<{ report?: { status: string } }>(
      `/fayida-koo/admin/reports/${reportId}/resolve`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { decision: 'dismissed' },
      },
    );
    assert.equal(adminMod.status, 200);
    assert.equal(adminMod.data.report?.status, 'dismissed');
  });
});
