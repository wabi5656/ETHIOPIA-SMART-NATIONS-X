import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-prosperity-'));
let server: Server;
let baseUrl = '';
let adminToken = '';
let sellerToken = '';
let buyerToken = '';
let sellerSub = '';
let signWebhook: (raw: string) => string;

async function jsonReq<T = Record<string, any>>(
  route: string,
  options: { method?: string; token?: string; headers?: Record<string, string>; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  process.chdir(tempDir);
  const { apiRouter } = await import('../server/src/index.ts');
  const authMod = await import('../server/src/auth.ts');
  const engMod = await import('../server/src/services/prosperityEngine.ts');
  signWebhook = engMod.signWebhookPayload;

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  sellerSub = 'usr-seller-1';
  adminToken = authMod.issueSessionToken('national_admin', undefined, true, {
    sub: 'usr-owner-1',
    name: 'Platform Owner',
    ownerVerified: true,
  });
  sellerToken = authMod.issueSessionToken('entrepreneur', undefined, false, {
    sub: sellerSub,
    name: 'Bontu Coffee Seller',
    ownerVerified: false,
  });
  buyerToken = authMod.issueSessionToken('citizen', undefined, false, {
    sub: 'usr-buyer-1',
    name: 'Tola Buyer',
    ownerVerified: false,
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('ESN-X Prosperity Engine — Revenue, Fair Split, Signed Webhooks & AI Ops 24/7', () => {
  let listingId = '';
  let paidOrderPaymentId = '';
  let paidOrderId = '';
  let subPaymentId = '';

  it('rejects unsigned or tampered webhooks (HTTP 401)', async () => {
    const res = await jsonReq('/prosperity/webhooks/sandbox', {
      method: 'POST',
      headers: { 'x-prosperity-signature': 'bad-signature' },
      body: { paymentId: 'ppay-x', providerRef: 'SBX-X', webhookEventId: 'ev-tampered', outcome: 'paid' },
    });
    assert.equal(res.status, 401);
  });

  it('Vertical Slice A: subscription checkout -> failed payment never activates -> signed webhook activates once & deduplicates replay', async () => {
    const sub = await jsonReq('/prosperity/subscriptions', {
      method: 'POST',
      token: sellerToken,
      body: { planId: 'plan-pro' },
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.data.subscription.status, 'pending_payment');
    subPaymentId = sub.data.payment.id;

    // Failed webhook must NOT grant paid access
    const failRes = await jsonReq('/prosperity/sandbox/simulate-webhook', {
      method: 'POST',
      token: sellerToken,
      body: { paymentId: subPaymentId, outcome: 'failed', webhookEventId: 'ev-sub-fail-1' },
    });
    assert.equal(failRes.status, 200);
    const stAfterFail = await jsonReq('/prosperity/my-statement', { token: sellerToken });
    assert.equal(stAfterFail.data.subscriptions[0].status, 'past_due');

    // Valid signed webhook directly via /webhooks/sandbox
    const payload = {
      paymentId: subPaymentId,
      providerRef: sub.data.payment.providerRef,
      webhookEventId: 'ev-sub-paid-1',
      outcome: 'paid',
    };
    const sig = signWebhook(JSON.stringify(payload));
    const paid1 = await jsonReq('/prosperity/webhooks/sandbox', {
      method: 'POST',
      headers: { 'x-prosperity-signature': sig },
      body: payload,
    });
    assert.equal(paid1.status, 200);
    assert.equal(paid1.data.deduplicated, false);

    // Replay same signed webhook -> strictly idempotent!
    const paid2 = await jsonReq('/prosperity/webhooks/sandbox', {
      method: 'POST',
      headers: { 'x-prosperity-signature': sig },
      body: payload,
    });
    assert.equal(paid2.status, 200);
    assert.equal(paid2.data.deduplicated, true);

    const owner = await jsonReq('/prosperity/owner/dashboard', { token: adminToken });
    assert.equal(owner.status, 200);
    assert.equal(owner.data.summary.revenueByStreamEtb.subscription, 490);
    assert.equal(owner.data.summary.activeSubscribersCount, 1);
  });

  it('Vertical Slice B: transparent pre-checkout quote -> order -> commission split (owner gets commission ONLY, seller gets fair net)', async () => {
    const lst = await jsonReq('/xbusiness/marketplace', {
      method: 'POST',
      token: sellerToken,
      body: { title: 'Sidama Honey Jar', priceEtb: 1000, stockQty: 10 },
    });
    assert.equal(lst.status, 201);
    listingId = lst.data.listing.id;

    const quoteRes = await jsonReq('/prosperity/orders/quote', {
      method: 'POST',
      body: { listingId, quantity: 2 },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.data.quote.subtotalEtb, 2000);
    assert.equal(quoteRes.data.quote.agreedCommissionEtb, 160); // 8%
    assert.equal(quoteRes.data.quote.sellerAssignedProviderFeeEtb, 30); // 1.5%
    assert.equal(quoteRes.data.quote.sellerEstimatedNetEtb, 1810);

    const ord = await jsonReq('/prosperity/orders', {
      method: 'POST',
      token: buyerToken,
      body: { listingId, quantity: 2, sellerId: sellerSub },
    });
    assert.equal(ord.status, 201);
    paidOrderId = ord.data.order.id;
    paidOrderPaymentId = ord.data.payment.id;

    const payOk = await jsonReq('/prosperity/sandbox/simulate-webhook', {
      method: 'POST',
      token: buyerToken,
      body: { paymentId: paidOrderPaymentId, outcome: 'paid', webhookEventId: 'ev-ord-paid-1' },
    });
    assert.equal(payOk.status, 200);

    // Owner dashboard gets ONLY 160 commission (NOT 2000 gross!)
    const owner = await jsonReq('/prosperity/owner/dashboard', { token: adminToken });
    assert.equal(owner.data.summary.revenueByStreamEtb.marketplace_commission, 160);
    assert.equal(owner.data.summary.sellerPayoutLiabilityEtb, 1810);
    assert.equal(owner.data.summary.reconciliationBalanced, true);

    // Seller sees own statement; buyer cannot see owner dashboard
    const sellerSt = await jsonReq('/prosperity/my-statement', { token: sellerToken });
    assert.equal(sellerSt.data.balance.availableBalanceEtb, 1810);

    const buyerOwnerBlocked = await jsonReq('/prosperity/owner/dashboard', { token: buyerToken });
    assert.equal(buyerOwnerBlocked.status, 403);
  });

  it('Vertical Slice C, D & E: course fee split, AI usage invoice, and sponsored ad approval', async () => {
    const crs = await jsonReq('/prosperity/course-sales', {
      method: 'POST',
      token: buyerToken,
      body: { courseTitle: 'Coffee Export Basics', instructorId: sellerSub, priceEtb: 1000 },
    });
    assert.equal(crs.status, 201);
    assert.equal(crs.data.split.platformFeeEtb, 150);
    assert.equal(crs.data.split.instructorShareEtb, 835);

    const aiu = await jsonReq('/prosperity/ai-usage', {
      method: 'POST',
      token: sellerToken,
      body: { feature: 'business_coach', units: 10 },
    });
    assert.equal(aiu.status, 201);
    assert.equal(aiu.data.invoice.amountEtb, 10);

    const ad = await jsonReq('/prosperity/ads', {
      method: 'POST',
      token: sellerToken,
      body: { title: 'Featured Sidama Honey', budgetEtb: 500 },
    });
    assert.equal(ad.status, 201);
    assert.equal(ad.data.campaign.status, 'pending_approval');

    const sellerCannotApprove = await jsonReq(`/prosperity/ads/${ad.data.campaign.id}/approve`, {
      method: 'POST',
      token: sellerToken,
      body: { decision: 'approved' },
    });
    assert.equal(sellerCannotApprove.status, 403);

    const ownerApprove = await jsonReq(`/prosperity/ads/${ad.data.campaign.id}/approve`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approved' },
    });
    assert.equal(ownerApprove.status, 200);
    assert.equal(ownerApprove.data.campaign.status, 'approved_active');
  });

  it('Refund updates BOTH platform and seller ledgers cleanly after human approval', async () => {
    const refReq = await jsonReq('/prosperity/refunds/request', {
      method: 'POST',
      token: buyerToken,
      body: { paymentId: paidOrderPaymentId, reason: 'Order cancelled before dispatch' },
    });
    assert.equal(refReq.status, 201);
    const decide = await jsonReq(`/prosperity/refunds/${refReq.data.refund.id}/decide`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approved' },
    });
    assert.equal(decide.status, 200);
    assert.equal(decide.data.refund.status, 'approved');

    const owner = await jsonReq('/prosperity/owner/dashboard', { token: adminToken });
    assert.equal(owner.data.summary.refundsEtb, 160);
    assert.equal(owner.data.summary.sellerPayoutLiabilityEtb, 0);
    assert.equal(owner.data.summary.reconciliationBalanced, true);
  });

  it('Autonomous Business AI 24/7 enforces policy tiers, queues human approval, blocks prohibited tools, and recovers safely', async () => {
    // READ_ONLY task executes safely
    const daily = await jsonReq('/ai-ops/tasks', {
      method: 'POST',
      token: adminToken,
      body: { toolName: 'generate_owner_daily_report', idempotencyKey: 'daily-1', summary: 'Daily owner KPI report' },
    });
    assert.equal(daily.status, 201);

    // Duplicate idempotencyKey does NOT duplicate task
    const dup = await jsonReq('/ai-ops/tasks', {
      method: 'POST',
      token: adminToken,
      body: { toolName: 'generate_owner_daily_report', idempotencyKey: 'daily-1', summary: 'Daily owner KPI report' },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.data.deduplicated, true);

    // Order status notification reads verified server state
    const ordUpd = await jsonReq('/ai-ops/tasks', {
      method: 'POST',
      token: adminToken,
      body: { toolName: 'send_verified_order_update', inputRef: paidOrderId, idempotencyKey: 'ord-upd-1' },
    });
    assert.equal(ordUpd.status, 201);

    // HUMAN_APPROVAL task waits for human decision
    const payoutTask = await jsonReq('/ai-ops/tasks', {
      method: 'POST',
      token: adminToken,
      body: { toolName: 'execute_seller_payout', amountEtb: 1000, idempotencyKey: 'payout-ai-1', summary: 'AI proposes payout' },
    });
    assert.equal(payoutTask.status, 201);
    assert.equal(payoutTask.data.task.status, 'awaiting_approval');

    // NEVER_ALLOWED tools MUST be blocked (HTTP 403) and logged as critical incident
    for (const forbidden of ['charge_hidden_fee', 'read_private_messages', 'read_raw_national_ids', 'transfer_user_funds']) {
      const blk = await jsonReq('/ai-ops/tasks', {
        method: 'POST',
        token: adminToken,
        body: { toolName: forbidden, idempotencyKey: `blk-${forbidden}` },
      });
      assert.equal(blk.status, 403, `${forbidden} must be blocked by AI policy engine`);
    }

    const cycle = await jsonReq('/ai-ops/worker/run', { method: 'POST', token: adminToken });
    assert.equal(cycle.status, 200);
    assert.ok(cycle.data.report.processedCount >= 2);
  });
});
