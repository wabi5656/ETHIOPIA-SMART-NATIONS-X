import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CloudOff,
  FileSignature,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ETHIO_SMART_SUITE_CATALOG,
  SMART_SUITE_CATEGORIES,
  findSmartSuiteTool,
} from '../../data/ethioSmartSuiteCatalog.ts';
import type {
  SmartSuiteCategory,
  SmartSuiteState,
  SmartSuiteToolId,
  SupplyChainBatch,
} from '../../types/ethioSmartSuite.ts';
import type { ModuleKey } from '../../types/uems.ts';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  loadOfflineQueue,
  loadSmartSuiteSnapshot,
  saveSmartSuiteSnapshot,
} from '../../utils/ethioSmartOffline.ts';
import {
  AiSuperAgentPanel,
  DigitalTwinPanel,
  DocumentAiPanel,
  JobMatchAiPanel,
  OpenDataPanel,
  PredictiveIntelligencePanel,
  VoiceUniversalPanel,
  type PredictiveStats,
} from './SmartSuiteClientTools.tsx';

interface EthioSmartSuiteViewProps {
  authToken: string | null;
  userName: string;
  initialToolId?: SmartSuiteToolId | null;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

const EMPTY_STATE: SmartSuiteState = {
  walletDocuments: [],
  queueTickets: [],
  supplyBatches: [],
  businessPlans: [],
  lifeTasks: [],
  oneClickBundles: [],
  climateAlerts: [],
  signedDocuments: [],
  innovationProjects: [],
};

const EMPTY_STATS: PredictiveStats = {
  students: 0,
  teachers: 0,
  schools: 0,
  serviceRequests: 0,
  feedbackTickets: 0,
  auditEvents: 0,
};

export const EthioSmartSuiteView: React.FC<EthioSmartSuiteViewProps> = ({
  authToken,
  userName,
  initialToolId,
  onRequireAuth,
  onNavigate,
}) => {
  const [selectedTool, setSelectedTool] = useState<SmartSuiteToolId>(initialToolId || 'ai-super-agent');
  const [category, setCategory] = useState<'all' | SmartSuiteCategory>('all');
  const [search, setSearch] = useState('');
  const [online, setOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [suiteState, setSuiteState] = useState<SmartSuiteState>(EMPTY_STATE);
  const [stats, setStats] = useState<PredictiveStats>(EMPTY_STATS);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);

  // Forms state
  const [walletTitle, setWalletTitle] = useState('');
  const [walletType, setWalletType] = useState<'Identity Card' | 'Permit' | 'Certificate' | 'Receipt' | 'Health Card' | 'Land/Property Ref' | 'Other'>('Certificate');
  const [walletIssuer, setWalletIssuer] = useState('');
  const [bundleName, setBundleName] = useState('New Business Registration & Tax Readiness');
  const [bpName, setBpName] = useState('');
  const [bpBudget, setBpBudget] = useState('50000');
  const [bpRevenue, setBpRevenue] = useState('25000');
  const [bpCost, setBpCost] = useState('14000');
  const [esignTitle, setEsignTitle] = useState('');
  const [queueCenter, setQueueCenter] = useState('Regional One-Stop Service Center');
  const [queueService, setQueueService] = useState('');
  const [supProduct, setSupProduct] = useState('');
  const [supOrigin, setSupOrigin] = useState('');
  const [climateRegion, setClimateRegion] = useState('');
  const [climateSummary, setClimateSummary] = useState('');
  const [invTitle, setInvTitle] = useState('');
  const [invSummary, setInvSummary] = useState('');
  const [taskTitle, setTaskTitle] = useState('');

  useEffect(() => {
    if (initialToolId) setSelectedTool(initialToolId);
  }, [initialToolId]);

  const refreshQueueCount = useCallback(async () => {
    const q = await loadOfflineQueue();
    setQueuedCount(q.length);
  }, []);

  const loadData = useCallback(async () => {
    const cached = await loadSmartSuiteSnapshot();
    if (cached) {
      setSuiteState(cached.state);
      setLastSavedAt(cached.savedAt);
    }
    await refreshQueueCount();
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const endpoint = authToken ? '/api/smart-suite/state' : '/api/smart-suite/public';
      const res = await fetch(endpoint, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        const nextState: SmartSuiteState = {
          walletDocuments: data.walletDocuments || [],
          queueTickets: data.queueTickets || [],
          supplyBatches: data.supplyBatches || [],
          businessPlans: data.businessPlans || [],
          lifeTasks: data.lifeTasks || [],
          oneClickBundles: data.oneClickBundles || [],
          climateAlerts: data.climateAlerts || [],
          signedDocuments: data.signedDocuments || [],
          innovationProjects: data.innovationProjects || [],
        };
        setSuiteState(nextState);
        if (data.predictiveStats) setStats(data.predictiveStats);
        await saveSmartSuiteSnapshot(nextState);
        setLastSavedAt(new Date().toISOString());
      }
    } catch {
      // stay on offline snapshot cleanly
    }
  }, [authToken, refreshQueueCount]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSyncNow = useCallback(async () => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setSyncing(true);
    setNotice('');
    const result = await flushOfflineQueue(authToken);
    await loadData();
    setSyncing(false);
    setNotice(
      result.synced > 0
        ? `Sync xumurameera: galmeen ${result.synced} sarvariitti mirkanaa’eera.`
        : result.failed > 0
          ? `Galmeen ${result.failed} ammayyuu sync eeggachaa jira.`
          : 'Galmeen offline hundi qulqulluu dha.',
    );
  }, [authToken, loadData, onRequireAuth]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void handleSyncNow();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncNow]);

  const submitSmartAction = async (
    label: string,
    endpoint: string,
    method: 'POST' | 'PATCH',
    body: Record<string, unknown>,
    requiresServerConfirmation: boolean,
  ): Promise<boolean> => {
    setNotice('');
    setError('');
    if (!authToken) {
      onRequireAuth();
      return false;
    }
    if (!navigator.onLine) {
      await enqueueOfflineAction({ label, endpoint, method, body, requiresServerConfirmation });
      await refreshQueueCount();
      setNotice('Offline irratti kuufameera (Pending Sync — hanga sarvariin mirkaneessutti hin xumuramu).');
      return true;
    }
    try {
      const res = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || 'Galmeen hin milkoofne.');
        return false;
      }
      await loadData();
      setNotice(`${label} — sarvarii irratti milkaa’inaan olkaa’ameera.`);
      return true;
    } catch {
      await enqueueOfflineAction({ label, endpoint, method, body, requiresServerConfirmation });
      await refreshQueueCount();
      setNotice('Network waan addaan citeef offline irratti kuufameera (Pending Sync).');
      return true;
    }
  };

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ETHIO_SMART_SUITE_CATALOG.filter((tool) => {
      if (category !== 'all' && tool.category !== category) return false;
      if (!q) return true;
      return `${tool.number} ${tool.name} ${tool.descriptionOm} ${tool.matchingProfile}`.toLowerCase().includes(q);
    });
  }, [category, search]);

  const activeEntry = findSmartSuiteTool(selectedTool) || ETHIO_SMART_SUITE_CATALOG[0];

  const monthlyProfitEst = (Number(bpRevenue) || 0) - (Number(bpCost) || 0);
  const breakEvenMonths = monthlyProfitEst > 0 ? Math.ceil((Number(bpBudget) || 0) / monthlyProfitEst) : null;

  const renderWorkspace = () => {
    // Keep the built-in workspaces reachable. Every catalog item has a related
    // profile target, but the 16 tools below also provide their own interactive
    // workspace and must not be short-circuited into a navigation-only card.
    const hasBuiltInWorkspace = [
      'ai-super-agent',
      'voice-universal',
      'digital-twin',
      'predictive-intelligence',
      'job-match-ai',
      'document-ai',
      'open-data',
      'digital-life-wallet',
      'one-click-life',
      'business-launchpad',
      'trust-esign',
      'smart-queue',
      'supply-chain',
      'climate-disaster',
      'innovation-market',
      'life-command-center',
    ].includes(activeEntry.id);

    if (activeEntry.targetModule && !hasBuiltInWorkspace) {
      return (
        <div className="space-y-4">
          <p className="break-words text-sm font-medium text-slate-900 dark:text-slate-100">
            {activeEntry.descriptionOm}
          </p>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Profile wal-fakkaatu: <span className="text-emerald-800 dark:text-emerald-400">{activeEntry.matchingProfile}</span>
          </p>
          <button
            type="button"
            onClick={() => onNavigate(activeEntry.targetModule!)}
            className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
          >
            <span>Tajaajila Guutuu Bani ({activeEntry.matchingProfile})</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        </div>
      );
    }

    switch (activeEntry.id) {
      case 'ai-super-agent':
        return <AiSuperAgentPanel onNavigate={onNavigate} />;
      case 'voice-universal':
        return <VoiceUniversalPanel onNavigate={onNavigate} />;
      case 'digital-twin':
        return <DigitalTwinPanel />;
      case 'predictive-intelligence':
        return <PredictiveIntelligencePanel stats={stats} />;
      case 'job-match-ai':
        return <JobMatchAiPanel />;
      case 'document-ai':
        return <DocumentAiPanel />;
      case 'open-data':
        return <OpenDataPanel stats={stats} />;

      case 'digital-life-wallet':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Wallet Document Saved',
                  '/api/smart-suite/wallet',
                  'POST',
                  { title: walletTitle, docType: walletType, issuer: walletIssuer },
                  true,
                );
                if (ok) {
                  setWalletTitle('');
                  setWalletIssuer('');
                }
              }}
              className="grid gap-3 sm:grid-cols-3"
            >
              <input
                required
                value={walletTitle}
                onChange={(e) => setWalletTitle(e.target.value)}
                placeholder="Maqaa sanadaa / kaardii"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <select
                value={walletType}
                onChange={(e) => setWalletType(e.target.value as typeof walletType)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option>Identity Card</option>
                <option>Permit</option>
                <option>Certificate</option>
                <option>Receipt</option>
                <option>Health Card</option>
                <option>Land/Property Ref</option>
                <option>Other</option>
              </select>
              <input
                value={walletIssuer}
                onChange={(e) => setWalletIssuer(e.target.value)}
                placeholder="Qaama kenne (optional)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-3 sm:w-fit"
              >
                Waletii Keessatti Olkaa’i
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.walletDocuments.map((doc) => (
                <div key={doc.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{doc.title}</p>
                    <span className="font-mono text-[11px] font-bold text-amber-800 dark:text-amber-400">
                      {doc.verifiedByGovernment ? 'GOV VERIFIED' : 'LOCAL RECORD (UNVERIFIED)'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {doc.docType} · {doc.issuer} · Ref: {doc.referenceNumber}
                  </p>
                </div>
              ))}
              {suiteState.walletDocuments.length === 0 && (
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Sanada dhuunfaa ilaaluu fi olkaa’uuf gara akkaawuntii keetti seeni.
                </p>
              )}
            </div>
          </div>
        );

      case 'one-click-life':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
                'New Business Registration & Tax Readiness',
                'Student Transfer & Transcript Bundle',
                'Health & Emergency Preparedness Pack',
              ].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBundleName(b)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    bundleName === b
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                void submitSmartAction(
                  'One-Click Service Bundle',
                  '/api/smart-suite/one-click',
                  'POST',
                  { bundleName, stepsCompleted: ['Checklist reviewed', 'Draft prepared'], totalSteps: 4 },
                  true,
                )
              }
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              Tartiiba Tajaajilaa Qopheessi (Pending Agency Confirmation)
            </button>
            <div className="space-y-2">
              {suiteState.oneClickBundles.map((b) => (
                <div key={b.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{b.bundleName}</p>
                  <p className="mt-0.5 text-xs font-medium text-amber-800 dark:text-amber-400">
                    Status: {b.status} · {b.stepsCompleted.length}/{b.totalSteps} steps
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'business-launchpad':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Business Plan Saved',
                  '/api/smart-suite/business-plans',
                  'POST',
                  {
                    businessName: bpName,
                    startupBudgetEtb: Number(bpBudget),
                    monthlyRevenueTargetEtb: Number(bpRevenue),
                    monthlyCostEstimateEtb: Number(bpCost),
                  },
                  false,
                );
                if (ok) setBpName('');
              }}
              className="grid gap-3 sm:grid-cols-2"
            >
              <input
                required
                value={bpName}
                onChange={(e) => setBpName(e.target.value)}
                placeholder="Maqaa daldalaa"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                value={bpBudget}
                onChange={(e) => setBpBudget(e.target.value)}
                placeholder="Kaappitaala jalqabaa (ETB)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                value={bpRevenue}
                onChange={(e) => setBpRevenue(e.target.value)}
                placeholder="Galii ji’aa tilmaamame (ETB)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                type="number"
                value={bpCost}
                onChange={(e) => setBpCost(e.target.value)}
                placeholder="Baasii ji’aa tilmaamame (ETB)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 sm:col-span-2">
                Bu’aa Ji’aa (Est.): <span className="font-mono tabular-nums">{monthlyProfitEst.toLocaleString()} ETB</span>
                {breakEvenMonths !== null && (
                  <span> · Yeroo deebii kaappitaalaa: {breakEvenMonths} ji’a</span>
                )}
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-2 sm:w-fit"
              >
                Karoora Daldalaa Olkaa’i
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.businessPlans.map((bp) => (
                <div key={bp.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{bp.businessName}</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    Budget: {bp.startupBudgetEtb.toLocaleString()} ETB · Rev: {bp.monthlyRevenueTargetEtb.toLocaleString()} ETB · Cost: {bp.monthlyCostEstimateEtb.toLocaleString()} ETB
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'trust-esign':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Document Signed (SHA-256)',
                  '/api/smart-suite/esign',
                  'POST',
                  { documentTitle: esignTitle },
                  true,
                );
                if (ok) setEsignTitle('');
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                required
                value={esignTitle}
                onChange={(e) => setEsignTitle(e.target.value)}
                placeholder="Mata duree sanada mallatteeffamu..."
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <FileSignature className="h-4 w-4" />
                Mallattoo SHA-256 Uumi
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.signedDocuments.map((rec) => (
                <div key={rec.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{rec.documentTitle}</p>
                  <p className="mt-1 break-all font-mono text-[11px] text-slate-800 dark:text-slate-300">
                    QR Ref: {rec.qrCodeRef} · Signer: {rec.signerName} · SHA-256: {rec.signatureHash}
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'smart-queue':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Queue Ticket Created',
                  '/api/smart-suite/queue',
                  'POST',
                  { centerName: queueCenter, serviceType: queueService },
                  true,
                );
                if (ok) setQueueService('');
              }}
              className="grid gap-3 sm:grid-cols-2"
            >
              <input
                required
                value={queueCenter}
                onChange={(e) => setQueueCenter(e.target.value)}
                placeholder="Maqaa waajjiraa"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                required
                value={queueService}
                onChange={(e) => setQueueService(e.target.value)}
                placeholder="Gosa tajaajilaa (fknf: ID, Permit)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-2 sm:w-fit"
              >
                Tikkeettii Tartiibaa (E-XXX) Baasi
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.queueTickets.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div>
                    <p className="text-sm font-bold text-slate-950 dark:text-slate-100">
                      <span className="font-mono text-emerald-800 dark:text-emerald-400">{t.ticketNumber}</span> · {t.serviceType}
                    </p>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{t.centerName}</p>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-200">
                    ~{t.estimatedWaitMin} min
                  </span>
                </div>
              ))}
            </div>
          </div>
        );

      case 'supply-chain': {
        const stages: SupplyChainBatch['stage'][] = ['production', 'warehouse', 'transport', 'retail', 'delivered'];
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Supply Batch Added',
                  '/api/smart-suite/supply-chain',
                  'POST',
                  { productName: supProduct, originFarmOrFactory: supOrigin },
                  false,
                );
                if (ok) {
                  setSupProduct('');
                  setSupOrigin('');
                }
              }}
              className="grid gap-3 sm:grid-cols-2"
            >
              <input
                required
                value={supProduct}
                onChange={(e) => setSupProduct(e.target.value)}
                placeholder="Maqaa oomishaa (fknf: Buna, Qamadii)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <input
                required
                value={supOrigin}
                onChange={(e) => setSupOrigin(e.target.value)}
                placeholder="Madda oomishaa (Qonna / Warshaa)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-2 sm:w-fit"
              >
                Oomisha Hordoffii Jalqabi
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.supplyBatches.map((b) => (
                <div key={b.id} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-950 dark:text-slate-100">
                      <span className="font-mono text-emerald-800 dark:text-emerald-400">{b.batchCode}</span> · {b.productName}
                    </p>
                    <span className="text-xs font-bold uppercase text-slate-900 dark:text-slate-200">{b.stage}</span>
                  </div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {b.originFarmOrFactory} → {b.currentLocation}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {stages.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          void submitSmartAction(
                            `Batch ${b.batchCode} -> ${st}`,
                            `/api/smart-suite/supply-chain/${b.id}`,
                            'PATCH',
                            { stage: st },
                            false,
                          )
                        }
                        className={`rounded border px-2 py-1 text-[11px] font-bold uppercase ${
                          b.stage === st
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'climate-disaster':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Climate Advisory Shared',
                  '/api/smart-suite/climate',
                  'POST',
                  { region: climateRegion, summary: climateSummary },
                  true,
                );
                if (ok) {
                  setClimateRegion('');
                  setClimateSummary('');
                }
              }}
              className="space-y-3"
            >
              <input
                required
                value={climateRegion}
                onChange={(e) => setClimateRegion(e.target.value)}
                placeholder="Naannoo / Godina"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <textarea
                required
                rows={2}
                value={climateSummary}
                onChange={(e) => setClimateSummary(e.target.value)}
                placeholder="Odeeffannoo haala qilleensaa ykn qophii balaa..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Gabaasa Hawaasaa Qoodi (Unverified)
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.climateAlerts.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{a.region} · {a.alertType}</p>
                    <span className="font-mono text-[11px] font-bold text-amber-800 dark:text-amber-400">
                      {a.officialVerified ? 'OFFICIAL' : 'UNVERIFIED SOURCE'}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-xs font-medium text-slate-800 dark:text-slate-200">{a.summary}</p>
                  <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">{a.sourceAgency}</p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'innovation-market':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Innovation Project Posted',
                  '/api/smart-suite/innovation',
                  'POST',
                  { title: invTitle, summary: invSummary, builderName: userName },
                  false,
                );
                if (ok) {
                  setInvTitle('');
                  setInvSummary('');
                }
              }}
              className="space-y-3"
            >
              <input
                required
                value={invTitle}
                onChange={(e) => setInvTitle(e.target.value)}
                placeholder="Maqaa pirojektii / App / API kalaqaa"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <textarea
                rows={2}
                value={invSummary}
                onChange={(e) => setInvSummary(e.target.value)}
                placeholder="Faayidaa fi ibsa gabaabaa..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Kalaqa Kee Galmeessi
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.innovationProjects.map((p) => (
                <div key={p.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{p.title}</p>
                  <p className="mt-1 break-words text-xs font-medium text-slate-800 dark:text-slate-200">{p.summary}</p>
                  <p className="mt-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {p.builderName} · {p.category}
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'life-command-center':
        return (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitSmartAction(
                  'Life Task Added',
                  '/api/smart-suite/life-tasks',
                  'POST',
                  { title: taskTitle },
                  false,
                );
                if (ok) setTaskTitle('');
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Hojii guyyaa / beellama / yaadachiisa haaraa..."
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Dabali
              </button>
            </form>
            <div className="space-y-2">
              {suiteState.lifeTasks.map((t) => (
                <label
                  key={t.id}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                >
                  <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-950 dark:text-slate-100">
                    <input
                      type="checkbox"
                      checked={t.completed}
                      onChange={(e) =>
                        void submitSmartAction(
                          'Task Updated',
                          `/api/smart-suite/life-tasks/${t.id}`,
                          'PATCH',
                          { completed: e.target.checked },
                          false,
                        )
                      }
                      className="h-4 w-4 shrink-0 accent-emerald-700"
                    />
                    <span className={`break-words ${t.completed ? 'line-through opacity-60' : ''}`}>{t.title}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-slate-700 dark:text-slate-300">{t.dueDate}</span>
                </label>
              ))}
            </div>
          </div>
        );

      default:
        return (
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{activeEntry.descriptionOm}</p>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Rural Offline Sync Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-950 dark:text-white">
              <Sparkles className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="break-words">ETHIO SMART SUITE (25)</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Tajaajiloota 25 magaalaadhaa hanga baadiyaa bakka network hin jirretti illee hojjechuu danda’an. Galmeen offline irratti kuufame hanga sarvariin mirkaneessutti hin xumuramu.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold ${
                online
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {online ? 'ONLINE' : 'OFFLINE MODE'}
            </span>
            <button
              type="button"
              onClick={() => void handleSyncNow()}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sync Now ({queuedCount})</span>
            </button>
          </div>
        </div>
        {lastSavedAt && (
          <p className="mt-2 flex items-center gap-1.5 font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300">
            <CloudOff className="h-3.5 w-3.5 shrink-0" />
            Offline Snapshot: {new Date(lastSavedAt).toLocaleString()}
          </p>
        )}
      </div>

      {/* Notices */}
      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {/* Active Tool Workspace */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[11px] font-bold uppercase text-emerald-800 dark:text-emerald-400">
              #{activeEntry.number} · {activeEntry.matchingProfile}
            </p>
            <h2 className="mt-0.5 break-words text-base font-extrabold text-slate-950 dark:text-white">
              {activeEntry.name}
            </h2>
            <p className="mt-1 break-words text-xs font-medium text-slate-800 dark:text-slate-200">
              {activeEntry.descriptionOm}
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] font-bold uppercase text-slate-800 dark:text-slate-200">
            {activeEntry.status.replace('_', ' ')}
          </span>
        </div>
        {activeEntry.honestyNote && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs font-semibold text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{activeEntry.honestyNote}</span>
          </div>
        )}
        {renderWorkspace()}
      </div>

      {/* Filter & 25-Module Directory */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-600 dark:text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tajaajila 1–25 barbaadi..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-950 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
              category === 'all'
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
            }`}
          >
            Hunda (25)
          </button>
          {SMART_SUITE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                category === c.id
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
              }`}
            >
              {c.labelOm}
            </button>
          ))}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTools.map((tool) => {
            const active = tool.id === activeEntry.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  setSelectedTool(tool.id);
                  setNotice('');
                  setError('');
                }}
                className={`flex h-full flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-emerald-700 bg-emerald-50/90 dark:border-emerald-500 dark:bg-emerald-950/40'
                    : 'border-slate-200 bg-slate-50/60 hover:border-emerald-500 hover:bg-white dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-900'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold tabular-nums text-emerald-800 dark:text-emerald-400">
                    #{tool.number}
                  </span>
                  <span className="truncate text-[10px] font-bold uppercase text-slate-700 dark:text-slate-300">
                    {tool.matchingProfile}
                  </span>
                </div>
                <p className="mt-1 break-words text-sm font-extrabold text-slate-950 dark:text-white">
                  {tool.name}
                </p>
                <p className="mt-1 break-words text-xs font-medium text-slate-800 dark:text-slate-300">
                  {tool.descriptionOm}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
