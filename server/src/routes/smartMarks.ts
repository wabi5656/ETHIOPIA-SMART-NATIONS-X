import express from 'express';
import {
  allow,
  authenticate,
  type AuthRequest,
} from '../auth.ts';
import {
  appendAudit,
  getDatabasePersistenceStatus,
  makeId,
  readDb,
  writeDb,
} from '../db.ts';
import { checkDatabase } from '../postgres.ts';
import { broadcastGlobalEvent } from '../ws/signaling.ts';
import { computeLetterGrade } from './academics.ts';
import {
  DEFAULT_ASSESSMENT_WEIGHTS,
  type AssessmentWeights,
  type SmartMarkRecord,
  type SmartMarkRosterRow,
} from '../../../src/types/smartMarks.ts';
import type { MarkEntry, Student } from '../../../src/types/uems.ts';

export const smartMarksRouter = express.Router();

const WRITE_ROLES = [
  'teacher',
  'exam_officer',
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
] as const;

const CROSS_SCHOOL_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'university_admin',
]);

const ADMIN_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
]);

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function slugifySubjectId(subjectName: string): string {
  return (
    'sub-' +
    subjectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
  );
}

function normalizeWeights(input: unknown, fallback: AssessmentWeights = DEFAULT_ASSESSMENT_WEIGHTS): AssessmentWeights {
  if (!input || typeof input !== 'object') return { ...fallback };
  const raw = input as Record<string, unknown>;
  const pick = (key: keyof AssessmentWeights, min = 0, max = 100): number => {
    const val = Number(raw[key]);
    if (!Number.isFinite(val)) return fallback[key];
    return Math.min(max, Math.max(min, val));
  };
  return {
    assignmentMax: pick('assignmentMax'),
    classworkMax: pick('classworkMax'),
    quizMax: pick('quizMax'),
    midExamMax: pick('midExamMax'),
    finalExamMax: pick('finalExamMax'),
  };
}

function totalMaxOfWeights(w: AssessmentWeights): number {
  const sum = w.assignmentMax + w.classworkMax + w.quizMax + w.midExamMax + w.finalExamMax;
  return sum > 0 ? sum : 100;
}

function parseNullableNumber(val: unknown): { value: number | null; valid: boolean } {
  if (val === undefined || val === null || val === '') {
    return { value: null, valid: true };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, valid: false };
  }
  return { value: Math.round(num * 100) / 100, valid: true };
}

function canViewStudent(req: AuthRequest, student: Student): boolean {
  const role = req.user!.role;
  if (CROSS_SCHOOL_ROLES.has(role)) return true;
  if (role === 'student') return student.id === req.user!.studentId;
  if (role === 'parent') return Boolean(req.user!.parentUserId && student.parentUserId === req.user!.parentUserId);
  if (req.user!.schoolId && student.schoolId !== req.user!.schoolId) return false;
  return true;
}

function canWriteStudentSchool(req: AuthRequest, schoolId: string): boolean {
  const role = req.user!.role;
  if (CROSS_SCHOOL_ROLES.has(role)) return true;
  if (req.user!.schoolId && req.user!.schoolId !== schoolId) return false;
  return true;
}

function computeStatusFromPercent(hasAnyScore: boolean, pct: number): 'Pass' | 'Fail' | 'Incomplete' {
  if (!hasAnyScore) return 'Incomplete';
  return pct >= 50 ? 'Pass' : 'Fail';
}

function weightBucketKey(schoolId: string, academicYear: string, subjectId: string): string {
  return `${schoolId || 'all'}::${academicYear || '2026/2027'}::${subjectId || 'default'}`;
}

function matchesUniqueKey(
  r: SmartMarkRecord,
  studentId: string,
  schoolId: string,
  academicYear: string,
  semester: string,
  subjectId: string,
  examType: string,
): boolean {
  return (
    r.studentId === studentId &&
    r.schoolId === schoolId &&
    r.academicYear.toLowerCase() === academicYear.toLowerCase() &&
    r.semester.toLowerCase() === semester.toLowerCase() &&
    r.subjectId.toLowerCase() === subjectId.toLowerCase() &&
    r.examType.toLowerCase() === examType.toLowerCase()
  );
}

