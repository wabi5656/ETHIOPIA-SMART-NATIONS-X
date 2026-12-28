-- UEMS X — National Education Management & Digital Learning System
-- Phase 1 Migration: Authentication (MFA), One-Student-One-Profile National Identity, Multi-Tier School Registration & Core Academic Tables

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_code VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  institution_tier VARCHAR(40) NOT NULL DEFAULT 'secondary'
    CHECK (institution_tier IN (
      'kindergarten','primary','secondary','preparatory','tvet',
      'college','university','masters','phd','continuing_education'
    )),
  region VARCHAR(100),
  zone VARCHAR(100),
  woreda VARCHAR(100),
  city VARCHAR(100),
  address TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id),
  full_name VARCHAR(200) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL CHECK (
    role IN (
      'national_admin','regional_admin','zonal_admin','city_admin',
      'school_admin','director','registrar','teacher','exam_officer',
      'finance','student','parent','university_admin'
    )
  ),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  mfa_enrolled_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  student_code VARCHAR(40) UNIQUE DEFAULT ('UEMS-' || upper(substr(gen_random_uuid()::text,1,8))),
  full_name VARCHAR(200) NOT NULL,
  grade VARCHAR(30) NOT NULL,
  section VARCHAR(30),
  academic_year VARCHAR(20) NOT NULL,
  username VARCHAR(80) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  parent_user_id UUID REFERENCES users(id),
  parent_name VARCHAR(200),
  parent_phone VARCHAR(40),
  status VARCHAR(40) NOT NULL DEFAULT 'pending_payment',
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One-Student-One-Profile National Identity (encrypted National ID + HMAC lookup key for duplicate prevention)
CREATE TABLE IF NOT EXISTS national_student_identities (
  student_uuid UUID PRIMARY KEY REFERENCES students(student_uuid) ON DELETE CASCADE,
  identity_type VARCHAR(30) NOT NULL CHECK (identity_type IN ('national_id','temporary_edu_id')),
  national_id_encrypted TEXT,
  national_id_hmac CHAR(64) UNIQUE,
  national_id_masked VARCHAR(64),
  temporary_edu_id VARCHAR(64) UNIQUE,
  nid_verification_status VARCHAR(40) NOT NULL DEFAULT 'temporary_exempt'
    CHECK (nid_verification_status IN (
      'unverified','pending_authorized_gateway','verified_manual_doc','temporary_exempt'
    )),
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
  status VARCHAR(20) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected')),
  requested_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  full_name VARCHAR(200) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(40),
  username VARCHAR(80) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'pending_payment',
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, email)
);

CREATE TABLE IF NOT EXISTS registration_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id),
  person_type VARCHAR(20) NOT NULL CHECK (person_type IN ('student','teacher')),
  person_id UUID NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'ETB',
  bank_name VARCHAR(120) NOT NULL,
  payment_reference VARCHAR(120) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','verified','rejected')),
  verified_by UUID REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bank_name, payment_reference)
);

CREATE TABLE IF NOT EXISTS payment_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1),
  bank_name VARCHAR(120) NOT NULL DEFAULT 'Commercial Bank of Ethiopia',
  account_number VARCHAR(80) NOT NULL DEFAULT '1000757142906',
  student_fee NUMERIC(10,2) NOT NULL DEFAULT 50,
  teacher_fee NUMERIC(10,2) NOT NULL DEFAULT 20,
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO payment_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS biometric_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  device_code VARCHAR(80) NOT NULL,
  device_name VARCHAR(160) NOT NULL,
  device_type VARCHAR(30) NOT NULL CHECK (device_type IN ('fingerprint','face','multi')),
  token_hash CHAR(64) NOT NULL,
  secret_rotated_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, device_code)
);

CREATE TABLE IF NOT EXISTS biometric_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_name VARCHAR(200) NOT NULL,
  guardian_relationship VARCHAR(80) NOT NULL,
  consent_status VARCHAR(20) NOT NULL CHECK (consent_status IN ('granted','withdrawn')),
  consent_method VARCHAR(30) NOT NULL CHECK (consent_method IN ('signed_form','in_person','verified_digital')),
  recorded_by UUID NOT NULL REFERENCES users(id),
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_biometrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  method VARCHAR(20) NOT NULL CHECK (method IN ('fingerprint','face')),
  vendor_reference VARCHAR(180) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, method, vendor_reference),
  UNIQUE (student_id, method)
);

