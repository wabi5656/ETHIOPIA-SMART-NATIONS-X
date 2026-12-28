-- 017_esnx_prosperity_and_ai_ops.sql
-- ESN-X Prosperity Engine & Autonomous Business AI 24/7 Schema
-- Strictly separates 100% platform-owned revenue from third-party seller/instructor payout liabilities.
-- Never stores card PAN/CVV, private messages, student learning content, or raw national IDs.

CREATE TABLE IF NOT EXISTS revenue_products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  revenue_type TEXT NOT NULL CHECK (revenue_type IN (
    'subscription','marketplace_commission','advertising','ai_usage',
    'course_platform_fee','institution_license','api_enterprise'
  )),
  price NUMERIC(14,2) NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB',
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly','annual','one_time','metered')),
  ai_quota_units INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prosperity_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL REFERENCES revenue_products(id),
  status TEXT NOT NULL CHECK (status IN ('pending_payment','active','past_due','cancelled')),
  renew_at TIMESTAMPTZ NOT NULL,
  cancel_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prosperity_subs_user ON prosperity_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS platform_transactions (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  gross NUMERIC(14,2) NOT NULL,
  fee NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  net NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_ledger_entries (
  id TEXT PRIMARY KEY,
  revenue_type TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  debit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB',
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_ledger_entries (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('order','course_sale','refund','payout')),
  idempotency_key TEXT NOT NULL UNIQUE,
  debit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB',
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_seller_ledger_seller ON seller_ledger_entries(seller_id);

CREATE TABLE IF NOT EXISTS prosperity_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  listing_id TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  subtotal NUMERIC(14,2) NOT NULL,
  commission_rate_pct NUMERIC(5,2) NOT NULL,
  commission NUMERIC(14,2) NOT NULL,
  seller_provider_fee NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  delivery NUMERIC(14,2) NOT NULL DEFAULT 0,
  disclosed_buyer_fee NUMERIC(14,2) NOT NULL DEFAULT 0,
  total NUMERIC(14,2) NOT NULL,
  seller_net NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  payment_status TEXT NOT NULL,
  delivery_status TEXT NOT NULL,
  refund_terms TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS prosperity_payments (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  target_id TEXT NOT NULL,
  payer_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_ref TEXT NOT NULL UNIQUE,
  amount NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS seller_payouts (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'ETB',
  status TEXT NOT NULL CHECK (status IN ('pending_approval','approved','rejected','paid')),
  reason TEXT NOT NULL,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  feature TEXT NOT NULL,
  units INTEGER NOT NULL CHECK (units > 0),
  cost_estimate NUMERIC(14,4) NOT NULL,
  billable_amount NUMERIC(14,2) NOT NULL,
  invoiced BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL,
  title TEXT NOT NULL,
  budget NUMERIC(14,2) NOT NULL CHECK (budget > 0),
  placement TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  labeled_sponsored BOOLEAN NOT NULL DEFAULT TRUE,
  uses_sensitive_data BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS course_sales (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  instructor_id TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  gross NUMERIC(14,2) NOT NULL,
  platform_fee NUMERIC(14,2) NOT NULL,
  tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  provider_fee NUMERIC(14,2) NOT NULL DEFAULT 0,
  instructor_share NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS prosperity_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  target_id TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  due_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES prosperity_payments(id),
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  platform_reversal NUMERIC(14,2) NOT NULL DEFAULT 0,
  seller_reversal NUMERIC(14,2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ
);

-- Autonomous Business AI 24/7 Orchestration Tables
CREATE TABLE IF NOT EXISTS ai_agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  scope TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','paused')),
  policy_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_tool_permissions (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  approval_level TEXT NOT NULL CHECK (approval_level IN ('READ_ONLY','AUTO_ALLOWED','HUMAN_APPROVAL','NEVER_ALLOWED'))
);

CREATE TABLE IF NOT EXISTS ai_tasks (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES ai_agents(id),
  task_type TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  input_ref TEXT NOT NULL,
  result_ref TEXT,
  cost_estimate NUMERIC(14,4) NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ai_approvals (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES ai_tasks(id),
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  decision TEXT,
  reason TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_audit_events (
  id TEXT PRIMARY KEY,
  task_id TEXT,
  agent_id TEXT,
  policy_version TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_budgets (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES ai_agents(id),
  daily_limit NUMERIC(14,2) NOT NULL,
  monthly_limit NUMERIC(14,2) NOT NULL,
  alert_threshold NUMERIC(5,2) NOT NULL DEFAULT 80.00
);

CREATE TABLE IF NOT EXISTS ai_incidents (
  id TEXT PRIMARY KEY,
  task_id TEXT,
  agent_id TEXT,
  severity TEXT NOT NULL CHECK (severity IN ('info','warning','critical')),
  title TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','resolved')),
  resolution TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
