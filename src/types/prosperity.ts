export type ProsperityRevenueType =
  | 'subscription'
  | 'marketplace_commission'
  | 'advertising'
  | 'ai_usage'
  | 'course_platform_fee'
  | 'institution_license'
  | 'api_enterprise';

export type FeatureDeliveryStatus = 'IMPLEMENTED' | 'SANDBOX' | 'AWAITING APPROVAL' | 'FUTURE';

export interface RevenueProduct {
  id: string;
  name: string;
  revenueType: ProsperityRevenueType;
  priceEtb: number;
  currency: string;
  billingPeriod: 'monthly' | 'annual' | 'one_time' | 'metered';
  description: string;
  features: string[];
  aiQuotaUnits: number;
  active: boolean;
}

export interface ProsperitySubscription {
  id: string;
  userId: string;
  userName: string;
  planId: string;
  planName: string;
  priceEtb: number;
  currency: string;
  billingPeriod: 'monthly' | 'annual';
  status: 'pending_payment' | 'active' | 'past_due' | 'cancelled';
  renewAt: string;
  cancelAt?: string;
  createdAt: string;
}

export interface CommissionRule {
  id: string;
  scope: 'marketplace' | 'course';
  ratePct: number;
  buyerFeeEtb: number;
  sellerProviderFeePct: number;
  taxPct: number;
  effectiveAt: string;
  updatedBy: string;
}

export interface PlatformLedgerEntry {
  id: string;
  revenueType: ProsperityRevenueType | 'refund' | 'provider_fee' | 'tax' | 'operating_cost';
  sourceType: string;
  sourceId: string;
  idempotencyKey: string;
  debitEtb: number;
  creditEtb: number;
  currency: string;
  description: string;
  createdAt: string;
}

export interface SellerLedgerEntry {
  id: string;
  sellerId: string;
  sellerName: string;
  sourceType: 'order' | 'course_sale' | 'refund' | 'payout';
  sourceId: string;
  idempotencyKey: string;
  debitEtb: number;
  creditEtb: number;
  currency: string;
  description: string;
  createdAt: string;
}

export interface ProsperityOrderQuote {
  listingId: string;
  listingTitle: string;
  sellerId: string;
  sellerName: string;
  quantity: number;
  unitPriceEtb: number;
  subtotalEtb: number;
  deliveryFeeEtb: number;
  taxAmountEtb: number;
  disclosedBuyerFeeEtb: number;
  buyerTotalEtb: number;
  commissionRatePct: number;
  agreedCommissionEtb: number;
  sellerProviderFeePct: number;
  sellerAssignedProviderFeeEtb: number;
  sellerEstimatedNetEtb: number;
  refundTerms: string;
  currency: string;
}

export interface ProsperityOrder {
  id: string;
  orderNumber: string;
  listingId: string;
  listingTitle: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  quantity: number;
  subtotalEtb: number;
  commissionRatePct: number;
  commissionEtb: number;
  sellerProviderFeeEtb: number;
  taxEtb: number;
  deliveryEtb: number;
  disclosedBuyerFeeEtb: number;
  buyerTotalEtb: number;
  sellerNetEtb: number;
  currency: string;
  paymentStatus: 'pending_payment' | 'paid' | 'failed' | 'refunded';
  deliveryStatus: 'awaiting_payment' | 'processing' | 'packed' | 'in_transit' | 'delivered' | 'cancelled';
  refundTerms: string;
  createdAt: string;
  paidAt?: string;
}

export interface ProsperityCourseSale {
  id: string;
  courseId: string;
  courseTitle: string;
  instructorId: string;
  instructorName: string;
  buyerId: string;
  buyerName: string;
  grossEtb: number;
  platformFeeRatePct: number;
  platformFeeEtb: number;
  taxEtb: number;
  providerFeeEtb: number;
  instructorShareEtb: number;
  currency: string;
  status: 'pending_payment' | 'paid' | 'refunded';
  createdAt: string;
  paidAt?: string;
}

