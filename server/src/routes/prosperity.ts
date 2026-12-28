import crypto from 'crypto';
import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { makeId, readDb, writeDb } from '../db.ts';
import {
  AI_TOOL_POLICIES,
  appendAiAudit,
  applyVerifiedSandboxPayment,
  calculateCourseSplit,
  calculateOrderQuote,
  computeOwnerRevenueSummary,
  computeSellerBalance,
  ensureProsperityState,
  postPlatformLedger,
  postSellerLedger,
  roundMoney,
  runAiWorkerCycle,
  signWebhookPayload,
  submitAiTask,
  verifyWebhookSignature,
} from '../services/prosperityEngine.ts';
import type {
  FeatureDeliveryStatus,
  ProsperityAdCampaign,
  ProsperityCourseSale,
  ProsperityInvoice,
  ProsperityOrder,
  ProsperityPaymentSession,
  ProsperityPayout,
  ProsperityRefund,
  ProsperitySubscription,
} from '../../../src/types/prosperity.ts';

export const prosperityRouter = express.Router();

const OWNER_ROLES = ['national_admin', 'finance'] as const;

function sanitize(v: unknown, maxLen = 200): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

const FEATURE_STATUS_MATRIX: Array<{ feature: string; status: FeatureDeliveryStatus; note: string }> = [
  { feature: 'Owner revenue catalog, commission rules & gross-to-net ledger', status: 'IMPLEMENTED', note: 'Separates 100% platform revenue from seller/instructor liabilities.' },
  { feature: 'Pre-checkout fee disclosure quote & buyer receipt', status: 'IMPLEMENTED', note: 'All commissions, taxes, delivery, and refund terms shown before purchase.' },
  { feature: 'Signed webhook verification & idempotency guard', status: 'SANDBOX', note: 'HMAC-SHA256 verified server-side; live merchant keys not yet contracted.' },
  { feature: 'Subscriptions, marketplace split, course split, AI billing, ads', status: 'SANDBOX', note: 'End-to-end flows run in SANDBOX mode — no real money collected.' },
  { feature: 'Autonomous Business AI 24/7 policy engine & job worker', status: 'IMPLEMENTED', note: 'Enforces READ_ONLY / AUTO_ALLOWED / HUMAN_APPROVAL / NEVER_ALLOWED tiers.' },
  { feature: 'Large refunds, payouts & sponsored ad publishing approval', status: 'IMPLEMENTED', note: 'Human approval required with append-only audit trail.' },
  { feature: 'PostgreSQL 017 migration for Prosperity & AI Ops tables', status: 'IMPLEMENTED', note: 'Mounted in docker-compose.yml; Express runtime currently persists in /app/data/uems-store.json.' },
  { feature: 'Live Telebirr / CBE / Chapa / Stripe production checkout', status: 'AWAITING APPROVAL', note: 'Requires merchant eligibility, contract, credentials, and legal approval.' },
  { feature: 'Fayda / NSID live verification for seller KYB', status: 'AWAITING APPROVAL', note: 'Remains TEST/DEMO until official written authorization.' },
  { feature: 'Multi-currency live FX settlement & cross-border tax remittance', status: 'FUTURE', note: 'Depends on licensed payment rails and country regulations.' },
];

// 1. Public Catalog & Disclosed Commission Rules (no private user data!)
prosperityRouter.get('/prosperity/catalog', (_req, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const marketRule = state.commissionRules.find((r) => r.scope === 'marketplace');
  const courseRule = state.commissionRules.find((r) => r.scope === 'course');
  res.json({
    engineName: 'ESN-X PROSPERITY ENGINE',
    adapterMode: 'SANDBOX',
    noGuaranteedIncomeNotice:
      'All earnings depend on lawful demand, pricing, costs, and verified payments. No income or uptime is guaranteed.',
    ownerRevenuePolicy:
      'Platform owner receives 100% of platform-owned revenue streams (subscriptions, disclosed commissions, ad fees, AI usage, course fees, institution & API licences). Sellers and instructors keep their transparent net earnings.',
    products: state.revenueProducts.filter((p) => p.active),
    commissionRules: {
      marketplace: marketRule,
      course: courseRule,
    },
    largeRefundThresholdEtb: state.largeRefundThresholdEtb,
    featureStatusMatrix: FEATURE_STATUS_MATRIX,
  });
});

