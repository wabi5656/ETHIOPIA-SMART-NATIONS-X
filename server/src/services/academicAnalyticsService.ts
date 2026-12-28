import type {
  ContinuousAssessmentBreakdown,
  GradingRule,
  MarkEntry,
  Student,
  SubjectItem,
} from '../../../src/types/uems.ts';

export type ExamAnalysisMode = 'mid' | 'final' | 'overall';

export interface ScoreBandRow {
  label: string;
  min: number;
  max: number;
  male: number;
  female: number;
  total: number;
}

export interface SectionAnalysisResult {
  examType: ExamAnalysisMode;
  maxScale: 20 | 40 | 100;
  schoolId: string;
  academicYear: string;
  gradeLevel: string;
  section: string;
  subjectId: string;
  subjectName: string;
  enrolledCount: number;
  evaluatedCount: number;
  missingMarksCount: number;
  bands: ScoreBandRow[];
}

export interface SubjectSemesterResult {
  subjectId: string;
  subjectName: string;
  semester1Score: number | null;
  semester2Score: number | null;
  subjectAverage: number | null;
  levelLabel: string;
  complete: boolean;
}

export interface StudentAcademicSummary {
  studentId: string;
  studentUuid: string;
  studentName: string;
  gradeLevel: string;
  section: string;
  subjectResults: SubjectSemesterResult[];
  completeSubjectsCount: number;
  incompleteSubjectsCount: number;
  semester1Total: number;
  semester1Average: number | null;
  semester2Total: number;
  semester2Average: number | null;
  overallTotal: number;
  overallAverage: number | null;
  academicLevel: string;
  rankEligible: boolean;
}

export function sumContinuousAssessment(ca?: ContinuousAssessmentBreakdown): number {
  if (!ca) return 0;
  return Number(
    (
      Number(ca.assessment || 0) +
      Number(ca.quiz || 0) +
      Number(ca.classActivity || 0) +
      Number(ca.examination || 0) +
      Number(ca.presentation || 0) +
      Number(ca.project || 0)
    ).toFixed(2),
  );
}

export function resolveAcademicLevel(score: number | null, rules?: GradingRule[]): string {
  if (score === null || !Number.isFinite(score)) return 'Incomplete';
  const sorted = (
    rules && rules.length > 0
      ? [...rules]
      : [
          { id: '1', minScore: 90, maxScore: 100, label: 'Excellent', letterGrade: 'A+', gpaPoints: 4 },
          { id: '2', minScore: 80, maxScore: 89.99, label: 'Very Good', letterGrade: 'A', gpaPoints: 3.7 },
          { id: '3', minScore: 70, maxScore: 79.99, label: 'Good', letterGrade: 'B+', gpaPoints: 3.2 },
          { id: '4', minScore: 60, maxScore: 69.99, label: 'Satisfactory', letterGrade: 'B', gpaPoints: 2.7 },
          { id: '5', minScore: 50, maxScore: 59.99, label: 'Basic', letterGrade: 'C', gpaPoints: 2.0 },
          { id: '6', minScore: 0, maxScore: 49.99, label: 'Needs Improvement', letterGrade: 'F', gpaPoints: 0 },
        ]
  ).sort((a, b) => b.minScore - a.minScore);
  for (const rule of sorted) {
    if (score >= rule.minScore && score <= rule.maxScore) {
      return rule.label;
    }
  }
  if (score >= 90) return 'Excellent';
  if (score < 50) return 'Needs Improvement';
  return 'Satisfactory';
}

export function isOfficialApprovedMark(mark: MarkEntry): boolean {
  // Backward-compatible: legacy seeded marks without submissionStatus are treated as approved unless explicitly draft/submitted/rejected
  return !mark.submissionStatus || mark.submissionStatus === 'approved';
}

function normalizeTo100(mark: MarkEntry): number {
  if (mark.maxScore <= 0) return 0;
  return Number(((mark.score / mark.maxScore) * 100).toFixed(2));
}

