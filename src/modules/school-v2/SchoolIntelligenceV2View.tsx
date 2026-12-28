import React, { useCallback, useEffect, useState } from 'react';
import {
  Bluetooth,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Eye,
  RefreshCw,
  Scale,
  School,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  AcademicCalendarRecord,
  AcademicCalendarType,
  AnnualAcademicPlan,
  ClassroomBeaconRecord,
  EvaluationDimension,
  ImprovementActionItem,
  MonthlyAcademicPlan,
  SchoolIntelligenceAuditEntry,
  SupervisorHierarchyEntry,
  SupervisionHierarchyRole,
  SupervisorObservation,
  TeacherEvaluationRecord,
  WeeklyLessonPlan,
} from '../../types/schoolIntelligenceV2.ts';

interface Props {
  authToken: string | null;
  userRole: string;
  onRequireAuth: () => void;
}

interface OverviewPayload {
  privacyPolicy: string[];
  aggregates: Record<string, number>;
  integrationStatus: Record<string, string>;
}

const EDUCATOR_ROLES = new Set([
  'teacher', 'director', 'school_admin', 'registrar', 'exam_officer',
  'university_admin', 'city_admin', 'zonal_admin', 'regional_admin', 'national_admin',
]);

const SUPERVISOR_ROLES = new Set([
  'director', 'school_admin', 'registrar', 'city_admin',
  'zonal_admin', 'regional_admin', 'national_admin', 'university_admin',
]);

const EVAL_DIMENSIONS: Array<{ key: EvaluationDimension; label: string }> = [
  { key: 'lesson_planning', label: 'Lesson Planning' },
  { key: 'curriculum_coverage', label: 'Curriculum Coverage' },
  { key: 'lesson_implementation', label: 'Lesson Implementation' },
  { key: 'student_engagement', label: 'Student Engagement' },
  { key: 'assessment_quality', label: 'Assessment Quality' },
  { key: 'feedback_quality', label: 'Feedback Quality' },
  { key: 'student_progress', label: 'Student Learning Progress' },
  { key: 'classroom_management', label: 'Classroom Management' },
  { key: 'professional_development', label: 'Professional Development' },
  { key: 'supervisor_observations', label: 'Supervisor Observations' },
  { key: 'timely_reporting', label: 'Timely Reporting' },
];

const HIERARCHY_ROLES: Array<{ key: SupervisionHierarchyRole; label: string }> = [
  { key: 'teacher', label: 'Teacher' },
  { key: 'department_head', label: 'Department Head' },
  { key: 'school_supervisor', label: 'School Supervisor' },
  { key: 'senior_supervisor', label: 'Senior Supervisor' },
  { key: 'school_director', label: 'School Director' },
  { key: 'education_office_admin', label: 'Education Office Admin' },
  { key: 'regional_admin', label: 'Regional Admin' },
];

