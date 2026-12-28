-- Migration 006: Ethiopia Smart Nation X (ESN-X) Phase 1 Unified Ecosystem
-- Creator & Project Owner: Barsiisaa Mitiku Mamo Nagari
-- Tagline: ONE NATIONAL ID – ONE EDUCATION PASSPORT – ONE COMMUNICATION SYSTEM
-- Implements the 20 unified PostgreSQL UUID tables for Identity, UEMS X / NSID,
-- Global Education Passport, Smart Call X, RBAC, Consent, Devices, and Audit.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(80) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE,
  phone VARCHAR(40),
  password_hash TEXT NOT NULL,
  primary_role VARCHAR(40) NOT NULL DEFAULT 'citizen',
  status VARCHAR(24) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'pending', 'suspended', 'disabled')),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_language VARCHAR(8) NOT NULL DEFAULT 'om'
    CHECK (preferred_language IN ('om', 'en', 'am')),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. user_profiles
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name VARCHAR(200) NOT NULL,
  region VARCHAR(100),
  zone VARCHAR(100),
  woreda VARCHAR(100),
  organization VARCHAR(200),
  avatar_url TEXT,
  bio TEXT,
  low_bandwidth_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. roles
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. permissions
CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(80) UNIQUE NOT NULL,
  module VARCHAR(60) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. user_roles
CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  scope_institution_id UUID,
  granted_by UUID REFERENCES users(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role_id)
);

-- 6. user_sessions
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_jti VARCHAR(120) UNIQUE NOT NULL,
  refresh_token_hash VARCHAR(255) UNIQUE NOT NULL,
  device_label VARCHAR(160),
  ip_address VARCHAR(64),
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

-- 7. identity_references
CREATE TABLE IF NOT EXISTS identity_references (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  identity_mode VARCHAR(32) NOT NULL DEFAULT 'temporary_edu_id'
    CHECK (identity_mode IN ('fayda_demo', 'fayda_verified', 'temporary_edu_id')),
  fayda_ref_hash VARCHAR(255) UNIQUE,
  fayda_masked_ref VARCHAR(64),
  temporary_edu_id VARCHAR(64) UNIQUE,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'TEST VERIFIED', 'VERIFIED', 'REVOKED')),
  adapter_mode VARCHAR(32) NOT NULL DEFAULT 'demo_test_adapter',
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. identity_verification_logs
CREATE TABLE IF NOT EXISTS identity_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  identity_reference_id UUID REFERENCES identity_references(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  adapter_name VARCHAR(80) NOT NULL,
  simulated BOOLEAN NOT NULL DEFAULT TRUE,
  outcome VARCHAR(40) NOT NULL,
  masked_reference VARCHAR(64),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. institutions
CREATE TABLE IF NOT EXISTS institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(220) NOT NULL,
  education_level VARCHAR(48) NOT NULL
    CHECK (education_level IN (
      'kindergarten', 'primary', 'secondary', 'preparatory',
      'tvet', 'college', 'university', 'masters', 'phd',
      'professional_training', 'online_learning', 'international_course'
    )),
  country VARCHAR(80) NOT NULL DEFAULT 'Ethiopia',
  region VARCHAR(100),
  city VARCHAR(100),
  accreditation_status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. student_profiles
CREATE TABLE IF NOT EXISTS student_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  identity_reference_id UUID REFERENCES identity_references(id) ON DELETE SET NULL,
  student_uuid VARCHAR(64) UNIQUE NOT NULL,
  temporary_edu_id VARCHAR(64) UNIQUE,
  full_name VARCHAR(200) NOT NULL,
  primary_institution_id UUID REFERENCES institutions(id) ON DELETE SET NULL,
  current_level VARCHAR(48) NOT NULL DEFAULT 'secondary',
  nsid_adapter_status VARCHAR(32) NOT NULL DEFAULT 'DEMO_LINKED',
  duplicate_guard_key VARCHAR(255) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_student_profiles_uuid ON student_profiles(student_uuid);

-- 11. academic_records
CREATE TABLE IF NOT EXISTS academic_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_profile_id UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  institution_id UUID REFERENCES institutions(id) ON DELETE SET NULL,
  education_level VARCHAR(48) NOT NULL,
  program_name VARCHAR(200) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  term_or_semester VARCHAR(40),
  grade_or_gpa VARCHAR(40),
  credits NUMERIC(6,2) DEFAULT 0,
  completion_status VARCHAR(32) NOT NULL DEFAULT 'completed'
    CHECK (completion_status IN ('enrolled', 'completed', 'transferred', 'graduated')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_academic_records_student ON academic_records(student_profile_id);

-- 12. education_credentials
CREATE TABLE IF NOT EXISTS education_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_profile_id UUID NOT NULL REFERENCES student_profiles(id) ON DELETE CASCADE,
  institution_id UUID REFERENCES institutions(id) ON DELETE SET NULL,
  credential_code VARCHAR(80) UNIQUE NOT NULL,
  credential_type VARCHAR(48) NOT NULL
    CHECK (credential_type IN (
      'transcript', 'diploma', 'degree', 'tvet_certificate',
      'training_badge', 'online_certificate', 'international_course'
    )),
  title VARCHAR(220) NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recognition_notice TEXT NOT NULL DEFAULT 'Receiving institutions determine international recognition.',
  w3c_vc_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  public_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  revoked BOOLEAN NOT NULL DEFAULT FALSE
);

-- 13. credential_verifications
CREATE TABLE IF NOT EXISTS credential_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id UUID NOT NULL REFERENCES education_credentials(id) ON DELETE CASCADE,
  verification_code VARCHAR(80) NOT NULL,
  verifier_org VARCHAR(160),
  verified_valid BOOLEAN NOT NULL DEFAULT TRUE,
  qr_contains_pii BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. communication_contacts
CREATE TABLE IF NOT EXISTS communication_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias VARCHAR(120),
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_user_id, contact_user_id)
);

