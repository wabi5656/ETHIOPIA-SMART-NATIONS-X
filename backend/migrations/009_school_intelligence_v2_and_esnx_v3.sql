-- ============================================================================
-- Migration 009: ETHIO SMART SCHOOL INTELLIGENCE X (v2.0)
--              + ESN-X v3.0 GLOBAL AUTONOMOUS INTELLIGENCE & PROBLEM ENGINE
-- Preserves all existing tables from Migrations 001..008.
-- ============================================================================

-- 1. Classroom BLE Beacons (optional proximity signal, NOT sole proof of presence)
CREATE TABLE IF NOT EXISTS classroom_beacons (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  room_code TEXT NOT NULL,
  beacon_uuid TEXT NOT NULL,
  major INTEGER NOT NULL DEFAULT 1,
  minor INTEGER NOT NULL DEFAULT 1,
  target_range_meters INTEGER NOT NULL DEFAULT 20,
  calibration_rssi INTEGER NOT NULL DEFAULT -72,
  hardware_status TEXT NOT NULL DEFAULT 'awaiting_hardware_api',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_classroom_beacons_school ON classroom_beacons(school_id);

-- 2. Configurable Academic Calendars (Ethiopian, Gregorian, International)
CREATE TABLE IF NOT EXISTS academic_calendars (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  calendar_type TEXT NOT NULL DEFAULT 'ethiopian',
  academic_year_label TEXT NOT NULL,
  term_name TEXT NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  exam_window_note TEXT,
  country_code TEXT NOT NULL DEFAULT 'ET',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_academic_calendars_school ON academic_calendars(school_id);

-- 3. Weekly Lesson Plans
CREATE TABLE IF NOT EXISTS weekly_lesson_plans (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  teacher_account_id TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  section_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  week_number INTEGER NOT NULL,
  topic TEXT NOT NULL,
  subtopics TEXT NOT NULL DEFAULT '',
  learning_objectives TEXT NOT NULL DEFAULT '',
  teaching_methods TEXT NOT NULL DEFAULT '',
  learning_materials TEXT NOT NULL DEFAULT '',
  classroom_activities TEXT NOT NULL DEFAULT '',
  assessment_activities TEXT NOT NULL DEFAULT '',
  homework TEXT NOT NULL DEFAULT '',
  progress_pct INTEGER NOT NULL DEFAULT 0,
  ai_suggested BOOLEAN NOT NULL DEFAULT FALSE,
  approval_status TEXT NOT NULL DEFAULT 'draft',
  approved_by_name TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_weekly_plans_school ON weekly_lesson_plans(school_id, week_number);

-- 4. Monthly Academic Plans & Reports
CREATE TABLE IF NOT EXISTS monthly_academic_plans (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  teacher_account_id TEXT NOT NULL,
  month_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  planned_topics INTEGER NOT NULL DEFAULT 0,
  completed_topics INTEGER NOT NULL DEFAULT 0,
  delayed_topics INTEGER NOT NULL DEFAULT 0,
  assessment_summary TEXT NOT NULL DEFAULT '',
  learning_difficulties TEXT NOT NULL DEFAULT '',
  remedial_activities TEXT NOT NULL DEFAULT '',
  required_improvements TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_monthly_plans_school ON monthly_academic_plans(school_id);

-- 5. Annual Academic Plans
CREATE TABLE IF NOT EXISTS annual_academic_plans (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  academic_year_label TEXT NOT NULL,
  calendar_type TEXT NOT NULL DEFAULT 'ethiopian',
  subject_name TEXT NOT NULL,
  curriculum_coverage_pct INTEGER NOT NULL DEFAULT 0,
  annual_targets TEXT NOT NULL DEFAULT '',
  term_schedule_note TEXT NOT NULL DEFAULT '',
  exam_schedule_note TEXT NOT NULL DEFAULT '',
  teacher_workload_note TEXT NOT NULL DEFAULT '',
  performance_summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Supervisor-of-Supervisors Hierarchy (7-tier RBAC)
CREATE TABLE IF NOT EXISTS supervisor_hierarchy (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  hierarchy_role TEXT NOT NULL,
  reports_to_account_id TEXT,
  scope_label TEXT NOT NULL DEFAULT 'school',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_supervisor_hierarchy_role ON supervisor_hierarchy(hierarchy_role);

-- 7. Transparent Multi-Evidence Teacher Evaluations
CREATE TABLE IF NOT EXISTS teacher_evaluations (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  teacher_account_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  evaluation_period TEXT NOT NULL,
  period_label TEXT NOT NULL,
  composite_score NUMERIC(5,2) NOT NULL,
  evidence_sources_count INTEGER NOT NULL DEFAULT 0,
  improvement_recommendations TEXT NOT NULL DEFAULT '',
  teacher_self_assessment TEXT NOT NULL DEFAULT '',
  teacher_appeal_note TEXT,
  appeal_status TEXT NOT NULL DEFAULT 'none',
  human_review_required BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'draft',
  created_by_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teacher_eval_school ON teacher_evaluations(school_id);

-- 8. Teacher Evaluation Evidence Items
CREATE TABLE IF NOT EXISTS teacher_evaluation_evidence (
  id TEXT PRIMARY KEY,
  evaluation_id TEXT NOT NULL REFERENCES teacher_evaluations(id) ON DELETE CASCADE,
  dimension TEXT NOT NULL,
  score NUMERIC(4,2) NOT NULL,
  evidence_note TEXT NOT NULL,
  verified_by_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Remote Classroom Supervisor Observations (zero covert recording)
CREATE TABLE IF NOT EXISTS supervisor_observations (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  teacher_account_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  supervisor_account_id TEXT NOT NULL,
  supervisor_name TEXT NOT NULL,
  supervisor_role TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  scheduled_for TEXT NOT NULL,
  transparent_notice_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  observation_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Academic Feedback & Improvement Actions
CREATE TABLE IF NOT EXISTS academic_feedback (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  target_account_id TEXT NOT NULL,
  author_role TEXT NOT NULL,
  author_name TEXT NOT NULL,
  feedback_type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS improvement_actions (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  action_title TEXT NOT NULL,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  evidence_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Student Account Recovery Requests (never treats ID alone as proof)
CREATE TABLE IF NOT EXISTS student_account_recovery_requests (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  contact_masked TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_human_verification',
  reviewed_by_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ESN-X v3.0: UNIVERSAL PROBLEM-TO-SOLUTION ENGINE & AI BRAIN ORCHESTRATION
-- ============================================================================

CREATE TABLE IF NOT EXISTS esnx_v3_cases (
  id TEXT PRIMARY KEY,
  case_code TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  assigned_agent TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location_precision TEXT NOT NULL DEFAULT 'city_area',
  responsible_department TEXT NOT NULL,
  workflow_stage TEXT NOT NULL DEFAULT 'REPORT',
  proposed_solution TEXT,
  human_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by_role TEXT,
  resolution_evidence TEXT,
  user_feedback_rating INTEGER,
  user_feedback_note TEXT,
  appealed BOOLEAN NOT NULL DEFAULT FALSE,
  appeal_reason TEXT,
  reporter_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_esnx_v3_cases_stage ON esnx_v3_cases(workflow_stage);

CREATE TABLE IF NOT EXISTS esnx_v3_case_events (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES esnx_v3_cases(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_v3_agent_tasks (
  id TEXT PRIMARY KEY,
  agent_key TEXT NOT NULL,
  case_id TEXT,
  summary TEXT NOT NULL,
  grounding_source TEXT NOT NULL,
  requires_human_approval BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'awaiting_review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_v3_country_configs (
  country_code TEXT PRIMARY KEY,
  country_name TEXT NOT NULL,
  default_language TEXT NOT NULL,
  supported_languages TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  calendar_system TEXT NOT NULL,
  data_protection_note TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_v3_module_status_registry (
  module_key TEXT PRIMARY KEY,
  module_name TEXT NOT NULL,
  domain_group TEXT NOT NULL,
  operational_status TEXT NOT NULL,
  external_dependency TEXT,
  last_verified_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS esnx_v3_workflow_runs (
  id TEXT PRIMARY KEY,
  workflow_name TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  last_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