CREATE TABLE IF NOT EXISTS biometric_event_logs (
  id BIGSERIAL PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES biometric_devices(id) ON DELETE CASCADE,
  event_id VARCHAR(180) NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (device_id, event_id)
);

CREATE TABLE IF NOT EXISTS attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  method VARCHAR(20) NOT NULL CHECK (method IN ('fingerprint','face','manual')),
  device_id UUID REFERENCES biometric_devices(id),
  status VARCHAR(20) NOT NULL DEFAULT 'present' CHECK (status IN ('present','late','absent','excused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  department VARCHAR(80) NOT NULL
);

CREATE TABLE IF NOT EXISTS marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  academic_year VARCHAR(32) NOT NULL,
  term VARCHAR(48) NOT NULL,
  assessment VARCHAR(64) NOT NULL,
  score NUMERIC(6,2) NOT NULL CHECK (score >= 0),
  max_score NUMERIC(6,2) NOT NULL CHECK (max_score > 0),
  entered_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, subject_id, academic_year, term, assessment)
);

CREATE TABLE IF NOT EXISTS behaviour_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  category VARCHAR(48) NOT NULL,
  factual_note TEXT NOT NULL,
  follow_up TEXT,
  visibility VARCHAR(32) NOT NULL DEFAULT 'parent_director_admin',
  entered_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  document_type VARCHAR(32) NOT NULL CHECK (document_type IN ('transfer-sheet','certificate')),
  status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_by UUID REFERENCES users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  review_note TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id UUID REFERENCES schools(id),
  actor_user_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_school ON students(school_id);
CREATE INDEX IF NOT EXISTS idx_students_uuid ON students(student_uuid);
CREATE INDEX IF NOT EXISTS idx_transfers_uuid ON student_transfers(student_uuid);
CREATE INDEX IF NOT EXISTS idx_teachers_school ON teachers(school_id);
CREATE INDEX IF NOT EXISTS idx_payments_school_status ON registration_payments(school_id, status);
CREATE INDEX IF NOT EXISTS idx_biometric_consent_student ON biometric_consents(school_id, student_id, consent_status, consented_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_school_date ON attendance(school_id, attendance_date);

-- Phase 2 Complete Relational Extensions (Roles, Permissions, Academic Structure, Exams, Certificates, LMS, Scholarships, Sync)
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_key VARCHAR(40) UNIQUE NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  scope_level VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_key VARCHAR(80) UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  contact_phone VARCHAR(40),
  contact_email VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_uuid UUID NOT NULL REFERENCES national_student_identities(student_uuid) ON DELETE CASCADE,
  provider VARCHAR(40) NOT NULL DEFAULT 'fayda',
  external_ref_hmac CHAR(64),
  verification_status VARCHAR(40) NOT NULL DEFAULT 'pending_authorized_gateway',
  checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(30) UNIQUE NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name VARCHAR(60) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level_order INTEGER NOT NULL UNIQUE,
  level_name VARCHAR(60) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  grade_level VARCHAR(60) NOT NULL,
  section_name VARCHAR(20) NOT NULL,
  homeroom_teacher_id UUID REFERENCES teachers(id),
  capacity INTEGER NOT NULL DEFAULT 45,
  UNIQUE (school_id, grade_level, section_name)
);

CREATE TABLE IF NOT EXISTS enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  student_uuid UUID NOT NULL,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES academic_years(id),
  grade_level VARCHAR(60) NOT NULL,
  section_name VARCHAR(20) NOT NULL DEFAULT 'A',
  enrollment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(30) NOT NULL DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS parents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  full_name VARCHAR(200) NOT NULL,
  phone VARCHAR(40),
  email VARCHAR(160)
);

CREATE TABLE IF NOT EXISTS guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  relationship VARCHAR(60) NOT NULL DEFAULT 'Parent',
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (parent_id, student_id)
);