-- 15. messages
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  group_channel_id VARCHAR(120),
  client_temp_id VARCHAR(120),
  ciphertext_or_body TEXT NOT NULL,
  delivery_status VARCHAR(24) NOT NULL DEFAULT 'delivered'
    CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'read', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_messages_participants ON messages(sender_user_id, recipient_user_id, created_at);

-- 16. call_sessions
CREATE TABLE IF NOT EXISTS call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  callee_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  call_mode VARCHAR(24) NOT NULL DEFAULT 'audio'
    CHECK (call_mode IN ('audio', 'video', 'audio_low_bandwidth')),
  transport_type VARCHAR(32) NOT NULL DEFAULT 'webrtc_app_to_app'
    CHECK (transport_type IN ('webrtc_app_to_app', 'pstn_gateway_unavailable')),
  status VARCHAR(24) NOT NULL DEFAULT 'ringing'
    CHECK (status IN ('ringing', 'connected', 'ended', 'missed', 'declined')),
  recording_consent_caller BOOLEAN NOT NULL DEFAULT FALSE,
  recording_consent_callee BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

-- 17. device_registrations
CREATE TABLE IF NOT EXISTS device_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id VARCHAR(120) NOT NULL,
  platform VARCHAR(32) NOT NULL CHECK (platform IN ('web', 'android', 'desktop')),
  device_name VARCHAR(160),
  push_token TEXT,
  trusted BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, device_id)
);

-- 18. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(48) NOT NULL DEFAULT 'system',
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. consent_records
CREATE TABLE IF NOT EXISTS consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  consent_scope VARCHAR(80) NOT NULL,
  granted BOOLEAN NOT NULL DEFAULT TRUE,
  purpose TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  UNIQUE (user_id, consent_scope)
);

-- 20. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(120) NOT NULL,
  resource_type VARCHAR(80) NOT NULL,
  resource_id VARCHAR(120),
  outcome VARCHAR(32) NOT NULL DEFAULT 'success',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- Seed core roles
INSERT INTO roles (code, name, description) VALUES
  ('national_admin', 'National Platform Administrator', 'Manages system health, module activation, infrastructure costs, and accounts without private user message access.'),
  ('regional_admin', 'Regional Education & Digital Coordinator', 'Coordinates regional institutions and digital identity services.'),
  ('director', 'School / Institution Director', 'Approves institutional enrollments and transfers.'),
  ('registrar', 'Academic Registrar', 'Maintains student education records and credential issuance.'),
  ('teacher', 'Educator / Instructor', 'Manages classes, marks, and learning materials.'),
  ('student', 'Student / Lifelong Learner', 'Owns Global Education Passport, academic history, and Smart Call X.'),
  ('parent', 'Parent / Guardian', 'Authorized family link to student academic progress.'),
  ('citizen', 'Citizen / Unified User', 'Standard single-account ESN-X member.')
ON CONFLICT (code) DO NOTHING;

-- Seed core permissions
INSERT INTO permissions (code, module, description) VALUES
  ('identity:verify_demo', 'identity', 'Run Fayda demo/test verification adapter'),
  ('education:manage_students', 'education', 'Create and manage student UUID / temporary IDs'),
  ('passport:export_vc', 'passport', 'Export W3C verifiable credentials and QR verification codes'),
  ('communication:messaging', 'communication', 'Send and receive private messages and WebRTC calls'),
  ('admin:system_health', 'admin', 'View server metrics, module activation, and cost ledger (no private user content)')
ON CONFLICT (code) DO NOTHING;

-- Seed sample institutions (Ethiopia & International Partner Directory)
INSERT INTO institutions (institution_code, name, education_level, country, region, city) VALUES
  ('ET-AAU-001', 'Addis Ababa University', 'university', 'Ethiopia', 'Addis Ababa', 'Addis Ababa'),
  ('ET-WLG-002', 'Wollega University', 'university', 'Ethiopia', 'Oromia', 'Nekemte'),
  ('ET-TVET-003', 'Adama Science & Technology TVET', 'tvet', 'Ethiopia', 'Oromia', 'Adama'),
  ('INT-OXF-101', 'Global Open Academic Consortium', 'international_course', 'International', 'Europe', 'Online'),
  ('INT-MIT-102', 'Open STEM & AI Fellowship', 'online_learning', 'International', 'North America', 'Online')
ON CONFLICT (institution_code) DO NOTHING;
