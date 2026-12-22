-- UEMS Phase 5: explicit per-student authorization for teacher/staff conduct entry.
-- Apply after 004_student_conduct.sql.
CREATE TABLE IF NOT EXISTS student_conduct_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, student_id)
);
CREATE INDEX IF NOT EXISTS student_conduct_access_user_idx ON student_conduct_access(user_id);
CREATE INDEX IF NOT EXISTS student_conduct_access_student_idx ON student_conduct_access(student_id);