CREATE TABLE IF NOT EXISTS examinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(180) NOT NULL,
  subject_id UUID REFERENCES subjects(id),
  grade_level VARCHAR(60) NOT NULL,
  academic_year VARCHAR(30) NOT NULL,
  semester VARCHAR(60) NOT NULL,
  exam_date DATE NOT NULL,
  max_score NUMERIC(6,2) NOT NULL DEFAULT 100,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  created_by VARCHAR(120) NOT NULL,
  approved_by VARCHAR(120),
  published_by VARCHAR(120)
);

CREATE TABLE IF NOT EXISTS report_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  student_uuid UUID NOT NULL,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year VARCHAR(30) NOT NULL,
  semester VARCHAR(60) NOT NULL,
  total_score NUMERIC(8,2) NOT NULL,
  average_percent NUMERIC(5,2) NOT NULL,
  gpa NUMERIC(4,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
);

CREATE TABLE IF NOT EXISTS certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number VARCHAR(60) UNIQUE NOT NULL,
  verification_code VARCHAR(80) UNIQUE NOT NULL,
  student_uuid UUID NOT NULL,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  certificate_type VARCHAR(30) NOT NULL,
  program_or_grade VARCHAR(120) NOT NULL,
  gpa_or_average VARCHAR(40),
  issued_by VARCHAR(120) NOT NULL,
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'issued',
  signature_hash CHAR(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  grade VARCHAR(60) NOT NULL,
  teacher_name VARCHAR(160) NOT NULL
);

CREATE TABLE IF NOT EXISTS lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  resource_type VARCHAR(40) NOT NULL,
  resource_url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  instructions TEXT NOT NULL,
  due_at DATE NOT NULL,
  max_points INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS scholarships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  sponsor VARCHAR(160) NOT NULL,
  tier_scope VARCHAR(40) NOT NULL DEFAULT 'all',
  amount_etb NUMERIC(12,2) NOT NULL,
  deadline DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES schools(id),
  actor_name VARCHAR(160) NOT NULL,
  item_count INTEGER NOT NULL,
  synced_count INTEGER NOT NULL,
  conflict_count INTEGER NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ethiopia Smart Nation X (ESN-X) Phase 1 Ecosystem Extensions
CREATE TABLE IF NOT EXISTS esnx_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  sector VARCHAR(40) NOT NULL,
  ministry_or_agency VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  eligibility TEXT NOT NULL,
  processing_time VARCHAR(80) NOT NULL,
  fee_etb NUMERIC(10,2) NOT NULL DEFAULT 0,
  online_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_essential_public_service BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(32) NOT NULL DEFAULT 'pilot_demo',
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_service_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_code VARCHAR(48) UNIQUE NOT NULL,
  service_id UUID NOT NULL REFERENCES esnx_services(id) ON DELETE CASCADE,
  sector VARCHAR(40) NOT NULL,
  applicant_name VARCHAR(180) NOT NULL,
  applicant_region VARCHAR(100) NOT NULL,
  temporary_service_id VARCHAR(64) NOT NULL,
  summary TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted' CHECK (
    status IN ('submitted','in_review','approved','clarification_requested')
  ),
  reviewed_by VARCHAR(160),
  review_note TEXT,
  human_oversight_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_agri_market_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commodity VARCHAR(120) NOT NULL,
  category VARCHAR(48) NOT NULL,
  market_name VARCHAR(140) NOT NULL,
  region VARCHAR(100) NOT NULL,
  unit VARCHAR(40) NOT NULL DEFAULT '100 kg (Quintal)',
  price_etb NUMERIC(12,2) NOT NULL CHECK (price_etb > 0),
  trend VARCHAR(16) NOT NULL DEFAULT 'stable',
  change_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  updated_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_agri_advisories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  region VARCHAR(100) NOT NULL,
  crop_focus VARCHAR(120) NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'advisory',
  summary TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  issued_by VARCHAR(160) NOT NULL,
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_employment_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  organization VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  opportunity_type VARCHAR(24) NOT NULL,
  region VARCHAR(100) NOT NULL,
  salary_or_stipend_etb NUMERIC(12,2),
  deadline DATE NOT NULL,
  slots INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_employment_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES esnx_employment_opportunities(id) ON DELETE CASCADE,
  applicant_name VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  contact_info VARCHAR(160) NOT NULL,
  skill_summary TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  reviewed_by VARCHAR(160),
  review_note TEXT,
  submitted_at DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Ethiopia Smart Nation X (ESN-X) Phase 2: App Config, User Profiles & Innovation Modules
