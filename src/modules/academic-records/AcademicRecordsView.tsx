import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileCheck,
  MessageSquare,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AcademicSubTab,
  BehaviourNote,
  ContinuousAssessmentBreakdown,
  Language,
  MarkEntry,
  ModuleKey,
  Student,
  StudentIdCardRecord,
  UserRole,
  WorkspaceData,
} from '../../types/uems.ts';
import { computeLetterGrade, computeStudentMetrics, downloadCsv, formatCurrency } from '../../utils/academicMath.ts';
import {
  detectStreamLabel,
  formatGradeBySystem,
  GRADING_SYSTEMS,
  isGrade12OrAbove,
  type GradingSystemId,
} from '../../utils/academicGrading.ts';
import {
  exportRosterPng,
  exportTwoSidedReportCardPng,
} from '../../utils/reportCardCanvas.ts';
import {
  AddisAbabaCrestSvg,
  AddisAbabaOfficialSealSvg,
  AddisAbabaWatermarkSvg,
  CitySkylineSilhouetteSvg,
  EthiopianFlagRefSvg,
  GoldenLaurelWreathSvg,
  SignatureInkSvg,
} from '../../components/AddisAbabaEducationCrest.tsx';

interface SectionBandRow {
  label: string;
  min: number;
  max: number;
  male: number;
  female: number;
  total: number;
}

interface SectionAnalysisPayload {
  examType: 'mid' | 'final' | 'overall';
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
  bands: SectionBandRow[];
}

interface SemesterSummaryResult {
  studentId: string;
  studentUuid: string;
  studentName: string;
  gradeLevel: string;
  section: string;
  subjectResults: Array<{
    subjectId: string;
    subjectName: string;
    semester1Score: number | null;
    semester2Score: number | null;
    subjectAverage: number | null;
    levelLabel: string;
    complete: boolean;
  }>;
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

interface ReportCardPayload {
  verificationCode: string;
  generatedAt: string;
  school: { id: string; name: string; region: string; schoolCode: string };
  student: {
    id: string;
    studentUuid: string;
    studentCode: string;
    fullName: string;
    gender: string;
    gradeLevel: string;
    section: string;
    academicYear: string;
    semester: string;
    photoDataUrl: string | null;
  };
  page1Academic: {
    subjects: SemesterSummaryResult['subjectResults'];
    semester1Average: number | null;
    semester2Average: number | null;
    overallAverage: number | null;
    academicLevel: string;
    sectionRank: number | null;
    sectionSize: number;
    finalResult: string;
  };
  page2ConductAndApproval: {
    attendance: {
      presentDays: number;
      lateDays: number;
      absentDays: number;
      excusedDays: number;
      totalDays: number;
      attendancePercent: number;
    };
    conductGrade: string;
    conductNotes: BehaviourNote[];
    teacherComment: string;
    directorName: string;
    approvedAt: string;
    digitalStampRef: string;
  };
}

interface MedFinalClassAnalysisPayload {
  examType: 'MED' | 'FINAL';
  normalizedScale: number;
  schoolId: string;
  schoolName: string;
  academicYear: string;
  gradeLevel: string;
  section: string;
  totalStudents: number;
  evaluatedStudents: number;
  classAverage: number;
  highestMark: number;
  lowestMark: number;
  passedCount: number;
  failedCount: number;
  passPercentage: number;
  failPercentage: number;
  gradeDistribution: Record<'A' | 'B' | 'C' | 'D' | 'F', number>;
  subjectAverages: Array<{
    subjectName: string;
    evaluated: number;
    average: number;
    highest: number;
    lowest: number;
  }>;
  students: Array<{
    studentId: string;
    studentCode: string;
    fullName: string;
    gender: string;
    subjectScores: Record<string, number>;
    average: number | null;
    grade: 'A' | 'B' | 'C' | 'D' | 'F' | null;
    passed: boolean | null;
    rank: number | null;
  }>;
  generatedAt: string;
}

interface AcademicRecordsViewProps {
  workspace: WorkspaceData;
  lang: Language;
  currentRole: UserRole;
  authToken?: string | null;
  onRefreshWorkspace?: () => Promise<void>;
  onNavigate?: (module: ModuleKey) => void;
  onSaveMark: (payload: {
    studentId: string;
    subjectId: string;
    academicYear: string;
    term: string;
    assessment: string;
    score: number;
    maxScore: number;
    caBreakdown?: ContinuousAssessmentBreakdown;
    midScore?: number;
    finalScore?: number;
    submissionStatus?: MarkEntry['submissionStatus'];
  }) => Promise<boolean>;
  onRequestApproval: (studentId: string, documentType: 'transfer-sheet' | 'certificate') => Promise<boolean>;
  onReviewApproval: (approvalId: string, decision: 'approved' | 'rejected', reviewNote: string) => Promise<boolean>;
  onCreateBehaviourNote: (
    studentId: string,
    payload: {
      category: BehaviourNote['category'];
      factualNote: string;
      followUp: string;
      visibility: BehaviourNote['visibility'];
    },
  ) => Promise<boolean>;
}

const MiniQrBadge: React.FC<{ code: string }> = ({ code }) => {
  const size = 19;
  const cells: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const finder = (r0: number, c0: number) => {
    for (let r = 0; r < 5; r += 1) {
      for (let c = 0; c < 5; c += 1) {
        cells[r0 + r][c0 + c] = r === 0 || r === 4 || c === 0 || c === 4 || (r === 2 && c === 2);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 5);
  finder(size - 5, 0);
  let hash = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if ((r < 6 && c < 6) || (r < 6 && c >= size - 6) || (r >= size - 6 && c < 6)) continue;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      cells[r][c] = (hash & 1) === 1;
    }
  }
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="h-20 w-20 rounded border border-slate-200 bg-white p-1 dark:border-slate-700"
      aria-label={`QR ${code}`}
    >
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null,
        ),
      )}
    </svg>
  );
};

const StudentUpperLeftHeader: React.FC<{ student: Student; subtitle?: string }> = ({ student, subtitle }) => (
  <div className="flex items-start gap-4">
    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
      {student.photoDataUrl ? (
        <img src={student.photoDataUrl} alt={student.fullName} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-mono text-lg font-semibold text-slate-500">
          {student.fullName
            .split(' ')
            .slice(0, 2)
            .map((p) => p[0])
            .join('')}
        </div>
      )}
    </div>
    <div className="min-w-0">
      <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{student.fullName}</p>
      <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {student.studentCode} · {student.gradeLevel}-{student.section} · {student.gender}
      </p>
      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
        UUID: {student.studentUuid}
      </p>
      {subtitle && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{subtitle}</p>}
    </div>
  </div>
);

const EthiopianFlagSvg: React.FC = () => (
  <svg viewBox="0 0 90 60" className="h-10 w-15 rounded border border-slate-200 shadow-2xs" aria-label="Flag of Ethiopia">
    <rect width="90" height="20" y="0" fill="#078930" />
    <rect width="90" height="20" y="20" fill="#FCDD09" />
    <rect width="90" height="20" y="40" fill="#DA121A" />
    <circle cx="45" cy="30" r="11" fill="#0F47AF" />
    <polygon
      points="45,21 47.7,27.2 54.4,27.2 49,31.2 51,37.6 45,33.7 39,37.6 41,31.2 35.6,27.2 42.3,27.2"
      fill="none"
      stroke="#FCDD09"
      strokeWidth="1.4"
    />
  </svg>
);

const EducationBureauEmblemSvg: React.FC = () => (
  <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-label="National Education Bureau Emblem">
    <circle cx="32" cy="32" r="29" fill="#f8fafc" stroke="#0f766e" strokeWidth="2.5" />
    <circle cx="32" cy="32" r="23" fill="none" stroke="#b45309" strokeWidth="1" strokeDasharray="3 2" />
    <path d="M18 42 L32 20 L46 42 Z" fill="none" stroke="#0f766e" strokeWidth="2" />
    <path d="M22 44 C26 40, 38 40, 42 44" fill="none" stroke="#0f766e" strokeWidth="2" />
    <circle cx="32" cy="28" r="3" fill="#b45309" />
  </svg>
);

const SchoolCrestSvg: React.FC<{ schoolCode: string }> = ({ schoolCode }) => (
  <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-label={`School Crest ${schoolCode}`}>
    <path d="M12 10 H52 V34 C52 47 32 56 32 56 C32 56 12 47 12 34 Z" fill="#eff6ff" stroke="#1d4ed8" strokeWidth="2.5" />
    <path d="M20 22 H44 M32 16 V44" stroke="#1d4ed8" strokeWidth="2" />
    <text x="32" y="49" textAnchor="middle" fontSize="7" fontFamily="monospace" fontWeight="bold" fill="#1e3a8a">
      {schoolCode.slice(0, 6)}
    </text>
  </svg>
);