export interface ProsperityPaymentSession {
  id: string;
  adapterMode: 'SANDBOX';
  purpose: 'subscription' | 'order' | 'course_sale' | 'ad_campaign' | 'ai_invoice';
  targetId: string;
  payerId: string;
  payerName: string;
  amountEtb: number;
  currency: string;
  providerRef: string;
  hostedCheckoutUrl: string;
  status: 'pending' | 'verified_paid' | 'failed' | 'refunded';
  idempotencyKey: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface ProsperityInvoice {
  id: string;
  invoiceNumber: string;
  accountId: string;
  accountName: string;
  purpose: ProsperityRevenueType;
  targetId: string;
  amountEtb: number;
  currency: string;
  dueAt: string;
  status: 'open' | 'paid' | 'overdue' | 'void';
  createdAt: string;
  paidAt?: string;
}

export interface ProsperityPayout {
  id: string;
  sellerId: string;
  sellerName: string;
  amountEtb: number;
  currency: string;
  status: 'pending_approval' | 'approved' | 'rejected' | 'paid';
  reason: string;
  requestedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  decisionNote?: string;
}

export interface ProsperityRefund {
  id: string;
  paymentId: string;
  sourceType: 'order' | 'course_sale' | 'subscription';
  sourceId: string;
  amountEtb: number;
  platformShareReversalEtb: number;
  sellerShareReversalEtb: number;
  reason: string;
  status: 'pending_approval' | 'approved' | 'rejected';
  requestedBy: string;
  requestedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  decisionNote?: string;
}

export interface ProsperityAdCampaign {
  id: string;
  advertiserId: string;
  advertiserName: string;
  title: string;
  placement: 'Marketplace Featured' | 'Category Banner' | 'Search Sponsored';
  budgetEtb: number;
  impressions: number;
  clicks: number;
  status: 'pending_approval' | 'approved_active' | 'rejected' | 'paused' | 'completed';
  paymentStatus: 'unpaid' | 'paid';
  labeledSponsored: true;
  usesSensitiveData: false;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface ProsperityOperatingCost {
  id: string;
  category: 'hosting' | 'ai_inference' | 'support' | 'staff' | 'provider_fee' | 'tax' | 'other';
  description: string;
  amountEtb: number;
  currency: string;
  recordedBy: string;
  recordedAt: string;
}

export interface AiUsageRecord {
  id: string;
  userId: string;
  userName: string;
  feature: 'business_coach' | 'listing_draft' | 'voice_tts' | 'document_summary' | 'analytics';
  units: number;
  costEstimateEtb: number;
  billableAmountEtb: number;
  invoiced: boolean;
  createdAt: string;
}

export type AiAutonomyLevel = 'READ_ONLY' | 'AUTO_ALLOWED' | 'HUMAN_APPROVAL' | 'NEVER_ALLOWED';

export interface AiAgentConfig {
  id: string;
  name: string;
  scope: string;
  status: 'active' | 'paused';
  policyVersion: string;
  dailyBudgetEtb: number;
  monthlyBudgetEtb: number;
  alertThresholdPct: number;
  spentTodayEtb: number;
  spentMonthEtb: number;
}

export interface AiTaskRecord {
  id: string;
  agentId: string;
  taskType: string;
  toolName: string;
  autonomyLevel: AiAutonomyLevel;
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'dead_letter' | 'blocked_policy';
  idempotencyKey: string;
  inputRef: string;
  summary: string;
  result?: Record<string, unknown>;
  costEstimateEtb: number;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  requestedBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface AiApprovalItem {
  id: string;
  taskId: string;
  toolName: string;
  targetType: string;
  targetId: string;
  summary: string;
  amountEtb?: number;
  requestedBy: string;
  status: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  decision?: 'approved' | 'rejected';
  reason?: string;
  createdAt: string;
  decidedAt?: string;
}

export interface AiAuditEvent {
  id: string;
  taskId?: string;
  agentId?: string;
  policyVersion: string;
  actorType: 'ai_agent' | 'human' | 'webhook' | 'system';
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface AiIncidentRecord {
  id: string;
  taskId?: string;
  agentId?: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  details: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ProsperityEngineState {
  policyVersion: string;
  largeRefundThresholdEtb: number;
  commissionRules: CommissionRule[];
  revenueProducts: RevenueProduct[];
  subscriptions: ProsperitySubscription[];
  platformLedger: PlatformLedgerEntry[];
  sellerLedger: SellerLedgerEntry[];
  orders: ProsperityOrder[];
  courseSales: ProsperityCourseSale[];
  payments: ProsperityPaymentSession[];
  invoices: ProsperityInvoice[];
  payouts: ProsperityPayout[];
  refunds: ProsperityRefund[];
  adCampaigns: ProsperityAdCampaign[];
  operatingCosts: ProsperityOperatingCost[];
  aiUsage: AiUsageRecord[];
  processedWebhookKeys: string[];
  aiAgents: AiAgentConfig[];
  aiTasks: AiTaskRecord[];
  aiApprovals: AiApprovalItem[];
  aiAuditEvents: AiAuditEvent[];
  aiIncidents: AiIncidentRecord[];
  lastWorkerRunAt?: string;
  workerRunsCount: number;
}