export const SchoolIntelligenceV2View: React.FC<Props> = ({ authToken, userRole, onRequireAuth }) => {
  const isEducator = EDUCATOR_ROLES.has(userRole);
  const isSupervisor = SUPERVISOR_ROLES.has(userRole);
  const [tab, setTab] = useState<'overview' | 'ble' | 'planners' | 'evaluations' | 'supervision'>('overview');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [beacons, setBeacons] = useState<ClassroomBeaconRecord[]>([]);
  const [calendars, setCalendars] = useState<AcademicCalendarRecord[]>([]);
  const [weeklyPlans, setWeeklyPlans] = useState<WeeklyLessonPlan[]>([]);
  const [monthlyPlans, setMonthlyPlans] = useState<MonthlyAcademicPlan[]>([]);
  const [annualPlans, setAnnualPlans] = useState<AnnualAcademicPlan[]>([]);
  const [evaluations, setEvaluations] = useState<TeacherEvaluationRecord[]>([]);
  const [hierarchy, setHierarchy] = useState<SupervisorHierarchyEntry[]>([]);
  const [observations, setObservations] = useState<SupervisorObservation[]>([]);
  const [actions, setActions] = useState<ImprovementActionItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<SchoolIntelligenceAuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Recovery request form
  const [recStudentId, setRecStudentId] = useState('');
  const [recContact, setRecContact] = useState('');
  const [recReason, setRecReason] = useState('');

  // BLE beacon form & test
  const [bRoom, setBRoom] = useState('');
  const [bUuid, setBUuid] = useState('');
  const [testRssi, setTestRssi] = useState('-68');
  const [bleCheckResult, setBleCheckResult] = useState<{ confidence: string; warning: string } | null>(null);

  // Weekly plan form
  const [wpGrade, setWpGrade] = useState('Grade 9');
  const [wpSection, setWpSection] = useState('A');
  const [wpSubject, setWpSubject] = useState('');
  const [wpWeek, setWpWeek] = useState(1);
  const [wpTopic, setWpTopic] = useState('');
  const [wpObjectives, setWpObjectives] = useState('');
  const [wpMethods, setWpMethods] = useState('');
  const [wpMaterials, setWpMaterials] = useState('');
  const [wpAssessment, setWpAssessment] = useState('');
  const [wpHomework, setWpHomework] = useState('');
  const [wpAiFlag, setWpAiFlag] = useState(false);

  // Monthly plan form
  const [mpMonth, setMpMonth] = useState('Meskerem 2019');
  const [mpSubject, setMpSubject] = useState('');
  const [mpPlanned, setMpPlanned] = useState(8);
  const [mpCompleted, setMpCompleted] = useState(6);
  const [mpRemedial, setMpRemedial] = useState('');

  // Annual plan form
  const [apYear, setApYear] = useState('2019 EC / 2026-27');
  const [apCalType, setApCalType] = useState<AcademicCalendarType>('ethiopian');
  const [apSubject, setApSubject] = useState('');
  const [apCoverage, setApCoverage] = useState(40);
  const [apTargets, setApTargets] = useState('');

  // Multi-evidence evaluation form
  const [evTeacher, setEvTeacher] = useState('');
  const [evPeriodLabel, setEvPeriodLabel] = useState('Meskerem 2019');
  const [evScores, setEvScores] = useState<Record<string, number>>({
    lesson_planning: 4,
    curriculum_coverage: 4,
    student_engagement: 4,
  });
  const [evRec, setEvRec] = useState('');

  // Supervision forms
  const [supName, setSupName] = useState('');
  const [supRole, setSupRole] = useState<SupervisionHierarchyRole>('school_supervisor');
  const [supScope, setSupScope] = useState('Secondary School');
  const [obsTeacher, setObsTeacher] = useState('');
  const [obsSubject, setObsSubject] = useState('');
  const [obsDate, setObsDate] = useState('');
  const [actOwner, setActOwner] = useState('');
  const [actTitle, setActTitle] = useState('');

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/school-intel-v2/public-overview');
      if (res.ok) setOverview(await res.json());
    } catch {
      // offline friendly
    }
  }, []);

  const fetchAuthed = useCallback(async () => {
    if (!authToken || !isEducator) return;
    const headers = { Authorization: `Bearer ${authToken}` };
    try {
      const [pRes, eRes, bRes] = await Promise.all([
        fetch('/api/school-intel-v2/planners', { headers }),
        fetch('/api/school-intel-v2/evaluations', { headers }),
        fetch('/api/school-intel-v2/beacons', { headers }),
      ]);
      if (pRes.ok) {
        const d = await pRes.json();
        setCalendars(d.calendars || []);
        setWeeklyPlans(d.weeklyPlans || []);
        setMonthlyPlans(d.monthlyPlans || []);
        setAnnualPlans(d.annualPlans || []);
      }
      if (eRes.ok) {
        const d = await eRes.json();
        setEvaluations(d.evaluations || []);
      }
      if (bRes.ok) {
        const d = await bRes.json();
        setBeacons(d.beacons || []);
      }
      if (isSupervisor) {
        const [sRes, aRes] = await Promise.all([
          fetch('/api/school-intel-v2/supervision/overview', { headers }),
          fetch('/api/school-intel-v2/audit-logs', { headers }),
        ]);
        if (sRes.ok) {
          const d = await sRes.json();
          setHierarchy(d.hierarchy || []);
          setObservations(d.observations || []);
          setActions(d.improvementActions || []);
        }
        if (aRes.ok) {
          const d = await aRes.json();
          setAuditLogs(d.auditLogs || []);
        }
      }
    } catch {
      setError('Unable to reach School Intelligence v2 endpoints.');
    }
  }, [authToken, isEducator, isSupervisor]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (authToken && isEducator) void fetchAuthed();
  }, [authToken, isEducator, fetchAuthed]);

  const postJson = async (url: string, body: unknown, method = 'POST') => {
    if (!authToken) {
      onRequireAuth();
      return null;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Request failed.');
      return null;
    }
    return d;
  };

  const handleDraftWeekly = async () => {
    const d = await postJson('/api/school-intel-v2/weekly-plans/draft', {
      gradeLabel: wpGrade,
      sectionLabel: wpSection,
      subjectName: wpSubject,
      weekNumber: wpWeek,
      topic: wpTopic,
    });
    if (!d) return;
    setWpObjectives(d.learningObjectives || '');
    setWpMethods(d.teachingMethods || '');
    setWpMaterials(d.learningMaterials || '');
    setWpAssessment(d.assessmentActivities || '');
    setWpHomework(d.homework || '');
    setWpAiFlag(true);
    setNotice(d.notice);
  };

  const handleSaveWeekly = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = await postJson('/api/school-intel-v2/weekly-plans', {
      gradeLabel: wpGrade,
      sectionLabel: wpSection,
      subjectName: wpSubject,
      weekNumber: wpWeek,
      topic: wpTopic,
      learningObjectives: wpObjectives,
      teachingMethods: wpMethods,
      learningMaterials: wpMaterials,
      assessmentActivities: wpAssessment,
      homework: wpHomework,
      aiSuggested: wpAiFlag,
      approveNow: true,
    });
    if (!d) return;
    setWpTopic('');
    setWpAiFlag(false);
    setNotice(`Saved weekly plan Week ${d.plan.weekNumber} (${d.plan.approvalStatus}).`);
    void fetchAuthed();
    void fetchOverview();
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const evidence = Object.entries(evScores)
      .filter(([, score]) => score > 0)
      .map(([dimension, score]) => ({ dimension, score, evidenceNote: 'Verified observation/record' }));
    const d = await postJson('/api/school-intel-v2/evaluations', {
      teacherName: evTeacher,
      evaluationPeriod: 'monthly',
      periodLabel: evPeriodLabel,
      evidence,
      improvementRecommendations: evRec,
    });
    if (!d) return;
    setEvTeacher('');
    setEvRec('');
    setNotice(`Saved multi-evidence evaluation (score ${d.evaluation.compositeScore} / 100). Human review mandatory.`);
    void fetchAuthed();
    void fetchOverview();
  };

  return (
    <div className="w-full max-w-full space-y-4 overflow-x-hidden">
      {/* Header */}
      <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5 dark:border-emerald-900/60 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <School className="h-5 w-5" />
              </span>
              <h1 className="break-words text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                Ethio Smart School Intelligence X
              </h1>
            </div>
            <p className="break-words text-xs text-slate-600 sm:text-sm dark:text-slate-300">
              Version 2.0 · Identity verification, 20m BLE advisory attendance, weekly/monthly/annual planning, multi-evidence teacher evaluation, and 7-tier supervision.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void fetchOverview();
              if (authToken && isEducator) void fetchAuthed();
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', label: 'National Overview', icon: ShieldCheck },
            { id: 'ble', label: 'BLE 20m Proximity', icon: Bluetooth },
            { id: 'planners', label: 'Academic Planners', icon: Calendar },
            { id: 'evaluations', label: 'Teacher Evaluation', icon: Scale },
            { id: 'supervision', label: 'Supervision & Hierarchy', icon: Users },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              tab === id
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="break-words rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 break-words rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{notice}</span>
        </div>
      )}

      {/* TAB 1: NATIONAL OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Weekly Plans', value: overview?.aggregates.weeklyLessonPlans ?? 0 },
              { label: 'Monthly Reports', value: overview?.aggregates.monthlyReports ?? 0 },
              { label: 'Annual Plans', value: overview?.aggregates.annualPlans ?? 0 },
              { label: 'Avg Coverage', value: `${overview?.aggregates.avgCurriculumCoveragePct ?? 0}%` },
              { label: 'Evaluations', value: overview?.aggregates.teacherEvaluations ?? 0 },
              { label: 'Attendance Trend', value: `${overview?.aggregates.attendanceTrendPct ?? 0}%` },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{s.label}</div>
                <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{s.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Safeguards &amp; External Integration Status</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
              {(overview?.privacyPolicy || []).map((line) => (
                <li key={line} className="break-words">{line}</li>
              ))}
            </ul>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
              {Object.entries(overview?.integrationStatus || {}).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                  <div className="text-[11px] text-slate-500">{k}</div>
                  <div className="mt-0.5 break-words font-semibold text-amber-800 dark:text-amber-300">{v}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Student Account Recovery Request */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const d = await postJson('/api/school-intel-v2/recovery-requests', {
                studentId: recStudentId,
                contactInfo: recContact,
                reason: recReason,
              });
              if (d) {
                setRecStudentId('');
                setRecContact('');
                setRecReason('');
                setNotice(d.notice);
              }
            }}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Student Account Recovery (Human Verification Required)</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              <input value={recStudentId} onChange={(e) => setRecStudentId(e.target.value)} required placeholder="Student ID" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input value={recContact} onChange={(e) => setRecContact(e.target.value)} required placeholder="Registered phone/email hint" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input value={recReason} onChange={(e) => setRecReason(e.target.value)} required placeholder="Reason for recovery" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            </div>
            <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Submit Recovery Request</button>
          </form>
        </div>
      )}

      {/* TAB 2: 20m BLE PROXIMITY */}
      {tab === 'ble' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="font-bold">Important 20-Meter BLE Limitation</p>
            <p className="mt-1 break-words">
              A 20-meter Bluetooth Low Energy signal is NOT guaranteed to prove a student is physically inside a classroom. ESN-X uses BLE strictly as an optional advisory signal paired with authenticated student accounts, rotating classroom QR tokens, teacher review, and accessible manual alternatives.
            </p>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Test Advisory BLE RSSI Signal</h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                value={testRssi}
                onChange={(e) => setTestRssi(e.target.value)}
                className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                placeholder="RSSI dBm"
              />
              <button
                type="button"
                onClick={async () => {
                  const d = await postJson('/api/school-intel-v2/beacons/check-proximity', { rssiDbm: Number(testRssi) });
                  if (d) setBleCheckResult(d);
                }}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Check Signal
              </button>
            </div>
            {bleCheckResult && (
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                <span className="font-semibold">Result: {bleCheckResult.confidence}</span> — {bleCheckResult.warning}
              </div>
            )}
          </div>

          {isSupervisor && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const d = await postJson('/api/school-intel-v2/beacons', { roomCode: bRoom, beaconUuid: bUuid, targetRangeMeters: 20 });
                if (d) {
                  setBRoom('');
                  setBUuid('');
                  setNotice(`Beacon ${d.beacon.roomCode} saved (awaiting hardware API).`);
                  void fetchAuthed();
                }
              }}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Register Classroom Beacon (Target 20m)</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={bRoom} onChange={(e) => setBRoom(e.target.value)} required placeholder="Room code (e.g. R-104)" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input value={bUuid} onChange={(e) => setBUuid(e.target.value)} required placeholder="Beacon UUID" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
              <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Beacon</button>
              <div className="text-xs text-slate-500">Registered beacons: {beacons.length}</div>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: WEEKLY / MONTHLY / ANNUAL PLANNERS */}
      {tab === 'planners' && (
        <div className="space-y-4">
          {!authToken || !isEducator ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Academic planners are available to authorized teachers, directors, and education administrators.
              {!authToken && (
                <button type="button" onClick={onRequireAuth} className="ml-3 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Sign In</button>
              )}
            </div>
          ) : (
            <>
              <form onSubmit={handleSaveWeekly} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Weekly Lesson Planner</h2>
                  <button
                    type="button"
                    onClick={() => void handleDraftWeekly()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Draft AI Scaffold
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-4">
                  <input value={wpGrade} onChange={(e) => setWpGrade(e.target.value)} placeholder="Grade" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input value={wpSection} onChange={(e) => setWpSection(e.target.value)} placeholder="Section" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input value={wpSubject} onChange={(e) => setWpSubject(e.target.value)} required placeholder="Subject" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input type="number" min={1} max={52} value={wpWeek} onChange={(e) => setWpWeek(Number(e.target.value) || 1)} placeholder="Week #" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                </div>
                <input value={wpTopic} onChange={(e) => setWpTopic(e.target.value)} required placeholder="Topic title" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <div className="grid gap-2 sm:grid-cols-2">
                  <textarea value={wpObjectives} onChange={(e) => setWpObjectives(e.target.value)} rows={2} placeholder="Learning objectives" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <textarea value={wpMethods} onChange={(e) => setWpMethods(e.target.value)} rows={2} placeholder="Teaching methods" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <textarea value={wpMaterials} onChange={(e) => setWpMaterials(e.target.value)} rows={2} placeholder="Learning materials" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <textarea value={wpAssessment} onChange={(e) => setWpAssessment(e.target.value)} rows={2} placeholder="Assessment & homework" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                </div>
                <input value={wpHomework} onChange={(e) => setWpHomework(e.target.value)} placeholder="Homework" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save &amp; Approve Weekly Plan</button>
                <div className="text-xs text-slate-500">Saved weekly plans: {weeklyPlans.length} · Calendars: {calendars.length}</div>
              </form>

              <div className="grid gap-4 md:grid-cols-2">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const d = await postJson('/api/school-intel-v2/monthly-plans', {
                      monthLabel: mpMonth,
                      subjectName: mpSubject,
                      plannedTopics: mpPlanned,
                      completedTopics: mpCompleted,
                      remedialActivities: mpRemedial,
                    });
                    if (d) {
                      setMpSubject('');
                      setMpRemedial('');
                      setNotice(`Monthly plan saved: ${d.variance.completionPct}% complete (${d.variance.delayed} delayed).`);
                      void fetchAuthed();
                    }
                  }}
                  className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Monthly Academic Report ({monthlyPlans.length})</h3>
                  <input value={mpMonth} onChange={(e) => setMpMonth(e.target.value)} required placeholder="Month label" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input value={mpSubject} onChange={(e) => setMpSubject(e.target.value)} required placeholder="Subject" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" min={0} value={mpPlanned} onChange={(e) => setMpPlanned(Number(e.target.value) || 0)} placeholder="Planned" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                    <input type="number" min={0} value={mpCompleted} onChange={(e) => setMpCompleted(Number(e.target.value) || 0)} placeholder="Completed" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  </div>
                  <input value={mpRemedial} onChange={(e) => setMpRemedial(e.target.value)} placeholder="Remedial teaching plan" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Monthly Report</button>
                </form>

                {isSupervisor && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const d = await postJson('/api/school-intel-v2/annual-plans', {
                        academicYearLabel: apYear,
                        calendarType: apCalType,
                        subjectName: apSubject,
                        curriculumCoveragePct: apCoverage,
                        annualTargets: apTargets,
                      });
                      if (d) {
                        setApSubject('');
                        setApTargets('');
                        setNotice('Annual academic plan saved.');
                        void fetchAuthed();
                      }
                    }}
                    className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">Annual Academic Plan ({annualPlans.length})</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <input value={apYear} onChange={(e) => setApYear(e.target.value)} required placeholder="Academic year" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                      <select value={apCalType} onChange={(e) => setApCalType(e.target.value as AcademicCalendarType)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                        <option value="ethiopian">Ethiopian Calendar</option>
                        <option value="gregorian">Gregorian Calendar</option>
                        <option value="international">International Calendar</option>
                      </select>
                    </div>
                    <input value={apSubject} onChange={(e) => setApSubject(e.target.value)} required placeholder="Subject" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                    <input type="number" min={0} max={100} value={apCoverage} onChange={(e) => setApCoverage(Number(e.target.value) || 0)} placeholder="Coverage %" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                    <input value={apTargets} onChange={(e) => setApTargets(e.target.value)} placeholder="Annual targets" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                    <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Annual Plan</button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: MULTI-EVIDENCE TEACHER EVALUATION */}
      {tab === 'evaluations' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            Requires at least <strong>3 distinct evidence dimensions</strong>. Teachers can never be ranked using attendance or exam scores alone, and AI outputs never automatically trigger hiring, salary, dismissal, or disciplinary action.
          </div>
          {isSupervisor && (
            <form onSubmit={handleSaveEvaluation} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Record Multi-Evidence Evaluation</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={evTeacher} onChange={(e) => setEvTeacher(e.target.value)} required placeholder="Teacher name" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input value={evPeriodLabel} onChange={(e) => setEvPeriodLabel(e.target.value)} required placeholder="Period label" className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {EVAL_DIMENSIONS.slice(0, 6).map((dim) => (
                  <label key={dim.key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">
                    <span className="truncate">{dim.label}</span>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      value={evScores[dim.key] ?? 0}
                      onChange={(e) => setEvScores((p) => ({ ...p, [dim.key]: Number(e.target.value) || 0 }))}
                      className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-center dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                ))}
              </div>
              <input value={evRec} onChange={(e) => setEvRec(e.target.value)} placeholder="Constructive improvement recommendations" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save Evaluation</button>
            </form>
          )}
          <div className="space-y-2">
            {evaluations.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{ev.teacherName} · {ev.periodLabel}</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">{ev.compositeScore} / 100 · {ev.evidence.length} sources</span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{ev.improvementRecommendations}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: SUPERVISION & 7-TIER HIERARCHY */}
      {tab === 'supervision' && (
        <div className="space-y-4">
          {!isSupervisor ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Supervisor-of-Supervisors dashboard and audit trail are restricted to authorized school directors, supervisors, and education office administrators.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
                <Eye className="mr-1.5 inline h-4 w-4" />
                No covert classroom audio or video monitoring is permitted. All observations are scheduled and transparently disclosed.
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const d = await postJson('/api/school-intel-v2/hierarchy', { fullName: supName, hierarchyRole: supRole, scopeLabel: supScope });
                    if (d) { setSupName(''); setNotice('Hierarchy role assigned.'); void fetchAuthed(); }
                  }}
                  className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">7-Tier Hierarchy ({hierarchy.length})</h3>
                  <input value={supName} onChange={(e) => setSupName(e.target.value)} required placeholder="Full name" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <select value={supRole} onChange={(e) => setSupRole(e.target.value as SupervisionHierarchyRole)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                    {HIERARCHY_ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                  <input value={supScope} onChange={(e) => setSupScope(e.target.value)} placeholder="Scope label" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Assign Role</button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const d = await postJson('/api/school-intel-v2/observations', { teacherName: obsTeacher, subjectName: obsSubject, scheduledFor: obsDate });
                    if (d) { setObsTeacher(''); setObsSubject(''); setNotice('Transparent classroom observation scheduled.'); void fetchAuthed(); }
                  }}
                  className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Schedule Observation ({observations.length})</h3>
                  <input value={obsTeacher} onChange={(e) => setObsTeacher(e.target.value)} required placeholder="Teacher name" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input value={obsSubject} onChange={(e) => setObsSubject(e.target.value)} required placeholder="Subject" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <input type="date" value={obsDate} onChange={(e) => setObsDate(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <button type="submit" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Schedule Transparently</button>
                </form>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const d = await postJson('/api/school-intel-v2/improvement-actions', { ownerName: actOwner, actionTitle: actTitle });
                  if (d) { setActOwner(''); setActTitle(''); setNotice('Improvement action created.'); void fetchAuthed(); }
                }}
                className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row dark:border-slate-800 dark:bg-slate-900"
              >
                <input value={actOwner} onChange={(e) => setActOwner(e.target.value)} required placeholder="Owner name" className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input value={actTitle} onChange={(e) => setActTitle(e.target.value)} required placeholder="Improvement action" className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <button type="submit" className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Add Action ({actions.length})</button>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  <ClipboardList className="h-4 w-4" /> Audit Log ({auditLogs.length})
                </h3>
                <div className="mt-2 space-y-1.5">
                  {auditLogs.slice(0, 12).map((a) => (
                    <div key={a.id} className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">{a.action}</span> · {a.actorRole} · {a.details}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