// 1. FAST SMART STUDENT SEARCH — search by name, ID, registration code, class, section
smartMarksRouter.get('/students/search', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const q = sanitizeText(req.query.q, 100).toLowerCase();
  const schoolId = sanitizeText(req.query.schoolId, 64);
  const gradeLevel = sanitizeText(req.query.gradeLevel, 48).toLowerCase();
  const section = sanitizeText(req.query.section, 24).toLowerCase();
  const academicYear = sanitizeText(req.query.academicYear, 32).toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50) || 50));

  const filtered = (db.students || [])
    .filter((s) => !s.isArchived)
    .filter((s) => canViewStudent(req, s))
    .filter((s) => {
      if (schoolId && schoolId !== 'all' && s.schoolId !== schoolId) return false;
      if (gradeLevel && gradeLevel !== 'all' && s.gradeLevel.toLowerCase() !== gradeLevel) return false;
      if (section && section !== 'all' && s.section.toLowerCase() !== section) return false;
      if (academicYear && academicYear !== 'all' && (s.academicYear || '').toLowerCase() !== academicYear) return false;
      if (!q) return true;
      const haystack = [
        s.fullName,
        s.firstName || '',
        s.middleName || '',
        s.lastName || '',
        s.id,
        s.studentCode,
        s.studentUuid,
        s.studentNumber || '',
        s.gradeLevel,
        s.section,
        `${s.gradeLevel} ${s.section}`,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const total = filtered.length;
  const start = (page - 1) * limit;
  const items = filtered.slice(start, start + limit).map((s) => {
    const school = db.schools.find((sc) => sc.id === s.schoolId);
    return {
      id: s.id,
      studentUuid: s.studentUuid,
      studentCode: s.studentCode,
      fullName: s.fullName,
      gender: s.gender,
      schoolId: s.schoolId,
      schoolName: school?.name || s.schoolId,
      gradeLevel: s.gradeLevel,
      section: s.section,
      academicYear: s.academicYear,
      status: s.status,
      photoDataUrl: s.photoDataUrl,
    };
  });

  res.json({
    ok: true,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    students: items,
  });
});

// 2. GET /api/marks — Unified class roster + saved marks + configurable weights
smartMarksRouter.get('/marks', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const schoolId = sanitizeText(req.query.schoolId, 64);
  const gradeLevel = sanitizeText(req.query.gradeLevel, 48);
  const section = sanitizeText(req.query.section, 24);
  const academicYear = sanitizeText(req.query.academicYear, 32) || db.academicYear || '2026/2027';
  const semester = sanitizeText(req.query.semester, 40) || 'Semester 1';
  const rawSubjectId = sanitizeText(req.query.subjectId, 80);
  const rawSubjectName = sanitizeText(req.query.subjectName, 120);
  const examType = sanitizeText(req.query.examType, 64) || 'Regular Semester';
  const q = sanitizeText(req.query.q, 100).toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100) || 100));

  const matchedSubject = rawSubjectId
    ? db.subjects.find((sub) => sub.id === rawSubjectId || sub.name.toLowerCase() === rawSubjectId.toLowerCase())
    : rawSubjectName
      ? db.subjects.find((sub) => sub.name.toLowerCase() === rawSubjectName.toLowerCase())
      : undefined;

  const subjectId = matchedSubject?.id || rawSubjectId || (rawSubjectName ? slugifySubjectId(rawSubjectName) : '');
  const subjectName = matchedSubject?.name || rawSubjectName || '';

  const weightsMap = db.smartMarkWeights || {};
  const bucket = weightBucketKey(schoolId || 'all', academicYear, subjectId || 'default');
  const weights: AssessmentWeights = weightsMap[bucket]
    ? normalizeWeights(weightsMap[bucket])
    : { ...DEFAULT_ASSESSMENT_WEIGHTS };
  const maxTotal = totalMaxOfWeights(weights);

  const students = (db.students || [])
    .filter((s) => !s.isArchived)
    .filter((s) => canViewStudent(req, s))
    .filter((s) => {
      if (schoolId && schoolId !== 'all' && s.schoolId !== schoolId) return false;
      if (gradeLevel && gradeLevel !== 'all' && s.gradeLevel.toLowerCase() !== gradeLevel.toLowerCase()) return false;
      if (section && section !== 'all' && s.section.toLowerCase() !== section.toLowerCase()) return false;
      if (q) {
        const hay = `${s.fullName} ${s.studentCode} ${s.id} ${s.studentUuid} ${s.gradeLevel} ${s.section}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const smartRecords = db.smartMarkRecords || [];
  const legacyMarks = db.marks || [];

  const rows: SmartMarkRosterRow[] = students.map((student, idx) => {
    const saved = subjectId
      ? smartRecords.find((r) =>
          matchesUniqueKey(r, student.id, student.schoolId, academicYear, semester, subjectId, examType),
        )
      : undefined;

    if (saved) {
      return {
        no: idx + 1,
        studentId: student.id,
        studentUuid: student.studentUuid,
        studentCode: student.studentCode,
        fullName: student.fullName,
        gender: student.gender,
        gradeLevel: student.gradeLevel,
        section: student.section,
        schoolId: student.schoolId,
        academicYear: student.academicYear,
        photoDataUrl: student.photoDataUrl,
        markId: saved.id,
        assignment: saved.assignment,
        classwork: saved.classwork,
        quiz: saved.quiz,
        midExam: saved.midExam,
        finalExam: saved.finalExam,
        total: saved.total,
        average: saved.average,
        letterGrade: saved.letterGrade,
        status: saved.status === 'Invalid' ? 'Incomplete' : saved.status,
        teacherComment: saved.teacherComment,
        conductGrade: saved.conductGrade,
        savedAt: saved.updatedAt,
        savedBy: saved.savedBy,
      };
    }

    // Read-only fallback from existing legacy db.marks when no smartMarkRecord exists yet
    const legacy = subjectId
      ? legacyMarks.find(
          (m) =>
            m.studentId === student.id &&
            (m.subjectId.toLowerCase() === subjectId.toLowerCase() ||
              (subjectName && m.subjectName.toLowerCase() === subjectName.toLowerCase())) &&
            m.academicYear.toLowerCase() === academicYear.toLowerCase() &&
            (m.term.toLowerCase().includes(semester.toLowerCase()) ||
              (semester === 'Semester 1' && m.term.toLowerCase().includes('term 1')) ||
              (semester === 'Semester 2' && m.term.toLowerCase().includes('term 2'))),
        )
      : undefined;

    if (legacy) {
      const assignment = legacy.caBreakdown?.assessment ?? null;
      const classwork = legacy.caBreakdown?.classActivity ?? null;
      const quiz = legacy.caBreakdown?.quiz ?? null;
      const midExam = legacy.midScore ?? null;
      const finalExam = legacy.finalScore ?? null;
      const avg = legacy.maxScore > 0 ? Math.round((legacy.score / legacy.maxScore) * 1000) / 10 : 0;
      return {
        no: idx + 1,
        studentId: student.id,
        studentUuid: student.studentUuid,
        studentCode: student.studentCode,
        fullName: student.fullName,
        gender: student.gender,
        gradeLevel: student.gradeLevel,
        section: student.section,
        schoolId: student.schoolId,
        academicYear: student.academicYear,
        photoDataUrl: student.photoDataUrl,
        markId: legacy.id,
        assignment,
        classwork,
        quiz,
        midExam,
        finalExam,
        total: legacy.score,
        average: avg,
        letterGrade: legacy.letterGrade || computeLetterGrade(legacy.score, legacy.maxScore),
        status: computeStatusFromPercent(true, avg),
        savedAt: legacy.updatedAt,
        savedBy: legacy.enteredBy,
      };
    }

    return {
      no: idx + 1,
      studentId: student.id,
      studentUuid: student.studentUuid,
      studentCode: student.studentCode,
      fullName: student.fullName,
      gender: student.gender,
      gradeLevel: student.gradeLevel,
      section: student.section,
      schoolId: student.schoolId,
      academicYear: student.academicYear,
      photoDataUrl: student.photoDataUrl,
      assignment: null,
      classwork: null,
      quiz: null,
      midExam: null,
      finalExam: null,
      total: null,
      average: null,
      letterGrade: '—',
      status: 'Incomplete',
    };
  });

  const total = rows.length;
  const start = (page - 1) * limit;
  const pagedRows = rows.slice(start, start + limit);

  const savedMarks = smartRecords.filter((r) => {
    if (schoolId && schoolId !== 'all' && r.schoolId !== schoolId) return false;
    if (gradeLevel && gradeLevel !== 'all' && r.gradeLevel.toLowerCase() !== gradeLevel.toLowerCase()) return false;
    if (section && section !== 'all' && r.section.toLowerCase() !== section.toLowerCase()) return false;
    if (subjectId && r.subjectId.toLowerCase() !== subjectId.toLowerCase()) return false;
    if (r.semester.toLowerCase() !== semester.toLowerCase()) return false;
    if (r.academicYear.toLowerCase() !== academicYear.toLowerCase()) return false;
    return true;
  });

  res.json({
    ok: true,
    filters: {
      schoolId: schoolId || 'all',
      gradeLevel: gradeLevel || 'all',
      section: section || 'all',
      academicYear,
      semester,
      subjectId,
      subjectName,
      examType,
    },
    weights,
    maxTotal,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    rows: pagedRows,
    savedRecordsCount: savedMarks.length,
    availableSchools: db.schools.map((sc) => ({ id: sc.id, name: sc.name })),
    availableSubjects: db.subjects.map((sub) => ({ id: sub.id, code: sub.code, name: sub.name })),
    availableTeachers: db.teachers.map((tc) => ({ id: tc.id, fullName: tc.fullName, schoolId: tc.schoolId })),
    availableAcademicYears: Array.from(
      new Set([
        academicYear,
        db.academicYear,
        ...(db.academicYears || []).map((y) => y.name),
        '2025/2026',
        '2026/2027',
        '2027/2028',
      ].filter(Boolean)),
    ),
  });
});

// 3. POST /api/marks/bulk-save — Atomic validated bulk save with duplicate prevention & DB confirmation
smartMarksRouter.post(
  '/marks/bulk-save',
  authenticate,
  allow(...WRITE_ROLES),
  (req: AuthRequest, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const academicYear = sanitizeText(body.academicYear, 32) || '2026/2027';
    const semester = sanitizeText(body.semester, 40) || 'Semester 1';
    const rawSubjectId = sanitizeText(body.subjectId, 80);
    const rawSubjectName = sanitizeText(body.subjectName, 120);
    const examType = sanitizeText(body.examType, 64) || 'Regular Semester';
    const teacherId = sanitizeText(body.teacherId, 80) || undefined;
    const teacherName = sanitizeText(body.teacherName, 120) || req.user!.name || req.user!.username || 'Teacher';
    const schoolIdParam = sanitizeText(body.schoolId, 64);
    const gradeLevelParam = sanitizeText(body.gradeLevel, 48);
    const sectionParam = sanitizeText(body.section, 24);
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];

    if (!rawSubjectName && !rawSubjectId) {
      res.status(400).json({ error: 'Please select a subject before saving marks.' });
      return;
    }
    if (rawEntries.length === 0) {
      res.status(400).json({ error: 'No mark rows were submitted to save.' });
      return;
    }
    if (rawEntries.length > 500) {
      res.status(400).json({ error: 'Maximum 500 student rows allowed per bulk save.' });
      return;
    }

    const db = readDb();
    let subject = db.subjects.find(
      (sub) =>
        (rawSubjectId && sub.id.toLowerCase() === rawSubjectId.toLowerCase()) ||
        (rawSubjectName && sub.name.toLowerCase() === rawSubjectName.toLowerCase()),
    );
    if (!subject) {
      // Auto-register requested subject (e.g. Economics) cleanly without creating fake marks
      const cleanName = rawSubjectName || rawSubjectId;
      const newSubId = rawSubjectId && rawSubjectId.startsWith('sub-') ? rawSubjectId : slugifySubjectId(cleanName);
      subject = {
        id: newSubId,
        code: cleanName.slice(0, 4).toUpperCase().replace(/[^A-Z]/g, 'X') + '101',
        name: cleanName,
        department: 'General Studies',
      };
      db.subjects.push(subject);
    }

    const weights = normalizeWeights(body.weights, DEFAULT_ASSESSMENT_WEIGHTS);
    const maxTotal = totalMaxOfWeights(weights);
    if (maxTotal <= 0) {
      res.status(400).json({ error: 'Assessment weights must add up to more than 0.' });
      return;
    }

    if (!db.smartMarkWeights) db.smartMarkWeights = {};
    db.smartMarkWeights[weightBucketKey(schoolIdParam || 'all', academicYear, subject.id)] = weights;

    if (!db.smartMarkRecords) db.smartMarkRecords = [];

    const nowIso = new Date().toISOString();
    const actorName = req.user!.name || req.user!.username || 'Teacher';

    let savedCount = 0;
    let updatedCount = 0;
    const rejected: Array<{ studentId: string; studentName?: string; reason: string }> = [];
    const persistedRecords: SmartMarkRecord[] = [];
    const seenStudentIds = new Set<string>();

    for (const rawEntry of rawEntries) {
      const entry = (rawEntry || {}) as Record<string, unknown>;
      const studentId = sanitizeText(entry.studentId, 80);
      if (!studentId) {
        rejected.push({ studentId: 'unknown', reason: 'Missing student ID.' });
        continue;
      }
      if (seenStudentIds.has(studentId)) {
        rejected.push({ studentId, reason: 'Duplicate student row prevented in batch.' });
        continue;
      }
      seenStudentIds.add(studentId);

      const student = db.students.find((s) => s.id === studentId || s.studentUuid === studentId);
      if (!student) {
        rejected.push({ studentId, reason: 'Student record not found in database.' });
        continue;
      }
      if (!canWriteStudentSchool(req, student.schoolId)) {
        rejected.push({
          studentId: student.id,
          studentName: student.fullName,
          reason: 'Not authorized to enter marks for another school.',
        });
        continue;
      }

      const pAssign = parseNullableNumber(entry.assignment);
      const pClass = parseNullableNumber(entry.classwork);
      const pQuiz = parseNullableNumber(entry.quiz);
      const pMid = parseNullableNumber(entry.midExam);
      const pFinal = parseNullableNumber(entry.finalExam);

      if (!pAssign.valid || !pClass.valid || !pQuiz.valid || !pMid.valid || !pFinal.valid) {
        rejected.push({
          studentId: student.id,
          studentName: student.fullName,
          reason: 'Scores must be valid non-negative numbers.',
        });
        continue;
      }

      const hasAnyScore =
        pAssign.value !== null ||
        pClass.value !== null ||
        pQuiz.value !== null ||
        pMid.value !== null ||
        pFinal.value !== null;

      if (!hasAnyScore) {
        continue;
      }

      const errors: string[] = [];
      if (pAssign.value !== null && pAssign.value > weights.assignmentMax) {
        errors.push(`Assignment (${pAssign.value}) exceeds max ${weights.assignmentMax}`);
      }
      if (pClass.value !== null && pClass.value > weights.classworkMax) {
        errors.push(`Classwork (${pClass.value}) exceeds max ${weights.classworkMax}`);
      }
      if (pQuiz.value !== null && pQuiz.value > weights.quizMax) {
        errors.push(`Quiz (${pQuiz.value}) exceeds max ${weights.quizMax}`);
      }
      if (pMid.value !== null && pMid.value > weights.midExamMax) {
        errors.push(`Mid Exam (${pMid.value}) exceeds max ${weights.midExamMax}`);
      }
      if (pFinal.value !== null && pFinal.value > weights.finalExamMax) {
        errors.push(`Final Exam (${pFinal.value}) exceeds max ${weights.finalExamMax}`);
      }
      if (errors.length > 0) {
        rejected.push({
          studentId: student.id,
          studentName: student.fullName,
          reason: errors.join('; '),
        });
        continue;
      }

      const total = Math.round(
        ((pAssign.value ?? 0) +
          (pClass.value ?? 0) +
          (pQuiz.value ?? 0) +
          (pMid.value ?? 0) +
          (pFinal.value ?? 0)) *
          100,
      ) / 100;
      const average = Math.round(((total / maxTotal) * 100) * 10) / 10;
      const letterGrade = computeLetterGrade(total, maxTotal);
      const status = computeStatusFromPercent(true, average);
      const teacherComment = sanitizeText(entry.teacherComment, 240) || undefined;
      const conductGrade = sanitizeText(entry.conductGrade, 32) || undefined;

      const existingIdx = db.smartMarkRecords.findIndex((r) =>
        matchesUniqueKey(r, student.id, student.schoolId, academicYear, semester, subject!.id, examType),
      );

      let record: SmartMarkRecord;
      if (existingIdx >= 0) {
        const prev = db.smartMarkRecords[existingIdx];
        record = {
          ...prev,
          assignment: pAssign.value,
          classwork: pClass.value,
          quiz: pQuiz.value,
          midExam: pMid.value,
          finalExam: pFinal.value,
          maxTotal,
          total,
          average,
          letterGrade,
          status,
          teacherId,
          teacherName,
          teacherComment: teacherComment ?? prev.teacherComment,
          conductGrade: conductGrade ?? prev.conductGrade,
          version: (prev.version || 1) + 1,
          savedBy: actorName,
          updatedAt: nowIso,
        };
        db.smartMarkRecords[existingIdx] = record;
        updatedCount += 1;
      } else {
        record = {
          id: makeId('smk'),
          studentId: student.id,
          studentUuid: student.studentUuid,
          studentCode: student.studentCode,
          studentFullName: student.fullName,
          gender: student.gender,
          schoolId: student.schoolId,
          academicYear,
          gradeLevel: student.gradeLevel,
          section: student.section,
          semester,
          subjectId: subject.id,
          subjectName: subject.name,
          examType,
          teacherId,
          teacherName,
          assignment: pAssign.value,
          classwork: pClass.value,
          quiz: pQuiz.value,
          midExam: pMid.value,
          finalExam: pFinal.value,
          maxTotal,
          total,
          average,
          letterGrade,
          status,
          teacherComment,
          conductGrade,
          version: 1,
          savedBy: actorName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.smartMarkRecords.push(record);
        savedCount += 1;
      }

      // Mirror seamlessly into existing db.marks so report cards, transcripts & analytics stay unified!
      const legacyIdx = db.marks.findIndex(
        (m) =>
          m.studentId === student.id &&
          m.subjectId === subject!.id &&
          m.academicYear.toLowerCase() === academicYear.toLowerCase() &&
          m.term.toLowerCase() === semester.toLowerCase() &&
          m.assessment.toLowerCase() === examType.toLowerCase(),
      );
      const legacyEntry: MarkEntry = {
        id: legacyIdx >= 0 ? db.marks[legacyIdx].id : record.id,
        schoolId: student.schoolId,
        studentId: student.id,
        subjectId: subject.id,
        subjectName: subject.name,
        academicYear,
        term: semester,
        assessment: examType,
        score: total,
        maxScore: maxTotal,
        letterGrade,
        published: true,
        submissionStatus: 'approved',
        caBreakdown: {
          assessment: pAssign.value ?? 0,
          quiz: pQuiz.value ?? 0,
          classActivity: pClass.value ?? 0,
          examination: 0,
          presentation: 0,
          project: 0,
        },
        midScore: pMid.value ?? 0,
        finalScore: pFinal.value ?? 0,
        previousScore: legacyIdx >= 0 ? db.marks[legacyIdx].score : undefined,
        approvedBy: actorName,
        approvedAt: nowIso,
        enteredBy: actorName,
        updatedAt: nowIso.slice(0, 10),
      };
      if (legacyIdx >= 0) {
        db.marks[legacyIdx] = legacyEntry;
      } else {
        db.marks.push(legacyEntry);
      }

      persistedRecords.push(record);
    }

    if (savedCount + updatedCount > 0) {
      appendAudit(
        db,
        actorName,
        req.user!.role,
        'smart_marks.bulk_saved',
        'mark_list',
        `${subject.id}:${semester}`,
        `Class=${gradeLevelParam || 'Mixed'} ${sectionParam || ''}, Subject=${subject.name}, Year=${academicYear}, Saved=${savedCount}, Updated=${updatedCount}, Rejected=${rejected.length}`,
      );
      writeDb(db);
      broadcastGlobalEvent({
        type: 'smart_marks:updated',
        subjectId: subject.id,
        subjectName: subject.name,
        semester,
        academicYear,
        savedCount,
        updatedCount,
        savedBy: actorName,
        savedAt: nowIso,
      });
    }

    const totalAffected = savedCount + updatedCount;
    const classLabel =
      gradeLevelParam && gradeLevelParam !== 'all'
        ? `${gradeLevelParam}${sectionParam && sectionParam !== 'all' ? ` · Section ${sectionParam}` : ''}`
        : 'All Classes';

    res.status(totalAffected > 0 ? 200 : 400).json({
      ok: totalAffected > 0,
      confirmed: totalAffected > 0,
      message:
        totalAffected > 0
          ? 'SUCCESSFULLY SAVED!'
          : rejected[0]?.reason || 'No valid student marks were entered to save.',
      classLabel,
      subjectName: subject.name,
      semester,
      academicYear,
      examType,
      savedCount,
      updatedCount,
      rejectedCount: rejected.length,
      rejected,
      savedAt: nowIso,
      savedBy: actorName,
      statusLabel: totalAffected > 0 ? 'Database Confirmed' : 'Validation Failed',
      weights,
      records: persistedRecords,
    });
  },
);

// 4. PUT /api/marks/:id — Edit a single saved mark record
smartMarksRouter.put(
  '/marks/:id',
  authenticate,
  allow(...WRITE_ROLES),
  (req: AuthRequest, res) => {
    const id = sanitizeText(req.params.id, 80);
    const db = readDb();
    if (!db.smartMarkRecords) db.smartMarkRecords = [];

    const idx = db.smartMarkRecords.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Mark record not found.' });
      return;
    }

    const existing = db.smartMarkRecords[idx];
    if (!canWriteStudentSchool(req, existing.schoolId)) {
      res.status(403).json({ error: 'Not authorized to edit marks outside your school.' });
      return;
    }

    const weightsMap = db.smartMarkWeights || {};
    const bucket = weightBucketKey(existing.schoolId, existing.academicYear, existing.subjectId);
    const weights = normalizeWeights(req.body?.weights || weightsMap[bucket] || DEFAULT_ASSESSMENT_WEIGHTS);
    const maxTotal = totalMaxOfWeights(weights);

    const pAssign = parseNullableNumber(req.body?.assignment ?? existing.assignment);
    const pClass = parseNullableNumber(req.body?.classwork ?? existing.classwork);
    const pQuiz = parseNullableNumber(req.body?.quiz ?? existing.quiz);
    const pMid = parseNullableNumber(req.body?.midExam ?? existing.midExam);
    const pFinal = parseNullableNumber(req.body?.finalExam ?? existing.finalExam);

    if (!pAssign.valid || !pClass.valid || !pQuiz.valid || !pMid.valid || !pFinal.valid) {
      res.status(400).json({ error: 'Scores must be valid non-negative numbers.' });
      return;
    }
    if (
      (pAssign.value !== null && pAssign.value > weights.assignmentMax) ||
      (pClass.value !== null && pClass.value > weights.classworkMax) ||
      (pQuiz.value !== null && pQuiz.value > weights.quizMax) ||
      (pMid.value !== null && pMid.value > weights.midExamMax) ||
      (pFinal.value !== null && pFinal.value > weights.finalExamMax)
    ) {
      res.status(400).json({ error: 'One or more scores exceed the configured maximum weight.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const actorName = req.user!.name || req.user!.username || 'Teacher';
    const total = Math.round(
      ((pAssign.value ?? 0) +
        (pClass.value ?? 0) +
        (pQuiz.value ?? 0) +
        (pMid.value ?? 0) +
        (pFinal.value ?? 0)) *
        100,
    ) / 100;
    const average = Math.round(((total / maxTotal) * 100) * 10) / 10;
    const letterGrade = computeLetterGrade(total, maxTotal);
    const status = computeStatusFromPercent(true, average);

    const updated: SmartMarkRecord = {
      ...existing,
      assignment: pAssign.value,
      classwork: pClass.value,
      quiz: pQuiz.value,
      midExam: pMid.value,
      finalExam: pFinal.value,
      maxTotal,
      total,
      average,
      letterGrade,
      status,
      teacherComment:
        req.body?.teacherComment !== undefined
          ? sanitizeText(req.body.teacherComment, 240)
          : existing.teacherComment,
      conductGrade:
        req.body?.conductGrade !== undefined
          ? sanitizeText(req.body.conductGrade, 32)
          : existing.conductGrade,
      version: (existing.version || 1) + 1,
      savedBy: actorName,
      updatedAt: nowIso,
    };

    db.smartMarkRecords[idx] = updated;

    // Keep legacy db.marks synced
    const legacyIdx = db.marks.findIndex(
      (m) =>
        m.id === id ||
        (m.studentId === existing.studentId &&
          m.subjectId === existing.subjectId &&
          m.academicYear.toLowerCase() === existing.academicYear.toLowerCase() &&
          m.term.toLowerCase() === existing.semester.toLowerCase()),
    );
    if (legacyIdx >= 0) {
      db.marks[legacyIdx] = {
        ...db.marks[legacyIdx],
        score: total,
        maxScore: maxTotal,
        letterGrade,
        caBreakdown: {
          assessment: pAssign.value ?? 0,
          quiz: pQuiz.value ?? 0,
          classActivity: pClass.value ?? 0,
          examination: 0,
          presentation: 0,
          project: 0,
        },
        midScore: pMid.value ?? 0,
        finalScore: pFinal.value ?? 0,
        previousScore: db.marks[legacyIdx].score,
        enteredBy: actorName,
        updatedAt: nowIso.slice(0, 10),
      };
    }

    appendAudit(
      db,
      actorName,
      req.user!.role,
      'smart_marks.updated',
      'mark_record',
      id,
      `Student=${existing.studentFullName}, Subject=${existing.subjectName}, NewTotal=${total}/${maxTotal}`,
    );
    writeDb(db);
    broadcastGlobalEvent({ type: 'smart_marks:updated', recordId: id, savedAt: nowIso });

    res.json({ ok: true, confirmed: true, message: 'SUCCESSFULLY SAVED!', record: updated });
  },
);

// 5. GET /api/marks/:studentId — Complete marks history for a single student
smartMarksRouter.get('/marks/:studentId', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const target = sanitizeText(req.params.studentId, 80);
  const student = db.students.find((s) => s.id === target || s.studentUuid === target);
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  if (!canViewStudent(req, student)) {
    res.status(403).json({ error: 'You are not authorized to view this student’s marks.' });
    return;
  }

  const smartRecords = (db.smartMarkRecords || [])
    .filter((r) => r.studentId === student.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const legacyMarks = (db.marks || [])
    .filter((m) => m.studentId === student.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  res.json({
    ok: true,
    student: {
      id: student.id,
      studentUuid: student.studentUuid,
      studentCode: student.studentCode,
      fullName: student.fullName,
      gender: student.gender,
      gradeLevel: student.gradeLevel,
      section: student.section,
      academicYear: student.academicYear,
      schoolId: student.schoolId,
    },
    smartMarks: smartRecords,
    marks: legacyMarks,
  });
});

// 6. GET /api/dashboard/live-stats — Real DB statistics (zero invented numbers!)
smartMarksRouter.get('/dashboard/live-stats', async (_req, res) => {
  const db = readDb();
  const persistence = getDatabasePersistenceStatus();
  let pgConnected = false;
  if (persistence.postgresConfigured) {
    try {
      pgConnected = await checkDatabase();
    } catch {
      pgConnected = false;
    }
  }

  const accounts = db.userAccounts || [];
  const schools = db.schools || [];
  const students = (db.students || []).filter((s) => !s.isArchived);
  const teachers = db.teachers || [];
  const universities = schools.filter((sc) =>
    ['university', 'college', 'masters', 'phd'].includes((sc.institutionTier || '').toLowerCase()) ||
    sc.name.toLowerCase().includes('university'),
  );
  const totalAdmins = accounts.filter((a) => ADMIN_ROLES.has(a.role)).length;
  const activeUsers = accounts.filter((a) => a.status === 'active').length;
  const pendingRegistrations =
    (db.esnxServiceRequests || []).filter((r) => r.status === 'submitted' || r.status === 'in_review').length;

  const recentActivities = (db.auditLogs || [])
    .slice(0, 12)
    .map((log) => ({
      id: log.id,
      action: log.action,
      actorName: log.actorName,
      entityType: log.entityType,
      details: log.details,
      createdAt: log.createdAt,
    }));

  const dbHealthy = persistence.postgresConfigured ? pgConnected : true;
  const memMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;

  res.json({
    totalUsers: accounts.length,
    totalStudents: students.length,
    totalTeachers: teachers.length,
    totalSchools: schools.length,
    totalUniversities: universities.length,
    totalAdmins,
    activeUsers,
    pendingRegistrations,
    totalMarkRecords: (db.smartMarkRecords?.length || 0) + (db.marks?.length || 0),
    totalCertificates: (db.certificates || []).length,
    databaseStatus: {
      mode: persistence.storageMode,
      healthy: dbHealthy,
      postgresConfigured: persistence.postgresConfigured,
      connected: persistence.postgresConfigured ? pgConnected : true,
      storePath: 'data/uems-store.json',
    },
    serviceStatus: dbHealthy ? 'healthy' : 'degraded',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: memMb,
    recentActivities,
    checkedAt: new Date().toISOString(),
  });
});
