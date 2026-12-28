import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  Contrast,
  Download,
  FileCode2,
  Globe2,
  Lock,
  ShieldCheck,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  AuthState,
  DataRetentionRequest,
  GlobalInstitutionEntry,
  GlobalPrivacyConsent,
  GlobalRegionId,
  GlobalRegionNode,
  GlobalWebhookSubscription,
  ModuleKey,
  VerifiableCredentialEnvelope,
  WorkspaceData,
} from '../../types/uems.ts';

type GlobalTab = 'divisions' | 'regions' | 'institutions' | 'credentials' | 'interop' | 'privacy' | 'analytics';

interface OverviewResponse {
  vision: string;
  runtimeDisclosure: string;
  divisions: Array<{
    code: string;
    name: string;
    capabilitiesCount: number;
    moduleKey: ModuleKey;
    summary: string;
  }>;
  aiRoles: Array<{ id: number; name: string; taskType: string; domain: string }>;
  regions: Array<GlobalRegionNode & { institutionCount: number }>;
  totals: Record<string, number>;
}

interface AnalyticsResponse {
  privacyPolicy: string;
  globalSummary: Record<string, number | null>;
  byRegion: Array<{
    regionId: string;
    displayName: string;
    status: string;
    institutionsCount: number;
    verifiedInstitutions: number | null;
    activeCredentials: number | null;
    privacySuppressed: boolean;
  }>;
}

interface VerifyResult {
  valid: boolean;
  signatureValid: boolean;
  revoked: boolean;
  reason: string;
}

interface UemsGlobalNetworkViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData | null;
  onNavigate: (mod: ModuleKey) => void;
  onRefresh: () => void;
  onRequireAuth: () => void;
}

const REGION_OPTIONS: GlobalRegionId[] = [
  'africa',
  'europe',
  'asia',
  'north-america',
  'south-america',
  'middle-east',
  'oceania',
];

const GLOBAL_ADMINS = new Set(['national_admin', 'regional_admin', 'university_admin']);
const ADMINS = new Set([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
]);
const STAFF = new Set([...ADMINS, 'registrar', 'teacher', 'exam_officer']);

const TABS: Array<{ id: GlobalTab; labelKey: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'divisions', labelKey: 'globalNetwork.tabs.divisions', icon: Globe2 },
  { id: 'regions', labelKey: 'globalNetwork.tabs.regions', icon: Globe2 },
  { id: 'institutions', labelKey: 'globalNetwork.tabs.institutions', icon: Building2 },
  { id: 'credentials', labelKey: 'globalNetwork.tabs.credentials', icon: ShieldCheck },
  { id: 'interop', labelKey: 'globalNetwork.tabs.interop', icon: FileCode2 },
  { id: 'privacy', labelKey: 'globalNetwork.tabs.privacy', icon: Lock },
  { id: 'analytics', labelKey: 'globalNetwork.tabs.analytics', icon: BarChart3 },
];

