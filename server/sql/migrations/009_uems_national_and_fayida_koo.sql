-- UEMS National Edition & FAYIDA KOO Unified Ecosystem Schema (Migration 009)
-- Additive migration: preserves all prior UEMS & ESN-X tables without altering existing records.

CREATE TABLE IF NOT EXISTS mark_change_history (
  id TEXT PRIMARY KEY,
  mark_id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  term TEXT NOT NULL,
  assessment TEXT NOT NULL,
  previous_score NUMERIC,
  new_score NUMERIC NOT NULL,
  max_score NUMERIC NOT NULL,
  submission_status TEXT NOT NULL DEFAULT 'approved',
  changed_by TEXT NOT NULL,
  changed_by_role TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_mark_change_history_student ON mark_change_history (student_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS uems_med_final_exams (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  section TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  exam_type TEXT NOT NULL CHECK (exam_type IN ('MED', 'FINAL')),
  score_out_of_100 NUMERIC(5,2) NOT NULL CHECK (score_out_of_100 >= 0 AND score_out_of_100 <= 100),
  recorded_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, academic_year, subject_id, exam_type)
);

CREATE TABLE IF NOT EXISTS identity_fraud_incidents (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  station_code TEXT NOT NULL,
  scanned_code TEXT NOT NULL,
  student_id TEXT,
  student_uuid TEXT,
  registered_student_name TEXT,
  incident_type TEXT NOT NULL CHECK (incident_type IN ('duplicate_id','expired_card','invalid_qr','photo_mismatch','impossible_multi_station','unauthorized_transfer')),
  severity TEXT NOT NULL CHECK (severity IN ('medium','high','critical')),
  description TEXT NOT NULL,
  detected_by TEXT NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'pending_human_review' CHECK (status IN ('pending_human_review','cleared','confirmed_fraud')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  resolution_note TEXT
);

CREATE TABLE IF NOT EXISTS system_testing_runs (
  id TEXT PRIMARY KEY,
  executed_by TEXT NOT NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mode TEXT NOT NULL DEFAULT 'SYSTEM_TESTING_ISOLATED',
  total_checks INTEGER NOT NULL,
  passed_checks INTEGER NOT NULL,
  failed_checks INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  live_db_mutated BOOLEAN NOT NULL DEFAULT FALSE,
  summary TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fayida_koo_profiles (
  account_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  minor_safety_mode BOOLEAN NOT NULL DEFAULT TRUE,
  privacy_level TEXT NOT NULL DEFAULT 'public',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fayida_koo_posts (
  id TEXT PRIMARY KEY,
  author_account_id TEXT NOT NULL,
  post_type TEXT NOT NULL CHECK (post_type IN ('text','photo','video','file','short')),
  content TEXT NOT NULL,
  hashtags TEXT[] NOT NULL DEFAULT '{}',
  community_id TEXT,
  visibility TEXT NOT NULL DEFAULT 'public',
  likes_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fayida_koo_stories (
  id TEXT PRIMARY KEY,
  author_account_id TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('text','photo','video')),
  caption TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'public',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS fayida_koo_communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  privacy TEXT NOT NULL CHECK (privacy IN ('public','private')),
  admin_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fayida_koo_files (
  id TEXT PRIMARY KEY,
  owner_account_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_ext TEXT NOT NULL CHECK (file_ext IN ('pdf','docx','pptx','xlsx','png','jpg','mp4','mp3')),
  mime_type TEXT NOT NULL,
  size_kb INTEGER NOT NULL,
  download_permission TEXT NOT NULL DEFAULT 'public',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
