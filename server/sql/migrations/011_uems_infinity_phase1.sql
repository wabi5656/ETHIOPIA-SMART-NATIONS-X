-- UEMS ∞ (Universal Education Management System - Phase 1 Development Directive)
-- PostgreSQL Migration 011: National Territorial Units, National Institutions,
-- Universal Employee Identity Engine, Employee Transfer/Promotion History,
-- Smart Mark Entry Score Boxes & Super Administrator Approval Queue.
-- Additive migration preserving all prior UEMS X tables and data.

CREATE TABLE IF NOT EXISTS admin_territorial_units (
  id TEXT PRIMARY KEY,
  unit_code TEXT UNIQUE NOT NULL,
  unit_name TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('federal', 'region', 'zone', 'woreda')),
  parent_unit_id TEXT REFERENCES admin_territorial_units(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_approval', 'inactive')),
  created_by TEXT NOT NULL,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS national_institutions (
  id TEXT PRIMARY KEY,
  institution_code TEXT UNIQUE NOT NULL,
  institution_name TEXT NOT NULL,
  institution_level TEXT NOT NULL CHECK (
    institution_level IN ('federal', 'regional', 'zonal', 'woreda', 'school', 'university', 'tvet')
  ),
  territorial_unit_id TEXT REFERENCES admin_territorial_units(id) ON DELETE SET NULL,
  region TEXT NOT NULL,
  zone TEXT NOT NULL,
  woreda TEXT NOT NULL,
  school_id TEXT,
  ownership_type TEXT NOT NULL DEFAULT 'government' CHECK (ownership_type IN ('government', 'private', 'public_partner')),
  approval_status TEXT NOT NULL DEFAULT 'pending_super_admin' CHECK (
    approval_status IN ('pending_super_admin', 'approved', 'rejected', 'suspended')
  ),
  registered_by TEXT NOT NULL,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS universal_employees (
  id TEXT PRIMARY KEY,
  employee_id TEXT UNIQUE NOT NULL,
  employee_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female')),
  position_title TEXT NOT NULL,
  department TEXT NOT NULL,
  institution_id TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  institution_code TEXT NOT NULL,
  region TEXT NOT NULL,
  zone TEXT NOT NULL,
  woreda TEXT NOT NULL,
  school_id TEXT,
  school_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  email TEXT NOT NULL,
  employment_status TEXT NOT NULL DEFAULT 'active' CHECK (
    employment_status IN ('active', 'on_leave', 'transferred', 'retired', 'suspended')
  ),
  registration_date DATE NOT NULL DEFAULT CURRENT_DATE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (
    account_status IN ('pending_approval', 'active', 'locked', 'disabled')
  ),
  assigned_classes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  assigned_subjects_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_student_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_transfer_promotions (
  id TEXT PRIMARY KEY,
  employee_record_id TEXT NOT NULL REFERENCES universal_employees(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('transfer', 'promotion', 'reassignment')),
  previous_institution_code TEXT NOT NULL,
  previous_institution_name TEXT NOT NULL,
  previous_position TEXT NOT NULL,
  previous_department TEXT NOT NULL,
  new_institution_code TEXT NOT NULL,
  new_institution_name TEXT NOT NULL,
  new_position TEXT NOT NULL,
  new_department TEXT NOT NULL,
  effective_date DATE NOT NULL,
  reason TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS employee_activity_history (
  id TEXT PRIMARY KEY,
  employee_record_id TEXT NOT NULL REFERENCES universal_employees(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS smart_exam_scores (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_code TEXT NOT NULL,
  student_name TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  section TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  term TEXT NOT NULL DEFAULT 'Semester 1',
  assessment_score NUMERIC(5,2) CHECK (assessment_score >= 0 AND assessment_score <= 20),
  quiz_score NUMERIC(5,2) CHECK (quiz_score >= 0 AND quiz_score <= 10),
  med_score NUMERIC(5,2) CHECK (med_score >= 0 AND med_score <= 30),
  final_score NUMERIC(5,2) CHECK (final_score >= 0 AND final_score <= 40),
  total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  grade_letter TEXT NOT NULL,
  result_status TEXT NOT NULL CHECK (result_status IN ('Pass', 'Fail', 'Incomplete')),
  validation_indicator TEXT NOT NULL CHECK (validation_indicator IN ('green', 'yellow', 'red', 'blue')),
  approval_state TEXT NOT NULL DEFAULT 'draft' CHECK (approval_state IN ('draft', 'saved', 'approved')),
  locked BOOLEAN NOT NULL DEFAULT FALSE,
  teacher_id TEXT,
  updated_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, student_id, subject_id, academic_year, term)
);

CREATE TABLE IF NOT EXISTS uems_infinity_approvals (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('institution', 'territorial_unit', 'employee', 'system_release')),
  entity_id TEXT NOT NULL,
  entity_label TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decision_note TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_univ_emp_code ON universal_employees (employee_code, employee_id);
CREATE INDEX IF NOT EXISTS idx_univ_emp_inst ON universal_employees (institution_code, region, zone, woreda);
CREATE INDEX IF NOT EXISTS idx_smart_scores_class ON smart_exam_scores (school_id, grade_level, section, subject_id);
