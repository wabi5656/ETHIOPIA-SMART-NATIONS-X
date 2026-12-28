-- ETHIOPIA SMART NATIONS X
-- VERSION 13.5 — ETHIO SMART COMMUNITY & SCHOOL SAFETY RADAR X
-- VERSION 1.0  — ETHIO SMART ATTENDANCE & IDENTITY VERIFICATION X (QR CLASSROOM)
-- PostgreSQL 14+ Versioned Migration (extends 001–007 without duplicating existing tables)
-- Rollback (manual, non-destructive review required): DROP TABLE IF EXISTS <new tables below> CASCADE;

-- ===========================================================================
-- PART A: VERSION 13.5 — SCHOOL & COMMUNITY SAFETY RADAR X
-- ===========================================================================

CREATE TABLE IF NOT EXISTS safety_monitoring_zones (
  id TEXT PRIMARY KEY,
  zone_code TEXT UNIQUE NOT NULL,
  facility_name TEXT NOT NULL,
  zone_type TEXT NOT NULL CHECK (zone_type IN ('school_gate', 'school_corridor', 'playground', 'public_square', 'transit_hub', 'clinic_entrance', 'other')),
  monitoring_source TEXT NOT NULL CHECK (monitoring_source IN ('manual_officer_report', 'approved_camera_pending_api', 'fire_smoke_sensor_pending_api')),
  privacy_notice_text TEXT NOT NULL,
  legal_authorization_ref TEXT,
  authorization_verified BOOLEAN NOT NULL DEFAULT FALSE,
  covert_audio_prohibited BOOLEAN NOT NULL DEFAULT TRUE CHECK (covert_audio_prohibited = TRUE),
  automated_accusation_prohibited BOOLEAN NOT NULL DEFAULT TRUE CHECK (automated_accusation_prohibited = TRUE),
  retention_days INTEGER NOT NULL DEFAULT 30 CHECK (retention_days BETWEEN 1 AND 365),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'awaiting_hardware_api')),
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS safety_radar_incidents (
  id TEXT PRIMARY KEY,
  case_ref TEXT UNIQUE NOT NULL,
  zone_id TEXT REFERENCES safety_monitoring_zones(id) ON DELETE SET NULL,
  facility_name TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('visual_ai_review', 'fire_smoke_sensor', 'crowd_sensor', 'fall_assist_alert', 'human_report')),
  incident_category TEXT NOT NULL CHECK (incident_category IN ('fire_smoke', 'possible_altercation', 'crowd_congestion', 'possible_fall', 'assist_request', 'hazard', 'medical_emergency', 'other')),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
  workflow_status TEXT NOT NULL DEFAULT 'new_report' CHECK (workflow_status IN (
    'new_report',
    'initial_assessment',
    'human_verification',
    'assigned_officer',
    'evidence_review',
    'response_action',
    'resolved',
    'authorized_closure',
    'false_positive'
  )),
  description TEXT NOT NULL,
  evidence_encrypted TEXT,
  evidence_sha256 TEXT,
  assigned_officer_name TEXT,
  location_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_location_note TEXT,
  escalated_to_emergency_services BOOLEAN NOT NULL DEFAULT FALSE,
  human_verified BOOLEAN NOT NULL DEFAULT FALSE,
  retention_expires_at TIMESTAMPTZ NOT NULL,
  reported_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_safety_radar_inc_status ON safety_radar_incidents(workflow_status, created_at DESC);

CREATE TABLE IF NOT EXISTS student_safeguarding_cases (
  id TEXT PRIMARY KEY,
  case_ref TEXT UNIQUE NOT NULL,
  school_id TEXT,
  report_type TEXT NOT NULL CHECK (report_type IN ('bullying', 'harassment', 'threat', 'emergency_help', 'wellbeing')),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
  reporter_masked_ref TEXT NOT NULL,
  summary_encrypted TEXT NOT NULL,
  assigned_safeguarding_officer TEXT,
  workflow_status TEXT NOT NULL DEFAULT 'new_report' CHECK (workflow_status IN (
    'new_report',
    'initial_assessment',
    'human_verification',
    'assigned_officer',
    'response_action',
    'resolved',
    'authorized_closure'
  )),
  escalated_procedure_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS safety_privacy_audit_logs (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===========================================================================
-- PART B: VERSION 1.0 — SMART ONLINE CLASSROOM ATTENDANCE & IDENTITY VERIFY X
-- ===========================================================================

CREATE TABLE IF NOT EXISTS student_devices (
  id TEXT PRIMARY KEY,
  student_account_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  device_fingerprint_hash TEXT NOT NULL,
  device_label TEXT NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_change_approval', 'revoked')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ,
  UNIQUE (student_account_id, device_fingerprint_hash)
);
CREATE INDEX IF NOT EXISTS idx_student_devices_acct ON student_devices(student_account_id);

CREATE TABLE IF NOT EXISTS student_authenticators (
  id TEXT PRIMARY KEY,
  student_account_id TEXT NOT NULL,
  credential_id_hash TEXT UNIQUE NOT NULL,
  authenticator_type TEXT NOT NULL CHECK (authenticator_type IN ('webauthn_passkey', 'account_password_session')),
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qr_attendance_sessions (
  id TEXT PRIMARY KEY,
  session_code TEXT UNIQUE NOT NULL,
  school_id TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  section_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  class_title TEXT NOT NULL,
  teacher_account_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  registered_student_count INTEGER NOT NULL DEFAULT 0,
  opens_at TIMESTAMPTZ NOT NULL,
  late_after_minutes INTEGER NOT NULL DEFAULT 10,
  grace_period_minutes INTEGER NOT NULL DEFAULT 5,
  closes_at TIMESTAMPTZ NOT NULL,
  qr_rotation_seconds INTEGER NOT NULL DEFAULT 25 CHECK (qr_rotation_seconds BETWEEN 10 AND 120),
  session_status TEXT NOT NULL DEFAULT 'active' CHECK (session_status IN ('scheduled', 'active', 'paused', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_qr_att_sessions_teacher ON qr_attendance_sessions(teacher_account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS attendance_qr_tokens (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES qr_attendance_sessions(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS qr_attendance_records (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES qr_attendance_sessions(id) ON DELETE CASCADE,
  student_account_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  device_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PRESENT', 'LATE', 'ABSENT', 'PENDING_REVIEW', 'EXCUSED')),
  verification_note TEXT,
  client_submission_id TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, student_account_id)
);
CREATE INDEX IF NOT EXISTS idx_qr_att_records_session ON qr_attendance_records(session_id, status);

CREATE TABLE IF NOT EXISTS attendance_security_alerts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES qr_attendance_sessions(id) ON DELETE CASCADE,
  student_account_id TEXT,
  student_id TEXT,
  student_name_private TEXT,
  alert_type TEXT NOT NULL CHECK (alert_type IN (
    'duplicate_submission',
    'multi_device_attempt',
    'expired_qr_token',
    'invalid_qr_token',
    'unauthorized_student_id_mismatch',
    'outside_session_window'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  details TEXT NOT NULL,
  reviewed BOOLEAN NOT NULL DEFAULT FALSE,
  reviewed_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES qr_attendance_records(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  requested_by_role TEXT NOT NULL,
  changed_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_qr_audit_logs (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  actor_account_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
