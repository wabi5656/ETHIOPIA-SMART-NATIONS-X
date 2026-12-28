-- Ethiopia Smart Nation X (ESN-X) + UEMS X
-- Migration 005: Multilingual Localization Engine, Custom Language Packs, Overrides, Device Sessions, Server Status Logs & Ethiopia Smart Call X

CREATE TABLE IF NOT EXISTS user_language_preferences (
  user_id VARCHAR(80) PRIMARY KEY,
  language_code VARCHAR(16) NOT NULL DEFAULT 'om',
  text_direction VARCHAR(4) NOT NULL DEFAULT 'ltr' CHECK (text_direction IN ('ltr', 'rtl')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custom_language_packs (
  code VARCHAR(16) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  native_name VARCHAR(120) NOT NULL,
  text_direction VARCHAR(4) NOT NULL DEFAULT 'ltr' CHECK (text_direction IN ('ltr', 'rtl')),
  translations_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS translation_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  language_code VARCHAR(16) NOT NULL,
  translation_key VARCHAR(200) NOT NULL,
  override_value TEXT NOT NULL,
  updated_by VARCHAR(120) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (language_code, translation_key)
);

CREATE TABLE IF NOT EXISTS device_sessions (
  jti VARCHAR(96) PRIMARY KEY,
  user_id VARCHAR(80) NOT NULL,
  username VARCHAR(80) NOT NULL,
  role VARCHAR(40) NOT NULL,
  platform VARCHAR(24) NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'desktop', 'android', 'api')),
  device_label VARCHAR(160) NOT NULL,
  ip_address VARCHAR(64),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS callx_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(160) NOT NULL,
  group_type VARCHAR(32) NOT NULL CHECK (group_type IN ('family', 'school', 'work', 'study', 'community')),
  created_by VARCHAR(80) NOT NULL,
  member_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS callx_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_type VARCHAR(16) NOT NULL CHECK (thread_type IN ('direct', 'group')),
  sender_id VARCHAR(80) NOT NULL,
  sender_name VARCHAR(180) NOT NULL,
  recipient_id VARCHAR(80),
  group_id UUID REFERENCES callx_groups(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  attachment_url TEXT,
  attachment_name VARCHAR(200),
  status VARCHAR(20) NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS callx_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_type VARCHAR(20) NOT NULL CHECK (call_type IN ('voice', 'video', 'conference', 'pstn')),
  caller_id VARCHAR(80) NOT NULL,
  caller_name VARCHAR(180) NOT NULL,
  callee_id VARCHAR(80) NOT NULL,
  callee_name VARCHAR(180) NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('ringing', 'connected', 'ended', 'missed', 'declined')),
  low_bandwidth_mode BOOLEAN NOT NULL DEFAULT FALSE,
  consent_recording_accepted BOOLEAN NOT NULL DEFAULT FALSE,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS callx_safety_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id VARCHAR(80) NOT NULL,
  target_user_id VARCHAR(80) NOT NULL,
  event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('block', 'unblock', 'report')),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS server_error_logs (
  id BIGSERIAL PRIMARY KEY,
  route_path VARCHAR(240) NOT NULL,
  method VARCHAR(12) NOT NULL,
  status_code INTEGER NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_device_sessions_user ON device_sessions(user_id, revoked);
CREATE INDEX IF NOT EXISTS idx_callx_messages_thread ON callx_messages(thread_type, recipient_id, group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_callx_calls_user ON callx_calls(caller_id, callee_id, started_at DESC);