export function computeStudentSemesterSummary(params: {
  student: Student;
  marks: MarkEntry[];
  subjects: SubjectItem[];
  academicYear?: string;
  gradingRules?: GradingRule[];
  includeUnapproved?: boolean;
}): StudentAcademicSummary {
  const {
    student,
    marks,
    subjects,
    academicYear,
    gradingRules,
    includeUnapproved = false,
  } = params;

  const studentMarksAll = marks.filter((m) => m.studentId === student.id);
  const statusFiltered = includeUnapproved
    ? studentMarksAll
    : studentMarksAll.filter((m) => isOfficialApprovedMark(m));
  const yearMatched = academicYear
    ? statusFiltered.filter((m) => m.academicYear === academicYear)
    : statusFiltered;
  // When showing live Mark List -> Report Card preview, don't hide marks entered under a slightly different year label
  const approvedMarks =
    yearMatched.length > 0 || !includeUnapproved ? yearMatched : statusFiltered;

  // Collect all subjects that appear in marks
  const subjectIds = new Set<string>(approvedMarks.map((m) => m.subjectId));
  for (const sub of subjects) {
    if (approvedMarks.some((m) => m.subjectId === sub.id)) {
      subjectIds.add(sub.id);
    }
  }
  const subjectNameMap = new Map(subjects.map((s) => [s.id, s.name]));

  const subjectResults: SubjectSemesterResult[] = [];
  for (const subId of subjectIds) {
    const subMarks = approvedMarks.filter((m) => m.subjectId === subId);
    const s1Marks = subMarks.filter(
      (m) =>
        (/1|first|s1|mid/i.test(m.term) && !/2|second|s2/i.test(m.term)) ||
        (!/1|2|first|second|s1|s2|mid|final/i.test(m.term) && !/final/i.test(m.assessment)),
    );
    const s2Marks = subMarks.filter(
      (m) =>
        /2|second|s2|final/i.test(m.term) ||
        (!/1|2|first|second|s1|s2|mid|final/i.test(m.term) && /final/i.test(m.assessment)),
    );

    const avgPct = (list: MarkEntry[]): number | null => {
      if (list.length === 0) return null;
      const sum = list.reduce((acc, m) => acc + normalizeTo100(m), 0);
      return Number((sum / list.length).toFixed(2));
    };

    const s1 = avgPct(s1Marks);
    const s2 = avgPct(s2Marks);
    const complete = s1 !== null && s2 !== null;
    const avg = complete
      ? Number((((s1 as number) + (s2 as number)) / 2).toFixed(2))
      : includeUnapproved
        ? avgPct(subMarks)
        : null;

    subjectResults.push({
      subjectId: subId,
      subjectName: subjectNameMap.get(subId) || subMarks[0]?.subjectName || subId,
      semester1Score: s1,
      semester2Score: s2,
      subjectAverage: avg,
      levelLabel: resolveAcademicLevel(avg ?? s1 ?? s2, gradingRules),
      complete,
    });
  }

  const s1Scores = subjectResults
    .map((r) => r.semester1Score)
    .filter((v): v is number => v !== null);
  const s2Scores = subjectResults
    .map((r) => r.semester2Score)
    .filter((v): v is number => v !== null);
  const completeAverages = subjectResults
    .filter((r) => r.complete && r.subjectAverage !== null)
    .map((r) => r.subjectAverage as number);

  const semester1Total = Number(s1Scores.reduce((a, b) => a + b, 0).toFixed(2));
  const semester2Total = Number(s2Scores.reduce((a, b) => a + b, 0).toFixed(2));
  const semester1Average = s1Scores.length
    ? Number((semester1Total / s1Scores.length).toFixed(2))
    : null;
  const semester2Average = s2Scores.length
    ? Number((semester2Total / s2Scores.length).toFixed(2))
    : null;

  const overallTotal = Number(completeAverages.reduce((a, b) => a + b, 0).toFixed(2));
  const overallAverage =
    completeAverages.length > 0 && subjectResults.every((r) => r.complete)
      ? Number((overallTotal / completeAverages.length).toFixed(2))
      : completeAverages.length > 0
        ? Number((overallTotal / completeAverages.length).toFixed(2))
        : semester1Average;

  const incompleteSubjectsCount = subjectResults.filter((r) => !r.complete).length;
  const completeSubjectsCount = subjectResults.filter((r) => r.complete).length;
  const rankEligible = completeSubjectsCount > 0 && incompleteSubjectsCount === 0;

  return {
    studentId: student.id,
    studentUuid: student.studentUuid,
    studentName: student.fullName,
    gradeLevel: student.gradeLevel,
    section: student.section,
    subjectResults,
    completeSubjectsCount,
    incompleteSubjectsCount,
    semester1Total,
    semester1Average,
    semester2Total,
    semester2Average,
    overallTotal,
    overallAverage,
    academicLevel: resolveAcademicLevel(overallAverage, gradingRules),
    rankEligible,
  };
}

