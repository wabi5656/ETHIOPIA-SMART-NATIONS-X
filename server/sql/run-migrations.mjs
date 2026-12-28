#!/usr/bin/env node
/**
 * Cross-platform Node.js PostgreSQL migration runner for ETHIOPIA SMART NATIONS X (ESN-X).
 * Works on Render, Docker, Linux, macOS, and Windows WITHOUT requiring the `psql` CLI binary.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." node server/sql/run-migrations.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function listMigrationFiles(sqlDir = __dirname) {
  const ordered = [];
  const schemaPath = path.join(sqlDir, 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    ordered.push({ version: '000_schema.sql', filePath: schemaPath });
  }
  const migrationsDir = path.join(sqlDir, 'migrations');
  if (fs.existsSync(migrationsDir)) {
    const entries = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));
    for (const name of entries) {
      ordered.push({ version: name, filePath: path.join(migrationsDir, name) });
    }
  }
  return ordered;
}

async function run() {
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    console.error('ERROR: DATABASE_URL is required to run PostgreSQL migrations.');
    process.exit(1);
  }

  const useSsl =
    (process.env.DATABASE_SSL || '').toLowerCase() !== 'false' &&
    (process.env.NODE_ENV === 'production' ||
      /neon\.tech|render\.com|supabase\.co|sslmode=require/i.test(connectionString));

  const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: 1,
    connectionTimeoutMillis: 15000,
  });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = listMigrationFiles(__dirname);
    for (const { version, filePath } of files) {
      const existing = await pool.query(
        'SELECT 1 FROM schema_migrations WHERE version = $1',
        [version],
      );
      if (existing.rowCount && existing.rowCount > 0) {
        console.log(`[SKIP] ${version} (already applied)`);
        continue;
      }

      const sql = fs.readFileSync(filePath, 'utf-8');
      const client = await pool.connect();
      try {
        console.log(`[APPLY] ${version}`);
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[FAIL] ${version}: ${err instanceof Error ? err.message : String(err)}`);
        throw err;
      } finally {
        client.release();
      }
    }

    console.log(`All ${files.length} PostgreSQL migration(s) are up to date.`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  run().catch((err) => {
    console.error('Migration runner failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