// 2. Transparent Pre-Checkout Quote (always shows fees BEFORE purchase)
prosperityRouter.post('/prosperity/orders/quote', (req, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const listingId = sanitize(req.body?.listingId, 60);
  const qty = Math.max(1, Math.round(Number(req.body?.quantity) || 1));
  const deliveryFeeEtb = Math.max(0, Number(req.body?.deliveryFeeEtb) || 0);
  const listing = db.xbusiness?.marketplaceListings.find((l) => l.id === listingId);
  if (!listing) {
    res.status(404).json({ error: 'Marketplace listing not found.' });
    return;
  }
  const quote = calculateOrderQuote({
    state,
    listingId: listing.id,
    listingTitle: listing.title,
    sellerId: `seller:${listing.sellerName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    sellerName: listing.sellerName,
    unitPriceEtb: listing.priceEtb,
    quantity: qty,
    deliveryFeeEtb,
  });
  res.json({ quote });
});

// 3. VERTICAL SLICE A — Owner Subscription Plan -> Sandbox Checkout
prosperityRouter.post('/prosperity/subscriptions', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const planId = sanitize(req.body?.planId, 60);
  const product = state.revenueProducts.find((p) => p.id === planId && p.active);
  if (!product) {
    res.status(404).json({ error: 'Subscription or license product not found.' });
    return;
  }

  const now = new Date();
  const renewDate = new Date(
    now.getTime() + (product.billingPeriod === 'annual' ? 365 : 30) * 86400000,
  ).toISOString();
  const userId = req.user!.sub || req.user!.name;

  const sub: ProsperitySubscription = {
    id: makeId('psub'),
    userId,
    userName: req.user!.name,
    planId: product.id,
    planName: product.name,
    priceEtb: product.priceEtb,
    currency: product.currency,
    billingPeriod: product.billingPeriod === 'annual' ? 'annual' : 'monthly',
    status: product.priceEtb === 0 ? 'active' : 'pending_payment',
    renewAt: renewDate,
    createdAt: now.toISOString(),
  };
  state.subscriptions.unshift(sub);

  let invoice: ProsperityInvoice | undefined;
  let payment: ProsperityPaymentSession | undefined;
  if (product.priceEtb > 0) {
    invoice = {
      id: makeId('pinv'),
      invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
      accountId: userId,
      accountName: req.user!.name,
      purpose: product.revenueType,
      targetId: sub.id,
      amountEtb: product.priceEtb,
      currency: product.currency,
      dueAt: new Date(now.getTime() + 7 * 86400000).toISOString(),
      status: 'open',
      createdAt: now.toISOString(),
    };
    state.invoices.unshift(invoice);

    const providerRef = `SBX-SUB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    payment = {
      id: makeId('ppay'),
      adapterMode: 'SANDBOX',
      purpose: 'subscription',
      targetId: sub.id,
      payerId: userId,
      payerName: req.user!.name,
      amountEtb: product.priceEtb,
      currency: product.currency,
      providerRef,
      hostedCheckoutUrl: `/sandbox-checkout/${providerRef}`,
      status: 'pending',
      idempotencyKey: sanitize(req.body?.idempotencyKey, 80) || makeId('idem'),
      createdAt: now.toISOString(),
    };
    state.payments.unshift(payment);
  }

  appendAiAudit(state, {
    actorType: 'human',
    actorId: userId,
    action: 'subscription.created',
    entityType: 'subscription',
    entityId: sub.id,
    details: `${product.name} (${product.priceEtb} ${product.currency}) — status: ${sub.status}`,
  });
  writeDb(db);
  res.status(201).json({ subscription: sub, invoice, payment, adapterMode: 'SANDBOX' });
});

// 4. VERTICAL SLICE B — Marketplace Order -> Sandbox Checkout -> Commission Split
prosperityRouter.post('/prosperity/orders', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const listingId = sanitize(req.body?.listingId, 60);
  const qty = Math.max(1, Math.round(Number(req.body?.quantity) || 1));
  const deliveryFeeEtb = Math.max(0, Number(req.body?.deliveryFeeEtb) || 0);
  const listing = db.xbusiness?.marketplaceListings.find((l) => l.id === listingId);
  if (!listing) {
    res.status(404).json({ error: 'Marketplace listing not found.' });
    return;
  }
  if (listing.stockQty < qty) {
    res.status(400).json({ error: `Only ${listing.stockQty} item(s) left in stock.` });
    return;
  }

  const sellerId = sanitize(req.body?.sellerId, 80) || `seller:${listing.sellerName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const quote = calculateOrderQuote({
    state,
    listingId: listing.id,
    listingTitle: listing.title,
    sellerId,
    sellerName: listing.sellerName,
    unitPriceEtb: listing.priceEtb,
    quantity: qty,
    deliveryFeeEtb,
  });
  const nowIso = new Date().toISOString();
  const buyerId = req.user!.sub || req.user!.name;

  const order: ProsperityOrder = {
    id: makeId('pord'),
    orderNumber: `PORD-${Date.now().toString().slice(-6)}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`,
    listingId: listing.id,
    listingTitle: listing.title,
    buyerId,
    buyerName: req.user!.name,
    sellerId,
    sellerName: listing.sellerName,
    quantity: qty,
    subtotalEtb: quote.subtotalEtb,
    commissionRatePct: quote.commissionRatePct,
    commissionEtb: quote.agreedCommissionEtb,
    sellerProviderFeeEtb: quote.sellerAssignedProviderFeeEtb,
    taxEtb: quote.taxAmountEtb,
    deliveryEtb: quote.deliveryFeeEtb,
    disclosedBuyerFeeEtb: quote.disclosedBuyerFeeEtb,
    buyerTotalEtb: quote.buyerTotalEtb,
    sellerNetEtb: quote.sellerEstimatedNetEtb,
    currency: quote.currency,
    paymentStatus: 'pending_payment',
    deliveryStatus: 'awaiting_payment',
    refundTerms: quote.refundTerms,
    createdAt: nowIso,
  };
  state.orders.unshift(order);

  const providerRef = `SBX-ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const payment: ProsperityPaymentSession = {
    id: makeId('ppay'),
    adapterMode: 'SANDBOX',
    purpose: 'order',
    targetId: order.id,
    payerId: buyerId,
    payerName: req.user!.name,
    amountEtb: order.buyerTotalEtb,
    currency: order.currency,
    providerRef,
    hostedCheckoutUrl: `/sandbox-checkout/${providerRef}`,
    status: 'pending',
    idempotencyKey: sanitize(req.body?.idempotencyKey, 80) || makeId('idem'),
    createdAt: nowIso,
  };
  state.payments.unshift(payment);
  writeDb(db);
  res.status(201).json({ order, quote, payment, adapterMode: 'SANDBOX' });
});

