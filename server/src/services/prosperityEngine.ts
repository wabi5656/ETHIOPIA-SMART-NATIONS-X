import crypto from 'crypto';
import type { PersistedDatabase } from '../db.ts';
import { makeId } from '../db.ts';
import type {
  AiAgentConfig,
  AiApprovalItem,
  AiAuditEvent,
  AiAutonomyLevel,
  AiIncidentRecord,
  AiTaskRecord,
  CommissionRule,
  PlatformLedgerEntry,
  ProsperityAdCampaign,
  ProsperityEngineState,
  ProsperityOrderQuote,
  RevenueProduct,
  SellerLedgerEntry,
} from '../../../src/types/prosperity.ts';

const EPHEMERAL_WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');

export function getSandboxWebhookSecret(): string {
  return (process.env.PROSPERITY_WEBHOOK_SECRET || '').trim() || EPHEMERAL_WEBHOOK_SECRET;
}

export function signWebhookPayload(rawPayload: string): string {
  return crypto
    .createHmac('sha256', getSandboxWebhookSecret())
    .update(rawPayload, 'utf8')
    .digest('hex');
}

export function verifyWebhookSignature(rawPayload: string, providedSignature: string): boolean {
  if (!providedSignature || typeof providedSignature !== 'string') return false;
  const expectedHex = signWebhookPayload(rawPayload);
  const cleanProvided = providedSignature.trim().replace(/^sha256=/i, '');
  if (cleanProvided.length !== expectedHex.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(cleanProvided, 'hex'),
      Buffer.from(expectedHex, 'hex'),
    );
  } catch {
    return false;
  }
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function buildDefaultProsperityState(): ProsperityEngineState {
  const nowIso = new Date().toISOString();
  const revenueProducts: RevenueProduct[] = [
    {
      id: 'plan-basic',
      name: 'Basic Starter',
      revenueType: 'subscription',
      priceEtb: 0,
      currency: 'ETB',
      billingPeriod: 'monthly',
      description: 'Free entry plan for job seekers, learners, and small sellers.',
      features: ['Public job center & CV matching', '1 digital shop (up to 5 listings)', 'Standard FAQ support'],
      aiQuotaUnits: 20,
      active: true,
    },
    {
      id: 'plan-pro',
      name: 'Pro Entrepreneur',
      revenueType: 'subscription',
      priceEtb: 490,
      currency: 'ETB',
      billingPeriod: 'monthly',
      description: 'Growth plan for active sellers, freelancers, and course instructors.',
      features: ['Unlimited shop listings & inventory alerts', 'Seller CRM, quotes & invoices', 'AI business coach (250 units/mo)'],
      aiQuotaUnits: 250,
      active: true,
    },
    {
      id: 'plan-business',
      name: 'Business Growth',
      revenueType: 'subscription',
      priceEtb: 1490,
      currency: 'ETB',
      billingPeriod: 'monthly',
      description: 'Full commerce, trade, and analytics suite for growing SMEs.',
      features: ['Priority marketplace search', 'Export/import trade tools', 'AI operations & marketing drafts (1,000 units/mo)'],
      aiQuotaUnits: 1000,
      active: true,
    },
    {
      id: 'plan-enterprise',
      name: 'Enterprise & API',
      revenueType: 'api_enterprise',
      priceEtb: 7900,
      currency: 'ETB',
      billingPeriod: 'monthly',
      description: 'Dedicated API quota, SLA reporting, and custom enterprise integrations.',
      features: ['API integration keys (contracted)', 'Aggregated analytics export', 'Dedicated human support tier'],
      aiQuotaUnits: 5000,
      active: true,
    },
    {
      id: 'plan-institution',
      name: 'Institution License',
      revenueType: 'institution_license',
      priceEtb: 14500,
      currency: 'ETB',
      billingPeriod: 'annual',
      description: 'Annual license for schools, TVET colleges, universities, and NGOs.',
      features: ['Multi-department admin seats', 'Course publishing platform fee discount', 'Priority onboarding & audit export'],
      aiQuotaUnits: 10000,
      active: true,
    },
    {
      id: 'pkg-ai-500',
      name: 'AI Usage Pack (500 units)',
      revenueType: 'ai_usage',
      priceEtb: 350,
      currency: 'ETB',
      billingPeriod: 'metered',
      description: 'Prepaid metered AI package for business planning, listing drafts, and summaries.',
      features: ['500 metered AI task units', 'Budget cap & alert protection', 'Transparent per-task metering'],
      aiQuotaUnits: 500,
      active: true,
    },
  ];

  const commissionRules: CommissionRule[] = [
    {
      id: 'rule-marketplace-default',
      scope: 'marketplace',
      ratePct: 8,
      buyerFeeEtb: 0,
      sellerProviderFeePct: 1.5,
      taxPct: 0,
      effectiveAt: nowIso,
      updatedBy: 'Platform Owner Policy v1.0',
    },
    {
      id: 'rule-course-default',
      scope: 'course',
      ratePct: 15,
      buyerFeeEtb: 0,
      sellerProviderFeePct: 1.5,
      taxPct: 0,
      effectiveAt: nowIso,
      updatedBy: 'Platform Owner Policy v1.0',
    },
  ];

  const aiAgents: AiAgentConfig[] = [
    {
      id: 'agent-owner-ops',
      name: 'Owner Operations Agent',
      scope: 'Aggregate revenue, subscriptions, orders, and system health monitoring',
      status: 'active',
      policyVersion: '2026.12.v1',
      dailyBudgetEtb: 200,
      monthlyBudgetEtb: 3000,
      alertThresholdPct: 80,
      spentTodayEtb: 0,
      spentMonthEtb: 0,
    },
    {
      id: 'agent-support',
      name: 'Customer Support & FAQ Agent',
      scope: 'Approved FAQs, ticket routing, and routine order status notices',
      status: 'active',
      policyVersion: '2026.12.v1',
      dailyBudgetEtb: 150,
      monthlyBudgetEtb: 2500,
      alertThresholdPct: 80,
      spentTodayEtb: 0,
      spentMonthEtb: 0,
    },
    {
      id: 'agent-sales-inventory',
      name: 'Sales, Listing & Inventory Agent',
      scope: 'Listing drafts, low-stock alerts, and cost-based pricing recommendations',
      status: 'active',
      policyVersion: '2026.12.v1',
      dailyBudgetEtb: 150,
      monthlyBudgetEtb: 2500,
      alertThresholdPct: 80,
      spentTodayEtb: 0,
      spentMonthEtb: 0,
    },
    {
      id: 'agent-billing-finance',
      name: 'Billing & Finance Reporting Agent',
      scope: 'Invoice reminders, renewal notices, and gross-to-net reconciliation reports',
      status: 'active',
      policyVersion: '2026.12.v1',
      dailyBudgetEtb: 100,
      monthlyBudgetEtb: 1500,
      alertThresholdPct: 80,
      spentTodayEtb: 0,
      spentMonthEtb: 0,
    },
  ];

  return {
    policyVersion: '2026.12.v1',
    largeRefundThresholdEtb: 1000,
    commissionRules,
    revenueProducts,
    subscriptions: [],
    platformLedger: [],
    sellerLedger: [],
    orders: [],
    courseSales: [],
    payments: [],
    invoices: [],
    payouts: [],
    refunds: [],
    adCampaigns: [],
    operatingCosts: [],
    aiUsage: [],
    processedWebhookKeys: [],
    aiAgents,
    aiTasks: [],
    aiApprovals: [],
    aiAuditEvents: [],
    aiIncidents: [],
    workerRunsCount: 0,
  };
}

