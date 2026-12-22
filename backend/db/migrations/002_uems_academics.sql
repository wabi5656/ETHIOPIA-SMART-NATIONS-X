-- UEMS Phase 2: staff, class groups, assessments and gradebook.
-- Apply after schema.sql with: psql "$DATABASE_URL" -f db/migrations/002_uems_academics.sql

CREATE TABLE IF NOT EXISTS teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code VARCHAR(40) NOT NULL UNIQUE,
  full_name VARCHAR(180) NOT NULL,
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  phone VARCHAR(40),
  email VARCHAR(254),
  subject VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS teachers_institution_idx ON teachers(institution_id, full_name);

CREATE TABLE IF NOT EXISTS class_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  grade VARCHAR(30) NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  academic_year VARCHAR(20) NOT NULL,
  homeroom_teacher_id UUID REFERENCES teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, grade, class_name, academic_year)
);
CREATE INDEX IF NOT EXISTS class_groups_institution_idx ON class_groups(institution_id, academic_year, grade);

CREATE TABLE IF NOT EXISTS assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  grade VARCHAR(30) NOT NULL,
  class_name VARCHAR(80) NOT NULL,
  subject VARCHAR(120) NOT NULL,
  title VARCHAR(160) NOT NULL,
  term VARCHAR(30) NOT NULL,
  academic_year VARCHAR(20) NOT NULL,
  max_score NUMERIC(7,2) NOT NULL CHECK (max_score > 0 AND max_score <= 10000),
  assessment_date DATE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assessments_class_idx ON assessments(institution_id, academic_year, grade, class_name);

CREATE TABLE IF NOT EXISTS assessment_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  score NUMERIC(7,2) NOT NULL CHECK (score >= 0),
  entered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, student_id)
);
CREATE INDEX IF NOT EXISTS assessment_scores_student_idx ON assessment_scores(student_id, assessment_id);
