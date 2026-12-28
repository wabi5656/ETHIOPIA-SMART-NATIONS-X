import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-infinity-test-'));

let server: Server;
let baseUrl = '';
let superAdminToken = '';
let regionalAdminToken = '';
let schoolAdminSch1Token = '';
let teacherSch1Token = '';
let studentToken = '';
let citizenToken = '';
let seededStudentSch1 = '';
let seededStudentSch2 = '';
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

  regionalAdminToken = authModule.issueSessionToken('regional_admin', undefined, false, {
    sub: 'usr-reg-orm',
    name: 'Oromia Regional Director',
    username: 'regional.oromia',
  });
  schoolAdminSch1Token = authModule.issueSessionToken('director', 'sch-001', false, {
    sub: 'usr-dir-1',
    name: 'Director Campus 1',
    username: 'director.sch1',
  });
  teacherSch1Token = authModule.issueSessionToken('teacher', 'sch-001', false, {
    sub: 'usr-tch-1',
    name: 'Teacher Campus 1',
    username: 'teacher.sch1',
  });
  studentToken = authModule.issueSessionToken('student', 'sch-001', false, {
    sub: 'usr-stu-1',
    name: 'Student One',
    username: 'student.one',
  });
  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'usr-cit-1',
    name: 'Public Citizen',
    username: 'citizen.one',
  });

  const db = dbModule.readDb();
  seededStudentSch1 = db.students.find((s) => s.schoolId === 'sch-001')?.id || 'stu-001';
  seededStudentSch2 = db.students.find((s) => s.schoolId === 'sch-002')?.id || 'stu-007';
  seededSubjectId = db.subjects[0]?.id || 'sub-001';
});