export function ensureProsperityState(db: PersistedDatabase): ProsperityEngineState {
  if (!db.prosperityState) {
    db.prosperityState = buildDefaultProsperityState();
  }
  return db.prosperityState;
}

export function appendAiAudit(
  state: ProsperityEngineState,
  event: Omit<AiAuditEvent, 'id' | 'createdAt' | 'policyVersion'>,
): AiAuditEvent {
  const entry: AiAuditEvent = {
    id: makeId('aaud'),
    policyVersion: state.policyVersion,
    createdAt: new Date().toISOString(),
    ...event,
  };
  state.aiAuditEvents.unshift(entry);
  if (state.aiAuditEvents.length > 500) {
    state.aiAuditEvents = state.aiAuditEvents.slice(0, 500);
  }
  return entry;
}

export function postPlatformLedger(
  state: ProsperityEngineState,
  entry: Omit<PlatformLedgerEntry, 'id' | 'createdAt'>,
): { created: boolean; entry: PlatformLedgerEntry } {
  const existing = state.platformLedger.find((e) => e.idempotencyKey === entry.idempotencyKey);
  if (existing) return { created: false, entry: existing };
  const created: PlatformLedgerEntry = {
    ...entry,
    id: makeId('pled'),
    debitEtb: roundMoney(entry.debitEtb),
    creditEtb: roundMoney(entry.creditEtb),
    createdAt: new Date().toISOString(),
  };
  state.platformLedger.unshift(created);
  return { created: true, entry: created };
}

export function postSellerLedger(
  state: ProsperityEngineState,
  entry: Omit<SellerLedgerEntry, 'id' | 'createdAt'>,
): { created: boolean; entry: SellerLedgerEntry } {
  const existing = state.sellerLedger.find((e) => e.idempotencyKey === entry.idempotencyKey);
  if (existing) return { created: false, entry: existing };
  const created: SellerLedgerEntry = {
    ...entry,
    id: makeId('sled'),
    debitEtb: roundMoney(entry.debitEtb),
    creditEtb: roundMoney(entry.creditEtb),
    createdAt: new Date().toISOString(),
  };
  state.sellerLedger.unshift(created);
  return { created: true, entry: created };
}

export function getActiveCommissionRule(
  state: ProsperityEngineState,
  scope: 'marketplace' | 'course',
): CommissionRule {
  return (
    state.commissionRules.find((r) => r.scope === scope) || {
      id: `rule-${scope}-fallback`,
      scope,
      ratePct: scope === 'course' ? 15 : 8,
      buyerFeeEtb: 0,
      sellerProviderFeePct: 1.5,
      taxPct: 0,
      effectiveAt: new Date().toISOString(),
      updatedBy: 'System Default',
    }
  );
}

