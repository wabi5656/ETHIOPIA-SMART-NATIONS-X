#!/usr/bin/env bash
set -euo pipefail

# Idempotent PostgreSQL migration runner for ETHIOPIA SMART NATIONS X (ESN-X).
# Applies server/sql/schema.sql (first run) and migrations 001..018 exactly once,
# tracking history in schema_migrations.

: "${DATABASE_URL:?Set DATABASE_URL before running migrations}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
SQL

apply_once() {
  local version="$1"
  local file="$2"
  local applied
  applied="$(psql "$DATABASE_URL" -tAc "SELECT 1 FROM schema_migrations WHERE version = '${version}'")"
  if [[ "$applied" == "1" ]]; then
    echo "[SKIP] ${version} (already applied)"
    return 0
  fi
  echo "[APPLY] ${version}"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$file"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "INSERT INTO schema_migrations (version) VALUES ('${version}');"
}

if [[ -f "${SCRIPT_DIR}/schema.sql" ]]; then
  apply_once "000_schema.sql" "${SCRIPT_DIR}/schema.sql"
fi

for file in "${SCRIPT_DIR}"/migrations/*.sql; do
  [[ -e "$file" ]] || continue
  version="$(basename "$file")"
  apply_once "$version" "$file"
done

echo "All migrations are up to date."