export const AcademicRecordsView: React.FC<AcademicRecordsViewProps> = ({
  workspace,
  currentRole,
  authToken,
  onRefreshWorkspace,
  onNavigate,
  onSaveMark,
  onRequestApproval,
  onReviewApproval,
  onCreateBehaviourNote,
}) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<AcademicSubTab>('mark-list');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState(workspace.students[0]?.id || '');

  // Mark entry form (includes CA breakdown + Transfer Sheet status)
  const [showMarkForm, setShowMarkForm] = useState(false);
  const [markStudentId, setMarkStudentId] = useState(workspace.students[0]?.id || '');
  const [markSubjectId, setMarkSubjectId] = useState(workspace.subjects[0]?.id || '');
  const [assessment, setAssessment] = useState('Semester 1 Overall');
  const [term, setTerm] = useState('Semester 1');
  const [useCaMode, setUseCaMode] = useState(true);
  const [caAssessment, setCaAssessment] = useState('');
  const [caQuiz, setCaQuiz] = useState('');
  const [caActivity, setCaActivity] = useState('');
  const [caExam, setCaExam] = useState('');
  const [caPresentation, setCaPresentation] = useState('');
  const [caProject, setCaProject] = useState('');
  const [midScore, setMidScore] = useState('');
  const [finalScore, setFinalScore] = useState('');
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState(100);
  const [submissionStatus, setSubmissionStatus] = useState<'draft' | 'submitted' | 'approved'>('draft');
  const [saving, setSaving] = useState(false);
  const [actionMsg, setActionMsg] = useState<string>('');

  // Quick Behavior Drawer (triggered by clicking any student name in Marks/Roster)
  const [quickBehStudent, setQuickBehStudent] = useState<Student | null>(null);
  const [charGrade, setCharGrade] = useState<'A' | 'B' | 'C'>('A');
  const [behSubjectCtx, setBehSubjectCtx] = useState('Classroom Observation');
  const [behNote, setBehNote] = useState('');
  const [behFollowUp, setBehFollowUp] = useState('');
  const [behVisibility, setBehVisibility] = useState<BehaviourNote['visibility']>('parent_director_admin');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});

  // Section-Strict Analysis & Semester Results state
  const [analysisGrade, setAnalysisGrade] = useState(workspace.students[0]?.gradeLevel || 'Grade 11');
  const [analysisSection, setAnalysisSection] = useState(workspace.students[0]?.section || 'S1');
  const [analysisSubjectId, setAnalysisSubjectId] = useState(workspace.subjects[0]?.id || '');
  const [analysisExamType, setAnalysisExamType] = useState<'mid' | 'final' | 'overall'>('overall');
  const [sectionAnalysis, setSectionAnalysis] = useState<SectionAnalysisPayload | null>(null);
  const [semesterResults, setSemesterResults] = useState<SemesterSummaryResult[]>([]);

  // Student ID Card state (CR80 Front/Back + A4 Multi-Card Sheet)
  const [issuedCard, setIssuedCard] = useState<StudentIdCardRecord | null>(null);
  const [idCardLayout, setIdCardLayout] = useState<'single' | 'a4-sheet'>('single');
  const [idCardBatch, setIdCardBatch] = useState<StudentIdCardRecord[]>([]);
  const [idBatchGrade, setIdBatchGrade] = useState<string>('ALL');
  const [idBatchSection, setIdBatchSection] = useState<string>('ALL');

  // Two-Sided A4 Printable Report Card & MED/FINAL One-Page A4 Analysis state
  const [reportCard, setReportCard] = useState<ReportCardPayload | null>(null);
  const [gradingSystem, setGradingSystem] = useState<GradingSystemId>('ethiopian_letter');
  const [medFinalExamType, setMedFinalExamType] = useState<'MED' | 'FINAL'>('FINAL');
  const [medFinalSchoolId, setMedFinalSchoolId] = useState<string>(workspace.schools[0]?.id || 'all');
  const [medFinalAnalysis, setMedFinalAnalysis] = useState<MedFinalClassAnalysisPayload | null>(null);
  const [medFinalError, setMedFinalError] = useState<string>('');

  // Persist entered/saved score values in localStorage until the teacher explicitly clears them
  const markDraftKey = useMemo(
    () =>
      `uems_mark_draft_v1:${markStudentId || workspace.students[0]?.id || ''}:${markSubjectId || workspace.subjects[0]?.id || ''}:${term}:${assessment}`,
    [markStudentId, markSubjectId, term, assessment, workspace.students, workspace.subjects],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(markDraftKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as Record<string, string>;
      if (saved.caAssessment !== undefined) setCaAssessment(saved.caAssessment);
      if (saved.caQuiz !== undefined) setCaQuiz(saved.caQuiz);
      if (saved.caActivity !== undefined) setCaActivity(saved.caActivity);
      if (saved.caExam !== undefined) setCaExam(saved.caExam);
      if (saved.caPresentation !== undefined) setCaPresentation(saved.caPresentation);
      if (saved.caProject !== undefined) setCaProject(saved.caProject);
      if (saved.midScore !== undefined) setMidScore(saved.midScore);
      if (saved.finalScore !== undefined) setFinalScore(saved.finalScore);
      if (saved.score !== undefined) setScore(saved.score);
    } catch {
      // ignore storage errors
    }
  }, [markDraftKey]);

  useEffect(() => {
    try {
      const hasAny =
        caAssessment !== '' ||
        caQuiz !== '' ||
        caActivity !== '' ||
        caExam !== '' ||
        caPresentation !== '' ||
        caProject !== '' ||
        midScore !== '' ||
        finalScore !== '' ||
        score !== '';
      if (hasAny) {
        localStorage.setItem(
          markDraftKey,
          JSON.stringify({
            caAssessment,
            caQuiz,
            caActivity,
            caExam,
            caPresentation,
            caProject,
            midScore,
            finalScore,
            score,
          }),
        );
      }
    } catch {
      // ignore storage errors
    }
  }, [markDraftKey, caAssessment, caQuiz, caActivity, caExam, caPresentation, caProject, midScore, finalScore, score]);

  const handleClearMarkBoxes = () => {
    setCaAssessment('');
    setCaQuiz('');
    setCaActivity('');
    setCaExam('');
    setCaPresentation('');
    setCaProject('');
    setMidScore('');
    setFinalScore('');
    setScore('');
    try {
      localStorage.removeItem(markDraftKey);
    } catch {
      // ignore
    }
    setActionMsg('Score boxes cleared. You can now enter replacement scores.');
  };

  const handleLoadMarkForEdit = (m: MarkEntry) => {
    setMarkStudentId(m.studentId);
    setMarkSubjectId(m.subjectId);
    setTerm(m.term);
    setAssessment(m.assessment);
    setSubmissionStatus(
      m.submissionStatus === 'submitted' || m.submissionStatus === 'approved'
        ? m.submissionStatus
        : 'draft',
    );
    if (m.caBreakdown) {
      setUseCaMode(true);
      setCaAssessment(String(m.caBreakdown.assessment));
      setCaQuiz(String(m.caBreakdown.quiz));
      setCaActivity(String(m.caBreakdown.classActivity));
      setCaExam(String(m.caBreakdown.examination));
      setCaPresentation(String(m.caBreakdown.presentation));
      setCaProject(String(m.caBreakdown.project));
      setMidScore(m.midScore !== undefined ? String(m.midScore) : '');
      setFinalScore(m.finalScore !== undefined ? String(m.finalScore) : '');
    } else {
      setUseCaMode(false);
      setScore(String(m.score));
      setMaxScore(m.maxScore || 100);
    }
    setShowMarkForm(true);
    setActionMsg('Loaded saved mark for editing or replacement.');
  };

  const studentMap = useMemo(
    () => new Map(workspace.students.map((s) => [s.id, s])),
    [workspace.students],
  );

  const availableGrades = useMemo(
    () => Array.from(new Set(workspace.students.map((s) => s.gradeLevel))),
    [workspace.students],
  );
  const availableSections = useMemo(
    () => Array.from(new Set(workspace.students.map((s) => s.section))),
    [workspace.students],
  );

  const selectedStudent =
    workspace.students.find((s) => s.id === selectedStudentId) || workspace.students[0] || null;

  const filteredMarks = useMemo(() => {
    return workspace.marks.filter((m) => {
      const stu = studentMap.get(m.studentId);
      if (gradeFilter !== 'ALL' && stu?.gradeLevel !== gradeFilter) return false;
      if (sectionFilter !== 'ALL' && stu?.section !== sectionFilter) return false;
      return true;
    });
  }, [workspace.marks, gradeFilter, sectionFilter, studentMap]);

  const rosterStudents = useMemo(() => {
    const list = workspace.students.filter((s) => {
      if (gradeFilter !== 'ALL' && s.gradeLevel !== gradeFilter) return false;
      if (sectionFilter !== 'ALL' && s.section !== sectionFilter) return false;
      return true;
    });
    return list
      .map((s) => ({
        student: s,
        metrics: computeStudentMetrics(s.id, workspace.marks, workspace.attendance, workspace.invoices),
      }))
      .sort((a, b) => b.metrics.averagePercent - a.metrics.averagePercent);
  }, [workspace.students, workspace.marks, workspace.attendance, workspace.invoices, gradeFilter, sectionFilter]);

  const studentMarks = useMemo(
    () => (selectedStudent ? workspace.marks.filter((m) => m.studentId === selectedStudent.id) : []),
    [workspace.marks, selectedStudent],
  );

  const studentMetrics = useMemo(
    () =>
      selectedStudent
        ? computeStudentMetrics(selectedStudent.id, workspace.marks, workspace.attendance, workspace.invoices)
        : null,
    [selectedStudent, workspace.marks, workspace.attendance, workspace.invoices],
  );

  const studentBehaviour = useMemo(
    () =>
      selectedStudent
        ? workspace.behaviourNotes.filter((b) => b.studentId === selectedStudent.id)
        : [],
    [workspace.behaviourNotes, selectedStudent],
  );

  const approvedOfficialBehaviour = useMemo(
    () =>
      studentBehaviour.filter(
        (b) => b.reviewStatus === 'approved' && b.includeInOfficialDocs === true,
      ),
    [studentBehaviour],
  );

  const parseScoreBox = (val: string): number => {
    if (val.trim() === '') return 0;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const clampScoreBox = (raw: string, max: number): string => {
    if (raw === '') return '';
    const n = Number(raw);
    if (!Number.isFinite(n)) return '';
    if (n < 0) return '0';
    if (n > max) return String(max);
    return raw;
  };
  const caAssessmentNum = parseScoreBox(caAssessment);
  const caQuizNum = parseScoreBox(caQuiz);
  const caActivityNum = parseScoreBox(caActivity);
  const caExamNum = parseScoreBox(caExam);
  const caPresentationNum = parseScoreBox(caPresentation);
  const caProjectNum = parseScoreBox(caProject);
  const midScoreNum = parseScoreBox(midScore);
  const finalScoreNum = parseScoreBox(finalScore);
  const singleScoreNum = parseScoreBox(score);

  const caTotal = Number(
    (caAssessmentNum + caQuizNum + caActivityNum + caExamNum + caPresentationNum + caProjectNum).toFixed(2),
  );
  const overallComputedScore = Number((caTotal + midScoreNum + finalScoreNum).toFixed(2));

  const callApi = useCallback(
    async <T = Record<string, unknown>>(
      url: string,
      method: 'GET' | 'POST' = 'GET',
      body?: unknown,
    ): Promise<{ ok: boolean; data?: T; error?: string }> => {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      try {
        const res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = (await res.json().catch(() => ({}))) as T & { error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'Request failed.' };
        }
        return { ok: true, data };
      } catch {
        return { ok: false, error: 'Network error.' };
      }
    },
    [authToken],
  );

  const loadSectionAnalysis = useCallback(async () => {
    if (!authToken || !analysisGrade || !analysisSection) return;
    const qs = new URLSearchParams({
      grade: analysisGrade,
      section: analysisSection,
      subjectId: analysisSubjectId || workspace.subjects[0]?.id || '',
    });
    const [anRes, semRes] = await Promise.all([
      callApi<{ analysis: SectionAnalysisPayload }>(`/api/analysis/${analysisExamType}?${qs.toString()}`),
      callApi<{ results: SemesterSummaryResult[] }>(
        `/api/results/semester?grade=${encodeURIComponent(analysisGrade)}&section=${encodeURIComponent(analysisSection)}`,
      ),
    ]);
    if (anRes.ok && anRes.data?.analysis) setSectionAnalysis(anRes.data.analysis);
    if (semRes.ok && semRes.data?.results) setSemesterResults(semRes.data.results);
  }, [authToken, analysisGrade, analysisSection, analysisSubjectId, analysisExamType, workspace.subjects, callApi]);

  const loadReportCard = useCallback(async () => {
    if (!selectedStudent) return;

    // Build accurate live snapshot from workspace.marks so every Mark List entry flows straight onto the Report Card
    const stuMarks = workspace.marks.filter((m) => m.studentId === selectedStudent.id);
    const school = workspace.schools.find((sch) => sch.id === selectedStudent.schoolId);
    const metrics = computeStudentMetrics(selectedStudent.id, workspace.marks, workspace.attendance, workspace.invoices);
    const stuAtt = workspace.attendance.filter((a) => a.studentId === selectedStudent.id);
    const presentDays = stuAtt.filter((a) => a.status === 'Present').length;
    const lateDays = stuAtt.filter((a) => a.status === 'Late').length;
    const absentDays = stuAtt.filter((a) => a.status === 'Absent').length;
    const excusedDays = stuAtt.filter((a) => a.status === 'Excused').length;
    const approvedBeh = workspace.behaviourNotes.filter(
      (b) => b.studentId === selectedStudent.id && b.reviewStatus === 'approved',
    );
    const normalizeScore = (m: MarkEntry) => (m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0);

    // Collect every subject represented in catalog OR directly in stuMarks
    const subjectMap = new Map<string, string>();
    for (const subj of workspace.subjects) subjectMap.set(subj.id, subj.name);
    for (const m of stuMarks) {
      if (!subjectMap.has(m.subjectId)) subjectMap.set(m.subjectId, m.subjectName || m.subjectId);
    }

    const subjectResults: SemesterSummaryResult['subjectResults'] = Array.from(subjectMap.entries())
      .map(([subjId, subjName]): SemesterSummaryResult['subjectResults'][number] | null => {
        const allSubj = stuMarks.filter((m) => m.subjectId === subjId);
        if (allSubj.length === 0) return null;
        const s1 = allSubj.filter(
          (m) =>
            (/1|first|s1|mid/i.test(m.term) && !/2|second|s2/i.test(m.term)) ||
            (!/1|2|first|second|s1|s2|mid|final/i.test(m.term) && !/final/i.test(m.assessment)),
        );
        const s2 = allSubj.filter(
          (m) =>
            /2|second|s2|final/i.test(m.term) ||
            (!/1|2|first|second|s1|s2|mid|final/i.test(m.term) && /final/i.test(m.assessment)),
        );
        const s1Avg = s1.length > 0 ? Number((s1.reduce((acc, m) => acc + normalizeScore(m), 0) / s1.length).toFixed(2)) : null;
        const s2Avg = s2.length > 0 ? Number((s2.reduce((acc, m) => acc + normalizeScore(m), 0) / s2.length).toFixed(2)) : null;
        const avg =
          s1Avg !== null && s2Avg !== null
            ? Number(((s1Avg + s2Avg) / 2).toFixed(2))
            : Number((allSubj.reduce((acc, m) => acc + normalizeScore(m), 0) / allSubj.length).toFixed(2));
        return {
          subjectId: subjId,
          subjectName: subjName,
          semester1Score: s1Avg,
          semester2Score: s2Avg,
          subjectAverage: avg,
          levelLabel: computeLetterGrade(avg).letter,
          complete: s1Avg !== null && s2Avg !== null,
        };
      })
      .filter((r): r is SemesterSummaryResult['subjectResults'][number] => r !== null);

    const s1Vals = subjectResults.map((r) => r.semester1Score).filter((v): v is number => v !== null);
    const s2Vals = subjectResults.map((r) => r.semester2Score).filter((v): v is number => v !== null);
    const avgVals = subjectResults.map((r) => r.subjectAverage).filter((v): v is number => v !== null);
    const sem1Avg = s1Vals.length > 0 ? Number((s1Vals.reduce((a, b) => a + b, 0) / s1Vals.length).toFixed(2)) : null;
    const sem2Avg = s2Vals.length > 0 ? Number((s2Vals.reduce((a, b) => a + b, 0) / s2Vals.length).toFixed(2)) : null;
    const overallAvg = avgVals.length > 0 ? Number((avgVals.reduce((a, b) => a + b, 0) / avgVals.length).toFixed(2)) : null;

    if (authToken) {
      const res = await callApi<{ reportCard: ReportCardPayload }>(
        `/api/report-cards/${encodeURIComponent(selectedStudent.studentUuid)}`,
      );
      if (res.ok && res.data?.reportCard) {
        const srv = res.data.reportCard;
        // Prefer server report card if it has at least as many subjects as live local marks
        if (srv.page1Academic.subjects.length >= subjectResults.length || subjectResults.length === 0) {
          setReportCard(srv);
          return;
        }
      }
    }

    setReportCard({
      verificationCode: `RC-${selectedStudent.studentCode}`,
      generatedAt: new Date().toISOString(),
      school: {
        id: selectedStudent.schoolId,
        name: school?.name || workspace.institutionName,
        region: school?.region || 'Addis Ababa',
        schoolCode: school?.schoolCode || 'UEMS-AA',
      },
      student: {
        id: selectedStudent.id,
        studentUuid: selectedStudent.studentUuid,
        studentCode: selectedStudent.studentCode,
        fullName: selectedStudent.fullName,
        gender: selectedStudent.gender,
        gradeLevel: selectedStudent.gradeLevel,
        section: selectedStudent.section,
        academicYear: selectedStudent.academicYear,
        semester: workspace.currentTerm,
        photoDataUrl: selectedStudent.photoDataUrl || null,
      },
      page1Academic: {
        subjects: subjectResults,
        semester1Average: sem1Avg,
        semester2Average: sem2Avg,
        overallAverage: overallAvg,
        academicLevel: overallAvg !== null ? computeLetterGrade(overallAvg).letter : '—',
        sectionRank: 1,
        sectionSize: Math.max(1, workspace.students.filter((s) => s.gradeLevel === selectedStudent.gradeLevel && s.section === selectedStudent.section).length),
        finalResult: overallAvg === null ? 'Pending Marks' : overallAvg >= 50 ? 'Passed' : 'Academic Support Required',
      },
      page2ConductAndApproval: {
        attendance: {
          presentDays,
          lateDays,
          absentDays,
          excusedDays,
          totalDays: stuAtt.length,
          attendancePercent: metrics.attendancePercent,
        },
        conductGrade: approvedBeh[0]?.characterGrade || 'A',
        conductNotes: approvedBeh,
        teacherComment:
          approvedBeh[0]?.factualNote ||
          `${selectedStudent.fullName} is a hardworking and disciplined student. Demonstrates consistent academic engagement and constructive classroom participation.`,
        directorName: selectedStudent.approvedBy || 'Director, Education Bureau',
        approvedAt: new Date().toISOString().slice(0, 10),
        digitalStampRef: `UEMS-STAMP-${school?.schoolCode || 'AA'}-${selectedStudent.studentCode}`,
      },
    });
  }, [authToken, callApi, selectedStudent, workspace]);

  const loadMedFinalAnalysis = useCallback(async () => {
    setMedFinalError('');
    if (authToken) {
      const qs = new URLSearchParams({
        examType: medFinalExamType,
        gradeLevel: analysisGrade,
        section: analysisSection,
        schoolId: medFinalSchoolId || 'all',
      });
      const res = await callApi<{ analysis: MedFinalClassAnalysisPayload }>(
        `/api/analysis/class-med-final?${qs.toString()}`,
      );
      if (res.ok && res.data?.analysis) {
        setMedFinalAnalysis(res.data.analysis);
        return;
      }
      if (res.error) setMedFinalError(res.error);
    }
    // Clean offline/preview fallback strictly normalized /100 for MED or FINAL only
    const secStudents = workspace.students.filter(
      (s) =>
        (medFinalSchoolId === 'all' || s.schoolId === medFinalSchoolId) &&
        s.gradeLevel === analysisGrade &&
        s.section === analysisSection,
    );
    const toScore100 = (m: MarkEntry): number => {
      if (medFinalExamType === 'MED' && typeof m.midScore === 'number') {
        return m.midScore <= 20 ? Number((m.midScore * 5).toFixed(1)) : Number(m.midScore.toFixed(1));
      }
      if (medFinalExamType === 'FINAL' && typeof m.finalScore === 'number') {
        return m.finalScore <= 40 ? Number((m.finalScore * 2.5).toFixed(1)) : Number(m.finalScore.toFixed(1));
      }
      return m.maxScore > 0 ? Number(((m.score / m.maxScore) * 100).toFixed(1)) : 0;
    };
    const isExamMatch = (m: MarkEntry): boolean =>
      medFinalExamType === 'MED'
        ? typeof m.midScore === 'number' || /\b(med|mid|midterm)\b/i.test(m.assessment)
        : typeof m.finalScore === 'number' || /\bfinal\b/i.test(m.assessment);
    const rows = secStudents.map((stu) => {
      const mks = workspace.marks.filter((m) => m.studentId === stu.id && isExamMatch(m));
      const subjectScores: Record<string, number> = {};
      mks.forEach((m) => {
        subjectScores[m.subjectName] = toScore100(m);
      });
      const vals = Object.values(subjectScores);
      const avg = vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null;
      const grade: 'A' | 'B' | 'C' | 'D' | 'F' | null =
        avg === null ? null : avg >= 85 ? 'A' : avg >= 70 ? 'B' : avg >= 60 ? 'C' : avg >= 50 ? 'D' : 'F';
      return {
        studentId: stu.id,
        studentCode: stu.studentCode,
        fullName: stu.fullName,
        gender: stu.gender,
        subjectScores,
        average: avg,
        grade,
        passed: avg !== null ? avg >= 50 : null,
        rank: null as number | null,
      };
    });
    const evaluated = rows.filter((r) => r.average !== null).sort((a, b) => (b.average || 0) - (a.average || 0));
    evaluated.forEach((r, idx) => {
      r.rank = idx + 1;
    });
    const avgs = evaluated.map((r) => r.average as number);
    const dist = { A: 0, B: 0, C: 0, D: 0, F: 0 };
    evaluated.forEach((r) => {
      if (r.grade) dist[r.grade] += 1;
    });
    const passed = evaluated.filter((r) => r.passed).length;
    const failed = evaluated.length - passed;
    setMedFinalAnalysis({
      examType: medFinalExamType,
      normalizedScale: 100,
      schoolId: medFinalSchoolId,
      schoolName: workspace.schools.find((s) => s.id === medFinalSchoolId)?.name || workspace.institutionName,
      academicYear: workspace.academicYear,
      gradeLevel: analysisGrade,
      section: analysisSection,
      totalStudents: rows.length,
      evaluatedStudents: evaluated.length,
      classAverage: avgs.length > 0 ? Number((avgs.reduce((a, b) => a + b, 0) / avgs.length).toFixed(1)) : 0,
      highestMark: avgs.length > 0 ? Math.max(...avgs) : 0,
      lowestMark: avgs.length > 0 ? Math.min(...avgs) : 0,
      passedCount: passed,
      failedCount: failed,
      passPercentage: evaluated.length > 0 ? Number(((passed / evaluated.length) * 100).toFixed(1)) : 0,
      failPercentage: evaluated.length > 0 ? Number(((failed / evaluated.length) * 100).toFixed(1)) : 0,
      gradeDistribution: dist,
      subjectAverages: [],
      students: rows.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)),
      generatedAt: new Date().toISOString(),
    });
  }, [analysisGrade, analysisSection, authToken, callApi, medFinalExamType, medFinalSchoolId, workspace]);

  useEffect(() => {
    if (subTab === 'section-analysis' || subTab === 'transcript') {
      void loadSectionAnalysis();
    } else if (subTab === 'report-card') {
      void loadReportCard();
    } else if (subTab === 'med-final-analysis') {
      void loadMedFinalAnalysis();
    }
  }, [subTab, loadSectionAnalysis, loadReportCard, loadMedFinalAnalysis]);

  const getLatestApproval = (studentId: string, docType: 'transfer-sheet' | 'certificate') => {
    return workspace.documentApprovals
      .filter((a) => a.studentId === studentId && a.documentType === docType)
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
  };

  const canApprove =
    currentRole === 'national_admin' ||
    currentRole === 'regional_admin' ||
    currentRole === 'zonal_admin' ||
    currentRole === 'city_admin' ||
    currentRole === 'school_admin' ||
    currentRole === 'director' ||
    currentRole === 'registrar' ||
    currentRole === 'exam_officer' ||
    currentRole === 'university_admin' ||
    currentRole === 'viewer';

  const handleSaveMark = async (e: React.FormEvent) => {
    e.preventDefault();
    const sid = markStudentId || workspace.students[0]?.id;
    const subId = markSubjectId || workspace.subjects[0]?.id;
    if (!sid || !subId) return;
    setSaving(true);
    const caBreakdown: ContinuousAssessmentBreakdown | undefined = useCaMode
      ? {
          assessment: caAssessmentNum,
          quiz: caQuizNum,
          classActivity: caActivityNum,
          examination: caExamNum,
          presentation: caPresentationNum,
          project: caProjectNum,
        }
      : undefined;
    const ok = await onSaveMark({
      studentId: sid,
      subjectId: subId,
      academicYear: workspace.academicYear || '2026/2027',
      term,
      assessment: assessment.trim() || 'Semester Assessment',
      score: useCaMode ? overallComputedScore : singleScoreNum,
      maxScore: useCaMode ? 100 : maxScore,
      caBreakdown,
      midScore: useCaMode ? midScoreNum : undefined,
      finalScore: useCaMode ? finalScoreNum : undefined,
      submissionStatus,
    });
    setSaving(false);
    if (ok) {
      // Keep scores inside the input boxes until the teacher explicitly clears or replaces them
      setActionMsg(`${t('toasts.markSaved')} — Online irratti save ta'eera (hin badu). Scores remain visible until you clear or replace them.`);
    }
  };

  const handleTransferSheetAction = async (
    endpoint: '/api/marks/submit' | '/api/marks/approve' | '/api/marks/reject',
    markIds: string[],
    reason?: string,
  ) => {
    if (markIds.length === 0) return;
    const res = await callApi<{ submittedCount?: number; approvedCount?: number; rejectedCount?: number }>(
      endpoint,
      'POST',
      reason ? { markIds, reason } : { markIds },
    );
    if (res.ok) {
      setActionMsg(t('common.success'));
      await onRefreshWorkspace?.();
    } else if (res.error) {
      setActionMsg(res.error);
    }
  };

  const handleSubmitBehavior = async (targetStudent: Student, e: React.FormEvent) => {
    e.preventDefault();
    if (behNote.trim().length < 8) return;
    setSaving(true);
    if (authToken) {
      const res = await callApi('/api/behavior', 'POST', {
        studentUuid: targetStudent.studentUuid,
        characterGrade: charGrade,
        subjectOrContext: behSubjectCtx,
        factualNote: behNote.trim(),
        followUp: behFollowUp.trim(),
        visibility: behVisibility,
      });
      setSaving(false);
      if (res.ok) {
        setBehNote('');
        setBehFollowUp('');
        setQuickBehStudent(null);
        setActionMsg(t('toasts.behaviourSaved'));
        await onRefreshWorkspace?.();
      } else if (res.error) {
        setActionMsg(res.error);
      }
      return;
    }

    const ok = await onCreateBehaviourNote(targetStudent.id, {
      category: charGrade === 'A' ? 'Commendation' : charGrade === 'B' ? 'Academic Support' : 'Conduct',
      factualNote: behNote.trim(),
      followUp: behFollowUp.trim(),
      visibility: behVisibility,
    });
    setSaving(false);
    if (ok) {
      setBehNote('');
      setBehFollowUp('');
      setQuickBehStudent(null);
    }
  };

  const handleReviewBehavior = async (
    noteId: string,
    decision: 'approved' | 'rejected' | 'correction_requested',
    includeInOfficialDocs = true,
  ) => {
    const res = await callApi(`/api/behavior/${noteId}/review`, 'POST', {
      decision,
      includeInOfficialDocs,
      reviewNote: `Committee decision: ${decision}`,
    });
    if (res.ok) {
      setActionMsg(`Behavior review: ${decision}`);
      await onRefreshWorkspace?.();
    } else if (res.error) {
      setActionMsg(res.error);
    }
  };

  const handleSubmitBehaviorFeedback = async (noteId: string) => {
    const text = (feedbackDrafts[noteId] || '').trim();
    if (text.length < 4) return;
    const res = await callApi(`/api/behavior/${noteId}/feedback`, 'POST', { feedback: text });
    if (res.ok) {
      setFeedbackDrafts((prev) => ({ ...prev, [noteId]: '' }));
      setActionMsg('Feedback submitted.');
      await onRefreshWorkspace?.();
    } else if (res.error) {
      setActionMsg(res.error);
    }
  };

  const handleGenerateIdCard = async () => {
    if (!selectedStudent) return;
    const res = await callApi<{ idCard: StudentIdCardRecord }>('/api/id-cards/generate', 'POST', {
      studentUuid: selectedStudent.studentUuid,
    });
    if (res.ok && res.data?.idCard) {
      setIssuedCard(res.data.idCard);
      setActionMsg(`ID Card ${res.data.idCard.cardNumber} issued.`);
      await onRefreshWorkspace?.();
    } else if (res.error) {
      setActionMsg(res.error);
    }
  };

  const handleBatchGenerateIdCards = async () => {
    const res = await callApi<{ idCards: StudentIdCardRecord[] }>('/api/id-cards/batch-generate', 'POST', {
      gradeLevel: idBatchGrade,
      section: idBatchSection,
    });
    if (res.ok && res.data?.idCards) {
      setIdCardBatch(res.data.idCards);
      setIdCardLayout('a4-sheet');
      setActionMsg(`Prepared ${res.data.idCards.length} CR80 ID cards for A4 sheet printing.`);
      await onRefreshWorkspace?.();
    } else if (res.error) {
      setActionMsg(res.error);
    }
  };

  const handleVerifyIdCardStage = async (
    cardId: string,
    stage: 'school_approved' | 'district_verified' | 'regional_verified' | 'central_verified',
  ) => {
    const res = await callApi<{ idCard: StudentIdCardRecord }>(`/api/id-cards/${cardId}/verify-stage`, 'POST', {
      stage,
    });
    if (res.ok && res.data?.idCard) {
      setIssuedCard(res.data.idCard);
      setActionMsg(`ID Card verified at stage: ${stage}`);
      await onRefreshWorkspace?.();
    } else if (res.error) {
      setActionMsg(res.error);
    }
  };

  const handleSaveIdCardPng = async (student: Student, card: StudentIdCardRecord | null) => {
    const canvas = document.createElement('canvas');
    // CR80 proportion at ~300 DPI scaled cleanly (85.6mm x 54mm -> 1012 x 638)
    canvas.width = 1012;
    canvas.height = 638;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0B1F3A';
    ctx.fillRect(0, 0, canvas.width, 130);
    ctx.fillStyle = '#C89B3C';
    ctx.fillRect(0, 126, canvas.width, 8);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(card?.schoolName || workspace.institutionName, 36, 58);
    ctx.fillStyle = '#C89B3C';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('OFFICIAL STUDENT IDENTITY CARD · CR80 (85.6 × 54 mm)', 36, 98);

    // Photo frame
    ctx.strokeStyle = '#C89B3C';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 170, 210, 250);
    if (student.photoDataUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          ctx.drawImage(img, 40, 174, 202, 242);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = student.photoDataUrl!;
      });
    } else {
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(40, 174, 202, 242);
      ctx.fillStyle = '#0B1F3A';
      ctx.font = 'bold 48px monospace';
      ctx.fillText(
        student.fullName
          .split(' ')
          .slice(0, 2)
          .map((p) => p[0])
          .join(''),
        102,
        310,
      );
    }

    // Student details
    ctx.fillStyle = '#0B1F3A';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(student.fullName, 278, 216);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`ID: ${card?.cardNumber || student.studentCode}`, 278, 266);
    ctx.font = '22px sans-serif';
    ctx.fillText(`Grade: ${student.gradeLevel} · Section: ${student.section}`, 278, 308);
    ctx.fillText(`Academic Year: ${student.academicYear}`, 278, 348);
    ctx.fillText(`Valid Until: ${card?.expiresAt || '2027-08-31'}`, 278, 388);
    ctx.font = '18px monospace';
    ctx.fillStyle = '#64748B';
    ctx.fillText(`UUID: ${student.studentUuid}`, 36, 590);

    // Verification code stamp bottom right
    const qrCode = card?.verificationCode || student.studentCode;
    ctx.fillStyle = '#0B1F3A';
    ctx.fillRect(775, 395, 195, 195);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(783, 403, 179, 179);
    let h = 2166136261;
    for (let i = 0; i < qrCode.length; i += 1) {
      h ^= qrCode.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    ctx.fillStyle = '#0B1F3A';
    for (let r = 0; r < 15; r += 1) {
      for (let c = 0; c < 15; c += 1) {
        h = Math.imul(h ^ (r * 31 + c * 17), 16777619);
        if ((h & 1) === 1 || (r < 4 && c < 4) || (r < 4 && c > 10) || (r > 10 && c < 4)) {
          ctx.fillRect(795 + c * 10.2, 415 + r * 10.2, 9.5, 9.5);
        }
      }
    }
    ctx.fillStyle = '#0B1F3A';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(qrCode, 785, 616);

    const a = document.createElement('a');
    a.download = `${card?.cardNumber || student.studentCode}-CR80.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  const handleExportRoster = () => {
    downloadCsv(
      `uems-roster-${gradeFilter}-${sectionFilter}.csv`,
      ['No', 'Code', 'UUID', 'Student', 'Gender', 'Grade', 'Section', 'Average %', 'GPA', 'Attendance %', 'Status'],
      rosterStudents.map((item, idx) => [
        item.student.studentNumber || String(idx + 1).padStart(2, '0'),
        item.student.studentCode,
        item.student.studentUuid,
        item.student.fullName,
        item.student.gender,
        item.student.gradeLevel,
        item.student.section,
        item.metrics.averagePercent,
        item.metrics.gpa.toFixed(2),
        item.metrics.attendancePercent,
        item.student.status,
      ]),
    );
  };

  const handleExportSectionAnalysis = () => {
    if (!sectionAnalysis) return;
    downloadCsv(
      `uems-analysis-${sectionAnalysis.gradeLevel}-${sectionAnalysis.section}-${sectionAnalysis.examType}.csv`,
      ['Grade', 'Section', 'Subject', 'Exam Type', 'Band', 'Male', 'Female', 'Total'],
      sectionAnalysis.bands.map((b) => [
        sectionAnalysis.gradeLevel,
        sectionAnalysis.section,
        sectionAnalysis.subjectName,
        sectionAnalysis.examType.toUpperCase(),
        b.label,
        b.male,
        b.female,
        b.total,
      ]),
    );
  };

  const subTabs: { key: AcademicSubTab; label: string }[] = [
    { key: 'mark-list', label: t('uems.markListTab') },
    { key: 'report-card', label: 'A4 Report Card (2-Sided)' },
    { key: 'med-final-analysis', label: 'MED & FINAL (1 A4)' },
    { key: 'roster', label: t('uems.rosterTab') },
    { key: 'section-analysis', label: t('uems.sectionAnalysisTab') },
    { key: 'behavior', label: t('uems.behaviorTab') },
    { key: 'transcript', label: t('uems.transcriptTab') },
    { key: 'transfer-sheet', label: t('uems.transferSheetTab') },
    { key: 'certificate', label: t('uems.certificateTab') },
    { key: 'id-card', label: t('uems.idCardTab') },
    { key: 'student-report', label: t('uems.studentReportTab') },
  ];

  const isOfficialDoc = subTab === 'transfer-sheet' || subTab === 'certificate';
  const currentApproval =
    selectedStudent && isOfficialDoc
      ? getLatestApproval(selectedStudent.id, subTab as 'transfer-sheet' | 'certificate')
      : undefined;
  const isApproved = currentApproval?.status === 'approved';
  const draftMarksForFilter = filteredMarks.filter(
    (m) => m.submissionStatus === 'draft' || m.submissionStatus === 'rejected',
  );
  const submittedMarksForFilter = filteredMarks.filter((m) => m.submissionStatus === 'submitted');

  const selectedStudentSemester = semesterResults.find(
    (r) => selectedStudent && r.studentId === selectedStudent.id,
  );
  const activeCardForStudent =
    issuedCard && selectedStudent && issuedCard.studentId === selectedStudent.id
      ? issuedCard
      : (workspace.idCards || []).find((c) => selectedStudent && c.studentId === selectedStudent.id) || null;

  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      {/* Sub-navigation & Filters */}
      <div className="no-print flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:gap-4 sm:p-4">
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            {subTabs.map((tabItem) => (
              <button
                key={tabItem.key}
                type="button"
                onClick={() => setSubTab(tabItem.key)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                  subTab === tabItem.key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto lg:justify-end">
            {(subTab === 'mark-list' || subTab === 'roster') && (
              <>
                <select
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 sm:flex-none sm:px-3 sm:py-1.5"
                >
                  <option value="ALL">{t('uems.allGrades')}</option>
                  {availableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <select
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 sm:flex-none sm:px-3 sm:py-1.5"
                >
                  <option value="ALL">{t('uems.allSections')}</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </>
            )}

            {subTab === 'mark-list' && (
              <button
                type="button"
                onClick={() => setShowMarkForm((v) => !v)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap sm:w-auto"
              >
                {showMarkForm ? <X className="h-3.5 w-3.5 shrink-0" /> : <Plus className="h-3.5 w-3.5 shrink-0" />}
                <span>{showMarkForm ? t('common.cancel') : t('uems.recordScore')}</span>
              </button>
            )}

            {subTab === 'roster' && (
              <button
                type="button"
                onClick={handleExportRoster}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('uems.exportCsv')}</span>
              </button>
            )}

            {(subTab === 'transcript' ||
              subTab === 'report-card' ||
              subTab === 'med-final-analysis' ||
              subTab === 'student-report' ||
              subTab === 'id-card' ||
              subTab === 'section-analysis' ||
              (isOfficialDoc && isApproved)) && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t('uems.printReport')}</span>
              </button>
            )}
          </div>
        </div>

        {(subTab === 'transcript' ||
          subTab === 'report-card' ||
          subTab === 'transfer-sheet' ||
          subTab === 'certificate' ||
          subTab === 'behavior' ||
          subTab === 'id-card' ||
          subTab === 'student-report') && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.selectStudentReport')}:
              </label>
              <select
                value={selectedStudent?.id || ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {workspace.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.studentCode} · {s.gradeLevel}-{s.section})
                  </option>
                ))}
              </select>
            </div>
            {actionMsg && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{actionMsg}</span>
            )}
          </div>
        )}
      </div>

      {/* Live Mark Entry Form with Continuous Assessment Breakdown */}
      {subTab === 'mark-list' && showMarkForm && (
        <form
          onSubmit={handleSaveMark}
          className="min-w-0 space-y-4 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.recordScore')}
            </h2>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={useCaMode}
                onChange={(e) => setUseCaMode(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>{t('uems.caBreakdownMode')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.studentCol')}
              </label>
              <select
                value={markStudentId || workspace.students[0]?.id || ''}
                onChange={(e) => setMarkStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {workspace.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.gradeLevel}-{s.section})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.subjectCol')}
              </label>
              <select
                value={markSubjectId || workspace.subjects[0]?.id || ''}
                onChange={(e) => setMarkSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {workspace.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Term</label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="Semester 1">Semester 1</option>
                <option value="Semester 2">Semester 2</option>
                <option value="Term 1">Term 1</option>
                <option value="Term 2">Term 2</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Assessment</label>
              <input
                type="text"
                required
                value={assessment}
                onChange={(e) => setAssessment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.transferSheetStatus')}
              </label>
              <select
                value={submissionStatus}
                onChange={(e) => setSubmissionStatus(e.target.value as 'draft' | 'submitted' | 'approved')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="draft">Draft (Teacher Entry)</option>
                <option value="submitted">Submitted (Pending Approval)</option>
                {canApprove && <option value="approved">Approved Official</option>}
              </select>
            </div>
          </div>

          {useCaMode ? (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2">
                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Assess (/5)</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step="0.5"
                    placeholder=""
                    value={caAssessment}
                    onChange={(e) => setCaAssessment(clampScoreBox(e.target.value, 5))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Quiz (/5)</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step="0.5"
                    placeholder=""
                    value={caQuiz}
                    onChange={(e) => setCaQuiz(clampScoreBox(e.target.value, 5))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Activity (/10)</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    placeholder=""
                    value={caActivity}
                    onChange={(e) => setCaActivity(clampScoreBox(e.target.value, 10))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Exam (/5)</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step="0.5"
                    placeholder=""
                    value={caExam}
                    onChange={(e) => setCaExam(clampScoreBox(e.target.value, 5))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Present (/10)</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    placeholder=""
                    value={caPresentation}
                    onChange={(e) => setCaPresentation(clampScoreBox(e.target.value, 10))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Project (/5)</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step="0.5"
                    placeholder=""
                    value={caProject}
                    onChange={(e) => setCaProject(clampScoreBox(e.target.value, 5))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Mid (/20)</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step="0.5"
                    placeholder=""
                    value={midScore}
                    onChange={(e) => setMidScore(clampScoreBox(e.target.value, 20))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="flex flex-col gap-2 text-base font-medium text-slate-700 dark:text-slate-200">
                  <span>Final (/40)</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step="0.5"
                    placeholder=""
                    value={finalScore}
                    onChange={(e) => setFinalScore(clampScoreBox(e.target.value, 40))}
                    className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                  CA {caTotal} / 40 · Mid {midScoreNum} / 20 · Final {finalScoreNum} / 40
                </span>
                <span className="font-mono text-base font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                  Total: {overallComputedScore} / 100
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Score</label>
                <input
                  type="number"
                  min={0}
                  max={maxScore}
                  step="0.5"
                  required
                  placeholder=""
                  value={score}
                  onChange={(e) => setScore(clampScoreBox(e.target.value, maxScore))}
                  className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Max Score</label>
                <input type="number" min={1} max={500} required value={maxScore} onChange={(e) => setMaxScore(Number(e.target.value))} className="box-border h-[52px] w-full rounded-[9px] border border-slate-300 bg-white px-3 py-3 font-mono text-[17px] tabular-nums dark:border-slate-700 dark:bg-slate-950" />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Scores stay saved in these boxes after Save until you click Clear / Replace.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearMarkBoxes}
                className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
              >
                Clear / Replace
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {saving ? t('common.loading') : t('common.save')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Quick Behavior & Character Observation Drawer (Triggered by clicking a student's name) */}
      {quickBehStudent && (
        <form
          onSubmit={(e) => void handleSubmitBehavior(quickBehStudent, e)}
          className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 dark:border-emerald-900/50 dark:bg-emerald-950/20"
        >
          <div className="flex items-start justify-between gap-4">
            <StudentUpperLeftHeader
              student={quickBehStudent}
              subtitle={t('uems.behaviorSeparateNotice')}
            />
            <button
              type="button"
              onClick={() => setQuickBehStudent(null)}
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('uems.characterGradeLabel')} (A / B / C)
              </label>
              <select
                value={charGrade}
                onChange={(e) => setCharGrade(e.target.value as 'A' | 'B' | 'C')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="A">A — Exemplary Conduct</option>
                <option value="B">B — Standard Conduct</option>
                <option value="C">C — Guidance Recommended</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('uems.subjectCol')} / Context
              </label>
              <input
                type="text"
                value={behSubjectCtx}
                onChange={(e) => setBehSubjectCtx(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Visibility</label>
              <select
                value={behVisibility}
                onChange={(e) => setBehVisibility(e.target.value as BehaviourNote['visibility'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="parent_director_admin">Parent, Director & Admin</option>
                <option value="director_admin_only">Committee & Admin Only</option>
              </select>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              minLength={8}
              value={behNote}
              onChange={(e) => setBehNote(e.target.value)}
              placeholder="Factual classroom observation (saved as pending committee approval)..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={behFollowUp}
                onChange={(e) => setBehFollowUp(e.target.value)}
                placeholder="Recommended follow-up..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                {t('uems.savePendingBehavior')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 1: LIVE MARK LIST + TRANSFER SHEET APPROVAL WORKFLOW */}
      {subTab === 'mark-list' && (
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-5 sm:py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.markListTab')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('uems.clickStudentForBehavior')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {draftMarksForFilter.length > 0 && authToken && (
                <button
                  type="button"
                  onClick={() =>
                    void handleTransferSheetAction(
                      '/api/marks/submit',
                      draftMarksForFilter.map((m) => m.id),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t('uems.submitTransferSheet')} ({draftMarksForFilter.length})</span>
                </button>
              )}
              {submittedMarksForFilter.length > 0 && canApprove && authToken && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleTransferSheetAction(
                        '/api/marks/approve',
                        submittedMarksForFilter.map((m) => m.id),
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{t('uems.approveMarks')} ({submittedMarksForFilter.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleTransferSheetAction(
                        '/api/marks/reject',
                        submittedMarksForFilter.map((m) => m.id),
                        'Returned for mark verification.',
                      )
                    }
                    className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                  >
                    {t('uems.rejectMarks')}
                  </button>
                </>
              )}
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {filteredMarks.length} {t('uems.recordsCount')}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.subjectCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.assessmentsCol')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.averageCol')}</th>
                  <th className="px-4 py-2.5 text-right">%</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.gradeCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.recordedBy')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMarks.map((m) => {
                  const stu = studentMap.get(m.studentId);
                  const pct = m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0;
                  const g = computeLetterGrade(pct);
                  const subStat = m.submissionStatus || 'approved';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        {stu ? (
                          <button
                            type="button"
                            onClick={() => setQuickBehStudent(stu)}
                            className="text-left font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            {stu.fullName}
                          </button>
                        ) : (
                          <div className="font-medium text-slate-900 dark:text-slate-100">{m.studentId}</div>
                        )}
                        <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {stu ? `${stu.gradeLevel}-${stu.section}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{m.subjectName}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                        {m.term} · {m.assessment}
                        {m.caBreakdown && (
                          <div className="font-mono text-[10px] text-slate-400">
                            CA({m.caBreakdown.assessment}+{m.caBreakdown.quiz}+{m.caBreakdown.classActivity}+{m.caBreakdown.examination}+{m.caBreakdown.presentation}+{m.caBreakdown.project})
                            {m.midScore !== undefined ? ` · Mid:${m.midScore}` : ''}
                            {m.finalScore !== undefined ? ` · Fin:${m.finalScore}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-900 tabular-nums dark:text-slate-100">
                        {m.score} / {m.maxScore}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                        {pct.toFixed(1)}%
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${
                          pct >= 80
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : pct >= 60
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {g.letter}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">
                        <span
                          className={
                            subStat === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : subStat === 'submitted'
                                ? 'text-amber-700 dark:text-amber-400'
                                : subStat === 'rejected'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-slate-500'
                          }
                        >
                          {subStat}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                        <div className="flex items-center justify-between gap-2">
                          <span>{m.enteredBy} · {m.updatedAt}</span>
                          <button
                            type="button"
                            onClick={() => handleLoadMarkForEdit(m)}
                            className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-slate-800"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Immutable Mark Change Audit Trail (Auto-Sync Verification) */}
          <div className="border-t border-slate-200 px-5 py-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Mark Change Audit Trail & Automatic Record Synchronization ({(workspace.markChangeHistory || []).length})
              </h3>
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                Auto-Synced: Report Card · Transcript · Class Stats
              </span>
            </div>
            {(workspace.markChangeHistory || []).length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Every new mark or score update logs an immutable audit entry with user, date/time, previous score, and new score.
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <th className="py-1.5 pr-3">Date & Time</th>
                      <th className="px-3 py-1.5">Student</th>
                      <th className="px-3 py-1.5">Subject / Term</th>
                      <th className="px-3 py-1.5 text-right">Prev -&gt; New</th>
                      <th className="px-3 py-1.5">Changed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(workspace.markChangeHistory || []).slice(0, 12).map((h) => (
                      <tr key={h.id}>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-500 tabular-nums">
                          {h.changedAt.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="px-3 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                          {h.studentName}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 dark:text-slate-300">
                          {h.subjectName} · {h.term} ({h.assessment})
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                          <span className="text-slate-400">{h.previousScore ?? '—'}</span> {'->'}{' '}
                          <span className="font-semibold text-blue-700 dark:text-blue-400">
                            {h.newScore}/{h.maxScore}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-slate-500">
                          {h.changedBy} ({h.changedByRole})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: ROYAL-BLUE & GOLD TWO-SIDED STUDENT REPORT CARD / CERTIFICATE */}
      {subTab === 'report-card' && reportCard && (() => {
        const showLetterGrades = isGrade12OrAbove(reportCard.student.gradeLevel, reportCard.student.section);
        const streamLabel = detectStreamLabel(reportCard.student.gradeLevel, reportCard.student.section);
        const activeSys = GRADING_SYSTEMS.find((g) => g.id === gradingSystem) || GRADING_SYSTEMS[0];
        const passed =
          reportCard.page1Academic.overallAverage === null ||
          reportCard.page1Academic.overallAverage >= 50 ||
          /pass|promot/i.test(reportCard.page1Academic.finalResult);

        return (
          <div className="space-y-5">
            {/* Level-aware grading controls */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0b2d82] dark:text-blue-300">
                  Class Level: {reportCard.student.gradeLevel} - {reportCard.student.section}
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {showLetterGrades
                    ? 'Grade 12+ Mode: Multi-system grading enabled'
                    : 'Below Grade 12 Mode: Score-only report (no letter grade)'}
                </span>
              </div>
              {showLetterGrades && (
                <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                  <span>Grading System:</span>
                  <select
                    value={gradingSystem}
                    onChange={(e) => setGradingSystem(e.target.value as GradingSystemId)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {GRADING_SYSTEMS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Two-sided side-by-side royal-blue & gold report card */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              {/* FRONT SIDE (ACADEMIC) */}
              <article className="relative overflow-hidden rounded-xl border-[3px] border-[#0b2d82] bg-gradient-to-br from-[#f8fbff] via-white to-[#edf4fc] p-5 text-slate-900 shadow-sm print:break-after-page">
                {/* Faint Addis Ababa City Administration Education Bureau Watermark ("akka gaadiddutti") */}
                <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                  <AddisAbabaWatermarkSvg className="h-72 w-72 sm:h-80 sm:w-80" opacity={0.085} />
                </div>

                {/* Top-left & Top-right swooping blue & gold ribbons */}
                <div className="pointer-events-none absolute top-0 left-0 z-0 h-16 w-20 bg-[#d4a62a]" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
                <div className="pointer-events-none absolute top-0 left-0 z-0 h-14 w-[70px] bg-[#0b2d82]" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
                <div className="pointer-events-none absolute top-0 right-0 z-0 h-16 w-20 bg-[#d4a62a]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }} />
                <div className="pointer-events-none absolute top-0 right-0 z-0 h-14 w-[70px] bg-[#0b2d82]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }} />

                <div className="relative z-10">
                  {/* Header: Crest + Amharic/English Bureau Title + Ethiopian Flag */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <AddisAbabaCrestSvg className="h-16 w-16 shrink-0" />
                    <div className="min-w-0 flex-1 text-center leading-tight">
                      <p className="text-[13px] font-extrabold text-[#0b2d82]">
                        የአዲስ አበባ ከተማ አስተዳደር
                      </p>
                      <p className="text-[12px] font-extrabold tracking-tight text-[#0b2d82] uppercase sm:text-[13px]">
                        ADDIS ABABA CITY ADMINISTRATION
                      </p>
                      <p className="text-[12px] font-bold text-[#1e3a8a]">
                        Education Bureau
                      </p>
                    </div>
                    <EthiopianFlagRefSvg className="h-11 w-[68px] shrink-0 rounded-[2px] border border-slate-300 shadow-xs" />
                  </div>

                  {/* Title pill + school italic subtitle */}
                  <div className="mt-2.5 text-center">
                    <span className="inline-block rounded-full bg-[#0b2d82] px-7 py-1 text-base font-bold text-white shadow-xs">
                      Student Report Card
                    </span>
                    <div className="mt-1.5 flex items-center justify-center gap-3">
                      <span className="h-[2px] w-10 bg-[#1d4ed8]" />
                      <h2 className="font-serif text-base font-bold italic text-[#0b2d82]">
                        {reportCard.school.name}
                      </h2>
                      <span className="h-[2px] w-10 bg-[#1d4ed8]" />
                    </div>
                  </div>

                  {/* Photo + 2-column Metadata Grid */}
                  <div className="mt-3 flex flex-wrap items-start gap-3">
                    <div className="h-28 w-24 shrink-0 overflow-hidden rounded-lg border-[3px] border-[#0b2d82] bg-[#edf4fc] shadow-xs">
                      {reportCard.student.photoDataUrl ? (
                        <img
                          src={reportCard.student.photoDataUrl}
                          alt={reportCard.student.fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-mono text-xl font-bold text-[#0b2d82]">
                          {reportCard.student.fullName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                        </div>
                      )}
                    </div>
                    <div className="grid min-w-[250px] flex-1 grid-cols-1 gap-x-3 gap-y-1 text-[11px] sm:grid-cols-2">
                      <div className="space-y-1">
                        <p className="grid grid-cols-[84px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Student Name</span><span>: <strong>{reportCard.student.fullName}</strong></span></p>
                        <p className="grid grid-cols-[84px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Student ID</span><span className="font-mono">: {reportCard.student.studentCode}</span></p>
                        <p className="grid grid-cols-[84px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">School Name</span><span>: {reportCard.school.name}</span></p>
                        <p className="grid grid-cols-[84px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Grade</span><span>: <strong>{reportCard.student.gradeLevel} - {reportCard.student.section}</strong></span></p>
                        <p className="grid grid-cols-[84px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Stream</span><span>: {streamLabel}</span></p>
                      </div>
                      <div className="space-y-1 border-t border-blue-200 pt-1 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
                        <p className="grid grid-cols-[86px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Academic Year</span><span>: {reportCard.student.academicYear}</span></p>
                        <p className="grid grid-cols-[86px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Semester 1</span><span>: 1<sup>st</sup> Semester</span></p>
                        <p className="grid grid-cols-[86px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Semester 2</span><span>: 2<sup>nd</sup> Semester</span></p>
                        <p className="grid grid-cols-[86px_1fr] gap-1">
                          <span className="font-bold text-[#0b2d82]">Average</span>
                          <span>: <strong className="font-mono tabular-nums">{reportCard.page1Academic.overallAverage !== null ? reportCard.page1Academic.overallAverage.toFixed(2) : '—'}</strong></span>
                        </p>
                        <p className="grid grid-cols-[86px_1fr] gap-1"><span className="font-bold text-[#0b2d82]">Result</span><span>: <strong className={passed ? 'text-emerald-700' : 'text-amber-700'}>{reportCard.page1Academic.finalResult}</strong></span></p>
                      </div>
                    </div>
                  </div>

                  {/* Royal-Blue Subject Table (score-only below Grade 12; selectable grading 12+) */}
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse border border-blue-300 text-xs">
                      <thead>
                        <tr className="bg-[#0b2d82] text-white">
                          <th rowSpan={2} className="border border-blue-400/60 px-2 py-1.5 text-center">No.</th>
                          <th rowSpan={2} className="border border-blue-400/60 px-2.5 py-1.5 text-left">Subject</th>
                          <th colSpan={showLetterGrades ? 2 : 1} className="border border-blue-400/60 px-2 py-1 text-center">Semester 1</th>
                          <th colSpan={showLetterGrades ? 2 : 1} className="border border-blue-400/60 px-2 py-1 text-center">Semester 2</th>
                          <th colSpan={showLetterGrades ? 2 : 1} className="border border-blue-400/60 px-2 py-1 text-center">Average</th>
                        </tr>
                        <tr className="bg-[#163f9e] text-[10px] text-white">
                          <th className="border border-blue-400/60 px-1.5 py-1 text-center">Score (/100)</th>
                          {showLetterGrades && <th className="border border-blue-400/60 px-1.5 py-1 text-center">{activeSys.shortLabel}</th>}
                          <th className="border border-blue-400/60 px-1.5 py-1 text-center">Score (/100)</th>
                          {showLetterGrades && <th className="border border-blue-400/60 px-1.5 py-1 text-center">{activeSys.shortLabel}</th>}
                          <th className="border border-blue-400/60 px-1.5 py-1 text-center">Score</th>
                          {showLetterGrades && <th className="border border-blue-400/60 px-1.5 py-1 text-center">{activeSys.shortLabel}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {reportCard.page1Academic.subjects.length === 0 ? (
                          <tr>
                            <td colSpan={showLetterGrades ? 8 : 5} className="bg-white/85 px-3 py-4 text-center text-slate-500">
                              No subject marks recorded yet for this student. Save marks in the Mark List tab to populate automatically.
                            </td>
                          </tr>
                        ) : (
                          reportCard.page1Academic.subjects.map((sub, idx) => (
                            <tr key={sub.subjectId} className={idx % 2 === 0 ? 'bg-white/85' : 'bg-[#edf4fc]/85'}>
                              <td className="border border-blue-200 px-2 py-1.5 text-center font-mono">{idx + 1}</td>
                              <td className="border border-blue-200 px-2.5 py-1.5 font-semibold">{sub.subjectName}</td>
                              <td className="border border-blue-200 px-1.5 py-1.5 text-center font-mono tabular-nums">
                                {sub.semester1Score !== null ? sub.semester1Score.toFixed(2) : '—'}
                              </td>
                              {showLetterGrades && (
                                <td className="border border-blue-200 px-1.5 py-1.5 text-center font-bold text-[#0b2d82]">
                                  {formatGradeBySystem(sub.semester1Score, gradingSystem)}
                                </td>
                              )}
                              <td className="border border-blue-200 px-1.5 py-1.5 text-center font-mono tabular-nums">
                                {sub.semester2Score !== null ? sub.semester2Score.toFixed(2) : '—'}
                              </td>
                              {showLetterGrades && (
                                <td className="border border-blue-200 px-1.5 py-1.5 text-center font-bold text-[#0b2d82]">
                                  {formatGradeBySystem(sub.semester2Score, gradingSystem)}
                                </td>
                              )}
                              <td className="border border-blue-200 px-1.5 py-1.5 text-center font-mono font-bold tabular-nums">
                                {sub.subjectAverage !== null ? sub.subjectAverage.toFixed(2) : '—'}
                              </td>
                              {showLetterGrades && (
                                <td className="border border-blue-200 px-1.5 py-1.5 text-center font-bold text-[#0b2d82]">
                                  {formatGradeBySystem(sub.subjectAverage, gradingSystem)}
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                        <tr className="bg-[#dbeafe] font-bold text-[#0b2d82]">
                          <td colSpan={showLetterGrades ? 5 : 4} className="border border-blue-300 px-3 py-1.5">
                            Overall Average
                          </td>
                          <td colSpan={showLetterGrades ? 3 : 1} className="border border-blue-300 px-3 py-1.5 text-right font-mono tabular-nums">
                            {reportCard.page1Academic.overallAverage !== null
                              ? showLetterGrades
                                ? `${reportCard.page1Academic.overallAverage.toFixed(2)} (${formatGradeBySystem(reportCard.page1Academic.overallAverage, gradingSystem)})`
                                : `${reportCard.page1Academic.overallAverage.toFixed(2)}`
                              : '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Remarks + Official Blue Bureau Seal + Prepared By / Approved By with blue-ink signatures */}
                  <div className="mt-3 grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                    <div className="rounded-xl border border-blue-400 bg-[#f0f7ff]/90 p-2.5 text-xs sm:col-span-4">
                      <p className="font-bold text-[#0b2d82]">Remarks:</p>
                      <p className="mt-0.5 font-serif italic text-blue-900">
                        Very Good Performance.
                        <br />
                        Keep up the good work!
                      </p>
                    </div>
                    <div className="flex justify-center sm:col-span-4">
                      <AddisAbabaOfficialSealSvg schoolCode={reportCard.school.schoolCode} className="h-24 w-24" />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-center text-[10px] sm:col-span-4">
                      <div className="flex flex-col items-center">
                        <p className="font-bold text-[#0b2d82]">Prepared By:</p>
                        <SignatureInkSvg variant="head" className="my-0.5 h-6 w-20" />
                        <div className="w-full border-b border-slate-500" />
                        <p className="mt-1 font-semibold text-slate-700">Head of School</p>
                      </div>
                      <div className="flex flex-col items-center">
                        <p className="font-bold text-[#0b2d82]">Approved By:</p>
                        <SignatureInkSvg variant="director" className="my-0.5 h-6 w-20" />
                        <div className="w-full border-b border-slate-500" />
                        <p className="mt-1 truncate font-semibold text-slate-700">Director, Education Bureau</p>
                      </div>
                    </div>
                  </div>

                  {/* QR + Tagline Wave Footer */}
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <MiniQrBadge code={reportCard.verificationCode} />
                    <div className="flex-1 rounded-tl-2xl rounded-br-lg border-t-[4px] border-[#eab308] bg-[#0b2d82] px-4 py-2 text-center text-white">
                      <p className="font-serif text-xs font-bold italic">
                        Education for a Prosperous Addis Ababa
                      </p>
                    </div>
                    <span className="pb-1 font-mono text-[10px] font-bold text-[#0b2d82]">
                      Date: {reportCard.page2ConductAndApproval.approvedAt}
                    </span>
                  </div>
                </div>
              </article>

              {/* BACK SIDE (CONDUCT, STATUS, ATTENDANCE & COMMENTS) */}
              <article className="relative overflow-hidden rounded-xl border-[3px] border-[#0b2d82] bg-gradient-to-b from-[#eaf4ff] via-[#f6fbff] to-[#dbeafe] p-5 text-slate-900 shadow-sm">
                {/* Faint Addis Ababa City Administration Education Bureau Watermark behind Side 2 */}
                <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                  <AddisAbabaWatermarkSvg className="h-72 w-72 sm:h-80 sm:w-80" opacity={0.075} />
                </div>

                {/* Top corner ribbons */}
                <div className="pointer-events-none absolute top-0 left-0 z-0 h-14 w-16 bg-[#d4a62a]" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
                <div className="pointer-events-none absolute top-0 left-0 z-0 h-12 w-14 bg-[#0b2d82]" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
                <div className="pointer-events-none absolute top-0 right-0 z-0 h-14 w-16 bg-[#d4a62a]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }} />
                <div className="pointer-events-none absolute top-0 right-0 z-0 h-12 w-14 bg-[#0b2d82]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }} />

                {/* Subtle Addis Ababa skyline silhouette along bottom */}
                <div className="pointer-events-none absolute right-0 bottom-8 left-0 z-0 px-6">
                  <CitySkylineSilhouetteSvg className="h-16 w-full opacity-80" />
                </div>

                <div className="relative z-10">
                  <div className="text-center">
                    <span className="inline-block w-full rounded-full bg-[#0b2d82] px-5 py-1.5 text-sm font-bold text-white shadow-xs">
                      Student Conduct &amp; Behaviour Record
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
                    {/* 3 Conduct Indicators dynamically synced with direct-published behaviour records */}
                    {(() => {
                      const positiveNotes = approvedOfficialBehaviour.filter((b) => b.category === 'Commendation' || b.characterGrade === 'A' || b.characterGrade === 'B');
                      const concernNotes = approvedOfficialBehaviour.filter((b) => b.category !== 'Commendation' && b.characterGrade === 'C');
                      const autoPositiveText =
                        positiveNotes.find((b) => b.autoPositiveStatement)?.autoPositiveStatement ||
                        (concernNotes.length === 0
                          ? `${selectedStudent.fullName} has consistently demonstrated exemplary positive conduct, respect for teachers, discipline, and responsibility.`
                          : 'Respect for teachers, good behaviour, team work and responsibility.');
                      return (
                        <div className="space-y-3 sm:col-span-7">
                          <div>
                            <div className="flex items-center rounded-full border border-emerald-400 bg-emerald-100/90 pr-3">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white shadow-xs">✓</span>
                              <span className="ml-2 text-xs font-extrabold text-slate-900">
                                Excellent Conduct{positiveNotes.length > 0 ? ` (${positiveNotes.length})` : ''}
                              </span>
                            </div>
                            <p className="mt-1 pl-9 text-[11px] leading-snug text-slate-800">
                              {autoPositiveText}
                            </p>
                          </div>
                          <div>
                            <div className="flex items-center rounded-full border border-amber-400 bg-amber-100/90 pr-3">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500 text-sm font-bold text-white shadow-xs">!</span>
                              <span className="ml-2 text-xs font-extrabold text-slate-900">
                                Needs Improvement{concernNotes.length > 0 ? ` (${concernNotes.length})` : ''}
                              </span>
                            </div>
                            <p className="mt-1 pl-9 text-[11px] leading-snug text-slate-800">
                              {concernNotes.length > 0
                                ? concernNotes.map((n) => n.factualNote).join(' · ')
                                : 'Punctuality, homework and attention in class need improvement.'}
                            </p>
                          </div>
                          <div>
                            <div className="flex items-center rounded-full border border-red-400 bg-red-100/90 pr-3">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white shadow-xs">×</span>
                              <span className="ml-2 text-xs font-extrabold text-slate-900">Conduct Concern</span>
                            </div>
                            <p className="mt-1 pl-9 text-[11px] leading-snug text-slate-800">
                              {concernNotes.length > 0
                                ? 'Active conduct note stamped directly. Removable by Owner/Admin only (1,000 ETB student removal fee).'
                                : 'No active disciplinary concerns on record. Keep good behaviour.'}
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Student Status card with real Golden Laurel Wreath */}
                    <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-blue-400 bg-[#dbeafe]/85 p-3 text-center sm:col-span-5">
                      <p className="text-xs font-extrabold text-[#0b2d82]">Student Status</p>
                      <div className="my-2 flex items-center justify-center gap-0.5">
                        <GoldenLaurelWreathSvg side="left" className="h-24 w-9" />
                        <div className="flex flex-col items-center gap-1.5">
                          <span className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-xl font-bold text-white shadow-xs ${passed ? 'bg-emerald-600' : 'bg-amber-600'}`}>
                            {passed ? '✓' : '!'}
                          </span>
                          <span className={`rounded-xl px-3.5 py-1 text-sm font-extrabold tracking-wide text-white shadow-xs ${passed ? 'bg-emerald-600' : 'bg-amber-600'}`}>
                            {passed ? 'PASSED' : 'REVIEW'}
                          </span>
                        </div>
                        <GoldenLaurelWreathSvg side="right" className="h-24 w-9" />
                      </div>
                      <p className="font-serif text-base font-bold italic text-[#0b2d82]">
                        {passed ? 'Well Done!' : 'Keep Improving'}
                      </p>
                    </div>
                  </div>

                  {/* Attendance Record Table */}
                  <div className="mt-4 overflow-hidden rounded-lg border border-blue-400 bg-white/90">
                    <div className="bg-[#0b2d82] px-4 py-1.5 text-center text-sm font-bold text-white">
                      Attendance Record
                    </div>
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        <tr className="border-b border-blue-200 bg-white/90">
                          <td className="px-4 py-1.5 font-bold">Total School Days</td>
                          <td className="px-4 py-1.5 text-center font-mono font-bold tabular-nums">{reportCard.page2ConductAndApproval.attendance.totalDays}</td>
                        </tr>
                        <tr className="border-b border-blue-200 bg-[#edf4fc]/90">
                          <td className="px-4 py-1.5 font-bold">Days Present</td>
                          <td className="px-4 py-1.5 text-center font-mono font-bold tabular-nums">{reportCard.page2ConductAndApproval.attendance.presentDays}</td>
                        </tr>
                        <tr className="border-b border-blue-200 bg-white/90">
                          <td className="px-4 py-1.5 font-bold">Days Absent</td>
                          <td className="px-4 py-1.5 text-center font-mono font-bold tabular-nums">{reportCard.page2ConductAndApproval.attendance.absentDays}</td>
                        </tr>
                        <tr className="bg-[#edf4fc]/90">
                          <td className="px-4 py-1.5 font-bold">Attendance Rate</td>
                          <td className="px-4 py-1.5 text-center font-mono font-bold tabular-nums">{reportCard.page2ConductAndApproval.attendance.attendancePercent.toFixed(2)}%</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Teacher's Final Comment */}
                  <div className="mt-3.5 overflow-hidden rounded-lg border border-blue-400 bg-[#f8fbff]/92">
                    <div className="bg-[#0b2d82] px-4 py-1 text-center text-xs font-bold text-white">
                      Teacher&apos;s Final Comment
                    </div>
                    <p className="px-4 py-2.5 text-center text-xs leading-relaxed font-semibold text-slate-900">
                      {reportCard.page2ConductAndApproval.teacherComment}
                    </p>
                  </div>

                  {/* Student Remark gold card + Together badge */}
                  <div className="mt-3.5 grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                    <div className="rounded-xl border-2 border-[#eab308] bg-[#fef3c7]/95 p-3 text-xs sm:col-span-8">
                      <p className="font-bold text-[#0b2d82]">Student&apos;s Remark</p>
                      <p className="mt-0.5 font-serif italic text-slate-900">
                        I am happy with my performance and I will study harder.
                      </p>
                      <div className="mt-1.5 flex items-end gap-2">
                        <span className="font-bold text-[#0b2d82]">Signature:</span>
                        <div className="flex flex-1 flex-col items-center border-b border-blue-900/70">
                          <SignatureInkSvg variant="student" className="h-6 w-24" />
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-center justify-center rounded-xl bg-[#0b2d82] px-3 py-4 text-center font-serif text-xs font-bold italic text-white shadow-xs sm:col-span-4">
                      <span>Together for</span>
                      <span>Quality Education</span>
                    </div>
                  </div>

                  {/* Bottom wave bar */}
                  <div className="mt-3.5 flex items-center justify-between rounded-lg border-t-[4px] border-[#eab308] bg-[#0b2d82] px-4 py-1.5 font-mono text-[10px] text-white">
                    <span>Conduct Grade: {reportCard.page2ConductAndApproval.conductGrade}</span>
                    <span>Verify: {reportCard.verificationCode}</span>
                  </div>
                </div>
              </article>
            </div>

            {/* Save Photo & Print controls directly BELOW the Certificate / Report Card */}
            <div className="no-print flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() =>
                  void exportTwoSidedReportCardPng(reportCard, showLetterGrades, gradingSystem)
                }
                className="inline-flex items-center gap-2 rounded-lg border border-[#d4a62a] bg-[#0b2d82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
              >
                <Download className="h-4 w-4 text-[#fde68a]" />
                <span>Save Photo</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <Printer className="h-4 w-4" />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* TAB: ADVANCED CLASS ANALYSIS - MED AND FINAL ONLY (STRICTLY ONE A4 PAGE) */}
      {subTab === 'med-final-analysis' && (
        <div className="space-y-5">
          <div className="no-print flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  School
                </label>
                <select
                  value={medFinalSchoolId}
                  onChange={(e) => setMedFinalSchoolId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="all">All Schools</option>
                  {workspace.schools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Grade Level
                </label>
                <select
                  value={analysisGrade}
                  onChange={(e) => setAnalysisGrade(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {availableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Section
                </label>
                <select
                  value={analysisSection}
                  onChange={(e) => setAnalysisSection(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Exam Type (MED / FINAL Only)
                </label>
                <select
                  value={medFinalExamType}
                  onChange={(e) => setMedFinalExamType(e.target.value as 'MED' | 'FINAL')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="MED">MED (Mid Exam / 100)</option>
                  <option value="FINAL">FINAL (Final Exam / 100)</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadMedFinalAnalysis()}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
            >
              Generate One-Page Report
            </button>
          </div>

          {medFinalError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">
              {medFinalError}
            </div>
          )}

          {medFinalAnalysis && (
            <article className="mx-auto max-w-[820px] rounded-xl border border-slate-300 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900 print:border-0 print:p-3 print:text-[10px] print:shadow-none">
              <div className="flex items-center justify-between border-b-2 border-blue-800 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    ADVANCED CLASS ANALYSIS — {medFinalAnalysis.examType} EXAMINATION (/100)
                  </h2>
                  <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    {medFinalAnalysis.schoolName} · {medFinalAnalysis.gradeLevel}-{medFinalAnalysis.section} ·{' '}
                    {medFinalAnalysis.academicYear} (Strictly 1 A4 Page)
                  </p>
                </div>
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
                  SCALE: / 100
                </span>
              </div>

              {/* Compact KPI Strip */}
              <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {[
                  { label: 'Class Avg', val: `${medFinalAnalysis.classAverage}%` },
                  { label: 'Highest', val: `${medFinalAnalysis.highestMark}%` },
                  { label: 'Lowest', val: `${medFinalAnalysis.lowestMark}%` },
                  { label: 'Passed / Total', val: `${medFinalAnalysis.passedCount}/${medFinalAnalysis.evaluatedStudents}` },
                  { label: 'Pass %', val: `${medFinalAnalysis.passPercentage}%` },
                  { label: 'Fail %', val: `${medFinalAnalysis.failPercentage}%` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-lg border border-slate-200 p-2.5 text-center dark:border-slate-700"
                  >
                    <p className="text-[10px] text-slate-500">{kpi.label}</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                      {kpi.val}
                    </p>
                  </div>
                ))}
              </div>

              {/* Grade Distribution A/B/C/D/F */}
              <div className="mt-4 grid grid-cols-5 gap-2">
                {(['A', 'B', 'C', 'D', 'F'] as const).map((gradeKey) => (
                  <div
                    key={gradeKey}
                    className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
                  >
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                      Grade {gradeKey}
                    </span>
                    <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                      {medFinalAnalysis.gradeDistribution[gradeKey]}
                    </span>
                  </div>
                ))}
              </div>

              {/* Subject Averages */}
              {medFinalAnalysis.subjectAverages.length > 0 && (
                <div className="mt-4">
                  <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    Subject Averages (/100)
                  </h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {medFinalAnalysis.subjectAverages.map((sa) => (
                      <div
                        key={sa.subjectName}
                        className="rounded border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700"
                      >
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {sa.subjectName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
                          Avg {sa.average}% (Hi {sa.highest} · Lo {sa.lowest})
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Compact Section Student Ranking */}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse border border-slate-200 text-left text-xs dark:border-slate-700">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <th className="border border-slate-200 px-2.5 py-1.5 dark:border-slate-700">Rank</th>
                      <th className="border border-slate-200 px-2.5 py-1.5 dark:border-slate-700">Student</th>
                      <th className="border border-slate-200 px-2.5 py-1.5 text-right dark:border-slate-700">
                        {medFinalAnalysis.examType} Avg (/100)
                      </th>
                      <th className="border border-slate-200 px-2.5 py-1.5 text-center dark:border-slate-700">Grade</th>
                      <th className="border border-slate-200 px-2.5 py-1.5 text-center dark:border-slate-700">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {medFinalAnalysis.students.map((st) => (
                      <tr key={st.studentId}>
                        <td className="border border-slate-200 px-2.5 py-1.5 font-mono font-bold tabular-nums dark:border-slate-700">
                          {st.rank !== null ? `#${st.rank}` : '—'}
                        </td>
                        <td className="border border-slate-200 px-2.5 py-1.5 font-medium text-slate-900 dark:border-slate-700 dark:text-slate-100">
                          {st.fullName}{' '}
                          <span className="font-mono text-[10px] text-slate-500">({st.studentCode})</span>
                        </td>
                        <td className="border border-slate-200 px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums dark:border-slate-700">
                          {st.average !== null ? `${st.average}%` : 'Pending'}
                        </td>
                        <td className="border border-slate-200 px-2.5 py-1.5 text-center font-mono font-bold dark:border-slate-700">
                          {st.grade || '—'}
                        </td>
                        <td
                          className={`border border-slate-200 px-2.5 py-1.5 text-center font-semibold dark:border-slate-700 ${
                            st.passed === true
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : st.passed === false
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {st.passed === true ? 'PASS' : st.passed === false ? 'FAIL' : 'PENDING'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          )}
        </div>
      )}

      {/* TAB 2: SECTION-SPECIFIC CLASS ROSTER WITH UPPER-LEFT PHOTO */}
      {subTab === 'roster' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.rosterTab')} ({gradeFilter} · {sectionFilter})
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {rosterStudents.length} {t('uems.learnersCount')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.gender')}</th>
                  <th className="px-4 py-2.5">{t('uems.classCol')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.averageCol')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.gpaCol')}</th>
                  <th className="px-4 py-2.5 text-right">{t('uems.attendanceCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rosterStudents.map(({ student, metrics }, index) => (
                  <tr key={student.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      {student.studentNumber || String(index + 1).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                          {student.photoDataUrl ? (
                            <img src={student.photoDataUrl} alt={student.fullName} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-mono text-xs font-semibold text-slate-500">
                              {student.fullName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                            </div>
                          )}
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => setQuickBehStudent(student)}
                            className="font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            {student.fullName}
                          </button>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {student.studentCode} · {student.studentUuid.slice(0, 12)}...
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">{student.gender}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      {student.gradeLevel}-{student.section}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
                      {metrics.markCount > 0 ? `${metrics.averagePercent}%` : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                      {metrics.markCount > 0 ? metrics.gpa.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                      {metrics.attendancePercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="no-print flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() =>
                void exportRosterPng({
                  schoolName: workspace.schools[0]?.name || workspace.institutionName,
                  gradeLabel: gradeFilter,
                  sectionLabel: sectionFilter,
                  rows: rosterStudents.map(({ student, metrics }, idx) => ({
                    number: student.studentNumber || String(idx + 1).padStart(2, '0'),
                    fullName: student.fullName,
                    studentCode: student.studentCode,
                    gender: student.gender,
                    classLabel: `${student.gradeLevel}-${student.section}`,
                    averageText: metrics.markCount > 0 ? `${metrics.averagePercent}%` : '—',
                    gpaText: metrics.markCount > 0 ? metrics.gpa.toFixed(2) : '—',
                    attendanceText: `${metrics.attendancePercent}%`,
                  })),
                })
              }
              className="inline-flex items-center gap-2 rounded-lg border border-[#d4a62a] bg-[#0b2d82] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900"
            >
              <Download className="h-3.5 w-3.5 text-[#fde68a]" />
              <span>Save Photo</span>
            </button>
          </div>
        </div>
      )}

      {/* SECTION-STRICT MALE/FEMALE SCORE-BAND ANALYSIS (/20, /40, /100) + SEMESTER (S1+S2)/2 */}
      {subTab === 'section-analysis' && (
        <div className="space-y-6">
          <div className="no-print flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.educationLevel')}
                </label>
                <select
                  value={analysisGrade}
                  onChange={(e) => setAnalysisGrade(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {availableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.sectionStrict')}
                </label>
                <select
                  value={analysisSection}
                  onChange={(e) => setAnalysisSection(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.subjectCol')}
                </label>
                <select
                  value={analysisSubjectId}
                  onChange={(e) => setAnalysisSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {workspace.subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.examScale')}
                </label>
                <select
                  value={analysisExamType}
                  onChange={(e) => setAnalysisExamType(e.target.value as 'mid' | 'final' | 'overall')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="mid">Mid Exam (/20)</option>
                  <option value="final">Final Exam (/40)</option>
                  <option value="overall">Overall (/100)</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loadSectionAnalysis()}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                {t('uems.runSectionAnalysis')}
              </button>
              <button
                type="button"
                onClick={handleExportSectionAnalysis}
                disabled={!sectionAnalysis}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('common.exportCsv')}</span>
              </button>
            </div>
          </div>

          {!authToken ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              {t('common.authRequired')}
            </div>
          ) : sectionAnalysis ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {sectionAnalysis.gradeLevel} {sectionAnalysis.section} · {sectionAnalysis.subjectName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Scale: /{sectionAnalysis.maxScale} · Enrolled {sectionAnalysis.enrolledCount} · Missing Marks{' '}
                      {sectionAnalysis.missingMarksCount}
                    </p>
                  </div>
                </div>
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50">
                      <th className="px-4 py-2.5">Score Band</th>
                      <th className="px-4 py-2.5 text-right">{t('uems.male')}</th>
                      <th className="px-4 py-2.5 text-right">{t('uems.female')}</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sectionAnalysis.bands.map((b) => (
                      <tr key={b.label}>
                        <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {b.label}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{b.male}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{b.female}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                          {b.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
                <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.semesterSummaryTitle')} ({analysisGrade} {analysisSection})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Official approved marks only · Subject Average = (S1 + S2) / 2
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50">
                        <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                        <th className="px-3 py-2.5 text-right">S1 Avg</th>
                        <th className="px-3 py-2.5 text-right">S2 Avg</th>
                        <th className="px-3 py-2.5 text-right">Overall</th>
                        <th className="px-4 py-2.5">Level</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {semesterResults.map((row) => (
                        <tr key={row.studentId}>
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {row.studentName}
                            {!row.rankEligible && (
                              <span className="ml-2 text-[11px] text-amber-600">(Incomplete subjects)</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {row.semester1Average !== null ? `${row.semester1Average}%` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {row.semester2Average !== null ? `${row.semester2Average}%` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                            {row.overallAverage !== null ? `${row.overallAverage}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{row.academicLevel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* BEHAVIOR & CHARACTER TAB (A, B, C — COMMITTEE REVIEW + STUDENT FEEDBACK) */}
      {subTab === 'behavior' && selectedStudent && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <StudentUpperLeftHeader
                student={selectedStudent}
                subtitle={t('uems.behaviorSeparateNotice')}
              />
              {currentRole !== 'student' && currentRole !== 'parent' && (
                <button
                  type="button"
                  onClick={() => setQuickBehStudent(selectedStudent)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>{t('uems.logBehaviorBtn')}</span>
                </button>
              )}
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {studentBehaviour.length === 0 ? (
                <p className="py-6 text-sm text-slate-500">{t('common.noData')}</p>
              ) : (
                studentBehaviour.map((note) => (
                  <div key={note.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                          Character: {note.characterGrade || 'B'}
                        </span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {note.subjectOrContext || note.category}
                        </span>
                        <span className="font-mono text-slate-400">{note.createdAt}</span>
                        <span
                          className={`font-semibold uppercase ${
                            note.reviewStatus === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : note.reviewStatus === 'rejected'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {note.reviewStatus || 'approved'}
                        </span>
                        {note.includeInOfficialDocs && (
                          <span className="text-[11px] text-blue-700 dark:text-blue-400">
                            · Official Transcript Enabled
                          </span>
                        )}
                      </div>

                      {canApprove && authToken && note.reviewStatus === 'pending' && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReviewBehavior(note.id, 'approved', true)}
                            className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                          >
                            Approve + Official Docs
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewBehavior(note.id, 'correction_requested', false)}
                            className="rounded border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-700"
                          >
                            Request Correction
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewBehavior(note.id, 'rejected', false)}
                            className="rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-sm text-slate-800 dark:text-slate-200">{note.factualNote}</p>
                    {note.followUp && (
                      <p className="text-xs text-slate-500">Follow-up: {note.followUp}</p>
                    )}
                    {note.studentFeedback && (
                      <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                        Student / Parent Response: {note.studentFeedback}
                      </p>
                    )}

                    {authToken && (
                      <div className="flex items-center gap-2 pt-1">
                        <MessageSquare className="h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={feedbackDrafts[note.id] || ''}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({ ...prev, [note.id]: e.target.value }))
                          }
                          placeholder="Student / Parent feedback or correction request..."
                          className="flex-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSubmitBehaviorFeedback(note.id)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          Submit Feedback
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TRANSCRIPT | TRANSFER SHEET | CERTIFICATE (WITH UPPER-LEFT PHOTO REUSE + OFFICIAL BEHAVIOR ONLY) */}
      {(subTab === 'transcript' || subTab === 'transfer-sheet' || subTab === 'certificate') &&
        selectedStudent &&
        studentMetrics && (
          <div className="space-y-4">
            {isOfficialDoc && !isApproved && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 dark:border-amber-900/50 dark:bg-amber-950/30">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {currentApproval?.status === 'pending' ? (
                      <Clock className="mt-0.5 h-5 w-5 text-amber-700 dark:text-amber-400" />
                    ) : (
                      <ShieldAlert className="mt-0.5 h-5 w-5 text-amber-700 dark:text-amber-400" />
                    )}
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Director / Administrator Approval Required
                      </h3>
                      <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                        Official {subTab === 'certificate' ? 'Certificates' : 'Transfer Sheets'} remain locked until reviewed and approved.
                      </p>
                      <p className="mt-2 font-mono text-xs text-slate-600 dark:text-slate-400">
                        Current Status:{' '}
                        <span className="font-semibold uppercase">
                          {currentApproval?.status || 'not_requested'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {(!currentApproval || currentApproval.status === 'rejected') && (
                      <button
                        type="button"
                        onClick={() =>
                          void onRequestApproval(selectedStudent.id, subTab as 'transfer-sheet' | 'certificate')
                        }
                        className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap"
                      >
                        Request Director Approval
                      </button>
                    )}
                    {currentApproval?.status === 'pending' && canApprove && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void onReviewApproval(currentApproval.id, 'approved', 'Verified academic & conduct standing.')
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve Document</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onReviewApproval(currentApproval.id, 'rejected', 'Returned for verification.')
                          }
                          className="rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {(!isOfficialDoc || isApproved) && (
              <>
              <article className="rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
                <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
                  <div className="flex items-start gap-4">
                    <StudentUpperLeftHeader
                      student={selectedStudent}
                      subtitle={`${workspace.institutionName} · ${
                        subTab === 'transcript'
                          ? t('uems.transcriptTab')
                          : subTab === 'transfer-sheet'
                            ? t('uems.transferSheetTab')
                            : t('uems.certificateTab')
                      }`}
                    />
                  </div>
                  <div className="text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <p>{new Date().toISOString().slice(0, 10)}</p>
                    <p className="mt-1 text-slate-900 dark:text-slate-100">
                      {workspace.academicYear} · {workspace.currentTerm}
                    </p>
                    {isOfficialDoc && currentApproval && (
                      <p className="mt-1 inline-flex items-center gap-1 font-sans font-medium text-emerald-700 dark:text-emerald-400">
                        <FileCheck className="h-3.5 w-3.5" />
                        {currentApproval.reviewedBy || 'Director'}
                      </p>
                    )}
                  </div>
                </header>

                <div className="mt-6 grid grid-cols-2 gap-6 border-b border-slate-100 pb-6 text-sm dark:border-slate-800 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">{t('uems.gpaCol')}</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                      {studentMetrics.markCount > 0 ? `${studentMetrics.gpa.toFixed(2)} / 4.00` : 'Pending'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">{t('uems.overallAvg')}</p>
                    <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {selectedStudentSemester?.overallAverage !== undefined && selectedStudentSemester.overallAverage !== null
                        ? `${selectedStudentSemester.overallAverage}%`
                        : `${studentMetrics.averagePercent}%`}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">{t('uems.approvedCharacter')}</p>
                    <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      {approvedOfficialBehaviour[0]?.characterGrade
                        ? `Grade ${approvedOfficialBehaviour[0].characterGrade}`
                        : 'Grade A (Auto Positive)'}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-600 dark:text-slate-400">
                      {approvedOfficialBehaviour[0]?.autoPositiveStatement ||
                        approvedOfficialBehaviour[0]?.factualNote ||
                        `${selectedStudent.fullName} demonstrates positive conduct and respect in accordance with school standards.`}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Attendance & Clearance</p>
                    <p className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums dark:text-slate-100">
                      {studentMetrics.attendancePercent}% ·{' '}
                      {studentMetrics.outstandingBalance === 0 ? 'Cleared' : `Due ${formatCurrency(studentMetrics.outstandingBalance)}`}
                    </p>
                  </div>
                </div>

                {selectedStudentSemester && selectedStudentSemester.subjectResults.length > 0 && (
                  <div className="mt-6">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {t('uems.semesterSummaryTitle')} (S1 + S2) / 2
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                            <th className="py-2 pr-4">{t('uems.subjectCol')}</th>
                            <th className="px-3 py-2 text-right">Semester 1</th>
                            <th className="px-3 py-2 text-right">Semester 2</th>
                            <th className="px-3 py-2 text-right">Subject Avg</th>
                            <th className="py-2 pl-3">Level</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {selectedStudentSemester.subjectResults.map((sr) => (
                            <tr key={sr.subjectId}>
                              <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">{sr.subjectName}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">{sr.semester1Score ?? '—'}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">{sr.semester2Score ?? '—'}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                                {sr.subjectAverage ?? 'Incomplete'}
                              </td>
                              <td className="py-2 pl-3 text-slate-600 dark:text-slate-300">{sr.levelLabel}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="mt-6 overflow-x-auto">
                  {(() => {
                    const showGradesDoc = isGrade12OrAbove(selectedStudent.gradeLevel, selectedStudent.section);
                    return (
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <th className="py-2.5 pr-4">Subject</th>
                            <th className="px-4 py-2.5">Assessment</th>
                            <th className="px-4 py-2.5 text-right">Score</th>
                            <th className="px-4 py-2.5 text-right">Percentage</th>
                            {showGradesDoc && <th className="px-4 py-2.5 text-right">Grade</th>}
                            {showGradesDoc && <th className="py-2.5 pl-4 text-right">Points</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {studentMarks
                            .filter((m) => !m.submissionStatus || m.submissionStatus === 'approved')
                            .map((m) => {
                              const pct = m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0;
                              const g = computeLetterGrade(pct);
                              return (
                                <tr key={m.id}>
                                  <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{m.subjectName}</td>
                                  <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                                    {m.term} · {m.assessment}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                                    {m.score} / {m.maxScore}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                                    {pct.toFixed(1)}%
                                  </td>
                                  {showGradesDoc && (
                                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">
                                      {formatGradeBySystem(pct, gradingSystem)}
                                    </td>
                                  )}
                                  {showGradesDoc && (
                                    <td className="py-2.5 pl-4 text-right font-mono text-xs tabular-nums">
                                      {g.points.toFixed(1)}
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    );
                  })()}
                </div>
              </article>

              {subTab === 'certificate' && (
                <div className="no-print flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => {
                      const sch =
                        workspace.schools.find((s) => s.id === selectedStudent.schoolId) ||
                        workspace.schools[0];
                      const showGradesDoc = isGrade12OrAbove(selectedStudent.gradeLevel, selectedStudent.section);
                      void exportTwoSidedReportCardPng(
                        {
                          verificationCode: `CERT-${selectedStudent.studentCode}`,
                          generatedAt: new Date().toISOString(),
                          school: {
                            name: sch?.name || workspace.institutionName,
                            region: sch?.region || 'Oromia',
                            schoolCode: sch?.schoolCode || 'UEMS',
                          },
                          student: {
                            studentCode: selectedStudent.studentCode,
                            fullName: selectedStudent.fullName,
                            gradeLevel: selectedStudent.gradeLevel,
                            section: selectedStudent.section,
                            academicYear: selectedStudent.academicYear,
                            photoDataUrl: selectedStudent.photoDataUrl || null,
                          },
                          page1Academic: {
                            subjects: (selectedStudentSemester?.subjectResults || []).map((sr) => ({
                              subjectName: sr.subjectName,
                              semester1Score: sr.semester1Score,
                              semester2Score: sr.semester2Score,
                              subjectAverage: sr.subjectAverage,
                            })),
                            overallAverage:
                              selectedStudentSemester?.overallAverage ??
                              (studentMetrics.markCount > 0 ? studentMetrics.averagePercent : null),
                            finalResult:
                              (selectedStudentSemester?.overallAverage ?? studentMetrics.averagePercent) >= 50
                                ? 'Passed'
                                : 'Pending',
                          },
                          page2ConductAndApproval: {
                            attendance: {
                              totalDays: Math.max(1, workspace.attendance.filter((a) => a.studentId === selectedStudent.id).length),
                              presentDays: workspace.attendance.filter((a) => a.studentId === selectedStudent.id && a.status === 'Present').length,
                              absentDays: workspace.attendance.filter((a) => a.studentId === selectedStudent.id && a.status === 'Absent').length,
                              attendancePercent: studentMetrics.attendancePercent,
                            },
                            conductGrade: approvedOfficialBehaviour[0]?.characterGrade || 'A',
                            teacherComment: `${selectedStudent.fullName} has shown steady effort and good conduct throughout the academic year.`,
                            directorName: currentApproval?.reviewedBy || 'Director',
                            approvedAt: new Date().toISOString().slice(0, 10),
                          },
                        },
                        showGradesDoc,
                        gradingSystem,
                      );
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#d4a62a] bg-[#0b2d82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
                  >
                    <Download className="h-4 w-4 text-[#fde68a]" />
                    <span>Save Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Print / Save PDF</span>
                  </button>
                </div>
              )}
              </>
            )}
          </div>
        )}

      {/* DIGITAL STUDENT ID CARD — CR80 (85.6 x 54 mm) FRONT & BACK + A4 MULTI-CARD SHEET */}
      {subTab === 'id-card' && selectedStudent && (
        <div className="space-y-6">
          <div className="no-print flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('identitySmart.idCardCr80Title')} — {selectedStudent.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  Front & back CR80 standard (85.6 × 54 mm), PNG download, PDF/Print, and A4 8-card printing sheets.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setIdCardLayout('single')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      idCardLayout === 'single'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Single CR80 (Front & Back)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIdCardLayout('a4-sheet')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      idCardLayout === 'a4-sheet'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    A4 Multi-Card Sheet
                  </button>
                </div>

                {authToken && canApprove && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateIdCard()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>{t('uems.issueIdCard')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveIdCardPng(selectedStudent, activeCardForStudent)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#C89B3C] bg-[#0B1F3A] px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Download className="h-3.5 w-3.5 text-[#C89B3C]" />
                  <span>{t('identitySmart.saveCardPng')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t('identitySmart.downloadPdfPrint')}</span>
                </button>
              </div>
            </div>

            {/* Batch A4 Sheet Generator & Connected Modules */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={idBatchGrade}
                  onChange={(e) => setIdBatchGrade(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="ALL">{t('uems.allGrades')}</option>
                  {availableGrades.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <select
                  value={idBatchSection}
                  onChange={(e) => setIdBatchSection(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="ALL">{t('uems.allSections')}</option>
                  {availableSections.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {authToken && canApprove && (
                  <button
                    type="button"
                    onClick={() => void handleBatchGenerateIdCards()}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {t('identitySmart.idCardBatchA4')}
                  </button>
                )}
              </div>

              {onNavigate && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">{t('identitySmart.connectedModules')}:</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('students')}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    {t('identitySmart.navStudents')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('certificates')}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    {t('identitySmart.navCertificates')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('biometric')}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    {t('identitySmart.navSmartBle')}
                  </button>
                </div>
              )}
            </div>

            {activeCardForStudent && authToken && canApprove && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('identitySmart.multiTierApproval')}:
                </span>
                {(
                  [
                    { key: 'school_approved', label: t('identitySmart.schoolApproved') },
                    { key: 'district_verified', label: t('identitySmart.districtVerified') },
                    { key: 'regional_verified', label: t('identitySmart.regionalVerified') },
                    { key: 'central_verified', label: t('identitySmart.centralVerified') },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => void handleVerifyIdCardStage(activeCardForStudent.id, st.key)}
                    className={`rounded border px-2.5 py-1 text-xs font-medium ${
                      activeCardForStudent.approvalStage === st.key
                        ? 'border-[#C89B3C] bg-[#0B1F3A] text-white'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {idCardLayout === 'single' ? (
            <div className="flex flex-wrap items-center justify-center gap-6">
              {/* CR80 FRONT (85.6mm x 54mm) */}
              <div className="w-[85.6mm] h-[54mm] overflow-hidden rounded-xl border border-[#C89B3C] bg-white text-[#0B1F3A] shadow-sm flex flex-col justify-between">
                <div className="bg-[#0B1F3A] px-3 py-2 text-white border-b-2 border-[#C89B3C] flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-[9px] font-bold uppercase tracking-wider text-[#C89B3C]">
                      {activeCardForStudent?.schoolName || workspace.institutionName}
                    </p>
                    <p className="text-[10px] font-semibold">Student Identity Card · Front</p>
                  </div>
                  <span className="font-mono text-[8px] text-slate-300 shrink-0">
                    {activeCardForStudent?.cardNumber || selectedStudent.studentCode}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2.5 px-3 py-2 flex-1">
                  <div className="h-[22mm] w-[18mm] shrink-0 overflow-hidden rounded border border-[#C89B3C] bg-slate-100">
                    {selectedStudent.photoDataUrl ? (
                      <img src={selectedStudent.photoDataUrl} alt={selectedStudent.fullName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-mono text-xs font-bold text-[#0B1F3A]">
                        {selectedStudent.fullName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5 text-[9px] leading-tight">
                    <p className="truncate text-[11px] font-bold text-[#0B1F3A]">{selectedStudent.fullName}</p>
                    <p className="font-mono text-[8.5px] text-slate-700">ID: {selectedStudent.studentCode}</p>
                    <p className="text-slate-700">
                      {selectedStudent.gradeLevel} · Sec {selectedStudent.section}
                    </p>
                    <p className="text-slate-600">Year: {selectedStudent.academicYear}</p>
                    <p className="font-mono text-[8px] text-emerald-700">
                      Valid: {activeCardForStudent?.expiresAt || '2027-08-31'}
                    </p>
                  </div>
                  <div className="shrink-0 flex flex-col items-center">
                    <div className="scale-75 origin-center -m-2">
                      <MiniQrBadge code={activeCardForStudent?.verificationCode || selectedStudent.studentUuid} />
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 px-3 py-1 border-t border-slate-200 flex items-center justify-between text-[7.5px] font-mono text-slate-600">
                  <span>QR: {activeCardForStudent?.verificationCode || selectedStudent.studentCode}</span>
                  <span>85.6 × 54 mm CR80</span>
                </div>
              </div>

              {/* CR80 BACK (85.6mm x 54mm) */}
              <div className="w-[85.6mm] h-[54mm] overflow-hidden rounded-xl border border-[#C89B3C] bg-[#0B1F3A] text-white shadow-sm flex flex-col justify-between p-3">
                <div className="flex items-center justify-between border-b border-[#C89B3C]/50 pb-1.5">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#C89B3C]">
                    UEMS Official Verification · Back
                  </span>
                  <span className="font-mono text-[8px] text-slate-300">
                    Stage: {activeCardForStudent?.approvalStage || 'school_approved'}
                  </span>
                </div>
                <div className="space-y-1 text-[8.5px] text-slate-200">
                  <p>
                    <strong className="text-[#C89B3C]">UUID:</strong>{' '}
                    <span className="font-mono">{selectedStudent.studentUuid}</span>
                  </p>
                  <p>
                    <strong className="text-[#C89B3C]">Guardian:</strong> {selectedStudent.guardianName} (
                    {selectedStudent.guardianPhone})
                  </p>
                  <p>
                    <strong className="text-[#C89B3C]">Issued By:</strong>{' '}
                    {activeCardForStudent?.issuedBy || 'Registrar'} on{' '}
                    {activeCardForStudent?.issuedAt || selectedStudent.enrollmentDate}
                  </p>
                  <p className="text-[8px] text-slate-300">
                    Property of {workspace.institutionName}. Scan front QR or verify at /api/id-cards/verify/
                    {activeCardForStudent?.verificationCode || selectedStudent.studentCode}.
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-white/15 pt-1.5 text-[8px]">
                  <span className="font-mono text-[#C89B3C]">ETHIOPIA SMART NATION X</span>
                  <span className="font-mono text-slate-300">
                    Status: {(activeCardForStudent?.status || selectedStudent.status).toUpperCase()}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            /* A4 Multi-Card Sheet (up to 8 CR80 cards per sheet) */
            <div className="mx-auto max-w-[210mm] rounded-xl border border-slate-300 bg-white p-5 print:border-0 print:p-0">
              <div className="no-print mb-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  A4 Multi-Card Print Sheet ({(idCardBatch.length > 0 ? idCardBatch : workspace.idCards || []).length}{' '}
                  cards)
                </span>
                <span className="font-mono">210 × 297 mm · 2 Columns × 85.6 × 54 mm</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
                {(idCardBatch.length > 0
                  ? idCardBatch
                  : (workspace.idCards && workspace.idCards.length > 0
                      ? workspace.idCards
                      : workspace.students.slice(0, 8).map((s) => ({
                          id: s.id,
                          cardNumber: s.studentCode,
                          verificationCode: s.studentCode,
                          studentId: s.id,
                          studentUuid: s.studentUuid,
                          studentName: s.fullName,
                          photoDataUrl: s.photoDataUrl,
                          schoolId: s.schoolId,
                          schoolName: workspace.institutionName,
                          gradeLevel: s.gradeLevel,
                          section: s.section,
                          academicYear: s.academicYear,
                          issuedBy: 'Registrar',
                          issuedAt: s.enrollmentDate,
                          expiresAt: '2027-08-31',
                          status: 'valid' as const,
                        }))
                    )
                ).map((card) => (
                  <div
                    key={card.id}
                    className="mx-auto w-[85.6mm] h-[54mm] overflow-hidden rounded-lg border border-dashed border-[#0B1F3A] bg-white text-[#0B1F3A] flex flex-col justify-between"
                  >
                    <div className="bg-[#0B1F3A] px-2.5 py-1.5 text-white border-b border-[#C89B3C] flex justify-between items-center">
                      <span className="truncate text-[8.5px] font-bold uppercase text-[#C89B3C]">
                        {card.schoolName}
                      </span>
                      <span className="font-mono text-[7.5px]">{card.cardNumber}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 flex-1">
                      <div className="h-[19mm] w-[15mm] shrink-0 overflow-hidden rounded border border-[#C89B3C] bg-slate-100">
                        {card.photoDataUrl ? (
                          <img src={card.photoDataUrl} alt={card.studentName} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center font-mono text-[10px] font-bold">
                            {card.studentName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 text-[8.5px] leading-tight">
                        <p className="truncate font-bold text-[10px]">{card.studentName}</p>
                        <p className="font-mono text-[8px]">{card.gradeLevel} · {card.section}</p>
                        <p className="text-[8px]">Year: {card.academicYear}</p>
                        <p className="font-mono text-[7.5px] text-emerald-700">Exp: {card.expiresAt}</p>
                      </div>
                      <div className="scale-[0.65] origin-center -m-3">
                        <MiniQrBadge code={card.verificationCode} />
                      </div>
                    </div>
                    <div className="bg-slate-50 px-2.5 py-0.5 border-t border-slate-200 flex justify-between font-mono text-[7px] text-slate-600">
                      <span>QR: {card.verificationCode}</span>
                      <span>85.6 × 54 mm</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STUDENT BEHAVIOUR & SUPPORT REPORT */}
      {subTab === 'student-report' && selectedStudent && studentMetrics && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <StudentUpperLeftHeader
                student={selectedStudent}
                subtitle={`${t('uems.averageCol')} ${studentMetrics.averagePercent}% · ${t('uems.gpaCol')} ${studentMetrics.gpa.toFixed(2)} · ${t('uems.attendanceCol')} ${studentMetrics.attendancePercent}%`}
              />
              {currentRole !== 'parent' && currentRole !== 'finance' && currentRole !== 'student' && (
                <button
                  type="button"
                  onClick={() => setQuickBehStudent(selectedStudent)}
                  className="no-print inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('common.add')}</span>
                </button>
              )}
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {studentBehaviour.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-slate-400">{t('common.noData')}</p>
              ) : (
                studentBehaviour.map((note) => (
                  <div key={note.id} className="py-4 first:pt-2 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Award className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {note.characterGrade ? `Character ${note.characterGrade}` : note.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{note.createdAt}</span>
                      <span aria-hidden="true">·</span>
                      <span>By {note.enteredBy}</span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{note.reviewStatus || 'approved'}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-200">{note.factualNote}</p>
                    {note.followUp && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Follow-up: {note.followUp}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