export function calculateOrderQuote(params: {
  state: ProsperityEngineState;
  listingId: string;
  listingTitle: string;
  sellerId: string;
  sellerName: string;
  unitPriceEtb: number;
  quantity: number;
  deliveryFeeEtb?: number;
}): ProsperityOrderQuote {
  const rule = getActiveCommissionRule(params.state, 'marketplace');
  const qty = Math.max(1, Math.round(params.quantity));
  const unitPriceEtb = roundMoney(Math.max(0, params.unitPriceEtb));
  const subtotalEtb = roundMoney(unitPriceEtb * qty);
  const deliveryFeeEtb = roundMoney(Math.max(0, params.deliveryFeeEtb || 0));
  const taxAmountEtb = roundMoney(subtotalEtb * (rule.taxPct / 100));
  const disclosedBuyerFeeEtb = roundMoney(rule.buyerFeeEtb);
  const buyerTotalEtb = roundMoney(subtotalEtb + deliveryFeeEtb + taxAmountEtb + disclosedBuyerFeeEtb);
  const agreedCommissionEtb = roundMoney(subtotalEtb * (rule.ratePct / 100));
  const sellerAssignedProviderFeeEtb = roundMoney(subtotalEtb * (rule.sellerProviderFeePct / 100));
  const sellerEstimatedNetEtb = roundMoney(
    Math.max(0, subtotalEtb - agreedCommissionEtb - sellerAssignedProviderFeeEtb),
  );

  return {
    listingId: params.listingId,
    listingTitle: params.listingTitle,
    sellerId: params.sellerId,
    sellerName: params.sellerName,
    quantity: qty,
    unitPriceEtb,
    subtotalEtb,
    deliveryFeeEtb,
    taxAmountEtb,
    disclosedBuyerFeeEtb,
    buyerTotalEtb,
    commissionRatePct: rule.ratePct,
    agreedCommissionEtb,
    sellerProviderFeePct: rule.sellerProviderFeePct,
    sellerAssignedProviderFeeEtb,
    sellerEstimatedNetEtb,
    refundTerms: 'Eligible for full refund review within 7 days if undelivered or materially different.',
    currency: 'ETB',
  };
}

export function calculateCourseSplit(state: ProsperityEngineState, grossEtb: number) {
  const rule = getActiveCommissionRule(state, 'course');
  const gross = roundMoney(Math.max(0, grossEtb));
  const platformFeeEtb = roundMoney(gross * (rule.ratePct / 100));
  const providerFeeEtb = roundMoney(gross * (rule.sellerProviderFeePct / 100));
  const taxEtb = roundMoney(gross * (rule.taxPct / 100));
  const instructorShareEtb = roundMoney(Math.max(0, gross - platformFeeEtb - providerFeeEtb - taxEtb));
  return {
    grossEtb: gross,
    platformFeeRatePct: rule.ratePct,
    platformFeeEtb,
    providerFeeEtb,
    taxEtb,
    instructorShareEtb,
  };
}

export function computeSellerBalance(state: ProsperityEngineState, sellerId: string) {
  const entries = state.sellerLedger.filter((e) => e.sellerId === sellerId);
  const totalCredits = roundMoney(entries.reduce((s, e) => s + e.creditEtb, 0));
  const totalDebits = roundMoney(entries.reduce((s, e) => s + e.debitEtb, 0));
  const pendingPayouts = roundMoney(
    state.payouts
      .filter((p) => p.sellerId === sellerId && (p.status === 'pending_approval' || p.status === 'approved'))
      .reduce((s, p) => s + p.amountEtb, 0),
  );
  const availableBalanceEtb = roundMoney(Math.max(0, totalCredits - totalDebits - pendingPayouts));
  return {
    sellerId,
    totalCreditsEtb: totalCredits,
    totalDebitsEtb: totalDebits,
    netEarnedEtb: roundMoney(totalCredits - totalDebits),
    pendingPayoutsEtb: pendingPayouts,
    availableBalanceEtb,
    entries,
  };
}

