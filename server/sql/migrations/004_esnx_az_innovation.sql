-- Ethiopia Smart Nation X (ESN-X) Phase 2 Migration:
-- Complete A-Z Platform, Configurable App Link, Expanded User Profiles, & 15 Ethiopian Innovation Modules

CREATE TABLE IF NOT EXISTS esnx_app_config (
  id VARCHAR(40) PRIMARY KEY,
  app_url TEXT NOT NULL,
  app_label VARCHAR(160) NOT NULL,
  reachability_status VARCHAR(24) NOT NULL DEFAULT 'unverified' CHECK (
    reachability_status IN ('active', 'unreachable', 'unverified')
  ),
  http_status INTEGER,
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  updated_by VARCHAR(160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id VARCHAR(64) UNIQUE NOT NULL,
  username VARCHAR(64) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  role VARCHAR(40) NOT NULL,
  region VARCHAR(100) NOT NULL,
  sector_focus VARCHAR(140) NOT NULL,
  bio TEXT NOT NULL,
  skills_summary TEXT NOT NULL,
  organization_name VARCHAR(180),
  consent_profile_sharing BOOLEAN NOT NULL DEFAULT FALSE,
  consent_skills_passport BOOLEAN NOT NULL DEFAULT FALSE,
  data_minimization_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_skills_passports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passport_code VARCHAR(48) UNIQUE NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  role VARCHAR(40) NOT NULL,
  education_level VARCHAR(80) NOT NULL,
  verified_credentials_summary TEXT NOT NULL,
  skills TEXT NOT NULL,
  consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  uems_student_uuid VARCHAR(64),
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS esnx_innovation_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,
  track VARCHAR(32) NOT NULL CHECK (track IN ('innovation', 'research', 'investment')),
  title VARCHAR(200) NOT NULL,
  proposer_name VARCHAR(160) NOT NULL,
  organization VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  sector VARCHAR(80) NOT NULL,
  stage VARCHAR(40) NOT NULL,
  summary TEXT NOT NULL,
  funding_needed_etb NUMERIC(14,2),
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_public_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  sector VARCHAR(80) NOT NULL,
  region VARCHAR(100) NOT NULL,
  implementing_agency VARCHAR(180) NOT NULL,
  budget_etb NUMERIC(16,2) NOT NULL,
  progress_pct INTEGER NOT NULL CHECK (progress_pct >= 0 AND progress_pct <= 100),
  status VARCHAR(32) NOT NULL DEFAULT 'in_progress',
  expected_completion DATE NOT NULL,
  updated_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_water_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code VARCHAR(40) UNIQUE NOT NULL,
  station_or_site VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  resource_type VARCHAR(48) NOT NULL,
  quality_status VARCHAR(32) NOT NULL CHECK (quality_status IN ('safe', 'advisory', 'critical')),
  issue_summary TEXT NOT NULL,
  reported_by VARCHAR(160) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  reported_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_citizen_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code VARCHAR(40) UNIQUE NOT NULL,
  category VARCHAR(48) NOT NULL CHECK (category IN ('suggestion', 'service_issue', 'complaint', 'compliment')),
  sector VARCHAR(80) NOT NULL,
  region VARCHAR(100) NOT NULL,
  submitter_name VARCHAR(160) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  details TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_review', 'resolved')),
  officer_response TEXT,
  responded_by VARCHAR(160),
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS esnx_local_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  producer_name VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  region VARCHAR(100) NOT NULL,
  unit VARCHAR(60) NOT NULL,
  price_etb NUMERIC(12,2) NOT NULL CHECK (price_etb > 0),
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_tourism_sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  category VARCHAR(60) NOT NULL,
  heritage_status VARCHAR(80) NOT NULL,
  summary TEXT NOT NULL,
  best_season VARCHAR(80) NOT NULL,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);