export function getBandDefinitions(mode: ExamAnalysisMode): Array<{ label: string; min: number; max: number }> {
  if (mode === 'mid') {
    return [
      { label: '0–8', min: 0, max: 8.999 },
      { label: '9', min: 9, max: 9.999 },
      { label: '10–14', min: 10, max: 14.999 },
      { label: '15–20', min: 15, max: 20 },
    ];
  }
  if (mode === 'final') {
    return [
      { label: '0–18', min: 0, max: 18.999 },
      { label: '19', min: 19, max: 19.999 },
      { label: '20–29', min: 20, max: 29.999 },
      { label: '30–40', min: 30, max: 40 },
    ];
  }
  return [
    { label: '0–48', min: 0, max: 48.999 },
    { label: '49', min: 49, max: 49.999 },
    { label: '50–59', min: 50, max: 59.999 },
    { label: '60–70', min: 60, max: 70.999 },
    { label: '71–85', min: 71, max: 85.999 },
    { label: '86–90', min: 86, max: 90.999 },
    { label: '91–100', min: 91, max: 100 },
  ];
}

function extractScoreForMode(marks: MarkEntry[], mode: ExamAnalysisMode): number | null {
  if (marks.length === 0) return null;
  if (mode === 'mid') {
    const midMark = marks.find(
      (m) => typeof m.midScore === 'number' || /mid/i.test(m.assessment),
    );
    if (!midMark) return null;
    if (typeof midMark.midScore === 'number') return midMark.midScore;
    if (midMark.maxScore === 20) return midMark.score;
    return Number(((midMark.score / midMark.maxScore) * 20).toFixed(2));
  }
  if (mode === 'final') {
    const finalMark = marks.find(
      (m) => typeof m.finalScore === 'number' || /final/i.test(m.assessment),
    );
    if (!finalMark) return null;
    if (typeof finalMark.finalScore === 'number') return finalMark.finalScore;
    if (finalMark.maxScore === 40) return finalMark.score;
    return Number(((finalMark.score / finalMark.maxScore) * 40).toFixed(2));
  }
  // Overall /100
  const avgPct =
    marks.reduce((acc, m) => acc + normalizeTo100(m), 0) / marks.length;
  return Number(avgPct.toFixed(2));
}

export function computeSectionScoreBandAnalysis(params: {
  mode: ExamAnalysisMode;
  students: Student[];
  marks: MarkEntry[];
  subjects: SubjectItem[];
  schoolId: string;
  academicYear?: string;
  gradeLevel: string;
  section: string;
  subjectId: string;
  term?: string;
}): SectionAnalysisResult {
  const {
    mode,
    students,
    marks,
    subjects,
    schoolId,
    academicYear = '2026/2027',
    gradeLevel,
    section,
    subjectId,
    term,
  } = params;

  // Section strictness: ONLY students belonging to exact schoolId, gradeLevel, and section
  const sectionStudents = students.filter(
    (s) =>
      (!schoolId || schoolId === 'all' || s.schoolId === schoolId) &&
      s.gradeLevel.toLowerCase() === gradeLevel.toLowerCase() &&
      s.section.toLowerCase() === section.toLowerCase(),
  );

  const bands: ScoreBandRow[] = getBandDefinitions(mode).map((b) => ({
    label: b.label,
    min: b.min,
    max: b.max,
    male: 0,
    female: 0,
    total: 0,
  }));

  let evaluatedCount = 0;
  let missingMarksCount = 0;

  for (const stu of sectionStudents) {
    const stuMarks = marks.filter(
      (m) =>
        m.studentId === stu.id &&
        m.subjectId === subjectId &&
        isOfficialApprovedMark(m) &&
        (!term || m.term.toLowerCase() === term.toLowerCase()),
    );
    const val = extractScoreForMode(stuMarks, mode);
    if (val === null || !Number.isFinite(val)) {
      missingMarksCount += 1;
      continue;
    }
    evaluatedCount += 1;
    const band = bands.find((b) => val >= b.min && val <= b.max) || bands[bands.length - 1];
    if (stu.gender === 'Female') {
      band.female += 1;
    } else {
      band.male += 1;
    }
    band.total += 1;
  }

  const subjectName = subjects.find((s) => s.id === subjectId)?.name || subjectId;
  return {
    examType: mode,
    maxScale: mode === 'mid' ? 20 : mode === 'final' ? 40 : 100,
    schoolId,
    academicYear,
    gradeLevel,
    section,
    subjectId,
    subjectName,
    enrolledCount: sectionStudents.length,
    evaluatedCount,
    missingMarksCount,
    bands,
  };
}
