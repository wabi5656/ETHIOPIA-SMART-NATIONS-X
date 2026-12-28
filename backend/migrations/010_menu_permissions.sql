-- =====================================================================
-- ETHIOPIA SMART NATIONS X (ESN-X)
-- Migration 010: Master Admin Menu Control System
-- Stores 100% Admin-controlled menu visibility, per-user grants,
-- rollback snapshots, and immutable permission change audit entries.
-- =====================================================================

CREATE TABLE IF NOT EXISTS menu_permission_rules (
  menu_key VARCHAR(80) PRIMARY KEY,
  display_name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category VARCHAR(40) NOT NULL CHECK (category IN ('SECTOR_AZ', 'SYSTEM_ADMIN', 'UEMS_CORE', 'SUPPORT')),
  route_path VARCHAR(200) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  user_access_checked BOOLEAN NOT NULL DEFAULT FALSE,
  access_mode VARCHAR(32) NOT NULL DEFAULT 'admin_only'
    CHECK (access_mode IN ('admin_only', 'all_users', 'selected_users')),
  allowed_usernames JSONB NOT NULL DEFAULT '[]'::jsonb,
  allowed_account_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  protected_admin_only BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by VARCHAR(140) NOT NULL DEFAULT 'Super Admin',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_menu_permission_rules_mode
  ON menu_permission_rules (enabled, user_access_checked, access_mode);

CREATE TABLE IF NOT EXISTS menu_permission_snapshots (
  id VARCHAR(80) PRIMARY KEY,
  version INTEGER NOT NULL,
  saved_by VARCHAR(140) NOT NULL,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  summary TEXT NOT NULL DEFAULT '',
  rules_json JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_permission_snapshots_saved_at
  ON menu_permission_snapshots (saved_at DESC);

CREATE TABLE IF NOT EXISTS menu_permission_audit_log (
  id VARCHAR(80) PRIMARY KEY,
  actor_id VARCHAR(128) NOT NULL,
  actor_name VARCHAR(140) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  action VARCHAR(80) NOT NULL,
  menu_key VARCHAR(80),
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_menu_permission_audit_created_at
  ON menu_permission_audit_log (created_at DESC);