export const UemsGlobalNetworkView: React.FC<UemsGlobalNetworkViewProps> = ({
  auth,
  token,
  workspace,
  onNavigate,
  onRefresh,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<GlobalTab>('divisions');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [regions, setRegions] = useState<Array<GlobalRegionNode & { institutionCount: number }>>([]);
  const [institutions, setInstitutions] = useState<GlobalInstitutionEntry[]>([]);
  const [instFilter, setInstFilter] = useState('');
  const [credentials, setCredentials] = useState<VerifiableCredentialEnvelope[]>([]);
  const [webhooks, setWebhooks] = useState<Array<Omit<GlobalWebhookSubscription, 'signingSecretHash'>>>([]);
  const [consent, setConsent] = useState<GlobalPrivacyConsent | null>(null);
  const [retentionRequests, setRetentionRequests] = useState<DataRetentionRequest[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [interopPreview, setInteropPreview] = useState<string>('');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Accessibility & Connectivity modes persisted locally
  const [highContrast, setHighContrast] = useState(() => {
    try {
      return localStorage.getItem('uems_high_contrast') === 'true';
    } catch {
      return false;
    }
  });
  const [lowBandwidth, setLowBandwidth] = useState(() => {
    try {
      return localStorage.getItem('uems_low_bandwidth') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.toggleAttribute('data-high-contrast', highContrast);
    try {
      localStorage.setItem('uems_high_contrast', String(highContrast));
    } catch {
      // ignore
    }
  }, [highContrast]);

  useEffect(() => {
    try {
      localStorage.setItem('uems_low_bandwidth', String(lowBandwidth));
    } catch {
      // ignore
    }
  }, [lowBandwidth]);

  // Forms
  const [instForm, setInstForm] = useState({
    institutionCode: '',
    name: '',
    institutionType: 'university',
    countryCode: 'ET',
    countryName: 'Ethiopia',
    city: 'Addis Ababa',
    regionId: 'africa' as GlobalRegionId,
    websiteUrl: '',
  });
  const [vcForm, setVcForm] = useState({
    subjectId: '',
    subjectName: '',
    credentialType: 'DigitalCertificate',
    title: 'Global Secondary Completion Certificate',
    regionId: 'africa' as GlobalRegionId,
  });
  const [whForm, setWhForm] = useState({ label: '', targetUrl: 'https://example.org/uems-webhook', topic: 'credential.issued' });
  const [reqForm, setReqForm] = useState({ requestType: 'export', reason: '' });

  const isGlobalAdmin = GLOBAL_ADMINS.has(auth.role);
  const isAdmin = ADMINS.has(auth.role);
  const isStaff = STAFF.has(auth.role);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const loadAll = useCallback(async () => {
    try {
      const headers = authHeaders();
      const [ovRes, regRes, instRes, anRes] = await Promise.all([
        fetch('/api/global-network/overview', { headers }),
        fetch('/api/global-network/regions', { headers }),
        fetch('/api/global-network/institutions', { headers }),
        fetch('/api/global-network/analytics/summary', { headers }),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (regRes.ok) {
        const d = await regRes.json();
        setRegions(d.regions || []);
      }
      if (instRes.ok) {
        const d = await instRes.json();
        setInstitutions(d.institutions || []);
      }
      if (anRes.ok) setAnalytics(await anRes.json());

      if (token) {
        const [credRes, privRes] = await Promise.all([
          fetch('/api/global-network/credentials', { headers }),
          fetch('/api/global-network/privacy/consent', { headers }),
        ]);
        if (credRes.ok) {
          const d = await credRes.json();
          setCredentials(d.credentials || []);
        }
        if (privRes.ok) {
          const d = await privRes.json();
          setConsent(d.consent || null);
          setRetentionRequests(d.retentionRequests || []);
        }
        if (isAdmin) {
          const whRes = await fetch('/api/global-network/webhooks', { headers });
          if (whRes.ok) {
            const d = await whRes.json();
            setWebhooks(d.webhooks || []);
          }
        }
      }
    } catch {
      setFeedback({ type: 'err', text: 'Unable to load UEMS ∞ GLOBAL telemetry.' });
    }
  }, [authHeaders, token, isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const stu = workspace?.students?.[0];
    if (stu && !vcForm.subjectId) {
      setVcForm((prev) => ({ ...prev, subjectId: stu.id, subjectName: stu.fullName }));
    }
  }, [workspace?.students, vcForm.subjectId]);

  const callMutate = async (
    url: string,
    method: 'POST' | 'PUT' | 'DELETE',
    body: Record<string, unknown> | undefined,
    successMsg: string,
  ) => {
    if (!auth.authenticated || !token) {
      onRequireAuth();
      return null;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || `Request failed (${res.status}).` });
        return null;
      }
      setFeedback({ type: 'ok', text: successMsg });
      await loadAll();
      onRefresh();
      return data;
    } catch {
      setFeedback({ type: 'err', text: 'Network error calling UEMS ∞ GLOBAL API.' });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const inspectEndpoint = async (endpoint: string) => {
    setBusy(true);
    setInteropPreview('');
    try {
      const res = await fetch(endpoint, { headers: authHeaders() });
      const data = await res.json();
      setInteropPreview(JSON.stringify(data, null, 2));
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || `HTTP ${res.status}` });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Could not reach interoperability endpoint.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportMyData = async () => {
    if (!auth.authenticated || !token) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/global-network/privacy/export-me', { headers: authHeaders() });
    if (!res.ok) {
      setFeedback({ type: 'err', text: 'Could not generate personal data export.' });
      return;
    }
    const json = await res.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uems-global-privacy-export-${auth.username || 'user'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'ok', text: 'Personal data export bundle downloaded.' });
  };

  const handleVerifyCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyResult(null);
    const res = await fetch('/api/global-network/credentials/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credentialCode: verifyCode.trim() }),
    });
    const data = await res.json();
    setVerifyResult({
      valid: Boolean(data.valid),
      signatureValid: Boolean(data.signatureValid),
      revoked: Boolean(data.revoked),
      reason: data.reason || data.error || 'Verification completed.',
    });
  };

  const filteredInstitutions = institutions.filter((inst) =>
    !instFilter.trim()
      ? true
      : `${inst.name} ${inst.institutionCode} ${inst.countryName} ${inst.city} ${inst.regionId}`
          .toLowerCase()
          .includes(instFilter.toLowerCase()),
  );

  return (
    <section
      aria-label="UEMS Global Network"
      className={`space-y-5 ${highContrast ? 'contrast-125' : ''}`}
    >
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {t('globalNetwork.title')}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('globalNetwork.subtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHighContrast((v) => !v)}
              aria-pressed={highContrast}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                highContrast
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              <Contrast className="h-3.5 w-3.5" />
              {t('globalNetwork.highContrast')}
            </button>
            <button
              type="button"
              onClick={() => setLowBandwidth((v) => !v)}
              aria-pressed={lowBandwidth}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                lowBandwidth
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              {t('globalNetwork.lowBandwidth')}
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Global Regions</div>
            <div className="font-mono text-lg font-semibold tabular-nums">{overview?.totals?.regionsConfigured ?? 7}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Directory Institutions</div>
            <div className="font-mono text-lg font-semibold tabular-nums">{overview?.totals?.institutionsTotal ?? institutions.length}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Countries</div>
            <div className="font-mono text-lg font-semibold tabular-nums">{overview?.totals?.countriesRepresented ?? 0}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
            <div className="text-[11px] text-slate-500">Signed Credentials</div>
            <div className="font-mono text-lg font-semibold tabular-nums">{overview?.totals?.verifiableCredentialsActive ?? 0}</div>
          </div>
        </div>

        {overview?.runtimeDisclosure && !lowBandwidth && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            {overview.runtimeDisclosure}
          </p>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss notification">
            ×
          </button>
        </div>
      )}

      {/* Tabs */}
      <nav aria-label="Global ecosystem sections" className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {TABS.map(({ id, labelKey, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            aria-current={activeTab === id ? 'page' : undefined}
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
      </nav>

      {/* TAB 1: 7 DIVISIONS & 20 AI ROLES */}
      {activeTab === 'divisions' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(overview?.divisions || []).map((div) => (
              <button
                key={div.code}
                type="button"
                onClick={() => {
                  if (div.code === 'D') setActiveTab('institutions');
                  else if (div.code === 'E') setActiveTab('credentials');
                  else onNavigate(div.moduleKey);
                }}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    Division {div.code}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">{div.capabilitiesCount} services</span>
                </div>
                <div className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {div.name}
                </div>
                <p className="mt-1 text-xs text-slate-500">{div.summary}</p>
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Bot className="h-4 w-4 text-emerald-600" />
              20 Global AI Roles → Live Gemini Engine (/api/ai/assist)
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(overview?.aiRoles || []).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate('ai-assistant')}
                  className="rounded-lg border border-slate-200 p-2.5 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-950"
                >
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {r.id}. {r.name}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">{r.taskType}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 7 SOVEREIGN REGIONS */}
      {activeTab === 'regions' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {regions.map((reg) => (
            <div key={reg.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{reg.displayName}</h4>
                  <div className="text-xs text-slate-500">{reg.primaryHub}</div>
                </div>
                <span className={`font-mono text-[10px] font-semibold uppercase ${
                  reg.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'
                }`}>
                  {reg.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{reg.dataResidencyPolicy}</p>
              <div className="mt-3 flex flex-wrap gap-3 font-mono text-[11px] text-slate-500 tabular-nums">
                <span>Institutions: {reg.institutionCount}</span>
                <span>Target RTO: {reg.targetRtoMinutes}m</span>
                <span>Target RPO: {reg.targetRpoMinutes}m</span>
                <span>Target SLA: {reg.targetAvailabilityPct}%</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                <span className="text-slate-500">
                  Cross-region exchange: <strong>{reg.crossRegionExchange ? 'Enabled' : 'Restricted'}</strong>
                </span>
                {isGlobalAdmin && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void callMutate(
                        `/api/global-network/regions/${reg.id}`,
                        'PUT',
                        { crossRegionExchange: !reg.crossRegionExchange },
                        `Updated cross-region policy for ${reg.displayName}.`,
                      )
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Toggle Exchange
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: GLOBAL INSTITUTIONAL DIRECTORY */}
      {activeTab === 'institutions' && (
        <div className="space-y-4">
          {isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await callMutate('/api/global-network/institutions', 'POST', instForm, 'Institution added to global directory.');
                if (res) {
                  setInstForm({ institutionCode: '', name: '', institutionType: 'university', countryCode: 'ET', countryName: 'Ethiopia', city: 'Addis Ababa', regionId: 'africa', websiteUrl: '' });
                }
              }}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <input value={instForm.institutionCode} onChange={(e) => setInstForm({ ...instForm, institutionCode: e.target.value })} placeholder="Code (e.g. KE- Strathmore-1)" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
              <input value={instForm.name} onChange={(e) => setInstForm({ ...instForm, name: e.target.value })} placeholder="Institution name" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
              <input value={instForm.countryCode} onChange={(e) => setInstForm({ ...instForm, countryCode: e.target.value })} placeholder="ISO (ET/KE/DE)" maxLength={3} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs uppercase dark:border-slate-700 dark:bg-slate-950" required />
              <input value={instForm.countryName} onChange={(e) => setInstForm({ ...instForm, countryName: e.target.value })} placeholder="Country name" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
              <input value={instForm.city} onChange={(e) => setInstForm({ ...instForm, city: e.target.value })} placeholder="City" className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
              <select value={instForm.regionId} onChange={(e) => setInstForm({ ...instForm, regionId: e.target.value as GlobalRegionId })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                {REGION_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={instForm.institutionType} onChange={(e) => setInstForm({ ...instForm, institutionType: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value="school">School</option>
                <option value="college">College</option>
                <option value="university">University</option>
                <option value="tvet">TVET</option>
                <option value="research_center">Research Center</option>
                <option value="ministry">Ministry / Authority</option>
              </select>
              <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                + Register Institution
              </button>
            </form>
          )}

          <input
            type="search"
            value={instFilter}
            onChange={(e) => setInstFilter(e.target.value)}
            placeholder="Filter global institutions by name, code, country, city, or region..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Institution</th>
                  <th className="px-4 py-2.5">Country / Region</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInstitutions.map((inst) => (
                  <tr key={inst.id}>
                    <td className="px-4 py-3 font-mono">{inst.institutionCode}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {inst.name}
                      <div className="text-[11px] font-normal text-slate-500">{inst.institutionType} · {inst.city}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{inst.countryName} ({inst.regionId})</td>
                    <td className="px-4 py-3 font-mono uppercase">{inst.verificationStatus}</td>
                    <td className="px-4 py-3 text-right">
                      {isGlobalAdmin && inst.verificationStatus !== 'verified' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void callMutate(`/api/global-network/institutions/${inst.id}/verify`, 'POST', { status: 'verified' }, `${inst.institutionCode} verified.`)}
                          className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap shrink-0"
                        >
                          Verify
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: VERIFIABLE DIGITAL CREDENTIALS */}
      {activeTab === 'credentials' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {isStaff && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const data = await callMutate('/api/global-network/credentials/issue', 'POST', vcForm, 'Signed verifiable credential issued.');
                  if (data?.credential?.credentialCode) setVerifyCode(data.credential.credentialCode);
                }}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h4 className="text-sm font-semibold">Issue HMAC-SHA256 Verifiable Credential</h4>
                <div className="grid grid-cols-2 gap-2">
                  <input value={vcForm.subjectId} onChange={(e) => setVcForm({ ...vcForm, subjectId: e.target.value })} placeholder="Subject ID" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                  <input value={vcForm.subjectName} onChange={(e) => setVcForm({ ...vcForm, subjectName: e.target.value })} placeholder="Recipient full name" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                  <select value={vcForm.credentialType} onChange={(e) => setVcForm({ ...vcForm, credentialType: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                    <option value="DigitalCertificate">DigitalCertificate</option>
                    <option value="DigitalDiploma">DigitalDiploma</option>
                    <option value="DigitalTranscript">DigitalTranscript</option>
                    <option value="EducationPassport">EducationPassport</option>
                    <option value="StudentDigitalID">StudentDigitalID</option>
                    <option value="TeacherDigitalID">TeacherDigitalID</option>
                  </select>
                  <select value={vcForm.regionId} onChange={(e) => setVcForm({ ...vcForm, regionId: e.target.value as GlobalRegionId })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                    {REGION_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <input value={vcForm.title} onChange={(e) => setVcForm({ ...vcForm, title: e.target.value })} placeholder="Credential title" className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                </div>
                <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                  Sign &amp; Issue Credential
                </button>
              </form>
            )}

            <form onSubmit={handleVerifyCredential} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-semibold">Public Cryptographic Credential Verification</h4>
              <input value={verifyCode} onChange={(e) => setVerifyCode(e.target.value)} placeholder="Enter credential code (e.g. UEMS-VC-XXXXXXXX)" className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-950" required />
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white">
                Verify Signature
              </button>
              {verifyResult && (
                <div className={`rounded-lg border p-2.5 text-xs ${
                  verifyResult.valid
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300'
                }`}>
                  <strong>{verifyResult.valid ? 'VALID' : 'INVALID / REVOKED'}:</strong> {verifyResult.reason}
                </div>
              )}
            </form>
          </div>

          <div className="space-y-2">
            {credentials.map((vc) => (
              <div key={vc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{vc.credentialCode} · {vc.credentialType}</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{vc.title} — {vc.subjectName}</div>
                  <div className="font-mono text-[10px] text-slate-500">sig: {vc.signatureHex.slice(0, 24)}… · status: {vc.status}</div>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setVerifyCode(vc.credentialCode)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700">
                    Check
                  </button>
                  {isAdmin && vc.status === 'active' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void callMutate(`/api/global-network/credentials/${vc.id}/revoke`, 'POST', { reason: 'Revoked via Global Credential Registry' }, `${vc.credentialCode} revoked.`)}
                      className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs text-rose-700 dark:border-rose-800 dark:text-rose-300"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: INTEROPERABILITY API & WEBHOOKS */}
      {activeTab === 'interop' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="mb-3 text-sm font-semibold">Live Interoperability Standards Explorer</h4>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void inspectEndpoint('/api/global-network/openapi.json')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">OpenAPI 3.1 Spec</button>
              <button type="button" onClick={() => void inspectEndpoint('/api/global-network/lti/metadata')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">LTI 1.3 Metadata</button>
              <button type="button" onClick={() => void inspectEndpoint('/api/global-network/oneroster/orgs')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">OneRoster v1.1 Orgs</button>
              <button type="button" onClick={() => void inspectEndpoint('/api/global-network/oneroster/users')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">OneRoster v1.1 Users</button>
            </div>
            {interopPreview && (
              <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                {interopPreview}
              </pre>
            )}
          </div>

          {isAdmin && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-semibold">SSRF-Protected HTTPS Webhooks</h4>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await callMutate(
                    '/api/global-network/webhooks',
                    'POST',
                    { label: whForm.label, targetUrl: whForm.targetUrl, eventTopics: [whForm.topic] },
                    'Webhook registered.',
                  );
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-4"
              >
                <input value={whForm.label} onChange={(e) => setWhForm({ ...whForm, label: e.target.value })} placeholder="Integration label" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                <input value={whForm.targetUrl} onChange={(e) => setWhForm({ ...whForm, targetUrl: e.target.value })} placeholder="https://partner.edu/webhook" className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
                <select value={whForm.topic} onChange={(e) => setWhForm({ ...whForm, topic: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                  <option value="credential.issued">credential.issued</option>
                  <option value="credential.revoked">credential.revoked</option>
                  <option value="institution.verified">institution.verified</option>
                  <option value="student.enrolled">student.enrolled</option>
                  <option value="attendance.verified">attendance.verified</option>
                  <option value="region.status_changed">region.status_changed</option>
                </select>
                <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Add Webhook</button>
              </form>
              <div className="space-y-1.5 text-xs">
                {webhooks.map((w) => (
                  <div key={w.id} className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                    <span><strong>{w.label}</strong> · <span className="font-mono text-slate-500">{w.targetUrl}</span> ({w.eventTopics.join(', ')})</span>
                    <button type="button" onClick={() => void callMutate(`/api/global-network/webhooks/${w.id}`, 'DELETE', undefined, 'Webhook deleted.')} className="text-rose-600" aria-label="Delete webhook">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: PRIVACY, CONSENT & MINOR PROTECTION */}
      {activeTab === 'privacy' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-sm font-semibold">Consent, Residency &amp; Minor Protection</h4>
            {!auth.authenticated ? (
              <p className="text-xs text-slate-500">Sign in to manage personal consent flags and export your data.</p>
            ) : consent ? (
              <>
                <div className="space-y-2 text-xs">
                  {([
                    ['allowAiPersonalization', 'Allow AI personalized study recommendations'],
                    ['allowAnonymizedAnalytics', 'Allow anonymized aggregated analytics'],
                    ['allowResearchAggregation', 'Allow de-identified academic research inclusion'],
                    ['allowCrossRegionExchange', 'Allow cross-region credential exchange'],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={consent[key]}
                        onChange={(e) => {
                          const next = { ...consent, [key]: e.target.checked };
                          setConsent(next);
                          void callMutate('/api/global-network/privacy/consent', 'PUT', next as unknown as Record<string, unknown>, 'Consent updated.');
                        }}
                      />
                    </label>
                  ))}
                </div>
                <button type="button" onClick={() => void handleExportMyData()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">
                  <Download className="h-3.5 w-3.5" />
                  Export My Personal Data (JSON)
                </button>
              </>
            ) : null}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-sm font-semibold">Data Subject Requests (GDPR / Sovereignty)</h4>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await callMutate('/api/global-network/privacy/retention-requests', 'POST', reqForm, 'Data request submitted.');
                if (res) setReqForm({ requestType: 'export', reason: '' });
              }}
              className="space-y-2"
            >
              <select value={reqForm.requestType} onChange={(e) => setReqForm({ ...reqForm, requestType: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value="export">Data Export</option>
                <option value="correction">Record Correction</option>
                <option value="residency_transfer">Regional Residency Transfer</option>
                <option value="erasure">Erasure / Retention Review</option>
              </select>
              <textarea rows={2} value={reqForm.reason} onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })} placeholder="Describe your request..." className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" required />
              <button disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Submit Request</button>
            </form>
            <div className="space-y-1.5 text-xs">
              {retentionRequests.slice(0, 6).map((r) => (
                <div key={r.id} className="flex items-center justify-between border-b border-slate-100 pb-1 dark:border-slate-800">
                  <span>{r.requestType} — {r.reason}</span>
                  <span className="font-mono text-[10px] uppercase text-emerald-700 dark:text-emerald-400">{r.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: ANONYMIZED GLOBAL ANALYTICS */}
      {activeTab === 'analytics' && analytics && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
            <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" />
            {analytics.privacyPolicy}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Region</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Institutions</th>
                  <th className="px-4 py-2.5">Verified</th>
                  <th className="px-4 py-2.5">Active Credentials</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {analytics.byRegion.map((r) => (
                  <tr key={r.regionId}>
                    <td className="px-4 py-3 font-medium">{r.displayName}</td>
                    <td className="px-4 py-3 font-mono uppercase">{r.status.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{r.institutionsCount}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{r.privacySuppressed ? 'Suppressed (<k)' : r.verifiedInstitutions}</td>
                    <td className="px-4 py-3 font-mono tabular-nums">{r.privacySuppressed ? 'Suppressed (<k)' : r.activeCredentials}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
