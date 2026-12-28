import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  BookOpen,
  Briefcase,
  Bus,
  CheckCircle2,
  FlaskConical,
  Globe,
  Lightbulb,
  MapPin,
  Mic,
  MicOff,
  Search,
  Server,
  ShoppingBag,
  ThumbsUp,
  Type,
  WifiOff,
} from 'lucide-react';
import { registerCustomLanguagePack } from '../../i18n/i18n.ts';
import type {
  AuthState,
  CareerOpportunity,
  EcosystemSearchResult,
  InnovationProposal,
  LibraryItem,
  LibraryLoan,
  MarketplaceListing,
  ModuleKey,
  ResearchProject,
  TransportBoardingLog,
  TransportRoute,
  WorkspaceData,
} from '../../types/uems.ts';

type EcoTab =
  | 'overview'
  | 'library'
  | 'marketplace'
  | 'research'
  | 'careers'
  | 'transport'
  | 'innovation'
  | 'attendance'
  | 'gateway';

interface SystemEntry {
  id: number;
  name: string;
  status: string;
  moduleKey: ModuleKey;
  tab?: EcoTab;
  metric: string;
  scope: string;
}

interface BenchmarkMetrics {
  runtime: string;
  measuredAt: string;
  readStoreMs: number;
  aggregateScanMs: number;
  serializeProbeMs: number;
  totalIndexedEntities: number;
  samplePayloadBytes: number;
  capacityTarget?: string;
  scalabilityHonestyNote: string;
  technicalClarification?: string;
}

interface OverviewPayload {
  systems: SystemEntry[];
  totals: Record<string, number>;
  benchmark: BenchmarkMetrics;
  architectureMatrix: Array<{ layer: string; status: string }>;
}

interface UemsSuperEcosystemViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData | null;
  onNavigate: (module: ModuleKey) => void;
  onRefresh: () => void;
  onRequireAuth: () => void;
}

const FONT_SCALE_MAP: Record<'sm' | 'md' | 'lg', string> = {
  sm: '14px',
  md: '16px',
  lg: '18px',
};

const STAFF_ROLE_SET = new Set([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'teacher',
  'exam_officer',
  'university_admin',
]);

const ADMIN_ROLE_SET = new Set([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
]);

const TABS: Array<{ id: EcoTab; labelKey: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', labelKey: 'superEcosystem.tabs.overview', icon: Globe },
  { id: 'library', labelKey: 'superEcosystem.tabs.library', icon: BookOpen },
  { id: 'marketplace', labelKey: 'superEcosystem.tabs.marketplace', icon: ShoppingBag },
  { id: 'research', labelKey: 'superEcosystem.tabs.research', icon: FlaskConical },
  { id: 'careers', labelKey: 'superEcosystem.tabs.careers', icon: Briefcase },
  { id: 'transport', labelKey: 'superEcosystem.tabs.transport', icon: Bus },
  { id: 'innovation', labelKey: 'superEcosystem.tabs.innovation', icon: Lightbulb },
  { id: 'attendance', labelKey: 'superEcosystem.tabs.attendance', icon: MapPin },
  { id: 'gateway', labelKey: 'superEcosystem.tabs.gateway', icon: Server },
];