CREATE TABLE IF NOT EXISTS esnx_app_config (
  id VARCHAR(40) PRIMARY KEY,
  app_url TEXT NOT NULL,
  app_label VARCHAR(160) NOT NULL,
  reachability_status VARCHAR(24) NOT NULL DEFAULT 'unverified' CHECK (
    reachability_status IN ('active', 'unreachable', 'unverified')
  ),
  http_status INTEGER,
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  updated_by VARCHAR(160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id VARCHAR(64) UNIQUE NOT NULL,
  username VARCHAR(64) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  role VARCHAR(40) NOT NULL,
  region VARCHAR(100) NOT NULL,
  sector_focus VARCHAR(140) NOT NULL,
  bio TEXT NOT NULL,
  skills_summary TEXT NOT NULL,
  organization_name VARCHAR(180),
  consent_profile_sharing BOOLEAN NOT NULL DEFAULT FALSE,
  consent_skills_passport BOOLEAN NOT NULL DEFAULT FALSE,
  data_minimization_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'unverified',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_skills_passports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passport_code VARCHAR(48) UNIQUE NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  role VARCHAR(40) NOT NULL,
  education_level VARCHAR(80) NOT NULL,
  verified_credentials_summary TEXT NOT NULL,
  skills TEXT NOT NULL,
  consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  uems_student_uuid VARCHAR(64),
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS esnx_innovation_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,
  track VARCHAR(32) NOT NULL CHECK (track IN ('innovation', 'research', 'investment')),
  title VARCHAR(200) NOT NULL,
  proposer_name VARCHAR(160) NOT NULL,
  organization VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  sector VARCHAR(80) NOT NULL,
  stage VARCHAR(40) NOT NULL,
  summary TEXT NOT NULL,
  funding_needed_etb NUMERIC(14,2),
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  created_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_public_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  sector VARCHAR(80) NOT NULL,
  region VARCHAR(100) NOT NULL,
  implementing_agency VARCHAR(180) NOT NULL,
  budget_etb NUMERIC(16,2) NOT NULL,
  progress_pct INTEGER NOT NULL CHECK (progress_pct >= 0 AND progress_pct <= 100),
  status VARCHAR(32) NOT NULL DEFAULT 'in_progress',
  expected_completion DATE NOT NULL,
  updated_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_water_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code VARCHAR(40) UNIQUE NOT NULL,
  station_or_site VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  resource_type VARCHAR(48) NOT NULL,
  quality_status VARCHAR(32) NOT NULL CHECK (quality_status IN ('safe', 'advisory', 'critical')),
  issue_summary TEXT NOT NULL,
  reported_by VARCHAR(160) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  reported_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_citizen_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code VARCHAR(40) UNIQUE NOT NULL,
  category VARCHAR(48) NOT NULL CHECK (category IN ('suggestion', 'service_issue', 'complaint', 'compliment')),
  sector VARCHAR(80) NOT NULL,
  region VARCHAR(100) NOT NULL,
  submitter_name VARCHAR(160) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  details TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'in_review', 'resolved')),
  officer_response TEXT,
  responded_by VARCHAR(160),
  created_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS esnx_local_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  producer_name VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  region VARCHAR(100) NOT NULL,
  unit VARCHAR(60) NOT NULL,
  price_etb NUMERIC(12,2) NOT NULL CHECK (price_etb > 0),
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_tourism_sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  category VARCHAR(60) NOT NULL,
  heritage_status VARCHAR(80) NOT NULL,
  summary TEXT NOT NULL,
  best_season VARCHAR(80) NOT NULL,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

-- Ethiopia Smart Nation X (ESN-X) Phase 3: Multilingual Engine, Device Sessions & Ethiopia Smart Call X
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