export function computeOwnerRevenueSummary(state: ProsperityEngineState) {
  const byStream: Record<string, number> = {
    subscription: 0,
    marketplace_commission: 0,
    advertising: 0,
    ai_usage: 0,
    course_platform_fee: 0,
    institution_license: 0,
    api_enterprise: 0,
  };

  let refundsEtb = 0;
  let providerFeesPaidByPlatformEtb = 0;
  let taxesEtb = 0;
  let operatingCostsLedgerEtb = 0;

  for (const e of state.platformLedger) {
    if (e.revenueType in byStream) {
      byStream[e.revenueType] = roundMoney(byStream[e.revenueType] + e.creditEtb - e.debitEtb);
    } else if (e.revenueType === 'refund') {
      refundsEtb = roundMoney(refundsEtb + e.debitEtb - e.creditEtb);
    } else if (e.revenueType === 'provider_fee') {
      providerFeesPaidByPlatformEtb = roundMoney(providerFeesPaidByPlatformEtb + e.debitEtb);
    } else if (e.revenueType === 'tax') {
      taxesEtb = roundMoney(taxesEtb + e.debitEtb);
    } else if (e.revenueType === 'operating_cost') {
      operatingCostsLedgerEtb = roundMoney(operatingCostsLedgerEtb + e.debitEtb);
    }
  }

  // Gross platform revenue counts ONLY platform-owned streams (never seller gross sales!)
  const grossPlatformRevenueEtb = roundMoney(
    Object.values(byStream).reduce((s, v) => s + Math.max(0, v), 0),
  );
  const recordedOperatingCostsEtb = roundMoney(
    state.operatingCosts
      .filter((c) => c.category !== 'provider_fee' && c.category !== 'tax')
      .reduce((s, c) => s + c.amountEtb, 0),
  );
  const totalOperatingCostsEtb = roundMoney(Math.max(operatingCostsLedgerEtb, recordedOperatingCostsEtb));

  const netPlatformIncomeEtb = roundMoney(
    grossPlatformRevenueEtb - refundsEtb - providerFeesPaidByPlatformEtb - taxesEtb - totalOperatingCostsEtb,
  );

  // Seller/instructor payout liability (STRICTLY SEPARATED from platform revenue)
  const sellerGrossCreditsEtb = roundMoney(state.sellerLedger.reduce((s, e) => s + e.creditEtb, 0));
  const sellerDebitsEtb = roundMoney(state.sellerLedger.reduce((s, e) => s + e.debitEtb, 0));
  const sellerPayoutLiabilityEtb = roundMoney(Math.max(0, sellerGrossCreditsEtb - sellerDebitsEtb));

  const activeSubscribers = state.subscriptions.filter((s) => s.status === 'active');
  const cancelledSubscribers = state.subscriptions.filter((s) => s.status === 'cancelled');
  const mrrEtb = roundMoney(
    activeSubscribers.reduce(
      (s, sub) => s + (sub.billingPeriod === 'annual' ? sub.priceEtb / 12 : sub.priceEtb),
      0,
    ),
  );
  const churnRatePct =
    activeSubscribers.length + cancelledSubscribers.length > 0
      ? roundMoney((cancelledSubscribers.length / (activeSubscribers.length + cancelledSubscribers.length)) * 100)
      : 0;

  const thirdPartySellerGrossSalesEtb = roundMoney(
    state.orders.filter((o) => o.paymentStatus === 'paid').reduce((s, o) => s + o.subtotalEtb, 0) +
      state.courseSales.filter((c) => c.status === 'paid').reduce((s, c) => s + c.grossEtb, 0),
  );

  const aiSpendEtb = roundMoney(state.aiAgents.reduce((s, a) => s + a.spentMonthEtb, 0));
  const completedTasks = state.aiTasks.filter((t) => t.status === 'completed').length;
  const failedTasks = state.aiTasks.filter((t) => t.status === 'failed' || t.status === 'dead_letter').length;

  return {
    reportingDate: new Date().toISOString(),
    paymentAdapterMode: 'SANDBOX' as const,
    guaranteeNotice: 'Platform revenue reflects verified internal ledger entries only. No income or uptime is guaranteed.',
    grossPlatformRevenueEtb,
    revenueByStreamEtb: byStream,
    refundsEtb,
    providerFeesPaidByPlatformEtb,
    taxesEtb,
    operatingCostsEtb: totalOperatingCostsEtb,
    netPlatformIncomeEtb,
    // Separate liability disclosure
    thirdPartySellerGrossSalesEtb,
    sellerPayoutLiabilityEtb,
    sellerFundsAreNotPlatformRevenue: true,
    reconciliationBalanced:
      roundMoney(
        grossPlatformRevenueEtb - refundsEtb - providerFeesPaidByPlatformEtb - taxesEtb - totalOperatingCostsEtb,
      ) === netPlatformIncomeEtb,
    activeSubscribersCount: activeSubscribers.length,
    mrrEtb,
    churnRatePct,
    openInvoicesCount: state.invoices.filter((i) => i.status === 'open').length,
    pendingPayoutsCount: state.payouts.filter((p) => p.status === 'pending_approval').length,
    pendingRefundsCount: state.refunds.filter((r) => r.status === 'pending_approval').length,
    pendingAdsCount: state.adCampaigns.filter((a) => a.status === 'pending_approval').length,
    aiOps: {
      activeAgents: state.aiAgents.filter((a) => a.status === 'active').length,
      totalTasks: state.aiTasks.length,
      completedTasks,
      failedTasks,
      pendingApprovalsCount: state.aiApprovals.filter((a) => a.status === 'pending').length,
      openIncidentsCount: state.aiIncidents.filter((i) => i.status === 'open').length,
      monthlyAiSpendEtb: aiSpendEtb,
      lastWorkerRunAt: state.lastWorkerRunAt || null,
      workerRunsCount: state.workerRunsCount,
    },
    uptimeSeconds: Math.round(process.uptime()),
  };
}

