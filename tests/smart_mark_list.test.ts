import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-smart-marks-test-'));

let server: ReturnType<express.Express['listen']>;
let baseUrl = '';
let teacherToken = '';
let studentToken = '';
let student1Id = '';
let student1Uuid = '';
let student1Code = '';
let student2Id = '';
let savedMarkId = '';

let readDb: typeof import('../server/src/db.ts').readDb;
let writeDb: typeof import('../server/src/db.ts').writeDb;
let resetDbCacheForTests: typeof import('../server/src/db.ts').resetDbCacheForTests;

async function apiJson(
  urlPath: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

before(async () => {
  process.chdir(tempDir);
  const dbMod = await import('../server/src/db.ts');
  const authMod = await import('../server/src/auth.ts');
  const smartMarksMod = await import('../server/src/routes/smartMarks.ts');
  const academicsMod = await import('../server/src/routes/academics.ts');

  readDb = dbMod.readDb;
  writeDb = dbMod.writeDb;
  resetDbCacheForTests = dbMod.resetDbCacheForTests;

  resetDbCacheForTests();
  const db = readDb();

  // Pick existing Grade 11 students from seeded DB or create isolated ones
  const existingG11 = db.students.filter((s) => s.gradeLevel === 'Grade 11');
  if (existingG11.length >= 2) {
    student1Id = existingG11[0].id;
    student1Uuid = existingG11[0].studentUuid;
    student1Code = existingG11[0].studentCode;
    student2Id = existingG11[1].id;
  } else {
    const s1 = db.students[0];
    const s2 = db.students[1];
    s1.gradeLevel = 'Grade 11';
    s1.section = 'A';
    s2.gradeLevel = 'Grade 11';
    s2.section = 'A';
    student1Id = s1.id;
    student1Uuid = s1.studentUuid;
    student1Code = s1.studentCode;
    student2Id = s2.id;
    writeDb(db);
  }

  teacherToken = authMod.issueSessionToken('teacher', undefined, false, {
    sub: 'tch-test-01',
    username: 'barsiisaa_mitiku',
    name: 'Barsiisaa Mitiku Mamo Nagari',
  });
  studentToken = authMod.issueSessionToken('student', db.students[0].schoolId, false, {
    sub: student1Id,
    username: 'stu_test_01',
    name: 'Student Viewer',
    studentId: student1Id,
  });

  const app = express();
  app.use(express.json());
  app.use('/api', smartMarksMod.smartMarksRouter);
  app.use('/api', academicsMod.academicsRouter);

  server = app.listen(0);
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(() => {
  if (server) server.close();
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Miracle X Smart Mark List 3.0 — End-to-End API & Security Suite', () => {
  it('1. Searches students by name and student ID quickly', async () => {
    const byId = await apiJson(`/api/students/search?q=${encodeURIComponent(student1Code)}`, {
      token: teacherToken,
    });
    assert.equal(byId.status, 200);
    assert.ok((byId.data.students as Array<{ id: string }>).some((s) => s.id === student1Id));

    const firstWord = (byId.data.students as Array<{ fullName: string }>)[0].fullName.split(' ')[0];
    const byName = await apiJson(`/api/students/search?q=${encodeURIComponent(firstWord)}`, {
      token: teacherToken,
    });
    assert.equal(byName.status, 200);
    assert.ok((byName.data.students as Array<{ id: string }>).some((s) => s.id === student1Id));
  });

  it('2. Loads Grade 11 Economics class roster in one unified table', async () => {
    const res = await apiJson(
      '/api/marks?academicYear=2026/2027&gradeLevel=Grade%2011&semester=Semester%201&subjectName=Economics',
      { token: teacherToken },
    );
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.ok(Array.isArray(res.data.rows));
    assert.ok((res.data.rows as unknown[]).length >= 2);
  });

  it('3. Bulk-saves multiple students, auto-calculates totals/grades, rejects invalid rows, and confirms save', async () => {
    const saveRes = await apiJson('/api/marks/bulk-save', {
      method: 'POST',
      token: teacherToken,
      body: {
        academicYear: '2026/2027',
        gradeLevel: 'Grade 11',
        semester: 'Semester 1',
        subjectName: 'Economics',
        examType: 'Regular Semester',
        weights: {
          assignmentMax: 10,
          classworkMax: 10,
          quizMax: 10,
          midExamMax: 20,
          finalExamMax: 50,
        },
        entries: [
          { studentId: student1Id, assignment: 9, classwork: 8, quiz: 9, midExam: 18, finalExam: 46 }, // 90 -> A+ Pass
          { studentId: student2Id, assignment: 8, classwork: 7, quiz: 6, midExam: 14, finalExam: 30 }, // 65 -> C+ Pass
          { studentId: 'invalid-too-high-check', assignment: 99, classwork: 0, quiz: 0, midExam: 0, finalExam: 0 },
        ],
      },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.confirmed, true);
    assert.equal(saveRes.data.message, 'SUCCESSFULLY SAVED!');
    assert.equal(saveRes.data.savedCount, 2);
    assert.equal(saveRes.data.rejectedCount, 1);

    const savedList = saveRes.data.records as Array<{
      id: string;
      studentId: string;
      total: number;
      average: number;
      letterGrade: string;
      status: string;
    }>;
    const rec1 = savedList.find((r) => r.studentId === student1Id)!;
    assert.equal(rec1.total, 90);
    assert.equal(rec1.average, 90);
    assert.equal(rec1.letterGrade, 'A+');
    assert.equal(rec1.status, 'Pass');
    savedMarkId = rec1.id;

    // Duplicate-prevention: re-saving same batch updates instead of duplicating
    const dupRes = await apiJson('/api/marks/bulk-save', {
      method: 'POST',
      token: teacherToken,
      body: {
        academicYear: '2026/2027',
        gradeLevel: 'Grade 11',
        semester: 'Semester 1',
        subjectName: 'Economics',
        examType: 'Regular Semester',
        entries: [
          { studentId: student1Id, assignment: 9, classwork: 9, quiz: 9, midExam: 18, finalExam: 46 }, // 91
        ],
      },
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.data.savedCount, 0);
    assert.equal(dupRes.data.updatedCount, 1);
  });

  it('4. Persists saved marks across DB reload and rejects scores above max weight', async () => {
    resetDbCacheForTests();
    const afterReload = await apiJson(`/api/marks/${encodeURIComponent(student1Id)}`, {
      token: teacherToken,
    });
    assert.equal(afterReload.status, 200);
    const list = afterReload.data.smartMarks as Array<{ subjectName: string; total: number }>;
    const econ = list.find((m) => m.subjectName === 'Economics');
    assert.ok(econ);
    assert.equal(econ!.total, 91);

    const invalidEdit = await apiJson(`/api/marks/${encodeURIComponent(savedMarkId)}`, {
      method: 'PUT',
      token: teacherToken,
      body: { finalExam: 75 },
    });
    assert.equal(invalidEdit.status, 400);

    const validEdit = await apiJson(`/api/marks/${encodeURIComponent(savedMarkId)}`, {
      method: 'PUT',
      token: teacherToken,
      body: { finalExam: 48 },
    });
    assert.equal(validEdit.status, 200);
    assert.equal((validEdit.data.record as { total: number }).total, 93);
  });

  it('5. Enforces strict authorization and connects saved marks to official report card', async () => {
    const forbiddenSave = await apiJson('/api/marks/bulk-save', {
      method: 'POST',
      token: studentToken,
      body: {
        subjectName: 'Economics',
        entries: [{ studentId: student1Id, assignment: 10 }],
      },
    });
    assert.equal(forbiddenSave.status, 403);

    const forbiddenOther = await apiJson(`/api/marks/${encodeURIComponent(student2Id)}`, {
      token: studentToken,
    });
    assert.equal(forbiddenOther.status, 403);

    const rc = await apiJson(`/api/report-cards/${encodeURIComponent(student1Uuid)}?academicYear=2026/2027&semester=Semester%201`, {
      token: teacherToken,
    });
    assert.equal(rc.status, 200);

    const live = await apiJson('/api/dashboard/live-stats');
    assert.equal(live.status, 200);
    assert.equal(live.data.serviceStatus, 'healthy');
    assert.ok((live.data.totalStudents as number) > 0);
    assert.ok((live.data.totalMarkRecords as number) > 0);
  });
});
