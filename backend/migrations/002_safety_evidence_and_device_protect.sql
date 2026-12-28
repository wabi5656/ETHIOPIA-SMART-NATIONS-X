-- Migration 002: Public Safety Radar, Digital Evidence Vault, Emergency Alerts,
-- Smart Admin Radar Audit Logs, and Ethio Device Protect X / Recovery X v2.0
-- Compatible with PostgreSQL 14+ (run after 001_initial_schema.sql)

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS consent_records (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  scope VARCHAR(120) NOT NULL,
  granted BOOLEAN NOT NULL DEFAULT FALSE,
  policy_version VARCHAR(40) NOT NULL DEFAULT '1.0',
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incident_reports (
  id VARCHAR(80) PRIMARY KEY,
  case_reference VARCHAR(64) NOT NULL UNIQUE,
  category VARCHAR(80) NOT NULL,
  severity VARCHAR(24) NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  ai_summary TEXT,
  verification_label VARCHAR(40) NOT NULL DEFAULT 'allegation_unverified'
    CHECK (verification_label IN ('allegation_unverified', 'corroborated_pending_review', 'verified_fact', 'unknown')),
  status VARCHAR(40) NOT NULL DEFAULT 'submitted_pending_review'
    CHECK (status IN ('submitted_pending_review', 'under_human_review', 'escalated_authorized', 'appeal_requested', 'resolved', 'closed')),
  location_label VARCHAR(180) NOT NULL,
  region_scope VARCHAR(80) NOT NULL DEFAULT 'national',
  occurred_at TIMESTAMPTZ NOT NULL,
  reported_by_account_id VARCHAR(80) NOT NULL,
  duplicate_of_case_ref VARCHAR(64),
  correction_or_appeal_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_reports_region_status ON incident_reports (region_scope, status);

CREATE TABLE IF NOT EXISTS incident_evidence (
  id VARCHAR(80) PRIMARY KEY,
  case_reference VARCHAR(64) NOT NULL REFERENCES incident_reports(case_reference) ON DELETE RESTRICT,
  file_name VARCHAR(200) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  sha256_hash VARCHAR(64) NOT NULL,
  storage_ref VARCHAR(260) NOT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED', 'REVIEWED_AUTHENTIC', 'DISPUTED', 'REJECTED')),
  legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
  retention_until DATE,
  uploaded_by_account_id VARCHAR(80) NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_access_logs (
  id VARCHAR(80) PRIMARY KEY,
  evidence_id VARCHAR(80) NOT NULL,
  actor_account_id VARCHAR(80) NOT NULL,
  actor_role VARCHAR(48) NOT NULL,
  action VARCHAR(48) NOT NULL,
  justification TEXT NOT NULL,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS case_assignments (
  id VARCHAR(80) PRIMARY KEY,
  case_reference VARCHAR(64) NOT NULL,
  assigned_officer_id VARCHAR(80) NOT NULL,
  assigned_by_account_id VARCHAR(80) NOT NULL,
  region_scope VARCHAR(80) NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS case_status_history (
  id VARCHAR(80) PRIMARY KEY,
  case_reference VARCHAR(64) NOT NULL,
  previous_status VARCHAR(40),
  new_status VARCHAR(40) NOT NULL,
  changed_by_account_id VARCHAR(80) NOT NULL,
  note TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_alerts (
  id VARCHAR(80) PRIMARY KEY,
  alert_reference VARCHAR(64) NOT NULL UNIQUE,
  alert_type VARCHAR(80) NOT NULL,
  severity VARCHAR(24) NOT NULL CHECK (severity IN ('urgent', 'critical')),
  location_label VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  recipient_groups TEXT[] NOT NULL DEFAULT '{}',
  delivery_status VARCHAR(40) NOT NULL DEFAULT 'logged_pending_dispatch'
    CHECK (delivery_status IN ('queued_offline', 'logged_pending_dispatch', 'acknowledged', 'flagged_false_report', 'resolved')),
  submitted_by_account_id VARCHAR(80) NOT NULL,
  acknowledged_by_account_id VARCHAR(80),
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_records (
  id VARCHAR(80) PRIMARY KEY,
  recipient_account_id VARCHAR(80),
  recipient_group VARCHAR(80),
  channel VARCHAR(32) NOT NULL CHECK (channel IN ('in_app', 'email', 'sms_pending_provider', 'push_pending_provider')),
  title VARCHAR(180) NOT NULL,
  body TEXT NOT NULL,
  delivery_status VARCHAR(40) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_registry (
  id VARCHAR(80) PRIMARY KEY,
  integration_key VARCHAR(80) NOT NULL UNIQUE,
  agency_name VARCHAR(180) NOT NULL,
  authorization_status VARCHAR(40) NOT NULL DEFAULT 'awaiting_authorization'
    CHECK (authorization_status IN ('not_configured', 'awaiting_authorization', 'sandbox_only', 'authorized_live')),
  endpoint_host VARCHAR(200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS synchronization_queue (
  id VARCHAR(80) PRIMARY KEY,
  client_id VARCHAR(120) NOT NULL UNIQUE,
  user_account_id VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  payload_encrypted TEXT NOT NULL,
  sync_status VARCHAR(32) NOT NULL DEFAULT 'pending_server_confirmation',
  conflict_resolution VARCHAR(60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  synced_at TIMESTAMPTZ
);

-- Ethio Device Protect X / Recovery X v2.0 Tables
CREATE TABLE IF NOT EXISTS device_owners (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL UNIQUE,
  verified_email VARCHAR(180),
  identity_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS registered_devices (
  id VARCHAR(80) PRIMARY KEY,
  device_ref_id VARCHAR(64) NOT NULL UNIQUE,
  owner_account_id VARCHAR(80) NOT NULL,
  device_type VARCHAR(32) NOT NULL CHECK (device_type IN ('mobile', 'laptop', 'tablet', 'desktop', 'other')),
  brand_model VARCHAR(140) NOT NULL,
  os_platform VARCHAR(40) NOT NULL,
  serial_encrypted TEXT,
  serial_masked VARCHAR(64),
  imei_encrypted TEXT,
  imei_masked VARCHAR(64),
  status VARCHAR(32) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'lost_mode', 'recovery_review', 'recovered', 'removed')),
  lost_mode_message TEXT,
  lost_mode_activated_at TIMESTAMPTZ,
  last_known_location VARCHAR(180),
  remote_lock_supported BOOLEAN NOT NULL DEFAULT FALSE,
  remote_alarm_supported BOOLEAN NOT NULL DEFAULT FALSE,
  owner_consent_granted BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_enrollments (
  id VARCHAR(80) PRIMARY KEY,
  device_ref_id VARCHAR(64) NOT NULL REFERENCES registered_devices(device_ref_id) ON DELETE CASCADE,
  enrollment_channel VARCHAR(40) NOT NULL CHECK (enrollment_channel IN ('web_pwa', 'android_native', 'ios_mdm', 'windows_mdm', 'macos_mdm')),
  consent_version VARCHAR(32) NOT NULL DEFAULT '1.0',
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS lost_device_reports (
  id VARCHAR(80) PRIMARY KEY,
  recovery_case_id VARCHAR(64) NOT NULL UNIQUE,
  device_ref_id VARCHAR(64) NOT NULL REFERENCES registered_devices(device_ref_id) ON DELETE RESTRICT,
  owner_account_id VARCHAR(80) NOT NULL,
  reported_status VARCHAR(40) NOT NULL DEFAULT 'lost_reported',
  incident_summary TEXT NOT NULL,
  last_seen_location VARCHAR(180),
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS security_events (
  id VARCHAR(80) PRIMARY KEY,
  device_ref_id VARCHAR(64),
  account_id VARCHAR(80),
  event_type VARCHAR(80) NOT NULL,
  severity VARCHAR(24) NOT NULL CHECK (severity IN ('info', 'warning', 'high')),
  summary TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_alerts (
  id VARCHAR(80) PRIMARY KEY,
  device_ref_id VARCHAR(64) NOT NULL,
  recipient_label VARCHAR(180) NOT NULL,
  channel VARCHAR(40) NOT NULL,
  delivery_status VARCHAR(40) NOT NULL DEFAULT 'logged_in_app',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS device_recovery_cases (
  id VARCHAR(80) PRIMARY KEY,
  recovery_case_id VARCHAR(64) NOT NULL UNIQUE,
  device_ref_id VARCHAR(64) NOT NULL,
  owner_account_id VARCHAR(80) NOT NULL,
  assigned_officer_id VARCHAR(80),
  case_status VARCHAR(40) NOT NULL DEFAULT 'open_review'
    CHECK (case_status IN ('open_review', 'referred_law_enforcement', 'recovered', 'closed')),
  evidence_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trusted_contacts (
  id VARCHAR(80) PRIMARY KEY,
  owner_account_id VARCHAR(80) NOT NULL,
  contact_name VARCHAR(140) NOT NULL,
  relationship VARCHAR(80) NOT NULL,
  contact_channel VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS administrator_access_logs (
  id VARCHAR(80) PRIMARY KEY,
  actor_account_id VARCHAR(80) NOT NULL,
  actor_name VARCHAR(140) NOT NULL,
  actor_role VARCHAR(48) NOT NULL,
  resource_type VARCHAR(60) NOT NULL,
  resource_id VARCHAR(80) NOT NULL,
  justification TEXT NOT NULL,
  suspicious_flag BOOLEAN NOT NULL DEFAULT FALSE,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_consents (
  id VARCHAR(80) PRIMARY KEY,
  user_account_id VARCHAR(80) NOT NULL,
  consent_type VARCHAR(80) NOT NULL,
  granted BOOLEAN NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

INSERT INTO schema_migrations (version)
VALUES ('002_safety_evidence_and_device_protect')
ON CONFLICT (version) DO NOTHING;

COMMIT;
