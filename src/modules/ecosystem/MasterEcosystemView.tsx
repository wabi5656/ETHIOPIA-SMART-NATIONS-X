import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Mic,
  MicOff,
  Moon,
  Search,
  ShieldCheck,
  Smartphone,
  Sun,
  Volume2,
} from 'lucide-react';
import { MASTER_PLAN_CATALOG, TOTAL_MASTER_ITEMS } from '../../data/masterPlanCatalog.ts';
import type {
  LiveSystemAuditSnapshot,
  MasterItemStatus,
  RoadmapPhaseRecord,
  RubricCriterionRecord,
} from '../../types/masterEcosystem.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface MasterEcosystemViewProps {
  authToken: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigate: (module: ModuleKey) => void;
  onRequireAuth: () => void;
}

type EcoTab = 'directory' | 'super-app' | 'roadmap' | 'rubric' | 'audit';

const STATUS_META: Record<MasterItemStatus, { label: string; className: string }> = {
  live: { label: 'Live', className: 'text-emerald-700 dark:text-emerald-400' },
  sandbox_ready: { label: 'Sandbox Ready', className: 'text-sky-700 dark:text-sky-400' },
  integration_required: { label: 'Integration Required', className: 'text-amber-700 dark:text-amber-400' },
  coming_soon: { label: 'Coming Soon', className: 'text-slate-500 dark:text-slate-400' },
};

const VOICE_TARGETS: Array<{ keywords: string[]; module: ModuleKey; label: string }> = [
  { keywords: ['health', 'hospital', 'doctor', 'fayyaa'], module: 'smart-health-hub', label: 'Smart Health Hub' },
  { keywords: ['transport', 'bus', 'traffic', 'geejjib'], module: 'smart-transport-hub', label: 'Smart Transportation' },
  { keywords: ['tourism', 'culture', 'museum', 'hotel', 'aadaa'], module: 'tourism-culture-hub', label: 'Smart Tourism & Culture' },
  { keywords: ['integration', 'fayda', 'telebirr', 'bank'], module: 'national-integrations', label: 'National Digital Integrations' },
  { keywords: ['radar', 'disturb', 'jeequmsa'], module: 'radar-security', label: 'Radar Security' },
  { keywords: ['report', 'plan', 'warning', 'gabaasa'], module: 'work-reports-hub', label: 'Work Reports & Plans' },
  { keywords: ['student', 'barataa'], module: 'students', label: 'Student Records' },
  { keywords: ['ai', 'assistant'], module: 'ai-assistant', label: 'Multilingual AI Assistant' },
  { keywords: ['call', 'video', 'conference', 'marii'], module: 'smart-call-x', label: 'Ethiopia Smart Call X' },
  { keywords: ['agriculture', 'farm', 'qonna'], module: 'agriculture', label: 'Smart Agriculture' },
  { keywords: ['finance', 'tax', 'invoice', 'maallaq'], module: 'finance', label: 'Financial Services' },
  { keywords: ['security', 'audit', 'nageenya'], module: 'security', label: 'Audit & Security' },
  { keywords: ['dashboard', 'home'], module: 'dashboard', label: 'Administrator Dashboard' },
];

