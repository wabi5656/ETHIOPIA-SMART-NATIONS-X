import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  HeartHandshake,
  Library,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type {
  EduLanguageCode,
  EduLevelCode,
  EduOpportunityRecord,
  EduQuestionItem,
  EducationLevelItem,
  FeatureRegistryEntry,
  LearningMaterialItem,
  LessonPlanRecord,
} from '../../types/smartEducationV12.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface Props {
  authToken: string | null;
  userRole?: string;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

type EduTab = 'learn' | 'tutor' | 'teacher' | 'library' | 'exams' | 'support' | 'opportunities' | 'intelligence';

interface PublicOverview {
  updatedAt: string;
  educationLevels: EducationLevelItem[];
  libraryMaterials: LearningMaterialItem[];
  opportunities: EduOpportunityRecord[];
  featureRegistry: FeatureRegistryEntry[];
  honestyNotice: string;
  intelligence: {
    privacyNotice: string;
    aiEngineConfigured: boolean;
    totals: Record<string, number | null>;
    subjectPerformance: Array<{ subjectName: string; averagePct: number; recordsCount: number }>;
    featureRegistrySummary: { total: number; implemented: number; passed: number; blockedExternal: number };
  };
}

const OFFLINE_CACHE_KEY = 'esnx_edu_v12_overview_v1';
const OFFLINE_PROGRESS_KEY = 'esnx_edu_v12_pending_progress_v1';
const EDUCATOR_ROLES = new Set(['national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'exam_officer', 'university_admin']);

export const SmartEducationV12View: React.FC<Props> = ({ authToken, userRole, onRequireAuth, onNavigate }) => {
  const isEducator = Boolean(userRole && EDUCATOR_ROLES.has(userRole));
  const [tab, setTab] = useState<EduTab>('learn');
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [offlineUsed, setOfflineUsed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Accessibility & low-data learner settings
  const [largeText, setLargeText] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [lowDataMode, setLowDataMode] = useState(false);
  const [eduLevel, setEduLevel] = useState<EduLevelCode>('secondary');
  const [gradeLabel, setGradeLabel] = useState('Grade 9');
  const [prefLang, setPrefLang] = useState<EduLanguageCode>('om');
  const [pendingProgress, setPendingProgress] = useState<Array<{ id: string; subjectName: string; gradeLabel: string; percentComplete: number; timeSpentMinutes: number; updatedAt: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_PROGRESS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [progSubject, setProgSubject] = useState('Mathematics');
  const [progPct, setProgPct] = useState(40);

  // AI Personal Teacher X
  const [tutorQuestion, setTutorQuestion] = useState('');
  const [tutorSubject, setTutorSubject] = useState('Mathematics');
  const [tutorHintFirst, setTutorHintFirst] = useState(true);
  const [tutorMaterialId, setTutorMaterialId] = useState('');
  const [tutorResult, setTutorResult] = useState<{ mode: string; answer: string; disclaimer: string; groundedToMaterial?: { title: string } | null } | null>(null);
  const [tutorBusy, setTutorBusy] = useState(false);

  // AI Teacher Assistant X
  const [lessonPlans, setLessonPlans] = useState<LessonPlanRecord[]>([]);
  const [lpTopic, setLpTopic] = useState('');
  const [lpSubject, setLpSubject] = useState('Physics');
  const [lpCadence, setLpCadence] = useState<'daily' | 'weekly' | 'semester'>('daily');
  const [lpEditingId, setLpEditingId] = useState<string | null>(null);
  const [lpEditText, setLpEditText] = useState('');

  // Library form
  const [libFilterLang, setLibFilterLang] = useState('');
  const [libQuery, setLibQuery] = useState('');
  const [matTitle, setMatTitle] = useState('');
  const [matSubject, setMatSubject] = useState('Biology');
  const [matOwner, setMatOwner] = useState('');
  const [matCopyright, setMatCopyright] = useState<LearningMaterialItem['copyrightStatus']>('open_license');
  const [matExcerpt, setMatExcerpt] = useState('');

  // Exams
  const [questions, setQuestions] = useState<EduQuestionItem[]>([]);
  const [examSessions, setExamSessions] = useState<Array<{ id: string; title: string; gradeLabel: string; subjectName: string; durationMinutes: number; answersReleased: boolean; questions: EduQuestionItem[] }>>([]);
  const [examAttempts, setExamAttempts] = useState<Array<{ id: string; sessionTitle: string; studentName: string; objectiveScore: number; objectiveMax: number; subjectiveScore: number | null; subjectiveMax: number; totalScore: number | null; status: string }>>([]);
  const [qPrompt, setQPrompt] = useState('');
  const [qType, setQType] = useState<EduQuestionItem['questionType']>('mcq');
  const [qOptions, setQOptions] = useState('A, B, C, D');
  const [qAnswer, setQAnswer] = useState('');
  const [newExamTitle, setNewExamTitle] = useState('');
  const [examDraftAnswers, setExamDraftAnswers] = useState<Record<string, Record<string, string>>>({});

  // Parent & Support
  const [parentLinks, setParentLinks] = useState<Array<{ id: string; parentName: string; studentCodeMasked: string; relationshipLabel: string; consentVerified: boolean }>>([]);
  const [supportRequests, setSupportRequests] = useState<Array<{ id: string; category: string; subjectSummary: string; status: string; requesterName: string }>>([]);
  const [linkStudentId, setLinkStudentId] = useState('');
  const [supSubject, setSupSubject] = useState('');
  const [supDetails, setSupDetails] = useState('');
  const [supCat, setSupCat] = useState<'academic' | 'accessibility' | 'attendance' | 'technical' | 'wellbeing'>('academic');

  // Opportunity form
  const [oppTitle, setOppTitle] = useState('');
  const [oppProvider, setOppProvider] = useState('');
  const [oppType, setOppType] = useState<EduOpportunityRecord['opportunityType']>('scholarship');
  const [oppSummary, setOppSummary] = useState('');

  const headers = useCallback(
    (): Record<string, string> => (authToken ? { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` } : { 'Content-Type': 'application/json' }),
    [authToken],
  );

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/edu-v12/public-overview');
      if (!res.ok) throw new Error('Unable to load Education X overview.');
      const data = (await res.json()) as PublicOverview;
      setOverview(data);
      setOfflineUsed(false);
      localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(data));
    } catch {
      const cached = localStorage.getItem(OFFLINE_CACHE_KEY);
      if (cached) {
        setOverview(JSON.parse(cached) as PublicOverview);
        setOfflineUsed(true);
      } else {
        setError('Offline and no cached Education X data available yet.');
      }
    }
  }, []);

  const loadAuthedData = useCallback(async () => {
    if (!authToken) return;
    try {
      const [lpRes, exRes, psRes] = await Promise.all([
        fetch('/api/edu-v12/lesson-plans', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/edu-v12/exams', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/edu-v12/parent-support', { headers: { Authorization: `Bearer ${authToken}` } }),
      ]);
      if (lpRes.ok) setLessonPlans(((await lpRes.json()).lessonPlans as LessonPlanRecord[]) || []);
      if (exRes.ok) {
        const d = await exRes.json();
        setQuestions(d.questions || []);
        setExamSessions(d.sessions || []);
        setExamAttempts(d.attempts || []);
      }
      if (psRes.ok) {
        const d = await psRes.json();
        setParentLinks(d.parentLinks || []);
        setSupportRequests(d.supportRequests || []);
      }
    } catch {
      // keep silent offline
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadAuthedData();
  }, [loadAuthedData]);

  const queueOfflineProgress = () => {
    const item = {
      id: `prog-${Date.now()}`,
      subjectName: progSubject.trim() || 'General',
      gradeLabel,
      percentComplete: Math.min(100, Math.max(0, Number(progPct) || 0)),
      timeSpentMinutes: 25,
      updatedAt: new Date().toISOString(),
    };
    const next = [item, ...pendingProgress].slice(0, 30);
    setPendingProgress(next);
    localStorage.setItem(OFFLINE_PROGRESS_KEY, JSON.stringify(next));
    setMessage('Saved locally as pending_sync. Connect and tap Sync Now to upload.');
    setError(null);
  };

  const syncProgressNow = async () => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    if (pendingProgress.length === 0) return;
    setError(null);
    const res = await fetch('/api/edu-v12/progress/sync', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ items: pendingProgress, gradeLabel }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Sync failed.');
      return;
    }
    setPendingProgress([]);
    localStorage.removeItem(OFFLINE_PROGRESS_KEY);
    setMessage(`Synchronized ${d.syncedCount} learning progress record(s).`);
    void loadOverview();
  };

  const askTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setTutorBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/edu-v12/ai-tutor', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          question: tutorQuestion,
          gradeLabel,
          subjectName: tutorSubject,
          languageCode: prefLang,
          hintFirst: tutorHintFirst,
          materialId: tutorMaterialId || undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Tutor request failed.');
      setTutorResult(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Personal Teacher.');
    } finally {
      setTutorBusy(false);
    }
  };

  const generateLessonPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    const res = await fetch('/api/edu-v12/lesson-plans/generate', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        unitOrTopic: lpTopic,
        subjectName: lpSubject,
        gradeLabel,
        cadence: lpCadence,
        languageCode: prefLang,
        educationLevelCode: eduLevel,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not generate lesson plan.');
      return;
    }
    setLpTopic('');
    setMessage('Draft lesson plan generated. Edit and approve before distributing to students.');
    void loadAuthedData();
    void loadOverview();
  };

  const saveOrApprovePlan = async (id: string, approve: boolean) => {
    if (!authToken) return;
    const res = await fetch(`/api/edu-v12/lesson-plans/${id}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({
        contentMarkdown: lpEditingId === id ? lpEditText : undefined,
        approve,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Update failed.');
      return;
    }
    setLpEditingId(null);
    setMessage(approve ? 'Lesson plan approved for student distribution.' : 'Lesson plan draft updated.');
    void loadAuthedData();
    void loadOverview();
  };

  const addMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    const res = await fetch('/api/edu-v12/materials', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        title: matTitle,
        subjectName: matSubject,
        gradeLabel,
        educationLevelCode: eduLevel,
        languageCode: prefLang,
        ownerOrPublisher: matOwner,
        copyrightStatus: matCopyright,
        contentExcerpt: matExcerpt,
        lowDataAvailable: true,
        offlineAllowed: matCopyright !== 'restricted_do_not_distribute',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not save material.');
      return;
    }
    setMatTitle('');
    setMatOwner('');
    setMatExcerpt('');
    setMessage(d.note || 'Material saved.');
    void loadOverview();
  };

  const addQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/edu-v12/questions', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        gradeLabel,
        subjectName: tutorSubject,
        questionType: qType,
        prompt: qPrompt,
        options: qType === 'mcq' ? qOptions.split(',').map((s) => s.trim()) : undefined,
        answerKey: qAnswer,
        languageCode: prefLang,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not add question.');
      return;
    }
    setQPrompt('');
    setQAnswer('');
    setMessage('Question added to question bank.');
    void loadAuthedData();
  };

  const createExamSession = async () => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const ids = questions.slice(0, 10).map((q) => q.id);
    const res = await fetch('/api/edu-v12/exams', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        title: newExamTitle || `${gradeLabel} Practice Quiz`,
        gradeLabel,
        subjectName: tutorSubject,
        questionIds: ids,
        randomizeQuestions: true,
        durationMinutes: 30,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not create exam session.');
      return;
    }
    setNewExamTitle('');
    setMessage('Exam session created with hidden answer keys until authorized release.');
    void loadAuthedData();
  };

  const submitAttempt = async (sessionId: string) => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch(`/api/edu-v12/exams/${sessionId}/attempt`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ answers: examDraftAnswers[sessionId] || {} }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Submission failed.');
      return;
    }
    setMessage(`Submitted! Objective auto-grade: ${d.attempt.objectiveScore}/${d.attempt.objectiveMax}`);
    void loadAuthedData();
  };

  const releaseAnswers = async (sessionId: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/edu-v12/exams/${sessionId}/release-answers`, { method: 'POST', headers: headers() });
    if (res.ok) {
      setMessage('Answer keys released for authorized learners.');
      void loadAuthedData();
    }
  };

  const requestParentLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/edu-v12/parent-links', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ studentId: linkStudentId, relationshipLabel: 'Parent / Guardian' }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not submit link request.');
      return;
    }
    setLinkStudentId('');
    setMessage('Parent link requested — awaiting school administrator consent verification.');
    void loadAuthedData();
  };

  const verifyLink = async (id: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/edu-v12/parent-links/${id}/verify`, { method: 'POST', headers: headers() });
    if (res.ok) {
      setMessage('Parent-student consent verified.');
      void loadAuthedData();
    }
  };

  const submitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/edu-v12/support-requests', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ category: supCat, subjectSummary: supSubject, details: supDetails }),
    });
    if (res.ok) {
      setSupSubject('');
      setSupDetails('');
      setMessage('Support request submitted.');
      void loadAuthedData();
    }
  };

  const submitOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/edu-v12/opportunities', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        title: oppTitle,
        providerName: oppProvider,
        opportunityType: oppType,
        summary: oppSummary,
      }),
    });
    if (res.ok) {
      setOppTitle('');
      setOppProvider('');
      setOppSummary('');
      setMessage('Opportunity submitted (clearly marked unverified until admin verification).');
      void loadOverview();
    }
  };

  const filteredMaterials = (overview?.libraryMaterials || []).filter((m) => {
    if (libFilterLang && m.languageCode !== libFilterLang) return false;
    if (libQuery && !`${m.title} ${m.subjectName} ${m.gradeLabel}`.toLowerCase().includes(libQuery.toLowerCase())) return false;
    return true;
  });

  const tabs: Array<{ id: EduTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'learn', label: 'Learn', icon: GraduationCap },
    { id: 'tutor', label: 'AI Tutor', icon: Bot },
    { id: 'teacher', label: 'Teacher AI', icon: BookOpen },
    { id: 'library', label: 'Library', icon: Library },
    { id: 'exams', label: 'Exams', icon: ClipboardCheck },
    { id: 'support', label: 'Parent & Help', icon: HeartHandshake },
    { id: 'opportunities', label: 'Scholarships', icon: Award },
    { id: 'intelligence', label: 'QA & Analytics', icon: BarChart3 },
  ];

  const shellClass = highContrast
    ? 'space-y-4 rounded-2xl border-2 border-slate-900 bg-white p-4 text-slate-950 dark:border-amber-300 dark:bg-black dark:text-amber-50'
    : 'space-y-4';

  return (
    <div className={`${shellClass} ${largeText ? 'text-base' : 'text-sm'}`}>
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <GraduationCap className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <h1 className="break-words text-lg font-bold text-slate-900 dark:text-white">
                ETHIO SMART EDUCATION X (v12.0 / QA v12.1)
              </h1>
              {offlineUsed && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  <WifiOff className="h-3 w-3" /> Offline Cache
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              {overview?.honestyNotice || 'Inclusive, multilingual, low-data learning connected to existing UEMS X records.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              {largeText ? 'A- Normal' : 'A+ Text'}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              {highContrast ? 'Standard' : 'Contrast'}
            </button>
            <button
              type="button"
              onClick={() => setLowDataMode((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${lowDataMode ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'}`}
            >
              {lowDataMode ? 'Low-Data ON' : 'Low-Data'}
            </button>
          </div>
        </div>
      </div>

      {error && <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}
      {message && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</div>}

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800" role="tablist" aria-label="Education X Sections">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'learn' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold text-slate-900 dark:text-white">Learner Level &amp; Language Settings</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <select value={eduLevel} onChange={(e) => setEduLevel(e.target.value as EduLevelCode)} className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-2 text-xs dark:border-slate-700">
                {(overview?.educationLevels || []).map((lv) => (
                  <option key={lv.code} value={lv.code}>{lv.labelEn}</option>
                ))}
              </select>
              <select value={gradeLabel} onChange={(e) => setGradeLabel(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-2 text-xs dark:border-slate-700">
                {(overview?.educationLevels.find((l) => l.code === eduLevel)?.grades || ['Grade 9']).map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <select value={prefLang} onChange={(e) => setPrefLang(e.target.value as EduLanguageCode)} className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-2 text-xs dark:border-slate-700">
                <option value="om">Afaan Oromoo</option>
                <option value="am">አማርኛ (Amharic)</option>
                <option value="en">English</option>
                <option value="ti">ትግርኛ (Tigrinya)</option>
              </select>
            </div>
            <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Offline Progress Tracker (pending_sync → synced)</h3>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input value={progSubject} onChange={(e) => setProgSubject(e.target.value)} placeholder="Subject" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700" />
                <input type="number" min={0} max={100} value={progPct} onChange={(e) => setProgPct(Number(e.target.value))} className="w-20 rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700" />
                <button type="button" onClick={queueOfflineProgress} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-700">Save Local</button>
                <button type="button" onClick={syncProgressNow} disabled={pendingProgress.length === 0} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">
                  <RefreshCw className="h-3 w-3" /> Sync ({pendingProgress.length})
                </button>
              </div>
              {pendingProgress.length > 0 && (
                <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">
                  {pendingProgress.length} item(s) waiting to synchronize (status: pending_sync).
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold text-slate-900 dark:text-white">Connected UEMS X Core School Modules</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Reuses existing modules with zero duplicate student databases or accounts.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {([
                ['students', 'Student Records'],
                ['teachers', 'Teachers'],
                ['academics', 'Classes & Timetables'],
                ['examinations', 'Exam Office'],
                ['parent-comm', 'Parent Portal'],
                ['certificates', 'QR Certificates'],
              ] as Array<[ModuleKey, string]>).map(([mod, lbl]) => (
                <button
                  key={mod}
                  type="button"
                  onClick={() => onNavigate(mod)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium hover:border-emerald-500 hover:bg-emerald-50/40 dark:border-slate-700 dark:hover:bg-emerald-950/30"
                >
                  {lbl} →
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'tutor' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold text-slate-900 dark:text-white">AI Personal Teacher X (Hint-First &amp; Source-Grounded)</h2>
          <form onSubmit={askTutor} className="mt-3 space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <input value={tutorSubject} onChange={(e) => setTutorSubject(e.target.value)} placeholder="Subject" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700" />
              <select value={tutorMaterialId} onChange={(e) => setTutorMaterialId(e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700">
                <option value="">No source textbook selected (general guidance)</option>
                {(overview?.libraryMaterials || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.title} ({m.gradeLabel})</option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-xs">
                <input type="checkbox" checked={tutorHintFirst} onChange={(e) => setTutorHintFirst(e.target.checked)} />
                Hint before full solution
              </label>
            </div>
            <textarea
              value={tutorQuestion}
              onChange={(e) => setTutorQuestion(e.target.value)}
              rows={3}
              placeholder="Ask a math, science, economics, or curriculum question..."
              className="w-full rounded-lg border border-slate-300 bg-transparent p-3 text-xs dark:border-slate-700"
            />
            <button type="submit" disabled={tutorBusy} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {tutorBusy ? 'Preparing explanation...' : 'Ask Personal Teacher X'}
            </button>
          </form>
          {tutorResult && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-slate-50 p-3 text-xs dark:border-emerald-900 dark:bg-slate-950">
              <div className="mb-1 flex flex-wrap items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                <span>Mode: {tutorResult.mode === 'gemini_live' ? 'Live Gemini AI' : 'Study Scaffold (No Server AI Key)'}</span>
                {tutorResult.groundedToMaterial && <span>· Grounded to: {tutorResult.groundedToMaterial.title}</span>}
              </div>
              <pre className="whitespace-pre-wrap break-words font-sans text-slate-800 dark:text-slate-100">{tutorResult.answer}</pre>
              <p className="mt-2 text-[11px] text-slate-500">{tutorResult.disclaimer}</p>
            </div>
          )}
        </div>
      )}

      {tab === 'teacher' && (
        <div className="space-y-4">
          {!authToken ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs dark:border-slate-800 dark:bg-slate-900">
              <button type="button" onClick={onRequireAuth} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white">Sign in as Educator to Generate &amp; Approve Lesson Plans</button>
            </div>
          ) : (
            <>
              {isEducator && (
                <form onSubmit={generateLessonPlan} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="font-semibold text-slate-900 dark:text-white">AI Teacher Assistant X — Draft Lesson Plan Generator</h2>
                  <div className="mt-3 grid gap-2 sm:grid-cols-4">
                    <input value={lpSubject} onChange={(e) => setLpSubject(e.target.value)} placeholder="Subject" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700" />
                    <input value={lpTopic} onChange={(e) => setLpTopic(e.target.value)} placeholder="Unit or topic" className="min-w-0 rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700" />
                    <select value={lpCadence} onChange={(e) => setLpCadence(e.target.value as 'daily' | 'weekly' | 'semester')} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700">
                      <option value="daily">Daily Plan</option>
                      <option value="weekly">Weekly Plan</option>
                      <option value="semester">Semester Plan</option>
                    </select>
                  </div>
                  <button type="submit" className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Generate Editable Draft</button>
                </form>
              )}
              <div className="space-y-3">
                {lessonPlans.length === 0 ? (
                  <p className="text-xs text-slate-500">No lesson plans yet.</p>
                ) : (
                  lessonPlans.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="break-words font-semibold text-slate-900 dark:text-white">{p.title}</h3>
                          <p className="text-[11px] text-slate-500">{p.cadence} · {p.durationMinutes} min · Status: <strong>{p.approvalStatus}</strong></p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] dark:border-slate-700">
                            <Printer className="h-3 w-3" /> Print
                          </button>
                          {isEducator && p.approvalStatus !== 'approved_for_distribution' && (
                            <>
                              <button type="button" onClick={() => { setLpEditingId(p.id); setLpEditText(p.contentMarkdown); }} className="rounded border border-slate-300 px-2 py-1 text-[11px] dark:border-slate-700">Edit Draft</button>
                              <button type="button" onClick={() => saveOrApprovePlan(p.id, true)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white">
                                <CheckCircle2 className="h-3 w-3" /> Approve
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {lpEditingId === p.id ? (
                        <div className="mt-2 space-y-2">
                          <textarea value={lpEditText} onChange={(e) => setLpEditText(e.target.value)} rows={8} className="w-full rounded-lg border border-slate-300 bg-transparent p-2 font-mono text-xs dark:border-slate-700" />
                          <button type="button" onClick={() => saveOrApprovePlan(p.id, false)} className="rounded bg-slate-800 px-3 py-1 text-xs text-white">Save Changes</button>
                        </div>
                      ) : (
                        <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs text-slate-700 dark:text-slate-300">{p.contentMarkdown}</pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'library' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input value={libQuery} onChange={(e) => setLibQuery(e.target.value)} placeholder="Search title, grade, or subject..." className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900" />
            <select value={libFilterLang} onChange={(e) => setLibFilterLang(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900">
              <option value="">All Languages</option>
              <option value="om">Afaan Oromoo</option>
              <option value="am">Amharic</option>
              <option value="en">English</option>
            </select>
          </div>
          {isEducator && (
            <form onSubmit={addMaterial} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-xs font-semibold">Add Curriculum Resource (Licensing &amp; Copyright Gate Enforced)</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <input value={matTitle} onChange={(e) => setMatTitle(e.target.value)} placeholder="Title" className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700" />
                <input value={matSubject} onChange={(e) => setMatSubject(e.target.value)} placeholder="Subject" className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700" />
                <input value={matOwner} onChange={(e) => setMatOwner(e.target.value)} placeholder="Owner / Publisher" className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700" />
                <select value={matCopyright} onChange={(e) => setMatCopyright(e.target.value as LearningMaterialItem['copyrightStatus'])} className="rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700">
                  <option value="open_license">Open License</option>
                  <option value="institution_owned">Institution Owned</option>
                  <option value="authorized_copy">Authorized Copy</option>
                  <option value="restricted_do_not_distribute">Restricted (Block Distribution)</option>
                </select>
              </div>
              <textarea value={matExcerpt} onChange={(e) => setMatExcerpt(e.target.value)} rows={2} placeholder="Authorized excerpt or lesson notes..." className="mt-2 w-full rounded-lg border border-slate-300 bg-transparent p-2 text-xs dark:border-slate-700" />
              <button type="submit" className="mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Save Resource</button>
            </form>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {filteredMaterials.length === 0 ? (
              <p className="text-xs text-slate-500">No distributable licensed materials uploaded yet. Educators can add open-license or authorized materials above.</p>
            ) : (
              filteredMaterials.map((m) => (
                <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="font-semibold text-slate-900 dark:text-white">{m.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{m.gradeLabel} · {m.subjectName} · {m.languageCode.toUpperCase()} · {m.copyrightStatus} · Owner: {m.ownerOrPublisher}</div>
                  <p className="mt-2 break-words text-slate-700 dark:text-slate-300">{m.contentExcerpt}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'exams' && (
        <div className="space-y-4">
          {!authToken ? (
            <button type="button" onClick={onRequireAuth} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Sign in for Smart Examinations &amp; Assessments</button>
          ) : (
            <>
              {isEducator && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <form onSubmit={addQuestion} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-xs font-semibold">Add Question Bank Item</h3>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <select value={qType} onChange={(e) => setQType(e.target.value as EduQuestionItem['questionType'])} className="rounded border border-slate-300 bg-transparent px-2 py-1.5 text-xs dark:border-slate-700">
                        <option value="mcq">Multiple Choice (Auto-Graded)</option>
                        <option value="true_false">True / False (Auto-Graded)</option>
                        <option value="short_answer">Short Answer (Teacher Graded)</option>
                        <option value="essay">Essay (Teacher Graded)</option>
                      </select>
                      <input value={qAnswer} onChange={(e) => setQAnswer(e.target.value)} placeholder="Answer Key" className="rounded border border-slate-300 bg-transparent px-2 py-1.5 text-xs dark:border-slate-700" />
                    </div>
                    <input value={qPrompt} onChange={(e) => setQPrompt(e.target.value)} placeholder="Question prompt" className="mt-2 w-full rounded border border-slate-300 bg-transparent px-2 py-1.5 text-xs dark:border-slate-700" />
                    {qType === 'mcq' && <input value={qOptions} onChange={(e) => setQOptions(e.target.value)} placeholder="Comma-separated options" className="mt-2 w-full rounded border border-slate-300 bg-transparent px-2 py-1.5 text-xs dark:border-slate-700" />}
                    <button type="submit" className="mt-2 rounded bg-slate-800 px-3 py-1.5 text-xs text-white">Add Question</button>
                  </form>
                  <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-xs font-semibold">Create Exam Session ({questions.length} questions available)</h3>
                    <input value={newExamTitle} onChange={(e) => setNewExamTitle(e.target.value)} placeholder="Exam title" className="mt-2 w-full rounded border border-slate-300 bg-transparent px-2 py-1.5 text-xs dark:border-slate-700" />
                    <button type="button" onClick={createExamSession} disabled={questions.length === 0} className="mt-2 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Launch Randomized Exam</button>
                    <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-500"><Lock className="h-3 w-3" /> Answer keys stay hidden from learners until you explicitly release them.</p>
                  </div>
                </div>
              )}
              {examSessions.map((ses) => (
                <div key={ses.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{ses.title} ({ses.gradeLabel} · {ses.durationMinutes}m)</strong>
                    {isEducator && !ses.answersReleased && (
                      <button type="button" onClick={() => releaseAnswers(ses.id)} className="rounded border border-emerald-600 px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-300">Release Answers</button>
                    )}
                  </div>
                  <div className="mt-3 space-y-2">
                    {ses.questions.map((q, idx) => (
                      <div key={q.id} className="rounded-lg border border-slate-100 p-2 dark:border-slate-800">
                        <div className="font-medium">{idx + 1}. {q.prompt} ({q.points} pt)</div>
                        <input
                          value={examDraftAnswers[ses.id]?.[q.id] || ''}
                          onChange={(e) => setExamDraftAnswers((prev) => ({ ...prev, [ses.id]: { ...(prev[ses.id] || {}), [q.id]: e.target.value } }))}
                          placeholder={q.options ? `Options: ${q.options.join(' / ')}` : 'Your answer...'}
                          className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                        />
                        {ses.answersReleased && <div className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">Key: {q.answerKey}</div>}
                      </div>
                    ))}
                  </div>
                  <button type="button" onClick={() => submitAttempt(ses.id)} className="mt-3 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white">Submit &amp; Auto-Grade Objective</button>
                </div>
              ))}
              {examAttempts.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="font-semibold">Recent Attempts</div>
                  {examAttempts.slice(0, 8).map((a) => (
                    <div key={a.id} className="mt-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                      {a.sessionTitle} — {a.studentName}: Obj {a.objectiveScore}/{a.objectiveMax} · Status: <strong>{a.status}</strong>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'support' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Authorized Parent–Student Link (Consent Required)</h2>
            <form onSubmit={requestParentLink} className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input value={linkStudentId} onChange={(e) => setLinkStudentId(e.target.value)} placeholder="Student ID / Code" className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700" />
              <button type="submit" className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white">Request Link</button>
            </form>
            <div className="mt-3 space-y-2">
              {parentLinks.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-2 dark:border-slate-800">
                  <span>{l.parentName} ↔ {l.studentCodeMasked} ({l.consentVerified ? 'Verified' : 'Pending Consent'})</span>
                  {isEducator && !l.consentVerified && (
                    <button type="button" onClick={() => verifyLink(l.id)} className="rounded bg-slate-800 px-2 py-1 text-[11px] text-white">Verify Consent</button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Student / Accessibility Support Request</h2>
            <form onSubmit={submitSupport} className="mt-2 space-y-2">
              <select value={supCat} onChange={(e) => setSupCat(e.target.value as typeof supCat)} className="w-full rounded border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700">
                <option value="academic">Academic Help</option>
                <option value="accessibility">Accessibility Support</option>
                <option value="attendance">Attendance Follow-up</option>
                <option value="technical">Technical / Offline</option>
                <option value="wellbeing">Student Wellbeing</option>
              </select>
              <input value={supSubject} onChange={(e) => setSupSubject(e.target.value)} placeholder="Subject summary" className="w-full rounded border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700" />
              <textarea value={supDetails} onChange={(e) => setSupDetails(e.target.value)} rows={2} placeholder="Details..." className="w-full rounded border border-slate-300 bg-transparent p-2 dark:border-slate-700" />
              <button type="submit" className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white">Submit Request</button>
            </form>
            {supportRequests.length > 0 && (
              <div className="mt-3 space-y-1">
                {supportRequests.slice(0, 5).map((r) => (
                  <div key={r.id} className="border-t border-slate-100 pt-1 dark:border-slate-800">{r.category}: {r.subjectSummary} — <strong>{r.status}</strong></div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'opportunities' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={submitOpportunity} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Publish Verified / Community Education Opportunity (Zero Fabricated Listings)</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <input value={oppTitle} onChange={(e) => setOppTitle(e.target.value)} placeholder="Opportunity title" className="rounded border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700" />
              <input value={oppProvider} onChange={(e) => setOppProvider(e.target.value)} placeholder="Provider / Institution" className="rounded border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700" />
              <select value={oppType} onChange={(e) => setOppType(e.target.value as EduOpportunityRecord['opportunityType'])} className="rounded border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700">
                <option value="scholarship">Scholarship</option>
                <option value="tvet">TVET Training</option>
                <option value="skills_training">Skills Training</option>
                <option value="internship">Internship</option>
                <option value="competition">Competition</option>
                <option value="university">University Info</option>
              </select>
            </div>
            <textarea value={oppSummary} onChange={(e) => setOppSummary(e.target.value)} rows={2} placeholder="Eligibility & official source summary..." className="mt-2 w-full rounded border border-slate-300 bg-transparent p-2 dark:border-slate-700" />
            <button type="submit" className="mt-2 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white">Post Announcement</button>
          </form>
          <div className="grid gap-3 md:grid-cols-2">
            {(overview?.opportunities || []).length === 0 ? (
              <p className="text-slate-500">No scholarships or TVET announcements posted yet.</p>
            ) : (
              (overview?.opportunities || []).map((o) => (
                <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{o.title}</strong>
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${o.verificationStatus === 'verified_official' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {o.verificationStatus === 'verified_official' ? 'Verified Official' : 'Unverified Submission'}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">{o.opportunityType} · {o.providerName}</div>
                  <p className="mt-1">{o.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'intelligence' && overview && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              National Education Intelligence Dashboard (Aggregated &amp; Anonymized)
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{overview.intelligence.privacyNotice}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(overview.intelligence.totals).slice(0, 8).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                  <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{v === null ? '—' : v}</div>
                  <div className="break-words text-[10px] text-slate-500">{k.replace(/([A-Z])/g, ' $1')}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-semibold text-slate-900 dark:text-white">v12.1 Feature Registry &amp; External Dependencies</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <th className="py-1.5 pr-2">Version</th>
                    <th className="py-1.5 pr-2">Feature</th>
                    <th className="py-1.5 pr-2">Status</th>
                    <th className="py-1.5">Evidence / External Dependency</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.featureRegistry.map((f) => (
                    <tr key={f.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="py-1.5 pr-2 font-mono">{f.versionTag}</td>
                      <td className="py-1.5 pr-2 font-medium">{f.title}</td>
                      <td className="py-1.5 pr-2">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${f.status === 'BLOCKED_EXTERNAL_DEPENDENCY' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                          {f.status}
                        </span>
                      </td>
                      <td className="py-1.5 text-slate-600 dark:text-slate-400">{f.externalDependency || f.evidenceNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
