-- Migration 018: Authoritative Cloud PostgreSQL app_state Persistence Table
-- Supports durable JSONB state storage across Render restarts and ephemeral containers.
-- Safe to run multiple times (idempotent).

CREATE TABLE IF NOT EXISTS app_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_state (id, state)
VALUES (1, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Audit index helper metadata for quick operational health inspection
CREATE INDEX IF NOT EXISTS idx_app_state_updated_at ON app_state (updated_at DESC);