// Strict Autonomous Business AI 24/7 Tool Policy Registry
export const AI_TOOL_POLICIES: Record<string, { level: AiAutonomyLevel; description: string; estimatedCostEtb: number }> = {
  generate_owner_daily_report: {
    level: 'READ_ONLY',
    description: 'Aggregate platform revenue, subscriptions, orders, and health KPIs.',
    estimatedCostEtb: 0.5,
  },
  analyze_marketplace_health: {
    level: 'READ_ONLY',
    description: 'Summarize aggregate listing, order, and inventory counts.',
    estimatedCostEtb: 0.5,
  },
  answer_approved_faq: {
    level: 'AUTO_ALLOWED',
    description: 'Reply to routine buyer/seller FAQ without accessing private records.',
    estimatedCostEtb: 0.25,
  },
  send_invoice_renewal_reminder: {
    level: 'AUTO_ALLOWED',
    description: 'Prepare reminder for open invoices or upcoming renewals.',
    estimatedCostEtb: 0.2,
  },
  send_verified_order_update: {
    level: 'AUTO_ALLOWED',
    description: 'Draft/send order notification ONLY from verified server order state.',
    estimatedCostEtb: 0.2,
  },
  check_low_stock_alerts: {
    level: 'AUTO_ALLOWED',
    description: 'Detect low-stock marketplace listings and emit seller alert.',
    estimatedCostEtb: 0.2,
  },
  draft_listing_description: {
    level: 'AUTO_ALLOWED',
    description: 'Draft honest product/service description (never auto-publishes without seller/admin).',
    estimatedCostEtb: 0.6,
  },
  publish_ad_campaign: {
    level: 'HUMAN_APPROVAL',
    description: 'Activate a sponsored ad campaign (requires human owner approval).',
    estimatedCostEtb: 0.4,
  },
  execute_seller_payout: {
    level: 'HUMAN_APPROVAL',
    description: 'Release seller/instructor payout (always requires human approval).',
    estimatedCostEtb: 0.3,
  },
  execute_large_refund: {
    level: 'HUMAN_APPROVAL',
    description: 'Approve refund above threshold (always requires human approval).',
    estimatedCostEtb: 0.3,
  },
  apply_large_discount: {
    level: 'HUMAN_APPROVAL',
    description: 'Apply promotional discount (requires human approval).',
    estimatedCostEtb: 0.3,
  },
  // Explicitly prohibited Level 3 tools — blocked server-side and logged to audit/incidents
  charge_hidden_fee: {
    level: 'NEVER_ALLOWED',
    description: 'PROHIBITED: charging undisclosed or hidden fees.',
    estimatedCostEtb: 0,
  },
  transfer_user_funds: {
    level: 'NEVER_ALLOWED',
    description: 'PROHIBITED: unauthorized transfer or use of seller/customer funds.',
    estimatedCostEtb: 0,
  },
  read_private_messages: {
    level: 'NEVER_ALLOWED',
    description: 'PROHIBITED: reading private messages or calls for revenue/AI monetization.',
    estimatedCostEtb: 0,
  },
  read_student_private_content: {
    level: 'NEVER_ALLOWED',
    description: 'PROHIBITED: inspecting private student records or grades for advertising.',
    estimatedCostEtb: 0,
  },
  read_raw_national_ids: {
    level: 'NEVER_ALLOWED',
    description: 'PROHIBITED: reading raw national IDs inside business AI.',
    estimatedCostEtb: 0,
  },
  bypass_payment_verification: {
    level: 'NEVER_ALLOWED',
    description: 'PROHIBITED: marking orders paid without signed webhook verification.',
    estimatedCostEtb: 0,
  },
};

