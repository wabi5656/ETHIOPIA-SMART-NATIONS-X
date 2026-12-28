-- ETHIOPIA SMART NATIONS X — v8.0, v9.0, v9.1
-- Cost of Living Reduction, Fair Market, Consumer Rights & Official Rental Protection Schema
-- PostgreSQL 14+ Versioned Migration

CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  user_account_id TEXT UNIQUE NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'ET',
  region_or_city TEXT,
  subcity_or_district TEXT,
  woreda TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'om',
  data_consent_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verified_sellers (
  id TEXT PRIMARY KEY,
  owner_account_id TEXT NOT NULL,
  business_name TEXT NOT NULL,
  seller_type TEXT NOT NULL CHECK (seller_type IN ('farmer', 'cooperative', 'wholesaler', 'retailer', 'small_business')),
  region TEXT NOT NULL,
  city TEXT NOT NULL,
  license_ref TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (verification_status IN ('pending_review', 'verified', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_units (
  code TEXT PRIMARY KEY,
  label_en TEXT NOT NULL,
  label_om TEXT NOT NULL,
  label_am TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit_code TEXT REFERENCES product_units(code),
  essential BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS market_price_records (
  id TEXT PRIMARY KEY,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit_code TEXT REFERENCES product_units(code),
  price_amount NUMERIC(12,2) NOT NULL CHECK (price_amount >= 0),
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  region TEXT NOT NULL,
  city TEXT NOT NULL,
  market_name TEXT NOT NULL,
  source_label TEXT NOT NULL,
  submitted_by_account_id TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'user_reported_unverified' CHECK (verification_status IN ('user_reported_unverified', 'verified', 'flagged', 'outdated')),
  collected_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS advertised_prices (
  id TEXT PRIMARY KEY,
  seller_id TEXT REFERENCES verified_sellers(id),
  product_name TEXT NOT NULL,
  unit_code TEXT REFERENCES product_units(code),
  advertised_amount NUMERIC(12,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  tax_included BOOLEAN NOT NULL DEFAULT TRUE,
  delivery_charge NUMERIC(12,2) NOT NULL DEFAULT 0,
  city TEXT NOT NULL,
  market_name TEXT NOT NULL,
  valid_until DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_price_records (
  id TEXT PRIMARY KEY,
  user_account_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  unit_code TEXT REFERENCES product_units(code),
  advertised_amount NUMERIC(12,2),
  agreed_amount NUMERIC(12,2),
  actual_charged_amount NUMERIC(12,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  discrepancy_amount NUMERIC(12,2),
  seller_or_market TEXT NOT NULL,
  city TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_receipts (
  id TEXT PRIMARY KEY,
  purchase_record_id TEXT NOT NULL REFERENCES purchase_price_records(id) ON DELETE CASCADE,
  receipt_ref TEXT,
  file_sha256 TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS household_budget_entries (
  id TEXT PRIMARY KEY,
  user_account_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('income', 'expense_essential', 'expense_optional', 'saving')),
  category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  period_date DATE NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS farmer_offers (
  id TEXT PRIMARY KEY,
  seller_account_id TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity_available NUMERIC(12,2) NOT NULL,
  unit_code TEXT REFERENCES product_units(code),
  unit_price NUMERIC(12,2) NOT NULL,
  delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  service_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  region TEXT NOT NULL,
  city TEXT NOT NULL,
  verified_seller BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cooperative_buying_pools (
  id TEXT PRIMARY KEY,
  creator_account_id TEXT NOT NULL,
  title TEXT NOT NULL,
  product_name TEXT NOT NULL,
  unit_code TEXT REFERENCES product_units(code),
  target_quantity NUMERIC(12,2) NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  estimated_delivery_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  city TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'target_reached', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cooperative_pool_members (
  id TEXT PRIMARY KEY,
  pool_id TEXT NOT NULL REFERENCES cooperative_buying_pools(id) ON DELETE CASCADE,
  user_account_id TEXT NOT NULL,
  quantity_pledged NUMERIC(12,2) NOT NULL,
  consent_granted BOOLEAN NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (pool_id, user_account_id)
);

CREATE TABLE IF NOT EXISTS landlord_profiles (
  id TEXT PRIMARY KEY,
  user_account_id TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending_review', 'verified')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_profiles (
  id TEXT PRIMARY KEY,
  user_account_id TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending_review', 'verified')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_properties (
  id TEXT PRIMARY KEY,
  landlord_account_id TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'ET',
  region TEXT NOT NULL,
  city TEXT NOT NULL,
  subcity_or_district TEXT NOT NULL,
  woreda TEXT,
  property_type TEXT NOT NULL CHECK (property_type IN ('house', 'room', 'apartment', 'condominium', 'commercial')),
  address_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_listings (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES rental_properties(id) ON DELETE CASCADE,
  landlord_account_id TEXT NOT NULL,
  title TEXT NOT NULL,
  monthly_rent NUMERIC(12,2) NOT NULL,
  deposit_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  service_charges NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  bedrooms INTEGER DEFAULT 1,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'flagged_suspicious')),
  duplicate_fingerprint TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_price_records (
  id TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  subcity_or_district TEXT,
  property_type TEXT NOT NULL,
  monthly_rent NUMERIC(12,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  source_verified BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_contracts (
  id TEXT PRIMARY KEY,
  contract_ref TEXT UNIQUE NOT NULL,
  property_id TEXT REFERENCES rental_properties(id),
  landlord_account_id TEXT NOT NULL,
  landlord_name TEXT NOT NULL,
  tenant_account_id TEXT,
  tenant_name TEXT NOT NULL,
  monthly_rent NUMERIC(12,2) NOT NULL,
  deposit_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  additional_charges NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  start_date DATE NOT NULL,
  duration_months INTEGER NOT NULL DEFAULT 24,
  payment_channel TEXT NOT NULL DEFAULT 'bank_transfer',
  maintenance_terms TEXT,
  increase_terms TEXT,
  renewal_terms TEXT,
  termination_notice_days INTEGER NOT NULL DEFAULT 60,
  dispute_terms TEXT,
  landlord_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  tenant_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'awaiting_confirmation', 'active', 'terminated', 'disputed')),
  version_num INTEGER NOT NULL DEFAULT 1,
  verification_sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_contract_versions (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES rental_contracts(id) ON DELETE CASCADE,
  version_num INTEGER NOT NULL,
  snapshot_json JSONB NOT NULL,
  verification_sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_payments (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES rental_contracts(id),
  payer_account_id TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  payment_method TEXT NOT NULL,
  provider_ref TEXT,
  status TEXT NOT NULL CHECK (status IN ('self_reported_recorded', 'pending_provider_confirmation', 'verified_paid')),
  paid_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_receipts (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES rental_payments(id),
  receipt_code TEXT UNIQUE NOT NULL,
  verification_sha256 TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rent_increase_requests (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES rental_contracts(id),
  proposed_by_account_id TEXT NOT NULL,
  existing_rent NUMERIC(12,2) NOT NULL,
  proposed_rent NUMERIC(12,2) NOT NULL,
  increase_pct NUMERIC(6,2) NOT NULL,
  effective_date DATE NOT NULL,
  reason TEXT NOT NULL,
  jurisdiction_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending_tenant_review' CHECK (status IN ('pending_tenant_review', 'accepted', 'disputed', 'mediation_requested', 'withdrawn')),
  tenant_response TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_notices (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES rental_contracts(id),
  sender_account_id TEXT NOT NULL,
  notice_type TEXT NOT NULL CHECK (notice_type IN ('vacate', 'renewal', 'repair', 'payment_reminder', 'termination')),
  reason TEXT NOT NULL,
  effective_date DATE NOT NULL,
  evidence_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legal_information_sources (
  id TEXT PRIMARY KEY,
  country_code TEXT NOT NULL,
  jurisdiction_label TEXT NOT NULL,
  title TEXT NOT NULL,
  instrument_number TEXT,
  effective_date TEXT,
  last_verified_date TEXT,
  source_authority TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('official_reference_verify_text', 'verified_current', 'needs_update')),
  summary_en TEXT NOT NULL,
  summary_om TEXT NOT NULL,
  summary_am TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS legal_source_versions (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES legal_information_sources(id) ON DELETE CASCADE,
  version_label TEXT NOT NULL,
  notes TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS official_authorities (
  id TEXT PRIMARY KEY,
  country_code TEXT NOT NULL,
  region_or_city TEXT NOT NULL,
  subcity_scope TEXT,
  dispute_category TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  submission_channel TEXT NOT NULL,
  api_connected BOOLEAN NOT NULL DEFAULT FALSE,
  official_portal_url TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS consumer_complaints (
  id TEXT PRIMARY KEY,
  case_ref TEXT UNIQUE NOT NULL,
  reporter_account_id TEXT NOT NULL,
  reporter_role_party TEXT NOT NULL DEFAULT 'consumer' CHECK (reporter_role_party IN ('consumer', 'tenant', 'landlord')),
  domain TEXT NOT NULL CHECK (domain IN ('market_price', 'rental_official', 'marketplace', 'contract')),
  category TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'ET',
  region_or_city TEXT NOT NULL,
  subcity_or_district TEXT,
  woreda TEXT,
  target_authority_name TEXT NOT NULL,
  submission_method TEXT NOT NULL,
  sharing_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  official_ack_number TEXT,
  subject_title TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_expected NUMERIC(12,2),
  amount_charged NUMERIC(12,2),
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  status TEXT NOT NULL CHECK (status IN (
    'DRAFT', 'READY FOR SUBMISSION', 'USER SUBMISSION REQUIRED', 'SUBMITTED',
    'OFFICIALLY ACKNOWLEDGED', 'UNDER REVIEW', 'ADDITIONAL INFORMATION REQUIRED',
    'MEDIATION', 'RESOLVED', 'REFERRED', 'CLOSED'
  )),
  next_required_action TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_evidence (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES consumer_complaints(id) ON DELETE CASCADE,
  submitted_by_account_id TEXT NOT NULL,
  party_label TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  summary_note TEXT NOT NULL,
  sha256_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_investigations (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES consumer_complaints(id) ON DELETE CASCADE,
  reviewer_account_id TEXT NOT NULL,
  status_from TEXT,
  status_to TEXT NOT NULL,
  note TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rental_disputes (
  id TEXT PRIMARY KEY,
  complaint_id TEXT REFERENCES consumer_complaints(id),
  contract_id TEXT REFERENCES rental_contracts(id),
  dispute_type TEXT NOT NULL,
  landlord_statement TEXT,
  tenant_statement TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mediation_requests (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES consumer_complaints(id),
  requested_by_account_id TEXT NOT NULL,
  preferred_date DATE,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'requested',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS institutional_referrals (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES consumer_complaints(id),
  authority_id TEXT REFERENCES official_authorities(id),
  referral_mode TEXT NOT NULL CHECK (referral_mode IN ('manual_packet_user_submission', 'official_api')),
  official_ack_number TEXT,
  referred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_account_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_flag BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS administrator_permissions (
  id TEXT PRIMARY KEY,
  role_name TEXT NOT NULL,
  permission_scope TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mpr_city_prod ON market_price_records(city, product_name);
CREATE INDEX IF NOT EXISTS idx_rentals_city_type ON rental_listings(city, property_type);
CREATE INDEX IF NOT EXISTS idx_complaints_reporter ON consumer_complaints(reporter_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_budget_user_date ON household_budget_entries(user_account_id, period_date DESC);
