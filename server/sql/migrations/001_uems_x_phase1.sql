-- Migration 001: UEMS X Phase 1 (MFA, Multi-Tier Institutions, National Student Identity & Transfers)
-- Safe idempotent migration for PostgreSQL 15+

ALTER TABLE schools
  ADD COLUMN IF NOT EXISTS institution_tier VARCHAR(40) NOT NULL DEFAULT 'secondary',
  ADD COLUMN IF NOT EXISTS city VARCHAR(100);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS mfa_enrolled_at TIMESTAMPTZ;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS student_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE IF NOT EXISTS national_student_identities (
  student_uuid UUID PRIMARY KEY REFERENCES students(student_uuid) ON DELETE CASCADE,
  identity_type VARCHAR(30) NOT NULL CHECK (identity_type IN ('national_id','temporary_edu_id')),
  national_id_encrypted TEXT,
  national_id_hmac CHAR(64) UNIQUE,
  national_id_masked VARCHAR(64),
  temporary_edu_id VARCHAR(64) UNIQUE,
  nid_verification_status VARCHAR(40) NOT NULL DEFAULT 'temporary_exempt',
  consent_recorded BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_consent_ref VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_uuid UUID NOT NULL REFERENCES students(student_uuid) ON DELETE CASCADE,
  from_school_id UUID NOT NULL REFERENCES schools(id),
  to_school_id UUID NOT NULL REFERENCES schools(id),
  from_tier VARCHAR(40) NOT NULL,
  to_tier VARCHAR(40) NOT NULL,
  grade_completed VARCHAR(40) NOT NULL,
  target_grade VARCHAR(40) NOT NULL,
  transfer_reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'requested',
  requested_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ
);
