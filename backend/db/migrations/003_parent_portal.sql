-- UEMS Phase 3: administrator-approved parent/guardian access.
-- Apply after schema.sql and 002_uems_academics.sql:
-- psql "$DATABASE_URL" -f db/migrations/003_parent_portal.sql

CREATE TABLE IF NOT EXISTS student_guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  relationship VARCHAR(40) NOT NULL DEFAULT 'parent',
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (guardian_user_id, student_id)
);
CREATE INDEX IF NOT EXISTS student_guardians_guardian_idx
  ON student_guardians(guardian_user_id, status);
CREATE INDEX IF NOT EXISTS student_guardians_student_idx
  ON student_guardians(student_id, status);
