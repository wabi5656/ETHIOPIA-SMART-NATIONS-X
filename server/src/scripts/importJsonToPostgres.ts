/**
 * Safe one-time import script to migrate existing local data/uems-store.json
 * into PostgreSQL `app_state` without overwriting existing cloud data unless `--force` is passed.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." npx tsx server/src/scripts/importJsonToPostgres.ts
 *   DATABASE_URL="postgresql://..." npx tsx server/src/scripts/importJsonToPostgres.ts --force
 */
import fs from 'fs';
import { DB_FILE } from '../db.ts';
import { closeDatabase, ensureAppStateTable, loadAppState, saveAppState } from '../postgresStore.ts';

async function main() {
  const force = process.argv.includes('--force');
  if (!fs.existsSync(DB_FILE)) {
    console.error(`Local store not found at ${DB_FILE}. Nothing to import.`);
    process.exit(1);
  }
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as { students?: unknown[] };
  if (!Array.isArray(parsed.students)) {
    console.error('Local store JSON is missing a valid students array. Aborting import.');
    process.exit(1);
  }

  await ensureAppStateTable();
  const existing = await loadAppState<{ students?: unknown[] }>();
  if (existing && Array.isArray(existing.students) && existing.students.length > 0 && !force) {
    console.error(
      `Cloud PostgreSQL app_state already contains ${existing.students.length} student(s). Re-run with --force only after taking a backup.`,
    );
    process.exit(1);
  }

  await saveAppState(parsed);
  console.log(`Successfully imported local store (${parsed.students.length} student(s)) into PostgreSQL app_state.`);
}

main()
  .catch((err) => {
    console.error('Import failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await closeDatabase().catch(() => undefined);
  });
