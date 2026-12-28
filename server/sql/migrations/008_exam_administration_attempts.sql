-- ESN-X & UEMS X Migration 008:
-- Full Examination Administration, Unrestricted Owner/Admin Attempt Authorization & Audit History

ALTER TABLE IF EXISTS examinations
  ADD COLUMN IF NOT EXISTS school_name VARCHAR(180),
  ADD COLUMN IF NOT EXISTS institution_level VARCHAR(32) DEFAULT 'government_school',
  ADD COLUMN IF NOT EXISTS target_role VARCHAR(24) DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS reopened_by VARCHAR(140),
  ADD COLUMN IF NOT EXISTS reopened_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by VARCHAR(140),
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_reason TEXT,
  ADD COLUMN IF NOT EXISTS archived_by VARCHAR(140),
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(140),
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deletion_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_edited_by VARCHAR(140),
  ADD COLUMN IF NOT EXISTS last_edited_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS examination_attempts (
    id VARCHAR(64) PRIMARY KEY,
    attempt_code VARCHAR(64) NOT NULL UNIQUE,
    examination_id VARCHAR(64) NOT NULL,
    examination_title VARCHAR(180) NOT NULL,
    school_id VARCHAR(64) NOT NULL,
    school_name VARCHAR(180),
    institution_level VARCHAR(32) NOT NULL DEFAULT 'government_school'
      CHECK (institution_level IN ('federal', 'regional', 'city', 'zonal', 'woreda', 'government_school', 'private_school')),
    participant_id VARCHAR(64) NOT NULL,
    participant_type VARCHAR(20) NOT NULL DEFAULT 'student'
      CHECK (participant_type IN ('student', 'teacher')),
    participant_name VARCHAR(160) NOT NULL,
    grade_level VARCHAR(48),
    section VARCHAR(24),
    attempt_number INT NOT NULL DEFAULT 1,
    score NUMERIC(7,2) NOT NULL DEFAULT 0,
    max_score NUMERIC(7,2) NOT NULL DEFAULT 100,
    status VARCHAR(24) NOT NULL DEFAULT 'registered'
      CHECK (status IN ('registered', 'in_progress', 'submitted', 'approved', 'rejected', 'reopened', 'deleted')),
    notes TEXT,
    created_by VARCHAR(140) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by VARCHAR(140),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    approved_by VARCHAR(140),
    approved_at TIMESTAMPTZ,
    rejected_by VARCHAR(140),
    rejected_at TIMESTAMPTZ,
    rejection_reason TEXT,
    reopened_by VARCHAR(140),
    reopened_at TIMESTAMPTZ,
    deleted_by VARCHAR(140),
    deleted_at TIMESTAMPTZ,
    deletion_reason TEXT
);

CREATE TABLE IF NOT EXISTS examination_attempt_history (
    id VARCHAR(64) PRIMARY KEY,
    attempt_id VARCHAR(64) NOT NULL REFERENCES examination_attempts(id) ON DELETE CASCADE,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_name VARCHAR(140) NOT NULL,
    actor_username VARCHAR(100),
    actor_role VARCHAR(40) NOT NULL,
    action VARCHAR(32) NOT NULL
      CHECK (action IN ('CREATED', 'REGISTERED', 'EDITED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'REOPENED', 'DELETED', 'RESTORED', 'PERMANENTLY_DELETED')),
    previous_state JSONB,
    updated_state JSONB,
    reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam ON examination_attempts(examination_id, status);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_school ON examination_attempts(school_id, participant_id);
CREATE INDEX IF NOT EXISTS idx_exam_attempt_history_attempt ON examination_attempt_history(attempt_id, timestamp DESC);
