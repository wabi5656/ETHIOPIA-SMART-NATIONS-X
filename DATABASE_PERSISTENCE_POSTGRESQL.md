# ETHIOPIA SMART NATIONS X
## DATABASE PERSISTENCE — PostgreSQL + Node.js (Neon / Render Guide)

### 1. Summary of Persistence Architecture
This repository now ships with **both**:
1. **Relational SQL Schema & Migrations**: `server/sql/schema.sql` and `server/sql/migrations/001` through `018` (including `018_app_state_persistence.sql` for `app_state`).
2. **Working Runtime PostgreSQL Store Integration**:
   - `pg` and `@types/pg` are installed in `package.json`.
   - `server/src/postgres.ts`: Pooled PostgreSQL connection manager (`DATABASE_URL`, safe TLS defaults, `checkDatabase()`, `closeDatabase()`).
   - `server/src/postgresStore.ts`: `ensureAppStateTable()`, `loadAppState()`, `saveAppState()`, and `SerializedPostgresWriter` (prevents concurrent write races).
   - `server/src/db.ts`: Calls `hydrateDbFromPostgresIfConfigured()` at startup (`server.ts`) to load authoritative state from PostgreSQL before accepting requests, mirrors local atomic backups, and enqueues serialized `saveAppState()` write-through saves on every `writeDb()` call when `DATABASE_URL` is set.
   - `server/sql/run-migrations.mjs`: Cross-platform Node.js migration runner that applies `000_schema.sql` and `001..018` **without requiring `psql`**.
   - `server/sql/run_migrations.sh`: Bash/`psql` migration runner (also updated for `001..018`).
   - `server/src/scripts/importJsonToPostgres.ts`: Safe CLI import utility to migrate an existing local `data/uems-store.json` into PostgreSQL `app_state`.
   - Health & status endpoints: `GET /api/health`, `GET /api/v1/health`, and `GET /api/system/database-status`.

### 2. SQL — Cloud App State Table (`018_app_state_persistence.sql`)
```sql
CREATE TABLE IF NOT EXISTS app_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_state (id, state)
VALUES (1, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
```

### 3. Render & Neon Setup Steps
1. Create a PostgreSQL database (for example, Neon Free) and copy its pooled connection string.
2. In **Render → Service → Environment**, add secret environment variable:
   - Key: `DATABASE_URL`
   - Value: your PostgreSQL connection string (**never** commit this to GitHub or send in chat/screenshots).
3. Also set persistent random secrets in Render Environment (do not change on every deploy):
   - `UEMS_FIELD_ENCRYPTION_KEY` (32+ chars)
   - `UEMS_NID_HMAC_PEPPER` (32+ chars)
   - `SESSION_SECRET`, `JWT_SECRET`, `REFRESH_SECRET`
4. Run migrations once (no `psql` needed):
   ```bash
   DATABASE_URL="postgresql://..." node server/sql/run-migrations.mjs
   ```
5. Optional: if migrating existing local records, take a backup first, then run:
   ```bash
   DATABASE_URL="postgresql://..." npx tsx server/src/scripts/importJsonToPostgres.ts
   ```
6. Verify live mode: open `GET /api/system/database-status` and confirm `storageMode: "postgres"` and `connected: true`.

### 4. Verification Checklist
1. Register a new student record; verify HTTP 201 and `savedToServer: true`.
2. Fetch `GET /api/workspace` and confirm the student appears.
3. Update status/class and verify persistence.
4. Refresh browser and log out / log back in; verify record remains.
5. Restart / redeploy Render service; verify record survives from PostgreSQL `app_state`.
6. Check `GET /api/system/database-status` reports `connected: true` and zero pending write errors.
7. Run backup and restore rehearsal periodically outside free-tier retention windows.

### 5. Important Architecture Note (Relational Roadmap)
The current runtime uses **PostgreSQL `app_state` JSONB cloud persistence** so all 852 existing `readDb()`/`writeDb()` calls across 27 modules survive Render restarts immediately without breaking existing workflows. Moving to fully normalized row-level queries against the relational tables defined in migrations `001–017` is a subsequent refactor phase. Never claim PostgreSQL is active unless `DATABASE_URL` is configured and `GET /api/system/database-status` confirms `connected: true`.