export const UemsSuperEcosystemView: React.FC<UemsSuperEcosystemViewProps> = ({
  auth,
  token,
  workspace,
  onNavigate,
  onRefresh,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<EcoTab>('overview');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkMetrics | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Accessibility: Font scale persisted to localStorage
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const saved = localStorage.getItem('uems_font_scale');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    } catch {
      // ignore storage failure
    }
    return 'md';
  });

  useEffect(() => {
    document.documentElement.style.fontSize = FONT_SCALE_MAP[fontScale];
    try {
      localStorage.setItem('uems_font_scale', fontScale);
    } catch {
      // ignore
    }
  }, [fontScale]);

  // Universal Search + Voice Navigation
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<EcosystemSearchResult[]>([]);
  const [listening, setListening] = useState(false);

  // Module lists
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [libraryLoans, setLibraryLoans] = useState<LibraryLoan[]>([]);
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [researchProjects, setResearchProjects] = useState<ResearchProject[]>([]);
  const [opportunities, setOpportunities] = useState<CareerOpportunity[]>([]);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [boardingLogs, setBoardingLogs] = useState<TransportBoardingLog[]>([]);
  const [proposals, setProposals] = useState<InnovationProposal[]>([]);

  // Lightweight forms
  const [libForm, setLibForm] = useState({ title: '', author: '', category: 'STEM Textbooks', language: 'om', mediaFormat: 'ebook', totalCopies: '5' });
  const [mktForm, setMktForm] = useState({ title: '', description: '', category: 'textbooks', priceEtb: '350', stockQty: '10' });
  const [resForm, setResForm] = useState({ title: '', abstract: '', discipline: 'Education Technology', authors: '' });
  const [carForm, setCarForm] = useState({ title: '', organization: '', opportunityType: 'internship', region: 'Oromia', stipendEtb: '5000', requirements: '' });
  const [applyTarget, setApplyTarget] = useState<string | null>(null);
  const [applyForm, setApplyForm] = useState({ educationSummary: '', motivation: '' });
  const [routeForm, setRouteForm] = useState({ routeCode: '', routeName: '', driverName: '', driverPhone: '', vehiclePlate: '', capacity: '40', stops: 'Main Square, Campus Gate' });
  const [boardForm, setBoardForm] = useState({ routeId: '', studentId: '', eventType: 'boarded' as 'boarded' | 'alighted', stopName: '' });
  const [invForm, setInvForm] = useState({ title: '', category: 'edtech', problemStatement: '', proposedSolution: '' });
  const [gpsForm, setGpsForm] = useState({
    studentId: '',
    latitude: '9.0192',
    longitude: '38.7525',
  });

  const isStaff = STAFF_ROLE_SET.has(auth.role);
  const isAdmin = ADMIN_ROLE_SET.has(auth.role);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const loadAll = useCallback(async () => {
    try {
      const headers = authHeaders();
      const [ovRes, libRes, mktRes, resRes, carRes, invRes] = await Promise.all([
        fetch('/api/super-ecosystem/overview', { headers }),
        fetch('/api/super-ecosystem/library', { headers }),
        fetch('/api/super-ecosystem/marketplace', { headers }),
        fetch('/api/super-ecosystem/research', { headers }),
        fetch('/api/super-ecosystem/careers', { headers }),
        fetch('/api/super-ecosystem/innovation', { headers }),
      ]);
      if (ovRes.ok) {
        const data = (await ovRes.json()) as OverviewPayload;
        setOverview(data);
        setBenchmark(data.benchmark);
      }
      if (libRes.ok) {
        const data = await libRes.json();
        setLibraryItems(data.items || []);
        setLibraryLoans(data.loans || []);
      }
      if (mktRes.ok) {
        const data = await mktRes.json();
        setListings(data.listings || []);
      }
      if (resRes.ok) {
        const data = await resRes.json();
        setResearchProjects(data.projects || []);
      }
      if (carRes.ok) {
        const data = await carRes.json();
        setOpportunities(data.opportunities || []);
      }
      if (invRes.ok) {
        const data = await invRes.json();
        setProposals(data.proposals || []);
      }
      if (token) {
        const trRes = await fetch('/api/super-ecosystem/transport', { headers });
        if (trRes.ok) {
          const data = await trRes.json();
          setRoutes(data.routes || []);
          setBoardingLogs(data.logs || []);
        }
      } else {
        setRoutes([]);
        setBoardingLogs([]);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Failed to load ecosystem services.' });
    }
  }, [authHeaders, token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!workspace?.students?.length) return;
    if (!gpsForm.studentId) {
      setGpsForm((prev) => ({ ...prev, studentId: workspace.students[0].id }));
    }
    if (!boardForm.studentId) {
      setBoardForm((prev) => ({ ...prev, studentId: workspace.students[0].id }));
    }
  }, [workspace?.students, gpsForm.studentId, boardForm.studentId]);

  useEffect(() => {
    if (routes.length > 0 && !boardForm.routeId) {
      setBoardForm((prev) => ({ ...prev, routeId: routes[0].id, stopName: routes[0].stops[0] || '' }));
    }
  }, [routes, boardForm.routeId]);

  const mutate = async (
    url: string,
    method: 'POST' | 'PUT',
    body: Record<string, unknown>,
    successMsg: string,
  ) => {
    if (!auth.authenticated || !token) {
      onRequireAuth();
      return false;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || `Request failed (${res.status}).` });
        return false;
      }
      setFeedback({ type: 'ok', text: data.message || successMsg });
      await loadAll();
      onRefresh();
      return true;
    } catch {
      setFeedback({ type: 'err', text: 'Network error while calling UEMS X service.' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUniversalSearch = async (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults([]);
      return;
    }
    try {
      const res = await fetch(`/api/super-ecosystem/search?q=${encodeURIComponent(q.trim())}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setSearchResults(data.results || []);
      }
    } catch {
      // ignore transient typing error
    }
  };

  const handleVoiceCommand = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setFeedback({
        type: 'err',
        text: 'Browser speech recognition is unavailable here. Use the universal search bar or tabs directly.',
      });
      return;
    }
    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      rec.lang = 'en-US';
      rec.interimResults = false;
      setListening(true);
      rec.onresult = (ev) => {
        const spoken = (ev.results?.[0]?.[0]?.transcript || '').toLowerCase();
        if (spoken.includes('library')) setActiveTab('library');
        else if (spoken.includes('market')) setActiveTab('marketplace');
        else if (spoken.includes('research')) setActiveTab('research');
        else if (spoken.includes('career') || spoken.includes('job')) setActiveTab('careers');
        else if (spoken.includes('transport') || spoken.includes('bus')) setActiveTab('transport');
        else if (spoken.includes('innovation')) setActiveTab('innovation');
        else if (spoken.includes('attendance') || spoken.includes('gps')) setActiveTab('attendance');
        else if (spoken.includes('benchmark') || spoken.includes('gateway')) setActiveTab('gateway');
        else void handleUniversalSearch(spoken);
        setFeedback({ type: 'ok', text: `Voice command: "${spoken}"` });
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleRegisterTigrinyaPack = () => {
    registerCustomLanguagePack({
      code: 'ti',
      name: 'Tigrinya',
      nativeName: 'ትግርኛ',
      direction: 'ltr',
      translations: {
        'nav.super-ecosystem': 'UEMS X ማዕከል',
        'superEcosystem.title': 'UEMS X — ዓለምለኻዊ ሥርዓት ትምህርቲ',
      },
      updatedBy: auth.userName || 'User',
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setFeedback({
      type: 'ok',
      text: 'Tigrinya (ትግርኛ · ti) starter pack registered dynamically alongside Afaan Oromoo, English, and Amharic.',
    });
  };

  const runLiveBenchmark = async () => {
    if (!auth.authenticated || !token) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/super-ecosystem/benchmark', { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.benchmark) {
        setBenchmark(data.benchmark);
        setFeedback({
          type: 'ok',
          text: `Measured single-node read: ${data.benchmark.readStoreMs}ms · serialize: ${data.benchmark.serializeProbeMs}ms.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOfflineQueueDemoSync = async () => {
    const stu = workspace?.students?.[0];
    if (!stu) {
      setFeedback({ type: 'err', text: 'Select or enroll a student first to test offline attendance sync.' });
      return;
    }
    const eventId = `OFF-${stu.studentCode}-${new Date().toISOString().slice(0, 10)}`;
    await mutate(
      '/api/smart-attendance/offline-sync',
      'POST',
      {
        events: [
          { eventId, studentId: stu.id, status: 'Present', deviceId: 'OFFLINE-TABLET-01' },
          { eventId, studentId: stu.id, status: 'Present', deviceId: 'OFFLINE-TABLET-01' },
        ],
      },
      `Offline queue batch submitted for ${stu.fullName} (duplicate eventId auto-deduplicated).`,
    );
  };

  const handleSystemCardClick = (sys: SystemEntry) => {
    if (sys.tab) {
      setActiveTab(sys.tab);
    } else {
      onNavigate(sys.moduleKey);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Accessibility / Search Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('superEcosystem.title')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('superEcosystem.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-950">
            <Type className="ml-1.5 h-3.5 w-3.5 text-slate-500" />
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setFontScale(sz)}
                className={`rounded px-2 py-0.5 text-xs font-medium uppercase whitespace-nowrap shrink-0 ${
                  fontScale === sz
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleVoiceCommand}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              listening
                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
            }`}
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {listening ? t('superEcosystem.listening') : t('superEcosystem.voiceNav')}
          </button>

          <button
            type="button"
            onClick={handleRegisterTigrinyaPack}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            + ትግርኛ (ti)
          </button>
        </div>

        {/* Universal Search */}
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => void handleUniversalSearch(e.target.value)}
            placeholder={t('superEcosystem.searchPlaceholder')}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {searchResults.length > 0 && (
            <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-700 dark:bg-slate-950">
              {searchResults.slice(0, 9).map((r) => (
                <button
                  key={`${r.entityType}-${r.id}`}
                  type="button"
                  onClick={() => {
                    if (r.moduleKey === 'super-ecosystem') {
                      if (r.entityType === 'library') setActiveTab('library');
                      else if (r.entityType === 'marketplace') setActiveTab('marketplace');
                      else if (r.entityType === 'research') setActiveTab('research');
                      else if (r.entityType === 'career') setActiveTab('careers');
                      else if (r.entityType === 'transport') setActiveTab('transport');
                      else if (r.entityType === 'innovation') setActiveTab('innovation');
                    } else {
                      onNavigate(r.moduleKey);
                    }
                    setSearchResults([]);
                  }}
                  className="rounded-lg border border-slate-200 p-2.5 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
                >
                  <div className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                    {r.entityType}
                  </div>
                  <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                    {r.title}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{r.subtitle}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-semibold">
            ×
          </button>
        </div>
      )}

      {/* Horizontal Tab Nav */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {TABS.map(({ id, labelKey, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === id
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {t(labelKey)}
          </button>
        ))}
      </div>

      {/* TAB 1: 24-SYSTEM MATRIX */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {(overview?.systems || []).map((sys) => (
              <button
                key={sys.id}
                type="button"
                onClick={() => handleSystemCardClick(sys)}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                    #{String(sys.id).padStart(2, '0')}
                  </span>
                  <span
                    className={`text-[10px] font-semibold uppercase ${
                      sys.scope.startsWith('New')
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-blue-700 dark:text-blue-400'
                    }`}
                  >
                    {sys.scope}
                  </span>
                </div>
                <div className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {sys.name}
                </div>
                <div className="mt-2 font-mono text-xs text-slate-500 tabular-nums">
                  {sys.metric}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: DIGITAL LIBRARY */}
      {activeTab === 'library' && (
        <div className="space-y-4">
          {isStaff && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await mutate(
                  '/api/super-ecosystem/library',
                  'POST',
                  { ...libForm, totalCopies: Number(libForm.totalCopies) || 1 },
                  'Library item added.',
                );
                if (ok) setLibForm({ title: '', author: '', category: 'STEM Textbooks', language: 'om', mediaFormat: 'ebook', totalCopies: '5' });
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <input value={libForm.title} onChange={(e) => setLibForm({ ...libForm, title: e.target.value })} placeholder="Book / Resource title" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm lg:col-span-2 dark:border-slate-700 dark:bg-slate-950" required />
              <input value={libForm.author} onChange={(e) => setLibForm({ ...libForm, author: e.target.value })} placeholder="Author / Publisher" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
              <select value={libForm.language} onChange={(e) => setLibForm({ ...libForm, language: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950">
                <option value="om">Afaan Oromoo</option>
                <option value="en">English</option>
                <option value="am">Amharic</option>
                <option value="ti">Tigrinya</option>
              </select>
              <input type="number" min={1} value={libForm.totalCopies} onChange={(e) => setLibForm({ ...libForm, totalCopies: e.target.value })} placeholder="Copies" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950" />
              <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                + Add Book
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Title</th>
                  <th className="px-4 py-2.5">Author</th>
                  <th className="px-4 py-2.5">Lang</th>
                  <th className="px-4 py-2.5">Copies</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {libraryItems.map((item) => {
                  const activeLoan = libraryLoans.find((l) => l.itemId === item.id && l.status === 'borrowed');
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{item.title}</td>
                      <td className="px-4 py-3 text-slate-500">{item.author}</td>
                      <td className="px-4 py-3 font-mono uppercase">{item.language}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{item.availableCopies}/{item.totalCopies}</td>
                      <td className="px-4 py-3 text-right">
                        {activeLoan ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void mutate(`/api/super-ecosystem/library/${activeLoan.id}/return`, 'POST', {}, 'Loan returned.')}
                            className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0"
                          >
                            Return
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || item.availableCopies < 1}
                            onClick={() => void mutate(`/api/super-ecosystem/library/${item.id}/borrow`, 'POST', {}, 'Item borrowed.')}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
                          >
                            Borrow
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SMART EDUCATION MARKETPLACE */}
      {activeTab === 'marketplace' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await mutate(
                '/api/super-ecosystem/marketplace',
                'POST',
                { ...mktForm, priceEtb: Number(mktForm.priceEtb), stockQty: Number(mktForm.stockQty) },
                'Listing submitted for approval.',
              );
              if (ok) setMktForm({ title: '', description: '', category: 'textbooks', priceEtb: '350', stockQty: '10' });
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <input value={mktForm.title} onChange={(e) => setMktForm({ ...mktForm, title: e.target.value })} placeholder="Listing title" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
            <input value={mktForm.description} onChange={(e) => setMktForm({ ...mktForm, description: e.target.value })} placeholder="Short description" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
            <select value={mktForm.category} onChange={(e) => setMktForm({ ...mktForm, category: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950">
              <option value="textbooks">Textbooks</option>
              <option value="devices">Devices</option>
              <option value="lab_kits">Lab Kits</option>
              <option value="uniforms">Uniforms</option>
              <option value="courses">Courses</option>
              <option value="software">Software</option>
            </select>
            <input type="number" min={0} value={mktForm.priceEtb} onChange={(e) => setMktForm({ ...mktForm, priceEtb: e.target.value })} placeholder="Price ETB" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950" required />
            <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
              Submit Listing
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {listings.map((item) => (
              <div key={item.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="flex items-center justify-between text-[11px] uppercase">
                    <span className="font-semibold text-slate-500">{item.category}</span>
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{item.status}</span>
                  </div>
                  <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</h4>
                  <p className="mt-1 text-xs text-slate-500">{item.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="font-mono text-xs font-semibold tabular-nums">
                    {item.priceEtb.toLocaleString()} ETB · Stock {item.stockQty}
                  </div>
                  <div className="flex gap-1.5">
                    {item.status === 'pending_approval' && isAdmin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void mutate(`/api/super-ecosystem/marketplace/${item.id}/approve`, 'POST', { decision: 'approved' }, 'Listing approved.')}
                        className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap shrink-0"
                      >
                        Approve
                      </button>
                    )}
                    {item.status === 'approved' && item.stockQty > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void mutate(`/api/super-ecosystem/marketplace/${item.id}/order`, 'POST', { quantity: 1 }, 'Order placed.')}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap shrink-0"
                      >
                        Order (1)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: RESEARCH & INNOVATION CENTER */}
      {activeTab === 'research' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await mutate('/api/super-ecosystem/research', 'POST', resForm, 'Research project submitted.');
              if (ok) setResForm({ title: '', abstract: '', discipline: 'Education Technology', authors: '' });
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
          >
            <input value={resForm.title} onChange={(e) => setResForm({ ...resForm, title: e.target.value })} placeholder="Research title" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
            <input value={resForm.authors} onChange={(e) => setResForm({ ...resForm, authors: e.target.value })} placeholder="Authors (comma-separated)" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <textarea rows={2} value={resForm.abstract} onChange={(e) => setResForm({ ...resForm, abstract: e.target.value })} placeholder="Abstract / key methodology" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950" required />
            <div className="flex items-center justify-between sm:col-span-2">
              <input value={resForm.discipline} onChange={(e) => setResForm({ ...resForm, discipline: e.target.value })} placeholder="Discipline" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <button disabled={busy} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                Submit Research
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {researchProjects.map((proj) => (
              <div key={proj.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{proj.title}</h4>
                  <span className="font-mono text-xs font-semibold uppercase text-blue-700 dark:text-blue-400">
                    {proj.status} · {proj.citationsCount} citations
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{proj.abstract}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{proj.authors.join(', ')} · {proj.discipline}</span>
                  {isStaff && proj.status !== 'published' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void mutate(`/api/super-ecosystem/research/${proj.id}/review`, 'POST', { status: 'published', reviewNote: 'Peer review approved.' }, 'Research published.')}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white whitespace-nowrap shrink-0"
                    >
                      Publish
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: CAREER CONNECT */}
      {activeTab === 'careers' && (
        <div className="space-y-4">
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await mutate(
                  '/api/super-ecosystem/careers',
                  'POST',
                  { ...carForm, stipendEtb: Number(carForm.stipendEtb) || undefined },
                  'Opportunity posted.',
                );
                if (ok) setCarForm({ title: '', organization: '', opportunityType: 'internship', region: 'Oromia', stipendEtb: '5000', requirements: '' });
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <input value={carForm.title} onChange={(e) => setCarForm({ ...carForm, title: e.target.value })} placeholder="Role title" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
              <input value={carForm.organization} onChange={(e) => setCarForm({ ...carForm, organization: e.target.value })} placeholder="Organization" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
              <select value={carForm.opportunityType} onChange={(e) => setCarForm({ ...carForm, opportunityType: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950">
                <option value="internship">Internship</option>
                <option value="apprenticeship">Apprenticeship</option>
                <option value="fellowship">Fellowship</option>
                <option value="job">Job</option>
              </select>
              <input value={carForm.region} onChange={(e) => setCarForm({ ...carForm, region: e.target.value })} placeholder="Region" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                + Post Role
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {opportunities.map((opp) => (
              <div key={opp.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-[11px] uppercase">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">{opp.opportunityType}</span>
                  <span className="font-mono text-slate-500">Deadline {opp.deadline}</span>
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{opp.title}</h4>
                <p className="text-xs text-slate-500">{opp.organization} · {opp.region}</p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{opp.requirements}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="font-mono text-xs tabular-nums">
                    {opp.stipendEtb ? `${opp.stipendEtb.toLocaleString()} ETB` : 'Unpaid / Merit'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setApplyTarget(applyTarget === opp.id ? null : opp.id)}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white whitespace-nowrap shrink-0"
                  >
                    Apply
                  </button>
                </div>
                {applyTarget === opp.id && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await mutate(`/api/super-ecosystem/careers/${opp.id}/apply`, 'POST', applyForm, 'Application submitted.');
                      if (ok) {
                        setApplyTarget(null);
                        setApplyForm({ educationSummary: '', motivation: '' });
                      }
                    }}
                    className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800"
                  >
                    <input value={applyForm.educationSummary} onChange={(e) => setApplyForm({ ...applyForm, educationSummary: e.target.value })} placeholder="Education / skills summary" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                    <textarea rows={2} value={applyForm.motivation} onChange={(e) => setApplyForm({ ...applyForm, motivation: e.target.value })} placeholder="Why are you applying?" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                    <button disabled={busy} className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white">
                      Confirm Submission
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: SMART SCHOOL TRANSPORT */}
      {activeTab === 'transport' && (
        <div className="space-y-4">
          {!auth.authenticated ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Sign in to view school transport routes and boarding logs.
            </div>
          ) : (
            <>
              {isStaff && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await mutate(
                        '/api/super-ecosystem/transport/routes',
                        'POST',
                        { ...routeForm, capacity: Number(routeForm.capacity) || 40 },
                        'Transport route created.',
                      );
                      if (ok) setRouteForm({ routeCode: '', routeName: '', driverName: '', driverPhone: '', vehiclePlate: '', capacity: '40', stops: 'Main Square, Campus Gate' });
                    }}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <h4 className="text-sm font-semibold">Add Transport Route</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <input value={routeForm.routeCode} onChange={(e) => setRouteForm({ ...routeForm, routeCode: e.target.value })} placeholder="Code (BUS-03)" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                      <input value={routeForm.vehiclePlate} onChange={(e) => setRouteForm({ ...routeForm, vehiclePlate: e.target.value })} placeholder="Plate" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                      <input value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })} placeholder="Route name" className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                      <input value={routeForm.driverName} onChange={(e) => setRouteForm({ ...routeForm, driverName: e.target.value })} placeholder="Driver name" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                      <input value={routeForm.stops} onChange={(e) => setRouteForm({ ...routeForm, stops: e.target.value })} placeholder="Stops (comma-sep)" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                    </div>
                    <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                      Save Route
                    </button>
                  </form>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!boardForm.routeId) return;
                      await mutate(
                        `/api/super-ecosystem/transport/routes/${boardForm.routeId}/board`,
                        'POST',
                        { studentId: boardForm.studentId, eventType: boardForm.eventType, stopName: boardForm.stopName },
                        'Boarding logged and parent notified.',
                      );
                    }}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <h4 className="text-sm font-semibold">Log Boarding / Alighting (+ Parent Alert)</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <select value={boardForm.routeId} onChange={(e) => setBoardForm({ ...boardForm, routeId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                        {routes.map((r) => (
                          <option key={r.id} value={r.id}>{r.routeCode} — {r.routeName}</option>
                        ))}
                      </select>
                      <select value={boardForm.studentId} onChange={(e) => setBoardForm({ ...boardForm, studentId: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                        {(workspace?.students || []).map((s) => (
                          <option key={s.id} value={s.id}>{s.fullName}</option>
                        ))}
                      </select>
                      <select value={boardForm.eventType} onChange={(e) => setBoardForm({ ...boardForm, eventType: e.target.value as 'boarded' | 'alighted' })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                        <option value="boarded">Boarded</option>
                        <option value="alighted">Alighted</option>
                      </select>
                      <input value={boardForm.stopName} onChange={(e) => setBoardForm({ ...boardForm, stopName: e.target.value })} placeholder="Stop name" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                    </div>
                    <button disabled={busy} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">
                      Record &amp; Notify Parent
                    </button>
                  </form>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {routes.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">{r.routeCode} · {r.vehiclePlate}</span>
                      <span className="text-xs text-slate-500 tabular-nums">{r.morningDeparture} / {r.eveningReturn}</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold">{r.routeName}</div>
                    <div className="mt-1 text-xs text-slate-500">Driver: {r.driverName} · Cap {r.capacity}</div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">Recent Boarding Logs ({boardingLogs.length})</h4>
                <div className="space-y-1.5 text-xs">
                  {boardingLogs.slice(0, 8).map((l) => (
                    <div key={l.id} className="flex flex-wrap items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                      <span><strong>{l.studentName}</strong> {l.eventType} {l.routeCode} @ {l.stopName}</span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Parent notified
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 7: OPEN INNOVATION PLATFORM */}
      {activeTab === 'innovation' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await mutate('/api/super-ecosystem/innovation', 'POST', invForm, 'Proposal submitted.');
              if (ok) setInvForm({ title: '', category: 'edtech', problemStatement: '', proposedSolution: '' });
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
          >
            <input value={invForm.title} onChange={(e) => setInvForm({ ...invForm, title: e.target.value })} placeholder="Proposal title" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
            <select value={invForm.category} onChange={(e) => setInvForm({ ...invForm, category: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950">
              <option value="edtech">EdTech</option>
              <option value="accessibility">Accessibility</option>
              <option value="connectivity">Connectivity</option>
              <option value="sustainability">Sustainability</option>
              <option value="curriculum">Curriculum</option>
            </select>
            <input value={invForm.problemStatement} onChange={(e) => setInvForm({ ...invForm, problemStatement: e.target.value })} placeholder="Problem statement" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
            <input value={invForm.proposedSolution} onChange={(e) => setInvForm({ ...invForm, proposedSolution: e.target.value })} placeholder="Proposed solution" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950" required />
            <button disabled={busy} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white sm:w-fit whitespace-nowrap shrink-0">
              Submit Innovation
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {proposals.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-[11px] uppercase">
                  <span className="font-semibold text-slate-500">{p.category}</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{p.status}</span>
                </div>
                <h4 className="mt-1 text-sm font-semibold">{p.title}</h4>
                <p className="mt-1 text-xs text-slate-500">{p.problemStatement}</p>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{p.proposedSolution}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-slate-500">{p.submittedByName}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void mutate(`/api/super-ecosystem/innovation/${p.id}/vote`, 'POST', {}, 'Vote recorded.')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold tabular-nums hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <ThumbsUp className="h-3.5 w-3.5 text-emerald-600" />
                    {p.voterUserIds.length}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 8: GPS & OFFLINE ATTENDANCE */}
      {activeTab === 'attendance' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await mutate(
                '/api/smart-attendance/gps-checkin',
                'POST',
                {
                  studentId: gpsForm.studentId,
                  latitude: Number(gpsForm.latitude),
                  longitude: Number(gpsForm.longitude),
                },
                'GPS check-in evaluated against campus geofence.',
              );
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <MapPin className="h-4 w-4 text-emerald-600" />
              Authorized GPS Geofence Check-In
            </h4>
            <select value={gpsForm.studentId} onChange={(e) => setGpsForm({ ...gpsForm, studentId: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
              {(workspace?.students || []).map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input value={gpsForm.latitude} onChange={(e) => setGpsForm({ ...gpsForm, latitude: e.target.value })} placeholder="Latitude" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950" />
              <input value={gpsForm.longitude} onChange={(e) => setGpsForm({ ...gpsForm, longitude: e.target.value })} placeholder="Longitude" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">
                Verify GPS Check-In
              </button>
              <button type="button" onClick={() => onNavigate('biometric')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700">
                Open 10m UWB &amp; AI Fraud Center
              </button>
            </div>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <WifiOff className="h-4 w-4 text-blue-600" />
              Offline Queue Sync (Idempotent)
            </h4>
            <p className="text-xs text-slate-500">
              Submits queued offline attendance events keyed by <code className="font-mono">eventId</code>. Duplicate replays are automatically deduplicated and verified entries notify parents.
            </p>
            <button type="button" disabled={busy} onClick={() => void handleOfflineQueueDemoSync()} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
              Test Idempotent Offline Batch Sync
            </button>
            <div className="pt-2 text-xs text-slate-500">
              GPS check-ins logged: <strong className="font-mono tabular-nums">{overview?.totals?.gpsCheckins ?? 0}</strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 9: GLOBAL GATEWAY & HONEST SINGLE-NODE BENCHMARK */}
      {activeTab === 'gateway' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {benchmark?.capacityTarget ?? 'UNLIMITED CAPACITY TARGET'}
                </p>
                <h4 className="mt-0.5 flex items-center gap-2 text-sm font-semibold">
                  <Activity className="h-4 w-4 text-emerald-600" />
                  Measured Single-Node Runtime Probe
                </h4>
                <p className="text-xs text-slate-500">{benchmark?.runtime}</p>
              </div>
              <button type="button" disabled={busy} onClick={() => void runLiveBenchmark()} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                Run Live Probe
              </button>
            </div>

            {benchmark && (
              <>
                <h5 className="mt-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Probe Metrics
                </h5>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Store Read</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">{benchmark.readStoreMs} ms</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Aggregate Scan</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">{benchmark.aggregateScanMs} ms</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Serialize Probe</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">{benchmark.serializeProbeMs} ms</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                    <div className="text-[11px] text-slate-500">Indexed Entities</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">{benchmark.totalIndexedEntities}</div>
                  </div>
                </div>
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="font-semibold">Capacity and Deployment Notice</div>
                  <p className="mt-1">{benchmark.scalabilityHonestyNote}</p>
                </div>
                <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Important Technical Clarification
                  </div>
                  <p className="mt-1">
                    {benchmark.technicalClarification ??
                      'The word “UNLIMITED” describes the intended capacity goal. It does not mean that the current single-node sandbox has unlimited users, storage, or processing capacity. Actual capacity must be established through production deployment, monitoring, and verified load testing.'}
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="mb-3 text-sm font-semibold">Stack Readiness Matrix (Honest Deployment Status)</h4>
            <div className="space-y-2 text-xs">
              {(overview?.architectureMatrix || []).map((row) => (
                <div key={row.layer} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{row.layer}</span>
                  <span className={`font-mono text-[11px] font-semibold uppercase ${
                    row.status === 'running_in_sandbox' || row.status === 'configured_live'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500'
                  }`}>
                    {row.status.replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