after(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('UEMS Infinity Phase 1 Engine', () => {
  it('registers territorial units and institutions with duplicate blocking and Super Admin approval', async () => {
    const unitRes = await jsonRequest<{ unit: { id: string; unitCode: string; status: string }; approvalRequest?: { id: string } }>(
      '/infinity/territorial-units',
      {
        method: 'POST',
        token: regionalAdminToken,
        body: {
          level: 'woreda',
          unitCode: 'ORM-ADA-W01',
          unitName: 'Adama City Woreda 01 Education Office',
        },
      },
    );
    assert.equal(unitRes.status, 201);
    assert.equal(unitRes.data.unit.status, 'pending_approval');
    assert.ok(unitRes.data.approvalRequest?.id);

    // Duplicate unit code blocked with 409
    const dupUnit = await jsonRequest('/infinity/territorial-units', {
      method: 'POST',
      token: superAdminToken,
      body: {
        level: 'woreda',
        unitCode: 'ORM-ADA-W01',
        unitName: 'Duplicate Woreda Office',
      },
    });
    assert.equal(dupUnit.status, 409);

    // Institution registered by regional admin enters pending_super_admin queue
    const instRes = await jsonRequest<{
      institution: { id: string; institutionCode: string; approvalStatus: string; schoolId?: string };
      approvalRequest?: { id: string };
    }>('/infinity/institutions', {
      method: 'POST',
      token: regionalAdminToken,
      body: {
        institutionName: 'Adama STEM Preparatory School',
        institutionLevel: 'school',
        region: 'Oromia',
        zone: 'East Shewa',
        woreda: 'Adama',
        ownershipType: 'government',
      },
    });
    assert.equal(instRes.status, 201);
    assert.equal(instRes.data.institution.approvalStatus, 'pending_super_admin');
    assert.ok(instRes.data.institution.institutionCode.startsWith('INST-ORO-'));
    assert.ok(instRes.data.approvalRequest?.id);

    // Only Super Admin approves queued institution
    const nonSuperApr = await jsonRequest(`/infinity/approvals/${instRes.data.approvalRequest!.id}/decision`, {
      method: 'POST',
      token: regionalAdminToken,
      body: { decision: 'approved' },
    });
    assert.equal(nonSuperApr.status, 403);

    const superApr = await jsonRequest<{ approval: { status: string } }>(
      `/infinity/approvals/${instRes.data.approvalRequest!.id}/decision`,
      {
        method: 'POST',
        token: superAdminToken,
        body: { decision: 'approved', note: 'Verified regional STEM charter' },
      },
    );
    assert.equal(superApr.status, 200);
    assert.equal(superApr.data.approval.status, 'approved');
  });

  it('supports 17-field Universal Employee registration, instant lookup, duplicate guard, movements, and school scope RBAC', async () => {
    const createEmp = await jsonRequest<{
      employee: {
        id: string;
        employeeId: string;
        employeeCode: string;
        institutionName: string;
        linkedStudentIds: string[];
      };
    }>('/infinity/employees', {
      method: 'POST',
      token: schoolAdminSch1Token,
      body: {
        employeeId: 'EMP-ETH-9901',
        employeeCode: 'FAC-9901',
        fullName: 'Abebe Bikila Lemma',
        gender: 'Male',
        positionTitle: 'Senior Physics Teacher',
        department: 'Natural Sciences',
        schoolId: 'sch-001',
        phoneNumber: '+251 911 887 766',
        email: 'abebe.lemma@uems.edu.et',
        assignedClasses: ['Grade 10-A', 'Grade 11-A'],
        assignedSubjects: ['Physics'],
      },
    });
    assert.equal(createEmp.status, 201);
    assert.equal(createEmp.data.employee.employeeId, 'EMP-ETH-9901');
    assert.equal(createEmp.data.employee.employeeCode, 'FAC-9901');

    // Duplicate Employee ID / Code blocked
    const dupEmp = await jsonRequest('/infinity/employees', {
      method: 'POST',
      token: superAdminToken,
      body: {
        employeeId: 'EMP-ETH-9901',
        fullName: 'Duplicate Staff',
        email: 'dup@uems.edu.et',
        schoolId: 'sch-001',
      },
    });
    assert.equal(dupEmp.status, 409);

    // Cross-school registration denied for sch-001 Director
    const crossSchool = await jsonRequest('/infinity/employees', {
      method: 'POST',
      token: schoolAdminSch1Token,
      body: {
        fullName: 'Cross School Staff',
        email: 'cross@uems.edu.et',
        schoolId: 'sch-002',
      },
    });
    assert.equal(crossSchool.status, 403);

    // Instant Employee Lookup identifies institution, department & logs activity
    const lookupRes = await jsonRequest<{
      employee: { employeeId: string; department: string };
      activities: Array<{ action: string }>;
    }>('/infinity/employees/lookup/EMP-ETH-9901', {
      token: schoolAdminSch1Token,
    });
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.data.employee.department, 'Natural Sciences');
    assert.ok(lookupRes.data.activities.some((a) => a.action === 'employee.identity_lookup'));

    // Record Promotion movement
    const movRes = await jsonRequest<{
      movement: { movementType: string; newPosition: string };
      employee: { positionTitle: string };
    }>(`/infinity/employees/${createEmp.data.employee.id}/movements`, {
      method: 'POST',
      token: schoolAdminSch1Token,
      body: {
        movementType: 'promotion',
        newPosition: 'Department Head — Natural Sciences',
        reason: 'Annual academic performance review',
      },
    });
    assert.equal(movRes.status, 201);
    assert.equal(movRes.data.movement.movementType, 'promotion');
    assert.equal(movRes.data.employee.positionTitle, 'Department Head — Natural Sciences');
  });

  it('enforces non-silent Smart Mark Entry validation, syncs marks, locks after approval, and audits corrections', async () => {
    // 1. Out-of-range (> max or negative) must reject with 400 and never silently clamp
    const invalidHigh = await jsonRequest('/infinity/smart-marks/save-batch', {
      method: 'POST',
      token: teacherSch1Token,
      body: {
        subjectId: seededSubjectId,
        gradeLevel: 'Grade 10',
        section: 'A',
        rows: [
          {
            studentId: seededStudentSch1,
            assessmentScore: 25, // Max 20
            quizScore: 8,
            medScore: 24,
            finalScore: 35,
          },
        ],
      },
    });
    assert.equal(invalidHigh.status, 400);

    const invalidNeg = await jsonRequest('/infinity/smart-marks/save-batch', {
      method: 'POST',
      token: teacherSch1Token,
      body: {
        subjectId: seededSubjectId,
        gradeLevel: 'Grade 10',
        section: 'A',
        rows: [
          {
            studentId: seededStudentSch1,
            assessmentScore: 15,
            quizScore: -2, // Negative
            medScore: 20,
            finalScore: 30,
          },
        ],
      },
    });
    assert.equal(invalidNeg.status, 400);

    // Pick another sch-001 student that is not locked (use secondary subject sub-002 to avoid locked seeded seed)
    const dbModule = await import('../server/src/db.ts');
    const secondSubjectId = dbModule.readDb().subjects[1]?.id || 'sub-002';

    // 2. Incomplete save produces Yellow indicator and INC
    const incompleteSave = await jsonRequest<{
      smartScoreBoxes: Array<{
        id: string;
        validationIndicator: string;
        gradeLetter: string;
        resultStatus: string;
      }>;
    }>('/infinity/smart-marks/save-batch', {
      method: 'POST',
      token: teacherSch1Token,
      body: {
        subjectId: secondSubjectId,
        gradeLevel: 'Grade 10',
        section: 'A',
        rows: [
          {
            studentId: seededStudentSch1,
            assessmentScore: 18,
            quizScore: 9,
            medScore: 26,
            finalScore: null,
          },
        ],
      },
    });
    assert.equal(incompleteSave.status, 200);
    assert.equal(incompleteSave.data.smartScoreBoxes[0].validationIndicator, 'yellow');
    assert.equal(incompleteSave.data.smartScoreBoxes[0].gradeLetter, 'INC');

    // 3. Complete valid save produces Green indicator & syncs into db.marks
    const completeSave = await jsonRequest<{
      smartScoreBoxes: Array<{
        id: string;
        totalScore: number;
        gradeLetter: string;
        resultStatus: string;
        validationIndicator: string;
      }>;
    }>('/infinity/smart-marks/save-batch', {
      method: 'POST',
      token: teacherSch1Token,
      body: {
        subjectId: secondSubjectId,
        gradeLevel: 'Grade 10',
        section: 'A',
        rows: [
          {
            studentId: seededStudentSch1,
            assessmentScore: 18,
            quizScore: 9,
            medScore: 26,
            finalScore: 37,
          },
        ],
      },
    });
    assert.equal(completeSave.status, 200);
    const savedBox = completeSave.data.smartScoreBoxes[0];
    assert.equal(savedBox.validationIndicator, 'green');
    assert.equal(savedBox.totalScore, 90);
    assert.equal(savedBox.gradeLetter, 'A+');
    assert.equal(savedBox.resultStatus, 'Pass');

    const syncedMark = dbModule
      .readDb()
      .marks.find((m) => m.studentId === seededStudentSch1 && m.subjectId === secondSubjectId && m.assessment === 'Smart Mark Entry Total');
    assert.ok(syncedMark);
    assert.equal(syncedMark?.score, 90);

    // Cross-school mark entry by sch-001 teacher blocked
    const crossSchoolMark = await jsonRequest('/infinity/smart-marks/save-batch', {
      method: 'POST',
      token: teacherSch1Token,
      body: {
        subjectId: secondSubjectId,
        rows: [
          {
            studentId: seededStudentSch2,
            assessmentScore: 15,
            quizScore: 8,
            medScore: 22,
            finalScore: 32,
          },
        ],
      },
    });
    assert.equal(crossSchoolMark.status, 403);

    // 4. Director approves & locks box (Blue), then teacher overwrite fails with 403 ERR_MARK_LOCKED
    const approveRes = await jsonRequest<{ smartScoreBoxes: Array<{ validationIndicator: string; locked: boolean }> }>(
      '/infinity/smart-marks/approve',
      {
        method: 'POST',
        token: schoolAdminSch1Token,
        body: { scoreBoxIds: [savedBox.id] },
      },
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.smartScoreBoxes[0].validationIndicator, 'blue');
    assert.equal(approveRes.data.smartScoreBoxes[0].locked, true);

    const lockedOverwrite = await jsonRequest<{ code?: string }>('/infinity/smart-marks/save-batch', {
      method: 'POST',
      token: teacherSch1Token,
      body: {
        subjectId: secondSubjectId,
        rows: [
          {
            studentId: seededStudentSch1,
            assessmentScore: 10,
            quizScore: 5,
            medScore: 15,
            finalScore: 20,
          },
        ],
      },
    });
    assert.equal(lockedOverwrite.status, 403);
    assert.equal(lockedOverwrite.data.code, 'ERR_MARK_LOCKED');

    // 5. Director performs audited correction
    const corrRes = await jsonRequest<{ smartScoreBox: { totalScore: number } }>(
      `/infinity/smart-marks/${savedBox.id}/correct`,
      {
        method: 'POST',
        token: schoolAdminSch1Token,
        body: {
          assessmentScore: 19,
          quizScore: 10,
          medScore: 28,
          finalScore: 38,
          reason: 'Paper remarking committee verification',
          reopen: false,
        },
      },
    );
    assert.equal(corrRes.status, 200);
    assert.equal(corrRes.data.smartScoreBox.totalScore, 95);
  });

  it('computes analytics, serves advisory intelligence insights, and isolates sensitive workspace data for students/citizens', async () => {
    const anaRes = await jsonRequest<{
      summary: { highestScore: number; lowestScore: number; classAverage: number; passRate: number };
      subjectReports: unknown[];
      schoolComparisons: unknown[];
    }>('/infinity/analytics/overview', { token: superAdminToken });
    assert.equal(anaRes.status, 200);
    assert.ok(anaRes.data.summary.highestScore >= anaRes.data.summary.lowestScore);
    assert.ok(anaRes.data.subjectReports.length >= 1);
    assert.ok(anaRes.data.schoolComparisons.length >= 1);

    const insRes = await jsonRequest<{
      advisoryNotice: string;
      insights: Array<{ humanDecisionRequired: boolean }>;
    }>('/infinity/intelligence/insights', { token: superAdminToken });
    assert.equal(insRes.status, 200);
    assert.ok(insRes.data.advisoryNotice.includes('never execute'));
    for (const ins of insRes.data.insights) {
      assert.equal(ins.humanDecisionRequired, true);
    }

    // Student & Citizen workspace projections exclude staff directory, movements, approvals, and unapproved score boxes
    for (const tok of [studentToken, citizenToken]) {
      const wsRes = await jsonRequest<{
        universalEmployees: unknown[];
        employeeMovements: unknown[];
        employeeActivities: unknown[];
        infinityApprovals: unknown[];
        smartScoreBoxes: Array<{ approvalState: string }>;
      }>('/workspace', { token: tok });
      assert.equal(wsRes.status, 200);
      assert.equal(wsRes.data.universalEmployees.length, 0);
      assert.equal(wsRes.data.employeeMovements.length, 0);
      assert.equal(wsRes.data.employeeActivities.length, 0);
      assert.equal(wsRes.data.infinityApprovals.length, 0);
      for (const box of wsRes.data.smartScoreBoxes) {
        assert.equal(box.approvalState, 'approved');
      }
    }
  });
});
