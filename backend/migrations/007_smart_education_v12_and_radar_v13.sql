-- ETHIOPIA SMART NATIONS X — VERSIONS 12.0, 12.1 & 13.0
-- ETHIO SMART EDUCATION X, AUTONOMOUS QUALITY/FEATURE REGISTRY & ETHIO SMART RADAR X
-- PostgreSQL 14+ Versioned Migration (extends 001–006 without duplicating existing tables)

-- ===========================================================================
-- PART A: VERSION 12.0 — ETHIO SMART EDUCATION X
-- ===========================================================================

CREATE TABLE IF NOT EXISTS education_profiles (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  role TEXT NOT NULL,
  education_level TEXT NOT NULL,
  grade_label TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'om',
  accessibility_text_scale NUMERIC(3,2) NOT NULL DEFAULT 1.00,
  high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
  low_data_mode BOOLEAN NOT NULL DEFAULT FALSE,
  screen_reader_hints BOOLEAN NOT NULL DEFAULT TRUE,
  guardian_consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_edu_profiles_account ON education_profiles(account_id);

CREATE TABLE IF NOT EXISTS school_branches (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  region TEXT NOT NULL,
  city TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS education_levels (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  label_en TEXT NOT NULL,
  label_om TEXT NOT NULL,
  label_am TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS curriculum_versions (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  education_level_code TEXT NOT NULL REFERENCES education_levels(code),
  academic_year TEXT NOT NULL,
  source_authority TEXT NOT NULL,
  official_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS curriculum_units (
  id TEXT PRIMARY KEY,
  curriculum_version_id TEXT NOT NULL REFERENCES curriculum_versions(id) ON DELETE CASCADE,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  unit_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_curr_units_lookup ON curriculum_units(grade_label, subject_name);

CREATE TABLE IF NOT EXISTS curriculum_chapters (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES curriculum_units(id) ON DELETE CASCADE,
  chapter_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  learning_objectives TEXT[] NOT NULL DEFAULT '{}',
  source_reference TEXT,
  estimated_minutes INTEGER NOT NULL DEFAULT 30,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teacher_profiles (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  school_id TEXT,
  full_name TEXT NOT NULL,
  subjects TEXT[] NOT NULL DEFAULT '{}',
  education_levels TEXT[] NOT NULL DEFAULT '{}',
  verified_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (verified_status IN ('verified', 'pending_verification')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_subjects (
  id TEXT PRIMARY KEY,
  student_account_id TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS learning_materials (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  material_type TEXT NOT NULL CHECK (material_type IN ('note', 'textbook', 'pdf', 'audio', 'video', 'worksheet', 'practice_exam', 'reference')),
  education_level_code TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  unit_title TEXT,
  chapter_title TEXT,
  language_code TEXT NOT NULL DEFAULT 'en',
  academic_year TEXT NOT NULL,
  content_excerpt TEXT NOT NULL,
  resource_url TEXT,
  size_kb INTEGER,
  low_data_available BOOLEAN NOT NULL DEFAULT TRUE,
  offline_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  copyright_status TEXT NOT NULL CHECK (copyright_status IN ('open_license', 'institution_owned', 'authorized_copy', 'restricted_do_not_distribute')),
  owner_or_publisher TEXT NOT NULL,
  official_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_learning_materials_filter ON learning_materials(education_level_code, grade_label, subject_name, language_code);

CREATE TABLE IF NOT EXISTS digital_library_items (
  id TEXT PRIMARY KEY,
  material_id TEXT REFERENCES learning_materials(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('textbook', 'teacher_guide', 'student_note', 'video', 'audio', 'worksheet', 'practice_exam', 'reference', 'research', 'accessible')),
  education_level_code TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  unit_label TEXT,
  chapter_label TEXT,
  language_code TEXT NOT NULL DEFAULT 'en',
  academic_year TEXT NOT NULL,
  license_type TEXT NOT NULL,
  distribution_permitted BOOLEAN NOT NULL DEFAULT FALSE,
  ownership_holder TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lesson_plans (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'semester')),
  education_level_code TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  unit_or_topic TEXT NOT NULL,
  language_code TEXT NOT NULL DEFAULT 'en',
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  objectives TEXT[] NOT NULL DEFAULT '{}',
  content_markdown TEXT NOT NULL,
  worksheets_summary TEXT,
  activities_summary TEXT,
  homework_summary TEXT,
  ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  ai_model_used TEXT,
  approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'edited', 'approved_for_distribution')),
  approved_by_account_id TEXT,
  approved_at TIMESTAMPTZ,
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS edu_assignments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  instructions TEXT NOT NULL,
  due_date DATE,
  max_points NUMERIC(6,2) NOT NULL DEFAULT 100,
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES edu_assignments(id) ON DELETE CASCADE,
  student_account_id TEXT NOT NULL,
  response_text TEXT NOT NULL,
  score NUMERIC(6,2),
  teacher_feedback TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'graded', 'returned')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  graded_at TIMESTAMPTZ,
  graded_by_account_id TEXT
);

CREATE TABLE IF NOT EXISTS question_banks (
  id TEXT PRIMARY KEY,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  unit_or_topic TEXT NOT NULL,
  question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'true_false', 'short_answer', 'essay')),
  prompt TEXT NOT NULL,
  options_json JSONB,
  answer_key TEXT NOT NULL,
  explanation TEXT,
  points NUMERIC(6,2) NOT NULL DEFAULT 1,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  language_code TEXT NOT NULL DEFAULT 'en',
  ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by_teacher BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS edu_examination_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  exam_mode TEXT NOT NULL CHECK (exam_mode IN ('practice', 'teacher_created')),
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  randomize_questions BOOLEAN NOT NULL DEFAULT TRUE,
  answers_released BOOLEAN NOT NULL DEFAULT FALSE,
  answers_released_by TEXT,
  answers_released_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'closed')),
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS examination_questions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES edu_examination_sessions(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES question_banks(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS student_exam_attempts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES edu_examination_sessions(id) ON DELETE CASCADE,
  student_account_id TEXT NOT NULL,
  answers_json JSONB NOT NULL,
  objective_score NUMERIC(6,2) NOT NULL DEFAULT 0,
  objective_max NUMERIC(6,2) NOT NULL DEFAULT 0,
  subjective_score NUMERIC(6,2),
  subjective_max NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_score NUMERIC(6,2),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'pending_subjective_grade', 'finalized')),
  graded_by_account_id TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  graded_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS parent_student_relationships (
  id TEXT PRIMARY KEY,
  parent_account_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_code_masked TEXT NOT NULL,
  relationship_label TEXT NOT NULL,
  consent_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by_account_id TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS edu_support_requests (
  id TEXT PRIMARY KEY,
  requester_account_id TEXT NOT NULL,
  requester_role TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('academic', 'accessibility', 'attendance', 'technical', 'wellbeing')),
  subject_summary TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS edu_opportunities (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  opportunity_type TEXT NOT NULL CHECK (opportunity_type IN ('scholarship', 'tvet', 'skills_training', 'university', 'competition', 'career_guidance', 'internship', 'employment')),
  provider_name TEXT NOT NULL,
  deadline DATE,
  source_url TEXT,
  summary TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('verified_official', 'user_submitted_unverified')),
  created_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS learning_progress (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  material_id TEXT,
  chapter_id TEXT,
  subject_name TEXT NOT NULL,
  grade_label TEXT NOT NULL,
  percent_complete NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (percent_complete >= 0 AND percent_complete <= 100),
  time_spent_minutes INTEGER NOT NULL DEFAULT 0,
  sync_state TEXT NOT NULL DEFAULT 'synced' CHECK (sync_state IN ('synced', 'pending_sync', 'conflict')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offline_sync_records (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  client_updated_at TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolution_status TEXT NOT NULL CHECK (resolution_status IN ('applied', 'merged', 'conflict_needs_review'))
);

CREATE TABLE IF NOT EXISTS education_audit_logs (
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
-- PART B: VERSION 12.1 — FEATURE REGISTRY & QUALITY CONTROL
-- ===========================================================================

CREATE TABLE IF NOT EXISTS feature_registry_entries (
  id TEXT PRIMARY KEY,
  version_tag TEXT NOT NULL,
  feature_key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'IMPLEMENTED', 'TESTING', 'PASSED', 'BLOCKED_EXTERNAL_DEPENDENCY', 'FAILED')),
  evidence_note TEXT,
  external_dependency TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ===========================================================================
-- PART C: VERSION 13.0 — ETHIO SMART RADAR X (SPEECH & DISCUSSION INTELLIGENCE)
-- ===========================================================================

CREATE TABLE IF NOT EXISTS smart_radar_sessions (
  id TEXT PRIMARY KEY,
  session_code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('education', 'business', 'transport', 'government_services', 'meetings', 'consumer_complaints', 'agriculture', 'healthcare_admin', 'community', 'other')),
  category_verified_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  language_code TEXT NOT NULL DEFAULT 'om',
  environment_type TEXT NOT NULL DEFAULT 'general' CHECK (environment_type IN ('general', 'school_child_safe', 'institutional')),
  consent_obtained BOOLEAN NOT NULL DEFAULT FALSE,
  consent_note TEXT,
  consent_participant_count INTEGER NOT NULL DEFAULT 0,
  transcription_only_mode BOOLEAN NOT NULL DEFAULT TRUE,
  audio_retained BOOLEAN NOT NULL DEFAULT FALSE,
  retention_days INTEGER NOT NULL DEFAULT 30,
  speaker_id_recognition_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  processing_status TEXT NOT NULL DEFAULT 'idle' CHECK (processing_status IN ('idle', 'active', 'paused', 'stopped', 'processed', 'deleted')),
  transcript_encrypted TEXT,
  transcript_uncertain_terms TEXT[] NOT NULL DEFAULT '{}',
  transcript_sha256 TEXT,
  summary TEXT,
  main_topics TEXT[] NOT NULL DEFAULT '{}',
  questions_raised TEXT[] NOT NULL DEFAULT '{}',
  decisions_recorded TEXT[] NOT NULL DEFAULT '{}',
  action_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_provider_used TEXT,
  owner_account_id TEXT NOT NULL,
  authorized_participant_refs TEXT[] NOT NULL DEFAULT '{}',
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_radar_sessions_owner ON smart_radar_sessions(owner_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_radar_sessions_category ON smart_radar_sessions(category);

CREATE TABLE IF NOT EXISTS smart_radar_audit_logs (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  actor_account_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
