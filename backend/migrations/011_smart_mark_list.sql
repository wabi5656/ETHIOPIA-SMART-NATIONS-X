-- Miracle X Smart Academic Management 3.0
-- Owner: Barsiisaa Mitiku Mamo Nagari
-- Migration 011: Unified Smart Mark List, Assessment Weights & Audit Indexing

CREATE TABLE IF NOT EXISTS smart_mark_weights (
  id VARCHAR(80) PRIMARY KEY,
  school_id VARCHAR(80) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  subject_key VARCHAR(80) NOT NULL DEFAULT 'default',
  assignment_max NUMERIC(6,2) NOT NULL DEFAULT 10,
  classwork_max NUMERIC(6,2) NOT NULL DEFAULT 10,
  quiz_max NUMERIC(6,2) NOT NULL DEFAULT 10,
  mid_exam_max NUMERIC(6,2) NOT NULL DEFAULT 20,
  final_exam_max NUMERIC(6,2) NOT NULL DEFAULT 50,
  updated_by VARCHAR(120),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, academic_year, subject_key)
);

CREATE TABLE IF NOT EXISTS smart_mark_entries (
  id VARCHAR(80) PRIMARY KEY,
  student_id VARCHAR(80) NOT NULL,
  student_uuid VARCHAR(80),
  school_id VARCHAR(80) NOT NULL,
  academic_year VARCHAR(32) NOT NULL,
  grade_level VARCHAR(48) NOT NULL,
  section VARCHAR(24) NOT NULL,
  semester VARCHAR(32) NOT NULL,
  subject_id VARCHAR(80) NOT NULL,
  subject_name VARCHAR(120) NOT NULL,
  exam_type VARCHAR(64) NOT NULL DEFAULT 'Regular Semester',
  teacher_id VARCHAR(80),
  teacher_name VARCHAR(120),
  assignment NUMERIC(6,2),
  classwork NUMERIC(6,2),
  quiz NUMERIC(6,2),
  mid_exam NUMERIC(6,2),
  final_exam NUMERIC(6,2),
  max_total NUMERIC(6,2) NOT NULL DEFAULT 100,
  total NUMERIC(6,2) NOT NULL DEFAULT 0,
  average NUMERIC(6,2) NOT NULL DEFAULT 0,
  letter_grade VARCHAR(8) NOT NULL DEFAULT 'F',
  status VARCHAR(24) NOT NULL DEFAULT 'Incomplete',
  teacher_comment TEXT,
  conduct_grade VARCHAR(24) DEFAULT 'Good',
  version INTEGER NOT NULL DEFAULT 1,
  saved_by VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_smart_mark_unique_record
    UNIQUE (student_id, school_id, academic_year, semester, subject_id, exam_type)
);

CREATE INDEX IF NOT EXISTS idx_smart_marks_class_lookup
  ON smart_mark_entries (school_id, academic_year, grade_level, section, semester, subject_id);

CREATE INDEX IF NOT EXISTS idx_smart_marks_student
  ON smart_mark_entries (student_id, academic_year, semester);

CREATE INDEX IF NOT EXISTS idx_smart_marks_subject_name
  ON smart_mark_entries (LOWER(subject_name));