// 5. VERTICAL SLICE C — Course Sale -> Platform Fee -> Instructor Share
prosperityRouter.post('/prosperity/course-sales', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const courseId = sanitize(req.body?.courseId, 60) || makeId('crs');
  const courseTitle = sanitize(req.body?.courseTitle, 140) || 'ESN-X Verified Skills Course';
  const instructorId = sanitize(req.body?.instructorId, 80) || 'instructor-demo';
  const instructorName = sanitize(req.body?.instructorName, 120) || 'Verified Course Instructor';
  const grossEtb = roundMoney(Number(req.body?.priceEtb) || 0);
  if (grossEtb <= 0) {
    res.status(400).json({ error: 'Positive course price is required.' });
    return;
  }

  const split = calculateCourseSplit(state, grossEtb);
  const nowIso = new Date().toISOString();
  const buyerId = req.user!.sub || req.user!.name;

  const sale: ProsperityCourseSale = {
    id: makeId('csale'),
    courseId,
    courseTitle,
    instructorId,
    instructorName,
    buyerId,
    buyerName: req.user!.name,
    grossEtb: split.grossEtb,
    platformFeeRatePct: split.platformFeeRatePct,
    platformFeeEtb: split.platformFeeEtb,
    taxEtb: split.taxEtb,
    providerFeeEtb: split.providerFeeEtb,
    instructorShareEtb: split.instructorShareEtb,
    currency: 'ETB',
    status: 'pending_payment',
    createdAt: nowIso,
  };
  state.courseSales.unshift(sale);

  const providerRef = `SBX-CRS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const payment: ProsperityPaymentSession = {
    id: makeId('ppay'),
    adapterMode: 'SANDBOX',
    purpose: 'course_sale',
    targetId: sale.id,
    payerId: buyerId,
    payerName: req.user!.name,
    amountEtb: sale.grossEtb,
    currency: 'ETB',
    providerRef,
    hostedCheckoutUrl: `/sandbox-checkout/${providerRef}`,
    status: 'pending',
    idempotencyKey: sanitize(req.body?.idempotencyKey, 80) || makeId('idem'),
    createdAt: nowIso,
  };
  state.payments.unshift(payment);
  writeDb(db);
  res.status(201).json({ courseSale: sale, split, payment, adapterMode: 'SANDBOX' });
});

// 6. VERTICAL SLICE D — AI Usage Metering -> Quota -> Invoice
prosperityRouter.post('/prosperity/ai-usage', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const feature = (['business_coach', 'listing_draft', 'voice_tts', 'document_summary', 'analytics'].includes(
    req.body?.feature,
  )
    ? req.body.feature
    : 'business_coach') as 'business_coach' | 'listing_draft' | 'voice_tts' | 'document_summary' | 'analytics';
  const units = Math.max(1, Math.min(10000, Math.round(Number(req.body?.units) || 1)));
  const unitPriceMap: Record<string, number> = {
    business_coach: 1.0,
    listing_draft: 0.7,
    voice_tts: 1.5,
    document_summary: 1.2,
    analytics: 2.0,
  };
  const costEstimateEtb = roundMoney(units * 0.25);
  const billableAmountEtb = roundMoney(units * (unitPriceMap[feature] || 1));
  const nowIso = new Date().toISOString();
  const userId = req.user!.sub || req.user!.name;

  const usage = {
    id: makeId('aiu'),
    userId,
    userName: req.user!.name,
    feature,
    units,
    costEstimateEtb,
    billableAmountEtb,
    invoiced: true,
    createdAt: nowIso,
  };
  state.aiUsage.unshift(usage);

  const invoice: ProsperityInvoice = {
    id: makeId('pinv'),
    invoiceNumber: `AI-${Date.now().toString().slice(-6)}`,
    accountId: userId,
    accountName: req.user!.name,
    purpose: 'ai_usage',
    targetId: usage.id,
    amountEtb: billableAmountEtb,
    currency: 'ETB',
    dueAt: new Date(Date.now() + 7 * 86400000).toISOString(),
    status: 'open',
    createdAt: nowIso,
  };
  state.invoices.unshift(invoice);

  const providerRef = `SBX-AIU-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const payment: ProsperityPaymentSession = {
    id: makeId('ppay'),
    adapterMode: 'SANDBOX',
    purpose: 'ai_invoice',
    targetId: invoice.id,
    payerId: userId,
    payerName: req.user!.name,
    amountEtb: billableAmountEtb,
    currency: 'ETB',
    providerRef,
    hostedCheckoutUrl: `/sandbox-checkout/${providerRef}`,
    status: 'pending',
    idempotencyKey: sanitize(req.body?.idempotencyKey, 80) || makeId('idem'),
    createdAt: nowIso,
  };
  state.payments.unshift(payment);
  writeDb(db);
  res.status(201).json({ usage, invoice, payment, adapterMode: 'SANDBOX' });
});

