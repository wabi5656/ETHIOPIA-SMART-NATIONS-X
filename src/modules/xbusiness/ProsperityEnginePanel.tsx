import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  CreditCard,
  DollarSign,
  FileText,
  Lock,
  Play,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { AuthState } from '../../types/uems.ts';
import type { XBusinessMarketplaceListing } from '../../types/behaviourBusiness2050.ts';
import type {
  AiAgentConfig,
  AiApprovalItem,
  AiAuditEvent,
  AiIncidentRecord,
  AiTaskRecord,
  CommissionRule,
  FeatureDeliveryStatus,
  PlatformLedgerEntry,
  ProsperityAdCampaign,
  ProsperityOrderQuote,
  ProsperityPaymentSession,
  ProsperityPayout,
  ProsperityRefund,
  RevenueProduct,
} from '../../types/prosperity.ts';

interface Props {
  mode: 'prosperity' | 'owner' | 'ai-ops';
  auth: AuthState;
  authToken?: string | null;
  listings: XBusinessMarketplaceListing[];
  onRequireAuth: () => void;
}

interface CatalogResponse {
  engineName: string;
  adapterMode: 'SANDBOX';
  noGuaranteedIncomeNotice: string;
  ownerRevenuePolicy: string;
  products: RevenueProduct[];
  commissionRules: { marketplace?: CommissionRule; course?: CommissionRule };
  largeRefundThresholdEtb: number;
  featureStatusMatrix: Array<{ feature: string; status: FeatureDeliveryStatus; note: string }>;
}

interface StatementResponse {
  balance: {
    sellerId: string;
    totalCreditsEtb: number;
    totalDebitsEtb: number;
    netEarnedEtb: number;
    pendingPayoutsEtb: number;
    availableBalanceEtb: number;
    entries: Array<{ id: string; sourceType: string; description: string; creditEtb: number; debitEtb: number; createdAt: string }>;
  };
  subscriptions: Array<{ id: string; planName: string; priceEtb: number; status: string; renewAt: string }>;
  invoices: Array<{ id: string; invoiceNumber: string; purpose: string; amountEtb: number; status: string }>;
  ordersAsBuyer: Array<{ id: string; orderNumber: string; listingTitle: string; buyerTotalEtb: number; paymentStatus: string }>;
  payouts: ProsperityPayout[];
}

interface OwnerDashboardResponse {
  summary: {
    reportingDate: string;
    paymentAdapterMode: 'SANDBOX';
    guaranteeNotice: string;
    grossPlatformRevenueEtb: number;
    revenueByStreamEtb: Record<string, number>;
    refundsEtb: number;
    providerFeesPaidByPlatformEtb: number;
    taxesEtb: number;
    operatingCostsEtb: number;
    netPlatformIncomeEtb: number;
    thirdPartySellerGrossSalesEtb: number;
    sellerPayoutLiabilityEtb: number;
    reconciliationBalanced: boolean;
    activeSubscribersCount: number;
    mrrEtb: number;
    churnRatePct: number;
    openInvoicesCount: number;
    pendingPayoutsCount: number;
    pendingRefundsCount: number;
    pendingAdsCount: number;
    uptimeSeconds: number;
    aiOps: {
      activeAgents: number;
      totalTasks: number;
      completedTasks: number;
      failedTasks: number;
      pendingApprovalsCount: number;
      openIncidentsCount: number;
      monthlyAiSpendEtb: number;
      lastWorkerRunAt: string | null;
      workerRunsCount: number;
    };
  };
  platformLedger: PlatformLedgerEntry[];
  pendingPayouts: ProsperityPayout[];
  pendingRefunds: ProsperityRefund[];
  pendingAds: ProsperityAdCampaign[];
  privacyNotice: string;
}

interface AiOpsOverviewResponse {
  policyVersion: string;
  agents: AiAgentConfig[];
  toolPolicies: Record<string, { level: string; description: string; estimatedCostEtb: number }>;
  tasks: AiTaskRecord[];
  approvals: AiApprovalItem[];
  incidents: AiIncidentRecord[];
  auditEvents: AiAuditEvent[];
  worker: { lastWorkerRunAt: string | null; workerRunsCount: number };
}

const STATUS_BADGE: Record<FeatureDeliveryStatus, string> = {
  IMPLEMENTED: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  SANDBOX: 'border-blue-300 bg-blue-50 text-blue-800',
  'AWAITING APPROVAL': 'border-amber-300 bg-amber-50 text-amber-800',
  FUTURE: 'border-slate-300 bg-slate-100 text-slate-700',
};

