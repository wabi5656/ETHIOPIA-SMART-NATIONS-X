-- UEMS ∞ GLOBAL — Universal Education Super Ecosystem
-- Migration 015: Multi-Region Control Plane, Global Institutional Directory,
-- Verifiable Digital Credentials (W3C VC JSON-LD compatible envelope),
-- Webhook Subscriptions, Privacy/Minor Protection Consents & Retention Requests.
-- Additive migration: preserves all existing tables and data.
-- Note: For production multi-region deployments, partition transactional tables
-- by data_residency_region using PostgreSQL LIST partitioning or regional clusters.

CREATE TABLE IF NOT EXISTS global_regions (
  id                     TEXT PRIMARY KEY CHECK (id IN (
                           'africa', 'europe', 'asia',
                           'north-america', 'south-america',
                           'middle-east', 'oceania'
                         )),
  display_name           TEXT NOT NULL,
  primary_hub            TEXT NOT NULL,
  data_residency_policy  TEXT NOT NULL,
  status                 TEXT NOT NULL CHECK (status IN ('active', 'degraded', 'maintenance', 'planned_external')) DEFAULT 'planned_external',
  cross_region_exchange  BOOLEAN NOT NULL DEFAULT TRUE,
  target_rto_minutes     INT NOT NULL DEFAULT 30,
  target_rpo_minutes     INT NOT NULL DEFAULT 5,
  target_availability_pct NUMERIC(5, 3) NOT NULL DEFAULT 99.900,
  compliance_frameworks  TEXT[] NOT NULL DEFAULT '{}',
  updated_by             TEXT,
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS global_institutions (
  id                     TEXT PRIMARY KEY,
  institution_code       TEXT NOT NULL UNIQUE,
  name                   TEXT NOT NULL,
  institution_type       TEXT NOT NULL CHECK (institution_type IN ('school', 'college', 'university', 'tvet', 'ministry', 'research_center')),
  country_code           TEXT NOT NULL,
  country_name           TEXT NOT NULL,
  region_id              TEXT NOT NULL REFERENCES global_regions(id),
  city                   TEXT NOT NULL,
  data_residency_region  TEXT NOT NULL REFERENCES global_regions(id),
  accreditation_ref      TEXT,
  website_url            TEXT,
  verification_status    TEXT NOT NULL CHECK (verification_status IN ('pending', 'verified', 'suspended')) DEFAULT 'pending',
  is_partner_directory   BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by            TEXT,
  verified_at            TIMESTAMPTZ,
  created_by             TEXT NOT NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_global_inst_region ON global_institutions(region_id, verification_status);

CREATE TABLE IF NOT EXISTS verifiable_credentials (
  id                     TEXT PRIMARY KEY,
  credential_code        TEXT NOT NULL UNIQUE,
  issuer_institution_id  TEXT NOT NULL,
  issuer_name            TEXT NOT NULL,
  subject_id             TEXT NOT NULL,
  subject_name           TEXT NOT NULL,
  credential_type        TEXT NOT NULL CHECK (credential_type IN ('StudentDigitalID', 'TeacherDigitalID', 'DigitalDiploma', 'DigitalCertificate', 'DigitalTranscript', 'EducationPassport')),
  title                  TEXT NOT NULL,
  region_id              TEXT NOT NULL REFERENCES global_regions(id),
  issued_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at             TIMESTAMPTZ,
  payload_json           JSONB NOT NULL,
  signature_hex          TEXT NOT NULL,
  signature_alg          TEXT NOT NULL DEFAULT 'HMAC-SHA256',
  status                 TEXT NOT NULL CHECK (status IN ('active', 'revoked')) DEFAULT 'active',
  revoked_reason         TEXT,
  revoked_by             TEXT,
  revoked_at             TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_verifiable_creds_subject ON verifiable_credentials(subject_id, status);

CREATE TABLE IF NOT EXISTS global_webhooks (
  id                     TEXT PRIMARY KEY,
  owner_user_id          TEXT NOT NULL,
  institution_id         TEXT NOT NULL,
  label                  TEXT NOT NULL,
  target_url             TEXT NOT NULL,
  event_topics           TEXT[] NOT NULL DEFAULT '{}',
  signing_secret_hash    TEXT NOT NULL,
  secret_prefix          TEXT NOT NULL,
  active                 BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS privacy_consents (
  user_id                      TEXT PRIMARY KEY,
  user_name                    TEXT NOT NULL,
  is_minor                     BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_verified            BOOLEAN NOT NULL DEFAULT FALSE,
  allow_cross_region_exchange  BOOLEAN NOT NULL DEFAULT FALSE,
  allow_ai_personalization     BOOLEAN NOT NULL DEFAULT TRUE,
  allow_anonymized_analytics   BOOLEAN NOT NULL DEFAULT TRUE,
  allow_research_aggregation   BOOLEAN NOT NULL DEFAULT FALSE,
  data_residency_region        TEXT NOT NULL REFERENCES global_regions(id),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS data_retention_requests (
  id                     TEXT PRIMARY KEY,
  requester_user_id      TEXT NOT NULL,
  requester_name         TEXT NOT NULL,
  request_type           TEXT NOT NULL CHECK (request_type IN ('export', 'erasure', 'correction', 'residency_transfer')),
  reason                 TEXT NOT NULL,
  status                 TEXT NOT NULL CHECK (status IN ('submitted', 'in_review', 'completed', 'declined')) DEFAULT 'submitted',
  reviewed_by            TEXT,
  review_note            TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