// 7. VERTICAL SLICE E — Sponsored Ad Campaign -> Human Approval -> Delivery Report -> Billing
prosperityRouter.post('/prosperity/ads', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const title = sanitize(req.body?.title, 120);
  const budgetEtb = roundMoney(Number(req.body?.budgetEtb) || 0);
  const placement = (
    ['Marketplace Featured', 'Category Banner', 'Search Sponsored'].includes(req.body?.placement)
      ? req.body.placement
      : 'Marketplace Featured'
  ) as ProsperityAdCampaign['placement'];
  if (!title || budgetEtb <= 0) {
    res.status(400).json({ error: 'Campaign title and positive budget are required.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const advertiserId = req.user!.sub || req.user!.name;
  const campaign: ProsperityAdCampaign = {
    id: makeId('pad'),
    advertiserId,
    advertiserName: req.user!.name,
    title,
    placement,
    budgetEtb,
    impressions: 0,
    clicks: 0,
    status: 'pending_approval',
    paymentStatus: 'unpaid',
    labeledSponsored: true,
    usesSensitiveData: false,
    createdAt: nowIso,
  };
  state.adCampaigns.unshift(campaign);

  const providerRef = `SBX-AD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const payment: ProsperityPaymentSession = {
    id: makeId('ppay'),
    adapterMode: 'SANDBOX',
    purpose: 'ad_campaign',
    targetId: campaign.id,
    payerId: advertiserId,
    payerName: req.user!.name,
    amountEtb: budgetEtb,
    currency: 'ETB',
    providerRef,
    hostedCheckoutUrl: `/sandbox-checkout/${providerRef}`,
    status: 'pending',
    idempotencyKey: sanitize(req.body?.idempotencyKey, 80) || makeId('idem'),
    createdAt: nowIso,
  };
  state.payments.unshift(payment);
  appendAiAudit(state, {
    actorType: 'human',
    actorId: advertiserId,
    action: 'ad.submitted_for_approval',
    entityType: 'ad_campaign',
    entityId: campaign.id,
    details: `${title} (${budgetEtb} ETB) awaits human approval.`,
  });
  writeDb(db);
  res.status(201).json({ campaign, payment, adapterMode: 'SANDBOX' });
});

prosperityRouter.post(
  '/prosperity/ads/:id/approve',
  authenticate,
  allow(...OWNER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    const campaign = state.adCampaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Ad campaign not found.' });
      return;
    }
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    campaign.status = decision === 'approved' ? 'approved_active' : 'rejected';
    campaign.approvedBy = req.user!.name;
    campaign.approvedAt = new Date().toISOString();
    appendAiAudit(state, {
      actorType: 'human',
      actorId: req.user!.sub || req.user!.name,
      action: `ad.${decision}`,
      entityType: 'ad_campaign',
      entityId: campaign.id,
      details: `${campaign.title} ${decision} by ${req.user!.name}.`,
    });
    writeDb(db);
    res.json({ campaign });
  },
);

// 8. Server-Side Signed Webhook Receiver (HMAC-SHA256 + Idempotency)
prosperityRouter.post('/prosperity/webhooks/sandbox', (req, res) => {
  const sig = String(req.headers['x-prosperity-signature'] || '');
  const rawBody = JSON.stringify(req.body || {});
  if (!verifyWebhookSignature(rawBody, sig)) {
    res.status(401).json({ error: 'Invalid or missing webhook signature.' });
    return;
  }
  const db = readDb();
  const result = applyVerifiedSandboxPayment({
    db,
    paymentId: sanitize(req.body?.paymentId, 80),
    providerRef: sanitize(req.body?.providerRef, 80),
    webhookEventId: sanitize(req.body?.webhookEventId, 120) || makeId('ev'),
    outcome: req.body?.outcome === 'failed' ? 'failed' : 'paid',
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  writeDb(db);
  res.status(result.status).json({
    ok: true,
    deduplicated: Boolean(result.deduplicated),
    payment: result.payment,
    adapterMode: 'SANDBOX',
  });
});

// Sandbox-only helper: signs webhook server-side (never leaks secret to browser!)
prosperityRouter.post('/prosperity/sandbox/simulate-webhook', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const paymentId = sanitize(req.body?.paymentId, 80);
  const payment = state.payments.find((p) => p.id === paymentId);
  if (!payment) {
    res.status(404).json({ error: 'Payment session not found.' });
    return;
  }
  const isOwner = (OWNER_ROLES as readonly string[]).includes(req.user!.role);
  if (!isOwner && payment.payerId !== (req.user!.sub || req.user!.name)) {
    res.status(403).json({ error: 'You can only simulate sandbox webhooks for your own checkout session.' });
    return;
  }
  const payload = {
    paymentId: payment.id,
    providerRef: payment.providerRef,
    webhookEventId: sanitize(req.body?.webhookEventId, 120) || `sbx-ev-${payment.id}-${req.body?.outcome === 'failed' ? 'fail' : 'paid'}`,
    outcome: req.body?.outcome === 'failed' ? 'failed' : 'paid',
  };
  const sig = signWebhookPayload(JSON.stringify(payload));
  if (!verifyWebhookSignature(JSON.stringify(payload), sig)) {
    res.status(500).json({ error: 'Sandbox signature verification failed.' });
    return;
  }
  const result = applyVerifiedSandboxPayment({
    db,
    paymentId: payload.paymentId,
    providerRef: payload.providerRef,
    webhookEventId: payload.webhookEventId,
    outcome: payload.outcome as 'paid' | 'failed',
  });
  writeDb(db);
  res.json({
    ok: result.ok,
    deduplicated: Boolean(result.deduplicated),
    payment: result.payment,
    adapterMode: 'SANDBOX',
    notice: 'SANDBOX simulation verified server-side via HMAC-SHA256. No real money moved.',
  });
});

// 9. Tenant-Isolated Seller / Instructor Personal Statement
prosperityRouter.get('/prosperity/my-statement', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const userId = req.user!.sub || req.user!.name;
  const sellerKey =
    sanitize(req.query.sellerKey as string, 80) && (OWNER_ROLES as readonly string[]).includes(req.user!.role)
      ? sanitize(req.query.sellerKey as string, 80)
      : userId;

  const balance = computeSellerBalance(state, sellerKey);
  const mySubscriptions = state.subscriptions.filter((s) => s.userId === userId);
  const myOrdersAsBuyer = state.orders.filter((o) => o.buyerId === userId);
  const myOrdersAsSeller = state.orders.filter((o) => o.sellerId === sellerKey);
  const myCourseSales = state.courseSales.filter((c) => c.instructorId === sellerKey || c.buyerId === userId);
  const myInvoices = state.invoices.filter((i) => i.accountId === userId);
  const myPayouts = state.payouts.filter((p) => p.sellerId === sellerKey);
  const myAds = state.adCampaigns.filter((a) => a.advertiserId === userId);

  res.json({
    balance,
    subscriptions: mySubscriptions,
    ordersAsBuyer: myOrdersAsBuyer,
    ordersAsSeller: myOrdersAsSeller,
    courseSales: myCourseSales,
    invoices: myInvoices,
    payouts: myPayouts,
    adCampaigns: myAds,
  });
});

// 10. Payouts & Refunds (Mandatory Human Approval!)
prosperityRouter.post('/prosperity/payouts/request', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const sellerId =
    (OWNER_ROLES as readonly string[]).includes(req.user!.role) && sanitize(req.body?.sellerId, 80)
      ? sanitize(req.body?.sellerId, 80)
      : req.user!.sub || req.user!.name;
  const amountEtb = roundMoney(Number(req.body?.amountEtb) || 0);
  const bal = computeSellerBalance(state, sellerId);
  if (amountEtb <= 0 || amountEtb > bal.availableBalanceEtb) {
    res.status(400).json({ error: `Requested amount exceeds available balance (${bal.availableBalanceEtb} ETB).` });
    return;
  }
  const payout: ProsperityPayout = {
    id: makeId('ppyo'),
    sellerId,
    sellerName: sanitize(req.body?.sellerName, 120) || req.user!.name,
    amountEtb,
    currency: 'ETB',
    status: 'pending_approval',
    reason: sanitize(req.body?.reason, 240) || 'Seller earnings payout request',
    requestedAt: new Date().toISOString(),
  };
  state.payouts.unshift(payout);
  appendAiAudit(state, {
    actorType: 'human',
    actorId: req.user!.sub || req.user!.name,
    action: 'payout.requested',
    entityType: 'payout',
    entityId: payout.id,
    details: `${payout.sellerName} requested ${amountEtb} ETB payout (human approval required).`,
  });
  writeDb(db);
  res.status(201).json({ payout });
});

prosperityRouter.post(
  '/prosperity/payouts/:id/decide',
  authenticate,
  allow(...OWNER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    const payout = state.payouts.find((p) => p.id === req.params.id);
    if (!payout) {
      res.status(404).json({ error: 'Payout request not found.' });
      return;
    }
    if (payout.status !== 'pending_approval') {
      res.status(409).json({ error: `Payout already decided (${payout.status}).` });
      return;
    }
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const nowIso = new Date().toISOString();
    payout.approvedBy = req.user!.name;
    payout.approvedAt = nowIso;
    payout.decisionNote = sanitize(req.body?.note, 240) || undefined;

    if (decision === 'approved') {
      payout.status = 'paid';
      payout.paidAt = nowIso;
      postSellerLedger(state, {
        sellerId: payout.sellerId,
        sellerName: payout.sellerName,
        sourceType: 'payout',
        sourceId: payout.id,
        idempotencyKey: `payout:${payout.id}:debit`,
        debitEtb: payout.amountEtb,
        creditEtb: 0,
        currency: payout.currency,
        description: `Approved seller payout released (SANDBOX) by ${req.user!.name}`,
      });
    } else {
      payout.status = 'rejected';
    }
    appendAiAudit(state, {
      actorType: 'human',
      actorId: req.user!.sub || req.user!.name,
      action: `payout.${decision}`,
      entityType: 'payout',
      entityId: payout.id,
      details: `${payout.amountEtb} ETB payout ${decision} by ${req.user!.name}.`,
    });
    writeDb(db);
    res.json({ payout });
  },
);

prosperityRouter.post('/prosperity/refunds/request', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureProsperityState(db);
  const paymentId = sanitize(req.body?.paymentId, 80);
  const payment = state.payments.find((p) => p.id === paymentId);
  if (!payment || payment.status !== 'verified_paid') {
    res.status(404).json({ error: 'Verified paid payment not found.' });
    return;
  }
  const isOwner = (OWNER_ROLES as readonly string[]).includes(req.user!.role);
  if (!isOwner && payment.payerId !== (req.user!.sub || req.user!.name)) {
    res.status(403).json({ error: 'Not authorized to request refund for this payment.' });
    return;
  }

  let platformShareReversalEtb = 0;
  let sellerShareReversalEtb = 0;
  if (payment.purpose === 'order') {
    const order = state.orders.find((o) => o.id === payment.targetId);
    if (order) {
      platformShareReversalEtb = roundMoney(order.commissionEtb + order.disclosedBuyerFeeEtb);
      sellerShareReversalEtb = order.sellerNetEtb;
    }
  } else if (payment.purpose === 'course_sale') {
    const sale = state.courseSales.find((c) => c.id === payment.targetId);
    if (sale) {
      platformShareReversalEtb = sale.platformFeeEtb;
      sellerShareReversalEtb = sale.instructorShareEtb;
    }
  } else {
    platformShareReversalEtb = payment.amountEtb;
  }

  const refund: ProsperityRefund = {
    id: makeId('pref'),
    paymentId: payment.id,
    sourceType:
      payment.purpose === 'order' || payment.purpose === 'course_sale' ? payment.purpose : 'subscription',
    sourceId: payment.targetId,
    amountEtb: payment.amountEtb,
    platformShareReversalEtb,
    sellerShareReversalEtb,
    reason: sanitize(req.body?.reason, 300) || 'Refund requested for human review',
    status: 'pending_approval',
    requestedBy: req.user!.name,
    requestedAt: new Date().toISOString(),
  };
  state.refunds.unshift(refund);
  writeDb(db);
  res.status(201).json({ refund });
});

prosperityRouter.post(
  '/prosperity/refunds/:id/decide',
  authenticate,
  allow(...OWNER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    const refund = state.refunds.find((r) => r.id === req.params.id);
    if (!refund) {
      res.status(404).json({ error: 'Refund request not found.' });
      return;
    }
    if (refund.status !== 'pending_approval') {
      res.status(409).json({ error: `Refund already decided (${refund.status}).` });
      return;
    }
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const nowIso = new Date().toISOString();
    refund.status = decision;
    refund.approvedBy = req.user!.name;
    refund.approvedAt = nowIso;
    refund.decisionNote = sanitize(req.body?.note, 240) || undefined;

    if (decision === 'approved') {
      const payment = state.payments.find((p) => p.id === refund.paymentId);
      if (payment) payment.status = 'refunded';

      if (refund.platformShareReversalEtb > 0) {
        postPlatformLedger(state, {
          revenueType: 'refund',
          sourceType: refund.sourceType,
          sourceId: refund.id,
          idempotencyKey: `refund:${refund.id}:platform`,
          debitEtb: refund.platformShareReversalEtb,
          creditEtb: 0,
          currency: 'ETB',
          description: `Approved refund platform reversal (${refund.reason})`,
        });
      }

      if (refund.sourceType === 'order') {
        const order = state.orders.find((o) => o.id === refund.sourceId);
        if (order) {
          order.paymentStatus = 'refunded';
          order.deliveryStatus = 'cancelled';
          postSellerLedger(state, {
            sellerId: order.sellerId,
            sellerName: order.sellerName,
            sourceType: 'refund',
            sourceId: refund.id,
            idempotencyKey: `refund:${refund.id}:seller`,
            debitEtb: refund.sellerShareReversalEtb,
            creditEtb: 0,
            currency: 'ETB',
            description: `Approved refund adjustment for ${order.orderNumber}`,
          });
        }
      } else if (refund.sourceType === 'course_sale') {
        const sale = state.courseSales.find((c) => c.id === refund.sourceId);
        if (sale) {
          sale.status = 'refunded';
          postSellerLedger(state, {
            sellerId: sale.instructorId,
            sellerName: sale.instructorName,
            sourceType: 'refund',
            sourceId: refund.id,
            idempotencyKey: `refund:${refund.id}:instructor`,
            debitEtb: refund.sellerShareReversalEtb,
            creditEtb: 0,
            currency: 'ETB',
            description: `Approved refund adjustment for course ${sale.courseTitle}`,
          });
        }
      }
    }

    appendAiAudit(state, {
      actorType: 'human',
      actorId: req.user!.sub || req.user!.name,
      action: `refund.${decision}`,
      entityType: 'refund',
      entityId: refund.id,
      details: `${refund.amountEtb} ETB refund ${decision} by ${req.user!.name}.`,
    });
    writeDb(db);
    res.json({ refund });
  },
);

// 11. Owner Revenue Dashboard (strictly aggregated financial/system metrics — NO private user content!)
prosperityRouter.get(
  '/prosperity/owner/dashboard',
  authenticate,
  allow(...OWNER_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    res.json({
      summary: computeOwnerRevenueSummary(state),
      commissionRules: state.commissionRules,
      platformLedger: state.platformLedger.slice(0, 100),
      pendingPayouts: state.payouts.filter((p) => p.status === 'pending_approval'),
      pendingRefunds: state.refunds.filter((r) => r.status === 'pending_approval'),
      pendingAds: state.adCampaigns.filter((a) => a.status === 'pending_approval'),
      operatingCosts: state.operatingCosts.slice(0, 50),
      privacyNotice:
        'Owner view contains aggregated financial & system telemetry only. Private messages, student records, and raw national IDs are strictly excluded.',
    });
  },
);

prosperityRouter.post(
  '/prosperity/owner/operating-costs',
  authenticate,
  allow(...OWNER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    const amountEtb = roundMoney(Number(req.body?.amountEtb) || 0);
    const description = sanitize(req.body?.description, 200);
    const category = (
      ['hosting', 'ai_inference', 'support', 'staff', 'provider_fee', 'tax', 'other'].includes(req.body?.category)
        ? req.body.category
        : 'hosting'
    ) as 'hosting' | 'ai_inference' | 'support' | 'staff' | 'provider_fee' | 'tax' | 'other';
    if (amountEtb <= 0 || !description) {
      res.status(400).json({ error: 'Positive amount and description are required.' });
      return;
    }
    const cost = {
      id: makeId('pcost'),
      category,
      description,
      amountEtb,
      currency: 'ETB',
      recordedBy: req.user!.name,
      recordedAt: new Date().toISOString(),
    };
    state.operatingCosts.unshift(cost);
    postPlatformLedger(state, {
      revenueType: category === 'provider_fee' ? 'provider_fee' : category === 'tax' ? 'tax' : 'operating_cost',
      sourceType: 'operating_cost',
      sourceId: cost.id,
      idempotencyKey: `cost:${cost.id}`,
      debitEtb: amountEtb,
      creditEtb: 0,
      currency: 'ETB',
      description: `[${category}] ${description}`,
    });
    writeDb(db);
    res.status(201).json({ cost, summary: computeOwnerRevenueSummary(state) });
  },
);

prosperityRouter.patch(
  '/prosperity/owner/commission-rules',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    const scope = req.body?.scope === 'course' ? 'course' : 'marketplace';
    const ratePct = roundMoney(Math.max(0, Math.min(50, Number(req.body?.ratePct))));
    if (!Number.isFinite(ratePct)) {
      res.status(400).json({ error: 'Valid commission percentage (0–50%) is required.' });
      return;
    }
    let rule = state.commissionRules.find((r) => r.scope === scope);
    if (!rule) {
      rule = {
        id: `rule-${scope}`,
        scope,
        ratePct,
        buyerFeeEtb: 0,
        sellerProviderFeePct: 1.5,
        taxPct: 0,
        effectiveAt: new Date().toISOString(),
        updatedBy: req.user!.name,
      };
      state.commissionRules.push(rule);
    } else {
      rule.ratePct = ratePct;
      rule.effectiveAt = new Date().toISOString();
      rule.updatedBy = req.user!.name;
      if (req.body?.sellerProviderFeePct !== undefined) {
        rule.sellerProviderFeePct = roundMoney(Math.max(0, Math.min(10, Number(req.body.sellerProviderFeePct) || 0)));
      }
      if (req.body?.taxPct !== undefined) {
        rule.taxPct = roundMoney(Math.max(0, Math.min(25, Number(req.body.taxPct) || 0)));
      }
    }
    appendAiAudit(state, {
      actorType: 'human',
      actorId: req.user!.sub || req.user!.name,
      action: 'commission_rule.updated',
      entityType: 'commission_rule',
      entityId: rule.id,
      details: `Updated ${scope} commission to ${rule.ratePct}% prospectively (never retroactive).`,
    });
    writeDb(db);
    res.json({ rule });
  },
);

// 12. Autonomous Business AI 24/7 Orchestrator Routes
prosperityRouter.get(
  '/ai-ops/overview',
  authenticate,
  allow(...OWNER_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    res.json({
      policyVersion: state.policyVersion,
      agents: state.aiAgents,
      toolPolicies: AI_TOOL_POLICIES,
      tasks: state.aiTasks.slice(0, 60),
      approvals: state.aiApprovals.slice(0, 60),
      incidents: state.aiIncidents.slice(0, 40),
      auditEvents: state.aiAuditEvents.slice(0, 80),
      worker: {
        lastWorkerRunAt: state.lastWorkerRunAt || null,
        workerRunsCount: state.workerRunsCount,
      },
    });
  },
);

prosperityRouter.post(
  '/ai-ops/tasks',
  authenticate,
  allow(...OWNER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const agentId = sanitize(req.body?.agentId, 60) || 'agent-owner-ops';
    const toolName = sanitize(req.body?.toolName, 80);
    const inputRef = sanitize(req.body?.inputRef, 120) || 'aggregate';
    const summary = sanitize(req.body?.summary, 240) || `Scheduled ${toolName}`;
    const idempotencyKey = sanitize(req.body?.idempotencyKey, 120) || makeId('idem');
    const amountEtb = req.body?.amountEtb !== undefined ? Number(req.body.amountEtb) : undefined;

    if (!toolName) {
      res.status(400).json({ error: 'toolName is required.' });
      return;
    }

    const result = submitAiTask({
      db,
      agentId,
      toolName,
      inputRef,
      summary,
      idempotencyKey,
      requestedBy: req.user!.name,
      amountEtb,
    });
    writeDb(db);
    res.status(result.status).json(result);
  },
);

prosperityRouter.post(
  '/ai-ops/worker/run',
  authenticate,
  allow(...OWNER_ROLES),
  (_req: AuthRequest, res) => {
    const db = readDb();
    const report = runAiWorkerCycle(db);
    writeDb(db);
    res.json({ ok: true, report });
  },
);

prosperityRouter.post(
  '/ai-ops/approvals/:id/decide',
  authenticate,
  allow(...OWNER_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const state = ensureProsperityState(db);
    const approval = state.aiApprovals.find((a) => a.id === req.params.id);
    if (!approval) {
      res.status(404).json({ error: 'AI approval item not found.' });
      return;
    }
    if (approval.status !== 'pending') {
      res.status(409).json({ error: `Approval already decided (${approval.status}).` });
      return;
    }
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const nowIso = new Date().toISOString();
    approval.status = decision;
    approval.decision = decision;
    approval.approvedBy = req.user!.name;
    approval.reason = sanitize(req.body?.reason, 240) || undefined;
    approval.decidedAt = nowIso;

    const task = state.aiTasks.find((t) => t.id === approval.taskId);
    if (task) {
      task.status = decision === 'approved' ? 'completed' : 'failed';
      task.completedAt = nowIso;
      task.updatedAt = nowIso;
      if (decision === 'rejected') task.lastError = approval.reason || 'Rejected by human approver.';
    }

    appendAiAudit(state, {
      taskId: approval.taskId,
      actorType: 'human',
      actorId: req.user!.sub || req.user!.name,
      action: `ai.approval_${decision}`,
      entityType: 'ai_approval',
      entityId: approval.id,
      details: `${approval.toolName} ${decision} by ${req.user!.name}.`,
    });
    writeDb(db);
    res.json({ approval, task });
  },
);
