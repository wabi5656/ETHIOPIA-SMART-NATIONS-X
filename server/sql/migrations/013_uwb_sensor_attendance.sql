-- UEMS ∞ — Automatic UWB 10-Meter Attendance Sensor Config & Verified Event Ledger
-- Migration 013 (Additive PostgreSQL schema compatible with Migrations 001–012)

CREATE TABLE IF NOT EXISTS attendance_sensor_config (
    id BIGSERIAL PRIMARY KEY,
    school_id TEXT NOT NULL DEFAULT 'sch-001',
    sensor_type VARCHAR(20) NOT NULL DEFAULT 'UWB',
    radius_meters NUMERIC(5,2) NOT NULL DEFAULT 10.00 CHECK (radius_meters > 0 AND radius_meters <= 50),
    distance_unit VARCHAR(16) NOT NULL DEFAULT 'meters',
    automatic_enabled BOOLEAN DEFAULT TRUE,
    sensor_enabled BOOLEAN DEFAULT TRUE,
    require_registered_student BOOLEAN DEFAULT TRUE,
    require_registered_device BOOLEAN DEFAULT TRUE,
    require_authenticated_sensor BOOLEAN DEFAULT TRUE,
    duplicate_prevention BOOLEAN DEFAULT TRUE,
    daily_enabled BOOLEAN DEFAULT TRUE,
    weekly_enabled BOOLEAN DEFAULT TRUE,
    monthly_enabled BOOLEAN DEFAULT TRUE,
    annual_enabled BOOLEAN DEFAULT TRUE,
    store_entry_time BOOLEAN DEFAULT TRUE,
    store_exit_time BOOLEAN DEFAULT TRUE,
    fallback_enabled BOOLEAN DEFAULT TRUE,
    fallback_methods JSONB NOT NULL DEFAULT '["QR","TEACHER_ENTRY"]'::jsonb,
    updated_by TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attendance_sensor_events (
    id BIGSERIAL PRIMARY KEY,
    school_id TEXT NOT NULL DEFAULT 'sch-001',
    student_id BIGINT NOT NULL,
    student_ref TEXT NOT NULL,
    device_id BIGINT NOT NULL,
    device_ref TEXT NOT NULL,
    event_id UUID UNIQUE NOT NULL,
    sensor_id TEXT,
    distance_meters NUMERIC(6,2),
    event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('ENTRY', 'EXIT', 'QR_FALLBACK', 'TEACHER_ENTRY')),
    verified BOOLEAN DEFAULT FALSE,
    entry_time TIMESTAMPTZ,
    exit_time TIMESTAMPTZ,
    recorded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_att_sensor_cfg_school ON attendance_sensor_config (school_id);
CREATE INDEX IF NOT EXISTS idx_att_sensor_events_student_time ON attendance_sensor_events (student_ref, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_att_sensor_events_school_time ON attendance_sensor_events (school_id, recorded_at DESC);