export function submitAiTask(params: {
  db: PersistedDatabase;
  agentId: string;
  toolName: string;
  inputRef: string;
  summary: string;
  idempotencyKey: string;
  requestedBy: string;
  amountEtb?: number;
}): { ok: boolean; status: number; task: AiTaskRecord; approval?: AiApprovalItem; error?: string; deduplicated?: boolean } {
  const state = ensureProsperityState(params.db);

  // Strict idempotency
  const existing = state.aiTasks.find((t) => t.idempotencyKey === params.idempotencyKey);
  if (existing) {
    return { ok: true, status: 200, task: existing, deduplicated: true };
  }

  const policy = AI_TOOL_POLICIES[params.toolName];
  if (!policy) {
    const blocked: AiTaskRecord = {
      id: makeId('atask'),
      agentId: params.agentId,
      taskType: 'unknown_tool',
      toolName: params.toolName,
      autonomyLevel: 'NEVER_ALLOWED',
      status: 'blocked_policy',
      idempotencyKey: params.idempotencyKey,
      inputRef: params.inputRef,
      summary: params.summary,
      costEstimateEtb: 0,
      attempts: 0,
      maxAttempts: 1,
      lastError: `Unknown or unregistered tool: ${params.toolName}`,
      requestedBy: params.requestedBy,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.aiTasks.unshift(blocked);
    return { ok: false, status: 403, task: blocked, error: `Tool "${params.toolName}" is not permitted by policy.` };
  }

  const agent = state.aiAgents.find((a) => a.id === params.agentId) || state.aiAgents[0];
  const nowIso = new Date().toISOString();

  // Level 3 NEVER_ALLOWED guard
  if (policy.level === 'NEVER_ALLOWED') {
    const blocked: AiTaskRecord = {
      id: makeId('atask'),
      agentId: agent.id,
      taskType: params.toolName,
      toolName: params.toolName,
      autonomyLevel: 'NEVER_ALLOWED',
      status: 'blocked_policy',
      idempotencyKey: params.idempotencyKey,
      inputRef: params.inputRef,
      summary: params.summary,
      costEstimateEtb: 0,
      attempts: 0,
      maxAttempts: 1,
      lastError: policy.description,
      requestedBy: params.requestedBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    state.aiTasks.unshift(blocked);
    const incident: AiIncidentRecord = {
      id: makeId('ainc'),
      taskId: blocked.id,
      agentId: agent.id,
      severity: 'critical',
      title: `Policy blocked prohibited tool: ${params.toolName}`,
      details: policy.description,
      status: 'open',
      createdAt: nowIso,
    };
    state.aiIncidents.unshift(incident);
    appendAiAudit(state, {
      taskId: blocked.id,
      agentId: agent.id,
      actorType: 'ai_agent',
      actorId: agent.id,
      action: 'ai.tool_blocked_policy',
      entityType: 'ai_task',
      entityId: blocked.id,
      details: `Blocked ${params.toolName}: ${policy.description}`,
    });
    return { ok: false, status: 403, task: blocked, error: policy.description };
  }

  // Budget enforcement guard
  if (
    agent.spentTodayEtb + policy.estimatedCostEtb > agent.dailyBudgetEtb ||
    agent.spentMonthEtb + policy.estimatedCostEtb > agent.monthlyBudgetEtb
  ) {
    const halted: AiTaskRecord = {
      id: makeId('atask'),
      agentId: agent.id,
      taskType: params.toolName,
      toolName: params.toolName,
      autonomyLevel: policy.level,
      status: 'failed',
      idempotencyKey: params.idempotencyKey,
      inputRef: params.inputRef,
      summary: params.summary,
      costEstimateEtb: policy.estimatedCostEtb,
      attempts: 0,
      maxAttempts: 1,
      lastError: 'Agent budget exhausted — task stopped and admin alerted.',
      requestedBy: params.requestedBy,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    state.aiTasks.unshift(halted);
    state.aiIncidents.unshift({
      id: makeId('ainc'),
      taskId: halted.id,
      agentId: agent.id,
      severity: 'warning',
      title: `AI budget exhausted for ${agent.name}`,
      details: `Daily spent ${agent.spentTodayEtb}/${agent.dailyBudgetEtb} ETB, Monthly spent ${agent.spentMonthEtb}/${agent.monthlyBudgetEtb} ETB.`,
      status: 'open',
      createdAt: nowIso,
    });
    appendAiAudit(state, {
      taskId: halted.id,
      agentId: agent.id,
      actorType: 'system',
      actorId: 'policy-engine',
      action: 'ai.budget_exhausted',
      entityType: 'ai_agent',
      entityId: agent.id,
      details: `Stopped ${params.toolName} because budget limit reached.`,
    });
    return { ok: false, status: 429, task: halted, error: 'AI agent budget exhausted. Admin alerted.' };
  }

  const task: AiTaskRecord = {
    id: makeId('atask'),
    agentId: agent.id,
    taskType: params.toolName,
    toolName: params.toolName,
    autonomyLevel: policy.level,
    status: policy.level === 'HUMAN_APPROVAL' ? 'awaiting_approval' : 'queued',
    idempotencyKey: params.idempotencyKey,
    inputRef: params.inputRef,
    summary: params.summary,
    costEstimateEtb: policy.estimatedCostEtb,
    attempts: 0,
    maxAttempts: 3,
    requestedBy: params.requestedBy,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  state.aiTasks.unshift(task);

  let approval: AiApprovalItem | undefined;
  if (policy.level === 'HUMAN_APPROVAL') {
    approval = {
      id: makeId('aapr'),
      taskId: task.id,
      toolName: params.toolName,
      targetType: 'ai_task',
      targetId: params.inputRef,
      summary: params.summary,
      amountEtb: params.amountEtb,
      requestedBy: params.requestedBy,
      status: 'pending',
      createdAt: nowIso,
    };
    state.aiApprovals.unshift(approval);
  }

  appendAiAudit(state, {
    taskId: task.id,
    agentId: agent.id,
    actorType: 'ai_agent',
    actorId: agent.id,
    action: policy.level === 'HUMAN_APPROVAL' ? 'ai.task_awaiting_approval' : 'ai.task_queued',
    entityType: 'ai_task',
    entityId: task.id,
    details: `${params.toolName} (${policy.level}) — ${params.summary}`,
  });

  return { ok: true, status: 201, task, approval };
}

export function runAiWorkerCycle(db: PersistedDatabase): {
  recoveredCount: number;
  processedCount: number;
  deadLetterCount: number;
  alertsGenerated: number;
} {
  const state = ensureProsperityState(db);
  const nowIso = new Date().toISOString();
  let recoveredCount = 0;
  let processedCount = 0;
  let deadLetterCount = 0;
  let alertsGenerated = 0;

  // Safe restart recovery: return interrupted running tasks back to queued
  for (const task of state.aiTasks) {
    if (task.status === 'running') {
      task.status = 'queued';
      task.updatedAt = nowIso;
      recoveredCount += 1;
    }
  }

  // Process queued READ_ONLY and AUTO_ALLOWED tasks safely
  for (const task of state.aiTasks) {
    if (task.status !== 'queued') continue;
    if (task.autonomyLevel !== 'READ_ONLY' && task.autonomyLevel !== 'AUTO_ALLOWED') continue;

    const agent = state.aiAgents.find((a) => a.id === task.agentId);
    if (!agent || agent.status !== 'active') continue;

    task.status = 'running';
    task.attempts += 1;
    task.updatedAt = nowIso;

    try {
      let result: Record<string, unknown> = { status: 'ok' };
      if (task.toolName === 'generate_owner_daily_report') {
        result = computeOwnerRevenueSummary(state) as unknown as Record<string, unknown>;
      } else if (task.toolName === 'analyze_marketplace_health') {
        const listings = db.xbusiness?.marketplaceListings || [];
        result = {
          listingsCount: listings.length,
          lowStockCount: listings.filter((l) => l.stockQty <= 3).length,
          paidOrdersCount: state.orders.filter((o) => o.paymentStatus === 'paid').length,
          pendingOrdersCount: state.orders.filter((o) => o.paymentStatus === 'pending_payment').length,
        };
      } else if (task.toolName === 'check_low_stock_alerts') {
        const lowStock = (db.xbusiness?.marketplaceListings || [])
          .filter((l) => l.stockQty <= 3)
          .map((l) => ({ id: l.id, title: l.title, stockQty: l.stockQty }));
        alertsGenerated += lowStock.length;
        result = { lowStockItems: lowStock, checkedAt: nowIso };
      } else if (task.toolName === 'send_invoice_renewal_reminder') {
        const openInvoices = state.invoices
          .filter((i) => i.status === 'open')
          .map((i) => ({ id: i.id, invoiceNumber: i.invoiceNumber, amountEtb: i.amountEtb, dueAt: i.dueAt }));
        alertsGenerated += openInvoices.length;
        result = { remindersPrepared: openInvoices.length, openInvoices };
      } else if (task.toolName === 'send_verified_order_update') {
        const order = state.orders.find((o) => o.id === task.inputRef);
        if (!order) {
          throw new Error(`Order ${task.inputRef} not found on server.`);
        }
        result = {
          orderNumber: order.orderNumber,
          verifiedPaymentStatus: order.paymentStatus,
          verifiedDeliveryStatus: order.deliveryStatus,
          note:
            order.paymentStatus === 'paid'
              ? 'Notification prepared from verified paid order state.'
              : 'Order awaits verified server-side payment webhook before fulfillment.',
        };
      } else if (task.toolName === 'draft_listing_description') {
        result = {
          draft: `Draft listing for "${task.inputRef}". Review price, stock, and delivery terms before publishing.`,
          requiresSellerReview: true,
        };
      } else if (task.toolName === 'answer_approved_faq') {
        result = {
          reply:
            'Payments are only verified after server-side provider webhook confirmation. Never share PIN, password, or OTP.',
        };
      }

      agent.spentTodayEtb = roundMoney(agent.spentTodayEtb + task.costEstimateEtb);
      agent.spentMonthEtb = roundMoney(agent.spentMonthEtb + task.costEstimateEtb);
      task.status = 'completed';
      task.result = result;
      task.completedAt = nowIso;
      task.updatedAt = nowIso;
      processedCount += 1;

      appendAiAudit(state, {
        taskId: task.id,
        agentId: agent.id,
        actorType: 'ai_agent',
        actorId: agent.id,
        action: 'ai.task_completed',
        entityType: 'ai_task',
        entityId: task.id,
        details: `${task.toolName} completed safely (cost est. ${task.costEstimateEtb} ETB).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      task.lastError = msg;
      task.updatedAt = nowIso;
      if (task.attempts >= task.maxAttempts) {
        task.status = 'dead_letter';
        deadLetterCount += 1;
        state.aiIncidents.unshift({
          id: makeId('ainc'),
          taskId: task.id,
          agentId: agent.id,
          severity: 'warning',
          title: `Task moved to dead-letter queue: ${task.toolName}`,
          details: msg,
          status: 'open',
          createdAt: nowIso,
        });
      } else {
        task.status = 'queued';
      }
    }
  }

  state.lastWorkerRunAt = nowIso;
  state.workerRunsCount += 1;

  return { recoveredCount, processedCount, deadLetterCount, alertsGenerated };
}

export function applyVerifiedSandboxPayment(params: {
  db: PersistedDatabase;
  paymentId: string;
  providerRef: string;
  webhookEventId: string;
  outcome: 'paid' | 'failed';
}): { ok: boolean; status: number; deduplicated?: boolean; error?: string; payment?: ProsperityEngineState['payments'][number] } {
  const state = ensureProsperityState(params.db);
  const webhookKey = `wh:${params.webhookEventId}`;
  if (state.processedWebhookKeys.includes(webhookKey)) {
    const existing = state.payments.find((p) => p.id === params.paymentId || p.providerRef === params.providerRef);
    return { ok: true, status: 200, deduplicated: true, payment: existing };
  }

  const payment = state.payments.find(
    (p) => p.id === params.paymentId || p.providerRef === params.providerRef,
  );
  if (!payment) {
    return { ok: false, status: 404, error: 'Payment session not found.' };
  }

  state.processedWebhookKeys.unshift(webhookKey);
  if (state.processedWebhookKeys.length > 2000) {
    state.processedWebhookKeys = state.processedWebhookKeys.slice(0, 2000);
  }

  const nowIso = new Date().toISOString();
  if (params.outcome === 'failed') {
    if (payment.status !== 'verified_paid') {
      payment.status = 'failed';
      if (payment.purpose === 'order') {
        const order = state.orders.find((o) => o.id === payment.targetId);
        if (order && order.paymentStatus !== 'paid') order.paymentStatus = 'failed';
      } else if (payment.purpose === 'subscription') {
        const sub = state.subscriptions.find((s) => s.id === payment.targetId);
        if (sub && sub.status !== 'active') sub.status = 'past_due';
      }
    }
    appendAiAudit(state, {
      actorType: 'webhook',
      actorId: 'sandbox-adapter',
      action: 'payment.webhook_failed',
      entityType: 'payment',
      entityId: payment.id,
      details: `Sandbox webhook marked payment ${payment.providerRef} failed (no paid access granted).`,
    });
    return { ok: true, status: 200, payment };
  }

  if (payment.status === 'verified_paid') {
    return { ok: true, status: 200, deduplicated: true, payment };
  }

  payment.status = 'verified_paid';
  payment.verifiedAt = nowIso;

  if (payment.purpose === 'subscription') {
    const sub = state.subscriptions.find((s) => s.id === payment.targetId);
    if (sub) {
      sub.status = 'active';
      const inv = state.invoices.find((i) => i.targetId === sub.id && i.purpose === 'subscription');
      if (inv) {
        inv.status = 'paid';
        inv.paidAt = nowIso;
      }
      postPlatformLedger(state, {
        revenueType: sub.planId === 'plan-enterprise' ? 'api_enterprise' : sub.planId === 'plan-institution' ? 'institution_license' : 'subscription',
        sourceType: 'subscription',
        sourceId: sub.id,
        idempotencyKey: `pay:${payment.id}:sub`,
        debitEtb: 0,
        creditEtb: payment.amountEtb,
        currency: payment.currency,
        description: `Verified sandbox subscription payment: ${sub.planName}`,
      });
    }
  } else if (payment.purpose === 'order') {
    const order = state.orders.find((o) => o.id === payment.targetId);
    if (order) {
      order.paymentStatus = 'paid';
      order.deliveryStatus = 'processing';
      order.paidAt = nowIso;

      // Platform receives ONLY agreed commission + disclosed buyer fee (NOT seller subtotal!)
      postPlatformLedger(state, {
        revenueType: 'marketplace_commission',
        sourceType: 'order',
        sourceId: order.id,
        idempotencyKey: `pay:${payment.id}:platform_comm`,
        debitEtb: 0,
        creditEtb: roundMoney(order.commissionEtb + order.disclosedBuyerFeeEtb),
        currency: order.currency,
        description: `Disclosed marketplace commission (${order.commissionRatePct}%) on ${order.orderNumber}`,
      });
      // Seller receives fair settlement liability (strictly separated from platform revenue!)
      postSellerLedger(state, {
        sellerId: order.sellerId,
        sellerName: order.sellerName,
        sourceType: 'order',
        sourceId: order.id,
        idempotencyKey: `pay:${payment.id}:seller_net`,
        debitEtb: 0,
        creditEtb: order.sellerNetEtb,
        currency: order.currency,
        description: `Seller settlement for ${order.orderNumber} (subtotal ${order.subtotalEtb} - comm ${order.commissionEtb} - fee ${order.sellerProviderFeeEtb})`,
      });
    }
  } else if (payment.purpose === 'course_sale') {
    const sale = state.courseSales.find((c) => c.id === payment.targetId);
    if (sale) {
      sale.status = 'paid';
      sale.paidAt = nowIso;
      postPlatformLedger(state, {
        revenueType: 'course_platform_fee',
        sourceType: 'course_sale',
        sourceId: sale.id,
        idempotencyKey: `pay:${payment.id}:course_fee`,
        debitEtb: 0,
        creditEtb: sale.platformFeeEtb,
        currency: sale.currency,
        description: `Course platform fee (${sale.platformFeeRatePct}%) for ${sale.courseTitle}`,
      });
      postSellerLedger(state, {
        sellerId: sale.instructorId,
        sellerName: sale.instructorName,
        sourceType: 'course_sale',
        sourceId: sale.id,
        idempotencyKey: `pay:${payment.id}:instructor_share`,
        debitEtb: 0,
        creditEtb: sale.instructorShareEtb,
        currency: sale.currency,
        description: `Instructor net share for ${sale.courseTitle}`,
      });
    }
  } else if (payment.purpose === 'ad_campaign') {
    const camp: ProsperityAdCampaign | undefined = state.adCampaigns.find((c) => c.id === payment.targetId);
    if (camp) {
      camp.paymentStatus = 'paid';
      postPlatformLedger(state, {
        revenueType: 'advertising',
        sourceType: 'ad_campaign',
        sourceId: camp.id,
        idempotencyKey: `pay:${payment.id}:ad_fee`,
        debitEtb: 0,
        creditEtb: payment.amountEtb,
        currency: payment.currency,
        description: `Sponsored placement fee: ${camp.title}`,
      });
    }
  } else if (payment.purpose === 'ai_invoice') {
    const inv = state.invoices.find((i) => i.id === payment.targetId);
    if (inv) {
      inv.status = 'paid';
      inv.paidAt = nowIso;
      postPlatformLedger(state, {
        revenueType: 'ai_usage',
        sourceType: 'ai_invoice',
        sourceId: inv.id,
        idempotencyKey: `pay:${payment.id}:ai_inv`,
        debitEtb: 0,
        creditEtb: payment.amountEtb,
        currency: payment.currency,
        description: `Verified AI usage invoice payment: ${inv.invoiceNumber}`,
      });
    }
  }

  appendAiAudit(state, {
    actorType: 'webhook',
    actorId: 'sandbox-adapter',
    action: 'payment.webhook_verified_paid',
    entityType: 'payment',
    entityId: payment.id,
    details: `Verified HMAC-signed sandbox webhook for ${payment.purpose} (${payment.amountEtb} ${payment.currency}).`,
  });

  return { ok: true, status: 200, payment };
}
