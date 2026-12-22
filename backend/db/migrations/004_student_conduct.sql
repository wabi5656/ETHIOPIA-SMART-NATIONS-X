-- UEMS Phase 4: student conduct records and report-card conduct status.
-- Apply after 003_parent_portal.sql.
CREATE TABLE IF NOT EXISTS student_conduct_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  academic_year VARCHAR(20) NOT NULL,
  term VARCHAR(30) NOT NULL,
  record_type VARCHAR(20) NOT NULL CHECK (record_type IN ('positive','concern')),
  category VARCHAR(80) NOT NULL,
  description VARCHAR(1200) NOT NULL,
  event_date DATE,
  source VARCHAR(20) NOT NULL DEFAULT 'staff' CHECK (source IN ('staff','system')),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_conduct_student_period_idx
  ON student_conduct_records(student_id, academic_year, term);
CREATE INDEX IF NOT EXISTS student_conduct_type_period_idx
  ON student_conduct_records(student_id, academic_year, term, record_type);
CREATE UNIQUE INDEX IF NOT EXISTS student_conduct_system_status_unique
  ON student_conduct_records(student_id, academic_year, term)
  WHERE source='system' AND category='conduct_status';
