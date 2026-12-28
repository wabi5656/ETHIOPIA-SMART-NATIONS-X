import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_ASSESSMENT_WEIGHTS,
  type AssessmentWeights,
  type SmartMarkBulkSaveResponse,
  type SmartMarkRosterRow,
} from '../../types/smartMarks.ts';
import type { UserRole } from '../../types/uems.ts';
import { PrintableReportCardModal } from './PrintableReportCardModal.tsx';

interface Props {
  authToken: string | null;
  userRole: UserRole;
  userName?: string;
  onRequireAuth: () => void;
}

type ScoreField = 'assignment' | 'classwork' | 'quiz' | 'midExam' | 'finalExam';

const SCORE_FIELDS: Array<{ key: ScoreField; label: string; maxKey: keyof AssessmentWeights }> = [
  { key: 'assignment', label: 'Assignment', maxKey: 'assignmentMax' },
  { key: 'classwork', label: 'Classwork', maxKey: 'classworkMax' },
  { key: 'quiz', label: 'Quiz', maxKey: 'quizMax' },
  { key: 'midExam', label: 'Mid Exam', maxKey: 'midExamMax' },
  { key: 'finalExam', label: 'Final Exam', maxKey: 'finalExamMax' },
];

const GRADE_OPTIONS = [
  'all',
  'Kindergarten',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  'Level IV TVET',
  'M.Sc. Computer Science',
];

const SECTION_OPTIONS = ['all', 'A', 'B', 'C', 'D', 'Year 1'];

const BUILTIN_SUBJECTS = [
  'Mathematics',
  'Economics',
  'Physics',
  'Chemistry',
  'Biology',
  'Afaan Oromo',
  'English',
  'Amharic',
  'History',
  'Geography',
  'Civics',
  'Computer Science',
];

function computeLetterGradeClient(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 85) return 'A';
  if (pct >= 80) return 'A-';
  if (pct >= 75) return 'B+';
  if (pct >= 70) return 'B';
  if (pct >= 65) return 'C+';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

interface SearchSuggestion {
  id: string;
  studentUuid: string;
  studentCode: string;
  fullName: string;
  schoolId: string;
  schoolName: string;
  gradeLevel: string;
  section: string;
}

interface MarksApiResponse {
  ok: boolean;
  weights: AssessmentWeights;
  total: number;
  page: number;
  totalPages: number;
  rows: SmartMarkRosterRow[];
  savedRecordsCount: number;
  availableSchools: Array<{ id: string; name: string }>;
  availableSubjects: Array<{ id: string; code: string; name: string }>;
  availableTeachers: Array<{ id: string; fullName: string; schoolId: string }>;
  availableAcademicYears: string[];
}

