-- Migration 003: ETHIO LIFE TRANSFORMATION ENGINE X (v4.0) & ETHIO JOB RADAR X (v5.0)
-- Compatible with PostgreSQL 14+ (run after 002_safety_evidence_and_device_protect.sql)

BEGIN;

-- =====================================================================
-- ETHIO JOB RADAR X (v5.0) — 16 Core Tables
-- =====================================================================
CREATE TABLE IF NOT EXISTS job_sources (
  id VARCHAR(80) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  source_type VARCHAR(32) NOT NULL CHECK (source_type IN ('public_json_api', 'rss_feed', 'authorized_api', 'employer_direct')),
  feed_url TEXT,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  verification_level VARCHAR(32) NOT NULL DEFAULT 'source_not_verified'
    CHECK (verification_level IN ('verified_source', 'source_not_verified')),
  last_synced_at TIMESTAMPTZ,
  last_status VARCHAR(32) NOT NULL DEFAULT 'never_synced',
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employers (
  id VARCHAR(80) PRIMARY KEY,
  owner_account_id VARCHAR(80),
  organization_name VARCHAR(180) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'Ethiopia',
  city VARCHAR(100),
  website_url TEXT,
  contact_email VARCHAR(180),
  representative_name VARCHAR(140),
  verification_status VARCHAR(32) NOT NULL DEFAULT 'pending_review'
    CHECK (verification_status IN ('pending_review', 'verified', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employer_verifications (
  id VARCHAR(80) PRIMARY KEY,
  employer_id VARCHAR(80) NOT NULL REFERENCES employers(id) ON DELETE CASCADE,
  verified_by_account_id VARCHAR(80) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('verified', 'rejected', 'needs_info')),
  evidence_note TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_categories (
  id VARCHAR(80) PRIMARY KEY,
  slug VARCHAR(80) NOT NULL UNIQUE,
  name_en VARCHAR(120) NOT NULL,
  name_om VARCHAR(120),
  name_am VARCHAR(120)
);

CREATE TABLE IF NOT EXISTS job_listings (
  id VARCHAR(80) PRIMARY KEY,
  source_id VARCHAR(80) REFERENCES job_sources(id) ON DELETE SET NULL,
  employer_id VARCHAR(80) REFERENCES employers(id) ON DELETE SET NULL,
  fingerprint VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(220) NOT NULL,
  employer_name VARCHAR(180) NOT NULL,
  location_label VARCHAR(180) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'Global / Remote',
  work_mode VARCHAR(32) NOT NULL CHECK (work_mode IN ('onsite', 'remote', 'hybrid')),
  employment_type VARCHAR(40) NOT NULL,
  experience_level VARCHAR(60),
  salary_text VARCHAR(120),
  description TEXT NOT NULL,
  required_skills TEXT[] NOT NULL DEFAULT '{}',
  application_url TEXT NOT NULL,
  source_name VARCHAR(140) NOT NULL,
  verification_status VARCHAR(40) NOT NULL DEFAULT 'source_not_verified'
    CHECK (verification_status IN ('verified_source', 'source_not_verified')),
  scam_flag_score INTEGER NOT NULL DEFAULT 0,
  scam_warnings TEXT[] NOT NULL DEFAULT '{}',
  published_at TIMESTAMPTZ,
  deadline_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_listings_active_country ON job_listings (is_active, country, work_mode);

CREATE TABLE IF NOT EXISTS job_requirements (
  id VARCHAR(80) PRIMARY KEY,
  job_id VARCHAR(80) NOT NULL REFERENCES job_listings(id) ON DELETE CASCADE,
  requirement_text TEXT NOT NULL,
  requirement_type VARCHAR(32) NOT NULL DEFAULT 'skill'
);

CREATE TABLE IF NOT EXISTS applicant_profiles (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  headline VARCHAR(180),
  education_level VARCHAR(100),
  experience_years INTEGER NOT NULL DEFAULT 0,
  preferred_locations TEXT[] NOT NULL DEFAULT '{}',
  languages TEXT[] NOT NULL DEFAULT '{}',
  cv_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS applicant_skills (
  id VARCHAR(80) PRIMARY KEY,
  profile_id VARCHAR(80) NOT NULL REFERENCES applicant_profiles(id) ON DELETE CASCADE,
  skill_name VARCHAR(100) NOT NULL,
  proficiency VARCHAR(32) NOT NULL DEFAULT 'beginner'
);

CREATE TABLE IF NOT EXISTS saved_jobs (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  job_id VARCHAR(80) NOT NULL REFERENCES job_listings(id) ON DELETE CASCADE,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_account_id, job_id)
);

CREATE TABLE IF NOT EXISTS job_matches (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  job_id VARCHAR(80) NOT NULL REFERENCES job_listings(id) ON DELETE CASCADE,
  compatibility_score INTEGER NOT NULL CHECK (compatibility_score BETWEEN 0 AND 100),
  matched_skills TEXT[] NOT NULL DEFAULT '{}',
  missing_skills TEXT[] NOT NULL DEFAULT '{}',
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_applications (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  job_id VARCHAR(80) NOT NULL REFERENCES job_listings(id) ON DELETE CASCADE,
  status VARCHAR(40) NOT NULL DEFAULT 'prepared'
    CHECK (status IN ('prepared', 'opened_external_portal', 'submitted_confirmed', 'interview', 'offer', 'rejected', 'withdrawn')),
  cover_letter TEXT,
  external_confirmation_ref VARCHAR(120),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS application_events (
  id VARCHAR(80) PRIMARY KEY,
  application_id VARCHAR(80) NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  event_type VARCHAR(60) NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_alerts (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  keywords TEXT[] NOT NULL DEFAULT '{}',
  preferred_location VARCHAR(120),
  remote_only BOOLEAN NOT NULL DEFAULT FALSE,
  channel VARCHAR(32) NOT NULL DEFAULT 'in_app',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_reports (
  id VARCHAR(80) PRIMARY KEY,
  job_id VARCHAR(80) REFERENCES job_listings(id) ON DELETE SET NULL,
  employer_id VARCHAR(80) REFERENCES employers(id) ON DELETE SET NULL,
  reported_by_account_id VARCHAR(80) NOT NULL,
  reason_category VARCHAR(80) NOT NULL,
  details TEXT NOT NULL,
  review_status VARCHAR(32) NOT NULL DEFAULT 'pending_human_review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS synchronization_logs (
  id VARCHAR(80) PRIMARY KEY,
  source_id VARCHAR(80),
  source_name VARCHAR(160) NOT NULL,
  status VARCHAR(32) NOT NULL CHECK (status IN ('success', 'partial', 'failed')),
  discovered_count INTEGER NOT NULL DEFAULT 0,
  added_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recruitment_interviews (
  id VARCHAR(80) PRIMARY KEY,
  application_id VARCHAR(80) NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  format VARCHAR(40) NOT NULL DEFAULT 'video',
  notes TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled'
);

-- =====================================================================
-- ETHIO LIFE TRANSFORMATION ENGINE X (v4.0) Tables
-- =====================================================================
CREATE TABLE IF NOT EXISTS life_roadmaps (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL UNIQUE,
  interests TEXT[] NOT NULL DEFAULT '{}',
  existing_skills TEXT[] NOT NULL DEFAULT '{}',
  education_level VARCHAR(100),
  experience_level VARCHAR(60),
  goal_statement TEXT,
  available_resources TEXT,
  plan_90_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS course_enrollments (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  track_id VARCHAR(80) NOT NULL,
  level VARCHAR(32) NOT NULL DEFAULT 'beginner',
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  completed_lessons TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_account_id, track_id)
);

CREATE TABLE IF NOT EXISTS financial_ledger_entries (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  entry_type VARCHAR(16) NOT NULL CHECK (entry_type IN ('income', 'expense', 'saving')),
  category VARCHAR(80) NOT NULL,
  amount_etb NUMERIC(14,2) NOT NULL CHECK (amount_etb >= 0),
  note TEXT,
  entry_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_cooperatives (
  id VARCHAR(80) PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  sector VARCHAR(100) NOT NULL,
  region VARCHAR(100) NOT NULL,
  member_count INTEGER NOT NULL DEFAULT 1,
  shared_catalog_summary TEXT,
  created_by_account_id VARCHAR(80) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mentor_profiles (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80),
  full_name VARCHAR(160) NOT NULL,
  expertise VARCHAR(140) NOT NULL,
  bio TEXT,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified_self_listed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_document_drafts (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  doc_type VARCHAR(60) NOT NULL,
  title VARCHAR(180) NOT NULL,
  body_text TEXT NOT NULL,
  legal_label VARCHAR(40) NOT NULL DEFAULT 'TEMPLATE_DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (version)
VALUES ('003_life_engine_and_job_radar')
ON CONFLICT (version) DO NOTHING;

COMMIT;
