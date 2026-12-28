-- UEMS Global Enterprise Upgrade (Migration 016)
-- Additive PostgreSQL blueprint preserving all existing tables & records.

CREATE TABLE IF NOT EXISTS institution_admin_roles (
  id VARCHAR(64) PRIMARY KEY,
  school_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64),
  username VARCHAR(64) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  admin_tier VARCHAR(48) NOT NULL CHECK (admin_tier IN ('institution_admin','assistant_admin','department_admin','staff_manager')),
  department VARCHAR(120),
  permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  assigned_by VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, username)
);
CREATE INDEX IF NOT EXISTS idx_inst_admin_school ON institution_admin_roles (school_id);

CREATE TABLE IF NOT EXISTS profile_admin_permissions (
  menu_key VARCHAR(64) PRIMARY KEY,
  label VARCHAR(120) NOT NULL,
  enabled_globally BOOLEAN NOT NULL DEFAULT TRUE,
  disabled_school_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  allowed_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by VARCHAR(160) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS institutional_policies (
  school_id VARCHAR(64) PRIMARY KEY,
  country_code VARCHAR(8) NOT NULL DEFAULT 'ET',
  education_system VARCHAR(80) NOT NULL DEFAULT 'Ethiopian National Curriculum',
  academic_calendar VARCHAR(64) NOT NULL DEFAULT 'Ethiopian (13-Month)',
  grading_system VARCHAR(64) NOT NULL DEFAULT 'Percentage / Letter (A-F)',
  currency_code VARCHAR(8) NOT NULL DEFAULT 'ETB',
  default_language VARCHAR(8) NOT NULL DEFAULT 'om',
  updated_by VARCHAR(160) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS digital_documents (
  id VARCHAR(64) PRIMARY KEY,
  school_id VARCHAR(64) NOT NULL,
  owner_user_id VARCHAR(64) NOT NULL,
  owner_name VARCHAR(160) NOT NULL,
  owner_type VARCHAR(24) NOT NULL CHECK (owner_type IN ('student','teacher','employee','institution')),
  category VARCHAR(48) NOT NULL,
  title VARCHAR(200) NOT NULL,
  file_name VARCHAR(200) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  extension VARCHAR(16) NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256_hash CHAR(64) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  previous_version_id VARCHAR(64),
  verification_status VARCHAR(32) NOT NULL DEFAULT 'pending_verification',
  verified_by VARCHAR(160),
  verified_at TIMESTAMPTZ,
  verification_note TEXT,
  source_server VARCHAR(200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_docs_school_owner ON digital_documents (school_id, owner_user_id);
CREATE INDEX IF NOT EXISTS idx_docs_sha256 ON digital_documents (sha256_hash);

CREATE TABLE IF NOT EXISTS smart_identity_investigations (
  id VARCHAR(64) PRIMARY KEY,
  school_id VARCHAR(64) NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  student_name VARCHAR(160) NOT NULL,
  student_code VARCHAR(64) NOT NULL,
  classroom_name VARCHAR(120) NOT NULL,
  attendance_session_id VARCHAR(64),
  alert_type VARCHAR(64) NOT NULL,
  neutral_message TEXT NOT NULL,
  status VARCHAR(48) NOT NULL DEFAULT 'new_alert',
  investigating_admin VARCHAR(160),
  investigation_result TEXT,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_id_inv_school_status ON smart_identity_investigations (school_id, status);

CREATE TABLE IF NOT EXISTS security_incidents (
  id VARCHAR(64) PRIMARY KEY,
  school_id VARCHAR(64),
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('low','medium','high','critical')),
  category VARCHAR(64) NOT NULL,
  summary TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  reported_by VARCHAR(160) NOT NULL,
  resolved_by VARCHAR(160),
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS developer_members (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64),
  username VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  developer_role VARCHAR(48) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  approved_by VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS developer_features (
  id VARCHAR(64) PRIMARY KEY,
  feature_code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  developer_name VARCHAR(160) NOT NULL,
  version_number VARCHAR(32) NOT NULL,
  previous_version VARCHAR(32),
  stage VARCHAR(48) NOT NULL DEFAULT 'feature_submitted',
  security_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  compatibility_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  activation_status VARCHAR(32) NOT NULL DEFAULT 'inactive',
  target_scope VARCHAR(32) NOT NULL DEFAULT 'all_users',
  target_roles_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_school_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  api_spec_summary TEXT,
  migration_notes TEXT,
  documentation TEXT,
  rollout_percent INTEGER NOT NULL DEFAULT 100,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deployed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_dev_features_stage ON developer_features (stage, activation_status);