export const ProsperityEnginePanel: React.FC<Props> = ({
  mode,
  auth,
  authToken,
  listings,
  onRequireAuth,
}) => {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [statement, setStatement] = useState<StatementResponse | null>(null);
  const [ownerDash, setOwnerDash] = useState<OwnerDashboardResponse | null>(null);
  const [aiOps, setAiOps] = useState<AiOpsOverviewResponse | null>(null);
  const [pendingCheckout, setPendingCheckout] = useState<ProsperityPaymentSession | null>(null);
  const [quote, setQuote] = useState<ProsperityOrderQuote | null>(null);
  const [selectedListingId, setSelectedListingId] = useState<string>(listings[0]?.id || '');
  const [adTitle, setAdTitle] = useState('');
  const [adBudget, setAdBudget] = useState('500');
  const [costDesc, setCostDesc] = useState('');
  const [costAmount, setCostAmount] = useState('250');
  const [costCategory, setCostCategory] = useState('hosting');
  const [payoutAmt, setPayoutAmt] = useState('');
  const [aiTool, setAiTool] = useState('generate_owner_daily_report');
  const [aiSummary, setAiSummary] = useState('Run daily platform aggregate report');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const isOwner = auth.role === 'national_admin' || auth.role === 'finance';

  const headers = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadAll = useCallback(async () => {
    const catRes = await fetch('/api/prosperity/catalog');
    if (catRes.ok) setCatalog(await catRes.json());

    if (authToken) {
      const stRes = await fetch('/api/prosperity/my-statement', { headers: headers() });
      if (stRes.ok) setStatement(await stRes.json());

      if (isOwner && (mode === 'owner' || mode === 'ai-ops')) {
        const [ownRes, opsRes] = await Promise.all([
          fetch('/api/prosperity/owner/dashboard', { headers: headers() }),
          fetch('/api/ai-ops/overview', { headers: headers() }),
        ]);
        if (ownRes.ok) setOwnerDash(await ownRes.json());
        if (opsRes.ok) setAiOps(await opsRes.json());
      }
    }
  }, [authToken, headers, isOwner, mode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedListingId && listings[0]?.id) setSelectedListingId(listings[0].id);
  }, [listings, selectedListingId]);

  const handleSubscribe = async (planId: string) => {
    if (!authToken) return onRequireAuth();
    setBusy(true);
    setFeedback(null);
    const res = await fetch('/api/prosperity/subscriptions', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ planId }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Subscription failed.' });
    if (d.payment) {
      setPendingCheckout(d.payment);
      setFeedback({ type: 'ok', text: `SANDBOX checkout ready for ${d.subscription.planName}. Confirm via signed webhook below.` });
    } else {
      setFeedback({ type: 'ok', text: `${d.subscription.planName} activated (Free tier).` });
    }
    await loadAll();
  };

  const handlePreviewQuote = async () => {
    if (!selectedListingId) return;
    const res = await fetch('/api/prosperity/orders/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listingId: selectedListingId, quantity: 1 }),
    });
    const d = await res.json();
    if (res.ok) setQuote(d.quote);
    else setFeedback({ type: 'err', text: d.error || 'Could not compute fee quote.' });
  };

  const handleCreateOrder = async () => {
    if (!authToken) return onRequireAuth();
    if (!selectedListingId) return;
    setBusy(true);
    const res = await fetch('/api/prosperity/orders', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ listingId: selectedListingId, quantity: 1 }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Order failed.' });
    setPendingCheckout(d.payment);
    setFeedback({ type: 'ok', text: `Order ${d.order.orderNumber} awaits verified SANDBOX webhook confirmation.` });
    await loadAll();
  };

  const handleSimulateWebhook = async (outcome: 'paid' | 'failed') => {
    if (!authToken || !pendingCheckout) return;
    setBusy(true);
    const res = await fetch('/api/prosperity/sandbox/simulate-webhook', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ paymentId: pendingCheckout.id, outcome }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Webhook simulation failed.' });
    setFeedback({
      type: 'ok',
      text: d.deduplicated
        ? 'Duplicate webhook safely blocked (idempotent — no double ledger entry).'
        : `Signed webhook processed (${outcome.toUpperCase()}) in SANDBOX mode.`,
    });
    if (outcome === 'paid') setPendingCheckout(null);
    await loadAll();
  };

  const handleSubmitAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return onRequireAuth();
    setBusy(true);
    const res = await fetch('/api/prosperity/ads', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ title: adTitle, budgetEtb: Number(adBudget) }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Ad submission failed.' });
    setAdTitle('');
    setPendingCheckout(d.payment);
    setFeedback({ type: 'ok', text: 'Sponsored ad submitted for human approval + SANDBOX checkout.' });
    await loadAll();
  };

  const handlePayoutRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return onRequireAuth();
    const res = await fetch('/api/prosperity/payouts/request', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ amountEtb: Number(payoutAmt) }),
    });
    const d = await res.json();
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Payout request failed.' });
    setPayoutAmt('');
    setFeedback({ type: 'ok', text: 'Payout request queued for human approval.' });
    await loadAll();
  };

  const handleAddCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/prosperity/owner/operating-costs', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ category: costCategory, description: costDesc, amountEtb: Number(costAmount) }),
    });
    const d = await res.json();
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Could not record cost.' });
    setCostDesc('');
    setFeedback({ type: 'ok', text: 'Operating cost recorded and net income reconciled.' });
    await loadAll();
  };

  const handleOwnerDecision = async (url: string, decision: 'approved' | 'rejected') => {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ decision }),
    });
    const d = await res.json();
    if (!res.ok) return setFeedback({ type: 'err', text: d.error || 'Decision failed.' });
    setFeedback({ type: 'ok', text: `Marked ${decision}. Audit trail updated.` });
    await loadAll();
  };

  const handleSubmitAiTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/ai-ops/tasks', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ agentId: 'agent-owner-ops', toolName: aiTool, summary: aiSummary }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'err', text: d.error || `Policy blocked task (${res.status}).` });
    } else {
      setFeedback({ type: 'ok', text: `AI task ${d.task.status} (${d.task.autonomyLevel}).` });
    }
    await loadAll();
  };

  const handleRunWorker = async () => {
    const res = await fetch('/api/ai-ops/worker/run', { method: 'POST', headers: headers() });
    const d = await res.json();
    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: `Worker cycle done: ${d.report.processedCount} processed, ${d.report.recoveredCount} recovered, ${d.report.alertsGenerated} alerts.`,
      });
      await loadAll();
    }
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {pendingCheckout && (
        <div className="rounded-xl border border-blue-300 bg-blue-50 p-4 text-xs text-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-[#0b2d82]">
                <CreditCard className="mr-1 inline h-4 w-4" />
                SANDBOX Hosted Checkout — {pendingCheckout.providerRef} ({pendingCheckout.amountEtb.toLocaleString()} {pendingCheckout.currency})
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                No card PAN/CVV collected. Simulated payment verifies a server-side HMAC-SHA256 webhook with strict idempotency.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void handleSimulateWebhook('paid')} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white">
                Verify Paid Webhook (Sandbox)
              </button>
              <button type="button" disabled={busy} onClick={() => void handleSimulateWebhook('failed')} className="rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white">
                Simulate Failed
              </button>
            </div>
          </div>
        </div>
      )}

      {mode === 'prosperity' && catalog && (
        <div className="space-y-5">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <p className="font-bold">{catalog.engineName} · Mode: {catalog.adapterMode}</p>
            <p className="mt-1">{catalog.ownerRevenuePolicy}</p>
            <p className="mt-1 text-[11px]">{catalog.noGuaranteedIncomeNotice}</p>
          </div>

          <section>
            <h3 className="mb-3 text-sm font-bold text-[#0b2d82]">Subscriptions, Licenses &amp; AI Packages</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {catalog.products.map((p) => (
                <div key={p.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-bold text-slate-900 dark:text-slate-100">{p.name}</h4>
                      <span className="font-mono font-bold text-[#0b2d82]">{p.priceEtb.toLocaleString()} {p.currency}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] uppercase text-slate-500">{p.billingPeriod} · {p.revenueType.replace(/_/g, ' ')}</p>
                    <p className="mt-1.5 text-slate-600 dark:text-slate-300">{p.description}</p>
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                      {p.features.map((f) => <li key={f}>{f}</li>)}
                    </ul>
                  </div>
                  <button type="button" disabled={busy} onClick={() => void handleSubscribe(p.id)} className="mt-3 w-full rounded-lg bg-[#0b2d82] py-1.5 font-semibold text-white">
                    {p.priceEtb === 0 ? 'Activate Free Plan' : 'Start Sandbox Checkout'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]">
                <Receipt className="h-4 w-4" /> Pre-Checkout Fee Disclosure &amp; Fair Split
              </h3>
              <p className="text-[11px] text-slate-500">
                Marketplace commission: <strong>{catalog.commissionRules.marketplace?.ratePct ?? 8}%</strong> · Course platform fee: <strong>{catalog.commissionRules.course?.ratePct ?? 15}%</strong> (always shown before purchase, never retroactive).
              </p>
              <div className="flex flex-wrap gap-2">
                <select value={selectedListingId} onChange={(e) => setSelectedListingId(e.target.value)} className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                  {listings.map((l) => <option key={l.id} value={l.id}>{l.title} — {l.priceEtb.toLocaleString()} ETB</option>)}
                </select>
                <button type="button" onClick={() => void handlePreviewQuote()} className="rounded-lg border border-[#0b2d82] px-3 py-1.5 font-semibold text-[#0b2d82]">Preview Fees</button>
                <button type="button" onClick={() => void handleCreateOrder()} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white">Buy (Sandbox)</button>
              </div>
              {quote && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] space-y-1">
                  <div className="flex justify-between"><span>Item subtotal:</span><strong>{quote.subtotalEtb.toLocaleString()} ETB</strong></div>
                  <div className="flex justify-between"><span>Buyer total (incl. delivery/tax/fee):</span><strong>{quote.buyerTotalEtb.toLocaleString()} ETB</strong></div>
                  <div className="flex justify-between text-[#0b2d82]"><span>Platform commission ({quote.commissionRatePct}%):</span><strong>-{quote.agreedCommissionEtb.toLocaleString()} ETB</strong></div>
                  <div className="flex justify-between text-slate-600"><span>Provider fee ({quote.sellerProviderFeePct}%):</span><strong>-{quote.sellerAssignedProviderFeeEtb.toLocaleString()} ETB</strong></div>
                  <div className="flex justify-between border-t pt-1 text-emerald-800"><span>Seller estimated net settlement:</span><strong>{quote.sellerEstimatedNetEtb.toLocaleString()} ETB</strong></div>
                  <p className="pt-1 text-[10px] text-slate-500">{quote.refundTerms}</p>
                </div>
              )}
            </section>

            <form onSubmit={handleSubmitAd} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]">
                <FileText className="h-4 w-4" /> Sponsored Listing Campaign (No Sensitive Data)
              </h3>
              <input type="text" required value={adTitle} onChange={(e) => setAdTitle(e.target.value)} placeholder="Campaign title (labeled Sponsored)..." className="w-full rounded-lg border border-slate-300 px-3 py-1.5" />
              <div className="flex gap-2">
                <input type="number" min={50} required value={adBudget} onChange={(e) => setAdBudget(e.target.value)} placeholder="Budget ETB" className="w-36 rounded-lg border border-slate-300 px-3 py-1.5" />
                <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-[#0b2d82] py-1.5 font-semibold text-white">Submit for Approval</button>
              </div>
              <p className="text-[11px] text-slate-500">All ads require human approval and never target student records, messages, or national IDs.</p>
            </form>
          </div>

          {statement && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]">
                  <Wallet className="h-4 w-4" /> My Earnings Statement (Tenant Isolated)
                </h3>
                <div className="flex gap-4 font-mono">
                  <span>Net Earned: <strong>{statement.balance.netEarnedEtb.toLocaleString()} ETB</strong></span>
                  <span className="text-emerald-700">Available: <strong>{statement.balance.availableBalanceEtb.toLocaleString()} ETB</strong></span>
                </div>
              </div>
              <form onSubmit={handlePayoutRequest} className="mt-3 flex flex-wrap gap-2">
                <input type="number" min={1} value={payoutAmt} onChange={(e) => setPayoutAmt(e.target.value)} placeholder="Payout amount (ETB)" className="w-44 rounded-lg border border-slate-300 px-3 py-1.5" />
                <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-1.5 font-semibold text-white">Request Payout (Human Approval)</button>
              </form>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-2 font-bold text-[#0b2d82]">Honest Implementation Status Matrix</h3>
            <div className="divide-y divide-slate-100">
              {catalog.featureStatusMatrix.map((row) => (
                <div key={row.feature} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{row.feature}</div>
                    <div className="text-[11px] text-slate-500">{row.note}</div>
                  </div>
                  <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${STATUS_BADGE[row.status]}`}>{row.status}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {mode === 'owner' && (
        !isOwner ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
            <Lock className="mx-auto mb-2 h-5 w-5" />
            Owner Revenue Dashboard requires <strong>national_admin</strong> or <strong>finance</strong> authentication.
          </div>
        ) : !ownerDash ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading owner financial ledger...</div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
              <span><strong>Privacy Guard:</strong> {ownerDash.privacyNotice}</span>
              <button type="button" onClick={() => void loadAll()} className="inline-flex items-center gap-1 rounded border border-emerald-400 bg-white px-2.5 py-1 font-semibold">
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500">Gross Platform Revenue</div><div className="mt-1 font-mono text-xl font-bold text-[#0b2d82]">{ownerDash.summary.grossPlatformRevenueEtb.toLocaleString()} ETB</div></div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><div className="text-[11px] text-emerald-800">Net Platform Income</div><div className="mt-1 font-mono text-xl font-bold text-emerald-900">{ownerDash.summary.netPlatformIncomeEtb.toLocaleString()} ETB</div></div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="text-[11px] text-amber-800">Seller Payout Liability (NOT Revenue)</div><div className="mt-1 font-mono text-xl font-bold text-amber-900">{ownerDash.summary.sellerPayoutLiabilityEtb.toLocaleString()} ETB</div></div>
              <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-[11px] text-slate-500">MRR · Active Subs</div><div className="mt-1 font-mono text-xl font-bold">{ownerDash.summary.mrrEtb.toLocaleString()} · {ownerDash.summary.activeSubscribersCount}</div></div>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <h3 className="mb-2 flex items-center gap-1 font-bold text-[#0b2d82]"><DollarSign className="h-4 w-4" /> Revenue Streams (100% Platform-Owned)</h3>
                <div className="space-y-1">
                  {Object.entries(ownerDash.summary.revenueByStreamEtb).map(([k, v]) => (
                    <div key={k} className="flex justify-between border-b border-slate-100 py-1">
                      <span className="capitalize">{k.replace(/_/g, ' ')}</span>
                      <span className="font-mono font-bold">{v.toLocaleString()} ETB</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 text-rose-700"><span>Refunds / Costs / Tax</span><span className="font-mono">-{(ownerDash.summary.refundsEtb + ownerDash.summary.operatingCostsEtb + ownerDash.summary.taxesEtb + ownerDash.summary.providerFeesPaidByPlatformEtb).toLocaleString()} ETB</span></div>
                </div>
              </div>
              <form onSubmit={handleAddCost} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <h3 className="font-bold text-[#0b2d82]">Record Operating Cost / Tax / Provider Fee</h3>
                <select value={costCategory} onChange={(e) => setCostCategory(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
                  <option value="hosting">Hosting &amp; Infrastructure</option>
                  <option value="ai_inference">AI Inference</option>
                  <option value="provider_fee">Payment Provider Fee</option>
                  <option value="tax">Tax Obligation</option>
                  <option value="support">Support &amp; Operations</option>
                  <option value="staff">Staff</option>
                </select>
                <input type="text" required value={costDesc} onChange={(e) => setCostDesc(e.target.value)} placeholder="Description..." className="w-full rounded-lg border border-slate-300 px-3 py-1.5" />
                <div className="flex gap-2">
                  <input type="number" min={1} required value={costAmount} onChange={(e) => setCostAmount(e.target.value)} className="w-36 rounded-lg border border-slate-300 px-3 py-1.5" />
                  <button type="submit" className="flex-1 rounded-lg bg-[#0b2d82] py-1.5 font-semibold text-white">Record Entry</button>
                </div>
              </form>
            </div>
            {(ownerDash.pendingPayouts.length > 0 || ownerDash.pendingRefunds.length > 0 || ownerDash.pendingAds.length > 0) && (
              <div className="space-y-2 rounded-xl border border-amber-200 bg-white p-4 text-xs">
                <h3 className="font-bold text-amber-900">Human Approval Queue</h3>
                {ownerDash.pendingPayouts.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                    <span><strong>PAYOUT:</strong> {p.sellerName} — {p.amountEtb.toLocaleString()} ETB</span>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => void handleOwnerDecision(`/api/prosperity/payouts/${p.id}/decide`, 'approved')} className="rounded bg-emerald-700 px-2.5 py-1 text-white">Approve</button>
                      <button type="button" onClick={() => void handleOwnerDecision(`/api/prosperity/payouts/${p.id}/decide`, 'rejected')} className="rounded bg-rose-700 px-2.5 py-1 text-white">Reject</button>
                    </div>
                  </div>
                ))}
                {ownerDash.pendingRefunds.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                    <span><strong>REFUND:</strong> {r.amountEtb.toLocaleString()} ETB ({r.reason})</span>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => void handleOwnerDecision(`/api/prosperity/refunds/${r.id}/decide`, 'approved')} className="rounded bg-emerald-700 px-2.5 py-1 text-white">Approve</button>
                      <button type="button" onClick={() => void handleOwnerDecision(`/api/prosperity/refunds/${r.id}/decide`, 'rejected')} className="rounded bg-rose-700 px-2.5 py-1 text-white">Reject</button>
                    </div>
                  </div>
                ))}
                {ownerDash.pendingAds.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                    <span><strong>AD:</strong> {a.title} ({a.budgetEtb.toLocaleString()} ETB)</span>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => void handleOwnerDecision(`/api/prosperity/ads/${a.id}/approve`, 'approved')} className="rounded bg-emerald-700 px-2.5 py-1 text-white">Approve</button>
                      <button type="button" onClick={() => void handleOwnerDecision(`/api/prosperity/ads/${a.id}/approve`, 'rejected')} className="rounded bg-rose-700 px-2.5 py-1 text-white">Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {mode === 'ai-ops' && (
        !isOwner ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
            <Lock className="mx-auto mb-2 h-5 w-5" />
            Autonomous Business AI 24/7 Console requires <strong>national_admin</strong> or <strong>finance</strong> authentication.
          </div>
        ) : !aiOps ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading AI Operations Console...</div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div>
                <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]"><Bot className="h-4 w-4" /> ESN-X Autonomous Business AI 24/7</h3>
                <p className="text-[11px] text-slate-500">Policy v{aiOps.policyVersion} · Worker runs: {aiOps.worker.workerRunsCount} · Open incidents: {aiOps.incidents.filter((i) => i.status === 'open').length}</p>
              </div>
              <button type="button" onClick={() => void handleRunWorker()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white">
                <Play className="h-3.5 w-3.5" /> Run Worker Cycle
              </button>
            </div>
            <form onSubmit={handleSubmitAiTask} className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <select value={aiTool} onChange={(e) => setAiTool(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
                {Object.entries(aiOps.toolPolicies).map(([name, info]) => (
                  <option key={name} value={name}>[{info.level}] {name}</option>
                ))}
              </select>
              <input type="text" value={aiSummary} onChange={(e) => setAiSummary(e.target.value)} className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5" />
              <button type="submit" className="rounded-lg bg-[#0b2d82] px-4 py-1.5 font-semibold text-white">Dispatch Task</button>
            </form>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <h4 className="mb-2 flex items-center gap-1 font-bold text-[#0b2d82]"><Activity className="h-4 w-4" /> AI Agents &amp; Monthly Budgets</h4>
                {aiOps.agents.map((ag) => (
                  <div key={ag.id} className="flex justify-between border-b border-slate-100 py-1.5">
                    <div>
                      <div className="font-semibold">{ag.name}</div>
                      <div className="text-[10px] text-slate-500">{ag.scope}</div>
                    </div>
                    <div className="font-mono text-[11px]">{ag.spentMonthEtb}/{ag.monthlyBudgetEtb} ETB</div>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <h4 className="mb-2 flex items-center gap-1 font-bold text-[#0b2d82]"><ShieldCheck className="h-4 w-4" /> Task Queue &amp; Audit ({aiOps.tasks.length})</h4>
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {aiOps.tasks.map((t) => (
                    <div key={t.id} className="flex justify-between rounded border border-slate-100 p-2">
                      <div>
                        <div className="font-semibold">{t.toolName}</div>
                        <div className="text-[10px] text-slate-500">{t.summary}</div>
                      </div>
                      <span className="font-mono text-[10px] font-bold uppercase">{t.status}</span>
                    </div>
                  ))}
                  {aiOps.tasks.length === 0 && <p className="text-slate-500">No tasks queued yet. Dispatch a task above.</p>}
                </div>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
};
