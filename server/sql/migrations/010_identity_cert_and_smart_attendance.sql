-- UEMS Advanced Student Identity, Certificates & Smart 20-Meter BLE Attendance (Migration 010)
-- Additive PostgreSQL schema compatible with Cloud SQL / Drogon C++ backend.

CREATE TABLE IF NOT EXISTS student_id_cards (
  id TEXT PRIMARY KEY,
  card_number TEXT UNIQUE NOT NULL,
  verification_code TEXT UNIQUE NOT NULL,
  student_id TEXT NOT NULL,
  student_uuid TEXT NOT NULL,
  school_id TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  section TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked')),
  approval_stage TEXT NOT NULL DEFAULT 'pending_school' CHECK (
    approval_stage IN ('pending_school', 'school_approved', 'district_verified', 'regional_verified', 'central_verified')
  ),
  approved_by TEXT,
  district_verified_by TEXT,
  regional_verified_by TEXT,
  central_verified_by TEXT,
  issued_at DATE NOT NULL,
  expires_at DATE NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS certificate_approval_ledger (
  id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (
    action IN ('issued', 'school_approved', 'district_verified', 'regional_verified', 'central_verified', 'corrected', 'revoked')
  ),
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity_correction_appeals (
  id TEXT PRIMARY KEY,
  incident_id TEXT,
  student_id TEXT,
  school_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  student_code TEXT NOT NULL,
  appeal_type TEXT NOT NULL CHECK (
    appeal_type IN ('duplicate_id_conflict', 'photo_mismatch', 'paused_registration', 'certificate_correction')
  ),
  requested_change TEXT NOT NULL,
  evidence_note TEXT NOT NULL,
  submitted_by TEXT NOT NULL,
  submitted_role TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected')),
  reviewed_by TEXT,
  reviewed_role TEXT,
  reviewed_at TIMESTAMPTZ,
  decision_note TEXT
);

CREATE TABLE IF NOT EXISTS ble_school_calibrations (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  room_or_zone_name TEXT NOT NULL,
  nominal_radius_meters INTEGER NOT NULL DEFAULT 20 CHECK (nominal_radius_meters BETWEEN 5 AND 50),
  tx_power_dbm INTEGER NOT NULL DEFAULT -59,
  rssi_threshold_present_dbm INTEGER NOT NULL DEFAULT -76,
  rssi_threshold_uncertain_dbm INTEGER NOT NULL DEFAULT -88,
  path_loss_exponent NUMERIC(3,2) NOT NULL DEFAULT 2.40,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, room_or_zone_name)
);

CREATE TABLE IF NOT EXISTS student_ble_tokens (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL UNIQUE,
  student_uuid TEXT NOT NULL,
  school_id TEXT NOT NULL,
  token_public_id TEXT UNIQUE NOT NULL,
  token_secret_hash TEXT NOT NULL,
  key_epoch INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'conflict_suspended')),
  bound_device_label TEXT,
  rotated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS smart_attendance_sessions (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  section TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  zone_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'active', 'paused', 'stopped')),
  nominal_zone_meters INTEGER NOT NULL DEFAULT 20,
  started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  stopped_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS smart_attendance_entries (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES smart_attendance_sessions(id) ON DELETE CASCADE,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'Excused')),
  detection_method TEXT NOT NULL CHECK (detection_method IN ('ble_proximity', 'manual_teacher', 'qr_fallback')),
  ble_signal_rssi_dbm INTEGER,
  signal_confidence TEXT NOT NULL CHECK (signal_confidence IN ('strong_in_zone', 'uncertain_boundary', 'manual_override')),
  requires_teacher_confirmation BOOLEAN NOT NULL DEFAULT FALSE,
  verified_identity BOOLEAN NOT NULL DEFAULT TRUE,
  alert_type TEXT,
  teacher_confirmed_by TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, student_id)
);

CREATE TABLE IF NOT EXISTS smart_attendance_audit_logs (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES smart_attendance_entries(id) ON DELETE CASCADE,
  previous_status TEXT,
  next_status TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance_audio_alerts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES smart_attendance_sessions(id) ON DELETE CASCADE,
  school_id TEXT NOT NULL,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('duplicate_id', 'uncertain_identity', 'manual_confirmation')),
  message TEXT NOT NULL,
  anonymous_cue_code TEXT NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_smart_att_session_date ON smart_attendance_sessions (school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_smart_att_entries_session ON smart_attendance_entries (session_id, student_id);