export const SmartMarkListView: React.FC<Props> = ({
  authToken,
  userRole,
  userName,
  onRequireAuth,
}) => {
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [schoolId, setSchoolId] = useState('all');
  const [gradeLevel, setGradeLevel] = useState('Grade 11');
  const [section, setSection] = useState('all');
  const [semester, setSemester] = useState('Semester 1');
  const [subjectName, setSubjectName] = useState('Economics');
  const [examType, setExamType] = useState('Regular Semester');
  const [teacherId, setTeacherId] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [schools, setSchools] = useState<Array<{ id: string; name: string }>>([]);
  const [dbSubjects, setDbSubjects] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [teachers, setTeachers] = useState<Array<{ id: string; fullName: string; schoolId: string }>>([]);
  const [yearOptions, setYearOptions] = useState<string[]>(['2025/2026', '2026/2027', '2027/2028']);

  const [weights, setWeights] = useState<AssessmentWeights>({ ...DEFAULT_ASSESSMENT_WEIGHTS });
  const [showWeights, setShowWeights] = useState(false);

  const [rows, setRows] = useState<SmartMarkRosterRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveBanner, setSaveBanner] = useState<SmartMarkBulkSaveResponse | null>(null);
  const [saveError, setSaveError] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [draftRestoredNotice, setDraftRestoredNotice] = useState(false);

  // Instant student search autocomplete
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedStudentId, setHighlightedStudentId] = useState<string | null>(null);

  // Report Card modal
  const [reportCardRow, setReportCardRow] = useState<SmartMarkRosterRow | null>(null);

  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const canWrite = [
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
  ].includes(userRole);

  const draftStorageKey = useMemo(
    () =>
      `esnx_smart_mark_draft_v1:${schoolId}:${academicYear}:${gradeLevel}:${section}:${semester}:${subjectName.toLowerCase()}:${examType.toLowerCase()}`,
    [schoolId, academicYear, gradeLevel, section, semester, subjectName, examType],
  );

  const allSubjectOptions = useMemo(() => {
    const names = new Set<string>(BUILTIN_SUBJECTS);
    for (const s of dbSubjects) names.add(s.name);
    if (subjectName) names.add(subjectName);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [dbSubjects, subjectName]);

  const maxTotal =
    weights.assignmentMax +
    weights.classworkMax +
    weights.quizMax +
    weights.midExamMax +
    weights.finalExamMax;

  // Warn before accidental browser refresh/close if there are unsaved changes
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Persist local draft automatically when teacher edits cells
  useEffect(() => {
    if (!dirty || rows.length === 0) return;
    try {
      const payload = {
        savedAt: new Date().toISOString(),
        weights,
        entries: rows.map((r) => ({
          studentId: r.studentId,
          assignment: r.assignment,
          classwork: r.classwork,
          quiz: r.quiz,
          midExam: r.midExam,
          finalExam: r.finalExam,
        })),
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [dirty, rows, weights, draftStorageKey]);

  const loadRoster = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setLoadError('');
    setDraftRestoredNotice(false);
    try {
      const params = new URLSearchParams({
        academicYear,
        schoolId,
        gradeLevel,
        section,
        semester,
        subjectName,
        examType,
        page: String(page),
        limit: '100',
      });
      if (searchText.trim()) params.set('q', searchText.trim());
      const res = await fetch(`/api/marks?${params.toString()}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as MarksApiResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load class mark list.');

      let mergedRows = data.rows || [];
      setWeights(data.weights || DEFAULT_ASSESSMENT_WEIGHTS);
      setTotalPages(data.totalPages || 1);
      setSchools(data.availableSchools || []);
      setDbSubjects(data.availableSubjects || []);
      setTeachers(data.availableTeachers || []);
      if (Array.isArray(data.availableAcademicYears) && data.availableAcademicYears.length > 0) {
        setYearOptions(data.availableAcademicYears);
      }

      // Check for recoverable local draft after accidental refresh or offline disconnect
      try {
        const draftRaw = localStorage.getItem(draftStorageKey);
        if (draftRaw) {
          const parsed = JSON.parse(draftRaw) as {
            entries?: Array<{
              studentId: string;
              assignment: number | null;
              classwork: number | null;
              quiz: number | null;
              midExam: number | null;
              finalExam: number | null;
            }>;
          };
          if (Array.isArray(parsed.entries) && parsed.entries.length > 0) {
            const byId = new Map(parsed.entries.map((e) => [e.studentId, e]));
            mergedRows = mergedRows.map((row) => {
              const d = byId.get(row.studentId);
              if (!d) return row;
              return {
                ...row,
                assignment: d.assignment,
                classwork: d.classwork,
                quiz: d.quiz,
                midExam: d.midExam,
                finalExam: d.finalExam,
              };
            });
            setDraftRestoredNotice(true);
            setDirty(true);
          }
        } else {
          setDirty(false);
        }
      } catch {
        setDirty(false);
      }

      setRows(mergedRows);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to fetch class roster.');
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    academicYear,
    schoolId,
    gradeLevel,
    section,
    semester,
    subjectName,
    examType,
    page,
    searchText,
    draftStorageKey,
  ]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  // Debounced instant student search dropdown
  useEffect(() => {
    if (!authToken || searchText.trim().length < 2) {
      setSuggestions([]);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: searchText.trim(), limit: '8' });
        const res = await fetch(`/api/students/search?${params.toString()}`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as { students?: SearchSuggestion[] };
        setSuggestions(json.students || []);
      } catch {
        setSuggestions([]);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [authToken, searchText]);

  const computeRowStats = (row: SmartMarkRosterRow) => {
    const invalidFields: Record<string, string> = {};
    let hasAny = false;
    let sum = 0;

    for (const f of SCORE_FIELDS) {
      const val = row[f.key];
      const maxVal = weights[f.maxKey];
      if (val === null || val === undefined || Number.isNaN(val)) continue;
      hasAny = true;
      if (val < 0) {
        invalidFields[f.key] = 'Must be ≥ 0';
      } else if (val > maxVal) {
        invalidFields[f.key] = `Max ${maxVal}`;
      }
      sum += val;
    }

    const total = hasAny ? Math.round(sum * 100) / 100 : null;
    const avg = hasAny && maxTotal > 0 ? Math.round(((sum / maxTotal) * 100) * 10) / 10 : null;
    const grade = avg !== null ? computeLetterGradeClient(avg) : '—';
    const hasInvalid = Object.keys(invalidFields).length > 0;
    const status: 'Pass' | 'Fail' | 'Incomplete' | 'Invalid' = hasInvalid
      ? 'Invalid'
      : !hasAny
        ? 'Incomplete'
        : (avg ?? 0) >= 50
          ? 'Pass'
          : 'Fail';

    return { total, avg, grade, status, invalidFields, hasInvalid, hasAny };
  };

  const invalidCount = useMemo(
    () => rows.filter((r) => computeRowStats(r).hasInvalid).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, weights],
  );

  const filledCount = useMemo(
    () => rows.filter((r) => computeRowStats(r).hasAny).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, weights],
  );

  const classAverage = useMemo(() => {
    const avgs = rows
      .map((r) => computeRowStats(r).avg)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (avgs.length === 0) return null;
    return Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, weights]);

  const handleCellChange = (studentId: string, field: ScoreField, raw: string) => {
    const parsed = raw.trim() === '' ? null : Number(raw);
    setRows((prev) =>
      prev.map((row) =>
        row.studentId === studentId
          ? {
              ...row,
              [field]: parsed === null ? null : Number.isFinite(parsed) ? parsed : NaN,
            }
          : row,
      ),
    );
    setDirty(true);
    setSaveBanner(null);
    setSaveError('');
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = cellRefs.current[`${rowIdx + 1}:${colIdx}`];
      if (next) {
        next.focus();
        next.select();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = cellRefs.current[`${rowIdx - 1}:${colIdx}`];
      if (prev) {
        prev.focus();
        prev.select();
      }
    }
  };

  const handleResetRow = (studentId: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.studentId === studentId
          ? {
              ...row,
              assignment: null,
              classwork: null,
              quiz: null,
              midExam: null,
              finalExam: null,
            }
          : row,
      ),
    );
    setDirty(true);
  };

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setDraftRestoredNotice(false);
    setDirty(false);
    void loadRoster();
  };

  const handleBulkSave = async () => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    if (!canWrite) {
      setSaveError('Only authorized teachers and administrators can save student marks.');
      return;
    }
    if (invalidCount > 0) {
      setSaveError(`Please fix ${invalidCount} row(s) with scores exceeding the maximum weight before saving.`);
      return;
    }

    const entries = rows
      .filter((r) => computeRowStats(r).hasAny)
      .map((r) => ({
        studentId: r.studentId,
        assignment: r.assignment,
        classwork: r.classwork,
        quiz: r.quiz,
        midExam: r.midExam,
        finalExam: r.finalExam,
      }));

    if (entries.length === 0) {
      setSaveError('Enter marks for at least one student before clicking SAVE.');
      return;
    }

    setSaving(true);
    setSaveError('');
    setSaveBanner(null);
    try {
      const selectedTeacher = teachers.find((tc) => tc.id === teacherId);
      const res = await fetch('/api/marks/bulk-save', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          academicYear,
          schoolId,
          gradeLevel,
          section,
          semester,
          subjectName,
          examType,
          teacherId: teacherId || undefined,
          teacherName: selectedTeacher?.fullName || userName || undefined,
          weights,
          entries,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as SmartMarkBulkSaveResponse & {
        error?: string;
      };
      if (!res.ok || !data.confirmed) {
        throw new Error(data.error || data.message || 'Server did not confirm save.');
      }

      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }
      setDirty(false);
      setDraftRestoredNotice(false);
      setLastSavedAt(data.savedAt);
      setSaveBanner(data);
      // Re-fetch authoritative records so table displays confirmed database state
      await loadRoster();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? `${err.message} (Your draft is safely preserved on this device.)`
          : 'Network error — your draft is safely preserved on this device.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSelectSuggestion = (item: SearchSuggestion) => {
    setSchoolId(item.schoolId);
    setGradeLevel(item.gradeLevel);
    setSection(item.section);
    setSearchText('');
    setShowSuggestions(false);
    setHighlightedStudentId(item.id);
    setPage(1);
    window.setTimeout(() => setHighlightedStudentId(null), 5000);
  };

  const handleExportCsv = () => {
    const header = [
      'No',
      'Student ID',
      'Student Full Name',
      'Sex',
      `Assignment (/${weights.assignmentMax})`,
      `Classwork (/${weights.classworkMax})`,
      `Quiz (/${weights.quizMax})`,
      `Mid Exam (/${weights.midExamMax})`,
      `Final Exam (/${weights.finalExamMax})`,
      `Total (/${maxTotal})`,
      'Average (%)',
      'Grade',
      'Status',
    ];
    const lines = [
      header.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
      ...rows.map((r, idx) => {
        const st = computeRowStats(r);
        return [
          idx + 1,
          r.studentCode,
          r.fullName,
          r.gender,
          r.assignment ?? '',
          r.classwork ?? '',
          r.quiz ?? '',
          r.midExam ?? '',
          r.finalExam ?? '',
          st.total ?? '',
          st.avg ?? '',
          st.grade,
          st.status,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',');
      }),
    ];
    // UTF-8 BOM ensures Excel opens Ethiopian names cleanly
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ESNX-MarkList-${gradeLevel.replace(/\s+/g, '')}-${section}-${subjectName.replace(/\s+/g, '')}-${semester.replace(/\s+/g, '')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!authToken) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Miracle X Smart Mark List 3.0
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Sign in with your Teacher or Administrator account to search students, enter an entire class mark list in one table, and print official report cards.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
        >
          <Lock className="h-4 w-4" />
          Sign In to Open Mark List
        </button>
      </div>
    );
  }

  const activeSchoolName =
    schools.find((s) => s.id === schoolId)?.name || schools[0]?.name || 'ESN-X Registered School';

  return (
    <div className="space-y-5">
      {/* Header & Top KPI Strip */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <FileSpreadsheet className="h-4 w-4" />
            <span>Miracle X Smart Academic Management 3.0</span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            Smart Class Mark List
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter, auto-calculate, validate, and bulk-save marks for an entire class on one screen. Use Tab or Enter to move smoothly between students.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:shrink-0">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Students</p>
            <p className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
              {rows.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Filled</p>
            <p className="font-mono text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
              {filledCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Class Avg</p>
            <p className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
              {classAverage !== null ? `${classAverage}%` : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Prominent Instant Student Search */}
      <div className="relative rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700 dark:text-emerald-400" />
          <input
            type="text"
            value={searchText}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => window.setTimeout(() => setShowSuggestions(false), 180)}
            onChange={(e) => {
              setSearchText(e.target.value);
              setShowSuggestions(true);
              setPage(1);
            }}
            placeholder="Search Student by Name, Student ID, or Class..."
            className="w-full rounded-xl border border-emerald-200 bg-white py-3 pl-11 pr-4 text-sm text-slate-900 shadow-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute left-4 right-4 top-[calc(100%-6px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={() => handleSelectSuggestion(item)}
                className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-left text-xs hover:bg-emerald-50 last:border-b-0 dark:border-slate-800 dark:hover:bg-emerald-950/40"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{item.fullName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.schoolName} · {item.gradeLevel} Sec {item.section}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  {item.studentCode}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Academic Filters Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Academic Year</span>
            <select
              value={academicYear}
              onChange={(e) => { setAcademicYear(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[11px] sm:col-span-2 lg:col-span-1">
            <span className="font-semibold text-slate-600 dark:text-slate-400">School</span>
            <select
              value={schoolId}
              onChange={(e) => { setSchoolId(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="all">All Schools</option>
              {schools.map((sc) => (
                <option key={sc.id} value={sc.id}>{sc.name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Grade</span>
            <select
              value={gradeLevel}
              onChange={(e) => { setGradeLevel(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {GRADE_OPTIONS.map((g) => (
                <option key={g} value={g}>{g === 'all' ? 'All Grades' : g}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Section</span>
            <select
              value={section}
              onChange={(e) => { setSection(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {SECTION_OPTIONS.map((s) => (
                <option key={s} value={s}>{s === 'all' ? 'All Sections' : s}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Semester</span>
            <select
              value={semester}
              onChange={(e) => { setSemester(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="Semester 1">Semester 1</option>
              <option value="Semester 2">Semester 2</option>
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Subject</span>
            <select
              value={subjectName}
              onChange={(e) => { setSubjectName(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {allSubjectOptions.map((sub) => (
                <option key={sub} value={sub}>{sub}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Exam Type</span>
            <select
              value={examType}
              onChange={(e) => { setExamType(e.target.value); setPage(1); }}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="Regular Semester">Regular Semester</option>
              <option value="Mid Assessment">Mid Assessment</option>
              <option value="Make-Up Exam">Make-Up Exam</option>
              <option value="Model Exam">Model Exam</option>
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-400">Teacher</span>
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Current User</option>
              {teachers.map((tc) => (
                <option key={tc.id} value={tc.id}>{tc.fullName}</option>
              ))}
            </select>
          </label>
        </div>

        {/* Action Toolbar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWeights((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Weights (/{maxTotal})
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Sheet
            </button>
            <button
              type="button"
              onClick={() => void loadRoster()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {dirty && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Unsaved changes (auto-draft protected)
              </span>
            )}
            {lastSavedAt && !dirty && (
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Last saved {new Date(lastSavedAt).toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleBulkSave()}
              disabled={saving || !canWrite || invalidCount > 0}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'SAVING TO DB…' : 'SAVE'}
            </button>
          </div>
        </div>

        {/* Configurable Assessment Weights Drawer */}
        {showWeights && (
          <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6 dark:border-slate-700 dark:bg-slate-950">
            {SCORE_FIELDS.map((f) => (
              <label key={f.key} className="space-y-1 text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-400">
                  {f.label} Max
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[f.maxKey]}
                  onChange={(e) => {
                    const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                    setWeights((prev) => ({ ...prev, [f.maxKey]: v }));
                    setDirty(true);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            ))}
            <div className="flex flex-col justify-end text-xs">
              <span className="text-[11px] text-slate-500">Total Max</span>
              <span className="font-mono text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                /{maxTotal}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Draft Recovery Notice */}
      {draftRestoredNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            Recovered unsaved marks draft from this device after refresh or disconnect. Click <strong>SAVE</strong> to store permanently in the database.
          </span>
          <button
            type="button"
            onClick={handleDiscardDraft}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-200"
          >
            <RotateCcw className="h-3 w-3" /> Discard Draft
          </button>
        </div>
      )}

      {/* Green Database-Confirmed Success Notification */}
      {saveBanner && saveBanner.confirmed && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="text-base font-extrabold tracking-tight text-emerald-800 dark:text-emerald-300">
                ✓ {saveBanner.message}
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-1 font-medium">
                <span>Class: <strong>{saveBanner.classLabel}</strong></span>
                <span>Subject: <strong>{saveBanner.subjectName}</strong></span>
                <span>Semester: <strong>{saveBanner.semester}</strong></span>
                <span>Students Saved: <strong className="font-mono tabular-nums">{saveBanner.savedCount}</strong></span>
                <span>Updated: <strong className="font-mono tabular-nums">{saveBanner.updatedCount}</strong></span>
                <span>Rejected: <strong className="font-mono tabular-nums">{saveBanner.rejectedCount}</strong></span>
              </div>
              <p className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80">
                Status: <strong>{saveBanner.statusLabel}</strong> · Saved by {saveBanner.savedBy} · {new Date(saveBanner.savedAt).toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {(loadError || saveError) && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{saveError || loadError}</span>
        </div>
      )}

      {/* 14-Column Comfortable Editable Mark Entry Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading class roster & saved marks…
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No students match the selected class filter ({gradeLevel}, Section {section}). Try switching Grade to <strong>All Grades</strong> or Section to <strong>All Sections</strong>.
          </div>
        ) : (
          <table className="w-full min-w-[1140px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                <th className="px-3 py-3 text-center">No.</th>
                <th className="px-3 py-3">Student ID</th>
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-3 dark:bg-slate-950">Student Full Name</th>
                <th className="px-2 py-3 text-center">Sex</th>
                {SCORE_FIELDS.map((f) => (
                  <th key={f.key} className="px-2 py-3 text-center">
                    {f.label}
                    <span className="ml-1 font-mono text-[10px] font-normal text-slate-400">
                      /{weights[f.maxKey]}
                    </span>
                  </th>
                ))}
                <th className="px-2.5 py-3 text-right">Total</th>
                <th className="px-2.5 py-3 text-right">Average</th>
                <th className="px-2 py-3 text-center">Grade</th>
                <th className="px-2.5 py-3 text-center">Status</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row, rowIdx) => {
                const stats = computeRowStats(row);
                const isHighlighted = highlightedStudentId === row.studentId;
                return (
                  <tr
                    key={row.studentId}
                    className={`transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50 dark:bg-emerald-950/40'
                        : stats.hasInvalid
                          ? 'bg-rose-50/60 dark:bg-rose-950/20'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-3 py-2 text-center font-mono tabular-nums text-slate-500">
                      {row.no}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.studentCode}
                    </td>
                    <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-2 font-semibold text-slate-900 dark:bg-slate-900 dark:text-white">
                      <div>{row.fullName}</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        {row.gradeLevel} · {row.section}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-center text-slate-600 dark:text-slate-400">
                      {row.gender === 'Female' ? 'F' : 'M'}
                    </td>

                    {SCORE_FIELDS.map((f, colIdx) => {
                      const err = stats.invalidFields[f.key];
                      const val = row[f.key];
                      return (
                        <td key={f.key} className="px-1.5 py-2 text-center">
                          <input
                            ref={(el) => {
                              cellRefs.current[`${rowIdx}:${colIdx}`] = el;
                            }}
                            type="number"
                            inputMode="decimal"
                            step="0.5"
                            min={0}
                            max={weights[f.maxKey]}
                            disabled={!canWrite}
                            value={val === null || val === undefined || Number.isNaN(val) ? '' : val}
                            onChange={(e) => handleCellChange(row.studentId, f.key, e.target.value)}
                            onKeyDown={(e) => handleKeyDown(e, rowIdx, colIdx)}
                            title={err || `${f.label} (0–${weights[f.maxKey]})`}
                            className={`w-16 rounded-lg border px-2 py-1.5 text-center font-mono text-xs tabular-nums focus:outline-none focus:ring-2 ${
                              err
                                ? 'border-rose-500 bg-rose-50 text-rose-900 focus:ring-rose-300 dark:bg-rose-950/50 dark:text-rose-200'
                                : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-emerald-500 focus:bg-white focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                            }`}
                          />
                          {err && (
                            <p className="mt-0.5 text-[10px] font-semibold text-rose-600">{err}</p>
                          )}
                        </td>
                      );
                    })}

                    <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {stats.total !== null ? stats.total : '—'}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {stats.avg !== null ? `${stats.avg.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-2 py-2 text-center font-bold text-slate-900 dark:text-white">
                      {stats.grade}
                    </td>
                    <td className="px-2.5 py-2 text-center">
                      <span
                        className={`text-[11px] font-bold ${
                          stats.status === 'Pass'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : stats.status === 'Fail'
                              ? 'text-rose-600 dark:text-rose-400'
                              : stats.status === 'Invalid'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-slate-400'
                        }`}
                      >
                        {stats.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReportCardRow({ ...row, total: stats.total, average: stats.avg, letterGrade: stats.grade })}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Report Card
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => handleResetRow(row.studentId)}
                            className="rounded-lg border border-slate-200 px-1.5 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:hover:bg-slate-800"
                            title="Clear row marks"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
          <span>Page {page} of {totalPages}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Official Printable Student Report Card Modal */}
      <PrintableReportCardModal
        open={Boolean(reportCardRow)}
        student={reportCardRow}
        schoolName={activeSchoolName}
        academicYear={academicYear}
        semester={semester}
        authToken={authToken}
        onClose={() => setReportCardRow(null)}
      />
    </div>
  );
};