export const MasterEcosystemView: React.FC<MasterEcosystemViewProps> = ({
  authToken,
  darkMode,
  onToggleDarkMode,
  onNavigate,
  onRequireAuth,
}) => {
  const [tab, setTab] = useState<EcoTab>('directory');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MasterItemStatus>('all');
  const [roadmap, setRoadmap] = useState<RoadmapPhaseRecord[]>([]);
  const [rubric, setRubric] = useState<RubricCriterionRecord[]>([]);
  const [audit, setAudit] = useState<LiveSystemAuditSnapshot | null>(null);
  const [runningAudit, setRunningAudit] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Accessibility preferences persisted locally
  const [largeText, setLargeText] = useState<boolean>(() => localStorage.getItem('esnx_a11y_large') === '1');
  const [highContrast, setHighContrast] = useState<boolean>(() => localStorage.getItem('esnx_a11y_contrast') === '1');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');

  useEffect(() => {
    localStorage.setItem('esnx_a11y_large', largeText ? '1' : '0');
    document.documentElement.style.fontSize = largeText ? '112.5%' : '';
  }, [largeText]);

  useEffect(() => {
    localStorage.setItem('esnx_a11y_contrast', highContrast ? '1' : '0');
    document.documentElement.classList.toggle('contrast-more', highContrast);
  }, [highContrast]);

  const loadState = useCallback(async () => {
    try {
      const endpoint = authToken ? '/api/master-plan/state' : '/api/master-plan/public-directory';
      const res = await fetch(endpoint, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      setRoadmap(data.roadmapPhases || []);
      setRubric(data.rubricCriteria || []);
      if (data.lastAudit) setAudit(data.lastAudit);
    } catch {
      setError('Could not load Master Plan state.');
    }
  }, [authToken]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const speakText = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 0.96;
      window.speechSynthesis.speak(utter);
      setNotice(`Voice readout: "${text.slice(0, 72)}…"`);
    } else {
      setError('Speech synthesis is not supported in this browser.');
    }
  };

  const handleVoiceCommand = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        start: () => void;
        stop: () => void;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        start: () => void;
        stop: () => void;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError('Voice recognition is not available in this browser. Try Chrome or Edge.');
      return;
    }
    const recognition = new Rec();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setVoiceListening(true);
    setError(null);
    recognition.onresult = (event) => {
      const spoken = (event.results[0]?.[0]?.transcript || '').toLowerCase();
      setVoiceTranscript(spoken);
      const match = VOICE_TARGETS.find((t) => t.keywords.some((kw) => spoken.includes(kw)));
      if (match) {
        speakText(`Opening ${match.label}`);
        onNavigate(match.module);
      } else {
        setNotice(`Heard "${spoken}". Say: health, transport, tourism, radar, students, reports, ai, or call.`);
      }
    };
    recognition.onerror = () => {
      setVoiceListening(false);
      setError('Could not capture microphone input.');
    };
    recognition.onend = () => setVoiceListening(false);
    recognition.start();
  };

  const toggleRoadmapTask = async (phase: number, taskId: string, done: boolean) => {
    setError(null);
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch(`/api/master-plan/roadmap/${phase}/task/${taskId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ done }),
    });
    if (!res.ok) {
      setError('Could not save roadmap task update.');
      return;
    }
    await loadState();
  };

  const updateRubric = async (key: string, selfScorePct: number) => {
    setRubric((prev) => prev.map((r) => (r.key === key ? { ...r, selfScorePct } : r)));
    if (!authToken) return;
    await fetch(`/api/master-plan/rubric/${key}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ selfScorePct }),
    }).catch(() => undefined);
  };

  const runLiveAudit = async () => {
    setError(null);
    setNotice(null);
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setRunningAudit(true);
    try {
      const res = await fetch('/api/master-plan/audit', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Audit failed.');
      } else {
        setAudit(data as LiveSystemAuditSnapshot);
        setNotice('Live software audit completed against the active backend.');
      }
    } finally {
      setRunningAudit(false);
    }
  };

  const statusCounts = useMemo(() => {
    const counts: Record<MasterItemStatus, number> = {
      live: 0,
      sandbox_ready: 0,
      integration_required: 0,
      coming_soon: 0,
    };
    for (const sec of MASTER_PLAN_CATALOG) {
      for (const item of sec.items) counts[item.status] += 1;
    }
    return counts;
  }, []);

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MASTER_PLAN_CATALOG.map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (!q) return true;
        return `${sec.title} ${sec.titleOm} ${item.label} ${item.note} ${item.agencyOrPartner || ''}`
          .toLowerCase()
          .includes(q);
      }),
    })).filter((sec) => sec.items.length > 0);
  }, [search, statusFilter]);

  const weightedTotal = useMemo(
    () =>
      rubric.reduce((sum, r) => sum + (r.weightPct * r.selfScorePct) / 100, 0),
    [rubric],
  );

  const tabs: Array<{ id: EcoTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'directory', label: `All 17 Pillars (${TOTAL_MASTER_ITEMS})`, icon: Compass },
    { id: 'super-app', label: 'Super App & Voice Nav', icon: Smartphone },
    { id: 'roadmap', label: 'Roadmap (Phases 1–6)', icon: ClipboardCheck },
    { id: 'rubric', label: '100% Rubric', icon: Activity },
    { id: 'audit', label: 'Live Audit (Sec. 17)', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            ETHIOPIA SMART NATIONS X · National Digital Ecosystem Master Plan
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Master Plan Directory, Roadmap &amp; Live Audit
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Every single section (1–17) mapped honestly to real modules, external API agreement requirements, accessibility tools, and live checks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('national-integrations')}
          className="whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
        >
          Integration Agreements
        </button>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Live &amp; Active</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {statusCounts.live}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Sandbox Ready</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sky-700 dark:text-sky-400">
            {statusCounts.sandbox_ready}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Integration Required</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {statusCounts.integration_required}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Coming Soon</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-700 dark:text-slate-300">
            {statusCounts.coming_soon}
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search across all 17 Master Plan sections & items…"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MasterItemStatus)}
              aria-label="Filter by status"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="live">Live Only</option>
              <option value="sandbox_ready">Sandbox Ready</option>
              <option value="integration_required">Integration Required</option>
              <option value="coming_soon">Coming Soon</option>
            </select>
          </div>

          <div className="space-y-4">
            {filteredSections.map((sec) => (
              <section
                key={sec.sectionNumber}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{sec.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {sec.titleOm} · {sec.items.length} item(s)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(sec.targetModule)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                  >
                    <span>Open Hub</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {sec.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {item.label}
                          <span className="mx-2 text-slate-300 dark:text-slate-700">·</span>
                          <span className={`font-medium ${STATUS_META[item.status].className}`}>
                            {STATUS_META[item.status].label}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.note}
                          {item.agencyOrPartner ? ` · Partner: ${item.agencyOrPartner}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetModule)}
                        className="whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {tab === 'super-app' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Voice Navigation (Voice-to-Text &amp; Text-to-Speech)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Speak a destination name (e.g. &ldquo;health&rdquo;, &ldquo;transport&rdquo;, &ldquo;tourism&rdquo;, &ldquo;radar&rdquo;, &ldquo;students&rdquo;, &ldquo;reports&rdquo;, &ldquo;AI&rdquo;) or hear a spoken overview.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleVoiceCommand}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
              >
                {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>{voiceListening ? 'Listening…' : 'Start Voice Navigation'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  speakText(
                    'Welcome to Ethiopia Smart Nations X. Say health, transport, tourism, radar, students, reports, or AI assistant to navigate.',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Volume2 className="h-4 w-4" />
                <span>Read Guide Aloud</span>
              </button>
            </div>
            {voiceTranscript && (
              <p className="text-xs text-slate-500">Last transcript: &ldquo;{voiceTranscript}&rdquo;</p>
            )}
          </div>

          <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Theme &amp; Disability Accessibility
            </h3>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-700 dark:text-slate-300">Display Theme (Light / Dark Mode)</span>
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  <span>{darkMode ? 'Switch to Light' : 'Switch to Dark'}</span>
                </button>
              </div>
              <label className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                <span>Larger Readable Text (112.5%)</span>
                <input type="checkbox" checked={largeText} onChange={(e) => setLargeText(e.target.checked)} />
              </label>
              <label className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300">
                <span>Higher Contrast Mode</span>
                <input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} />
              </label>
            </div>
          </div>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {[
              { name: 'Web Application', status: 'Live', detail: 'Active across desktop and mobile browsers.' },
              { name: 'Progressive Web App (PWA)', status: 'Live', detail: 'Installable from browser menu with offline caching.' },
              { name: 'Android Application', status: 'Sandbox Ready', detail: 'Android source included; signed APK requires Android SDK build.' },
              { name: 'iOS Application', status: 'Coming Soon', detail: 'Scheduled for Phase 6 App Store release.' },
              { name: 'Desktop Application', status: 'Coming Soon', detail: 'Use Chrome/Edge PWA install today; native binary planned.' },
            ].map((p) => (
              <div key={p.name} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {p.detail} · <strong className="text-slate-800 dark:text-slate-200">{p.status}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'roadmap' && (
        <div className="space-y-4">
          {roadmap.map((phase) => {
            const done = phase.tasks.filter((t) => t.done).length;
            return (
              <div
                key={phase.phase}
                className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{phase.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{phase.subtitle}</p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {done}/{phase.tasks.length} tasks · {phase.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {phase.tasks.map((task) => (
                    <label
                      key={task.id}
                      className="flex items-start gap-2 rounded-md border border-slate-100 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/40"
                    >
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={(e) => void toggleRoadmapTask(phase.phase, task.id, e.target.checked)}
                        className="mt-0.5"
                      />
                      <span className={task.done ? 'line-through opacity-70' : ''}>{task.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'rubric' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <strong>Notice:</strong> These weights represent the <strong>planned project evaluation framework (100% total)</strong>, not an external audit certificate. Adjust sliders below to record your own internal readiness assessment.
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-medium">Criterion</th>
                  <th className="px-4 py-3 text-right font-medium">Weight</th>
                  <th className="px-4 py-3 font-medium">Owner Self-Rating</th>
                  <th className="px-4 py-3 text-right font-medium">Weighted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rubric.map((r) => (
                  <tr key={r.key}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{r.label}</p>
                      <p className="text-[11px] text-slate-500">{r.evidenceNote}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {r.weightPct}%
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={r.selfScorePct}
                          onChange={(e) => void updateRubric(r.key, Number(e.target.value))}
                          className="w-28 accent-emerald-700"
                        />
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {r.selfScorePct}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      {((r.weightPct * r.selfScorePct) / 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-300 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-950/60">
                <tr>
                  <td className="px-4 py-3 text-slate-900 dark:text-slate-100">Total (Planned Criteria)</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">100%</td>
                  <td className="px-4 py-3 text-[11px] font-normal text-slate-500">Internal self-assessment</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {weightedTotal.toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Run Live Software Audit (Section 17)
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Inspects real server routers, mapped frontend routes, PWA/SW, Docker, Firestore config, database counts, and pending agency agreements.
              </p>
            </div>
            <button
              type="button"
              disabled={runningAudit}
              onClick={() => void runLiveAudit()}
              className="whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {runningAudit ? 'Auditing…' : 'Run Real Audit Now'}
            </button>
          </div>

          {audit ? (
            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500">Express API Routers</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {audit.apiModulesCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Mapped UI Routes</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {audit.routeCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Students / Teachers</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {audit.studentsCount} / {audit.teachersCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">APIs Awaiting MOU</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {audit.integrationsRequiringAgreement} / {audit.integrationsTotal}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-4 text-xs sm:grid-cols-3 dark:border-slate-800">
                {[
                  { label: 'Auth & RBAC Guards', ok: audit.hasAuthGuards },
                  { label: 'PWA Manifest', ok: audit.hasPwaManifest },
                  { label: 'Service Worker', ok: audit.hasServiceWorker },
                  { label: 'Docker Config', ok: audit.hasDockerConfig },
                  { label: 'Firestore Config', ok: audit.hasFirestoreConfig },
                ].map((check) => (
                  <p key={check.label} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <CheckCircle2
                      className={`h-3.5 w-3.5 ${check.ok ? 'text-emerald-600' : 'text-amber-600'}`}
                    />
                    <span>
                      {check.label}: {check.ok ? 'Present' : 'Missing'}
                    </span>
                  </p>
                ))}
              </div>
              <ul className="space-y-1 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                {audit.notes.map((n) => (
                  <li key={n}>• {n}</li>
                ))}
              </ul>
              <p className="font-mono text-[11px] text-slate-400">Last audited: {audit.ranAt}</p>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Click &ldquo;Run Real Audit Now&rdquo; to inspect the live workspace state.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
