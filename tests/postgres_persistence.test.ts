import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { SerializedPostgresWriter, type PostgresStateAdapter } from '../server/src/postgresStore.ts';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esnx-pg-test-'));

let dbMod: typeof import('../server/src/db.ts');

before(async () => {
  process.chdir(tempDir);
  dbMod = await import('../server/src/db.ts');
});

after(() => {
  dbMod.setPostgresAdapterForTests(null, false);
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('PostgreSQL app_state Persistence Adapter & Migration Runner', () => {
  it('lists migrations strictly in order from 000_schema.sql through 018_app_state_persistence.sql', async () => {
    const runnerPath = path.join(origCwd, 'server/sql/run-migrations.mjs');
    const mod = await import(runnerPath);
    const list = mod.listMigrationFiles(path.join(origCwd, 'server/sql'));
    assert.equal(list[0].version, '000_schema.sql');
    assert.ok(list.some((m: { version: string }) => m.version === '001_uems_x_phase1.sql'));
    assert.ok(list.some((m: { version: string }) => m.version === '017_esnx_prosperity_and_ai_ops.sql'));
    assert.equal(list[list.length - 1].version, '018_app_state_persistence.sql');
  });

  it('serializes concurrent PostgreSQL writes in strict FIFO order and tracks errors cleanly', async () => {
    const writer = new SerializedPostgresWriter();
    const order: number[] = [];

    const p1 = writer.enqueue(async () => {
      await new Promise((r) => setTimeout(r, 25));
      order.push(1);
    });
    const p2 = writer.enqueue(async () => {
      order.push(2);
    });
    const p3 = writer.enqueue(async () => {
      throw new Error('simulated transient disconnect');
    });
    const p4 = writer.enqueue(async () => {
      order.push(4);
    });

    await p1;
    await p2;
    await assert.rejects(p3, /simulated transient disconnect/);
    await p4;
    await writer.flush();

    assert.deepEqual(order, [1, 2, 4]);
    const status = writer.getStatus();
    assert.equal(status.pendingWrites, 0);
    assert.ok(status.lastSyncAt);
    assert.equal(status.lastError, null);
  });

  it('hydrates local state to empty PostgreSQL on first boot, persists writes, and restores on simulated restart', async () => {
    let remoteState: Record<string, unknown> | null = null;
    let tableEnsured = false;

    const fakeAdapter: PostgresStateAdapter = {
      async ensureTable() {
        tableEnsured = true;
      },
      async loadState<T>() {
        return remoteState as T | null;
      },
      async saveState(state) {
        remoteState = JSON.parse(JSON.stringify(state));
      },
      async ping() {
        return true;
      },
    };

    // First boot against empty PostgreSQL row seeds from local store
    dbMod.setPostgresAdapterForTests(fakeAdapter, true);
    const firstBoot = await dbMod.hydrateDbFromPostgresIfConfigured();
    assert.equal(tableEnsured, true);
    assert.equal(firstBoot.storageMode, 'postgres');
    assert.ok(remoteState && Array.isArray((remoteState as any).students));

    // Mutate and write through to PostgreSQL
    const db = dbMod.readDb();
    const customId = 'stu-pg-cloud-test-001';
    db.students.unshift({
      ...db.students[0],
      id: customId,
      studentUuid: 'uuid-pg-cloud-test-001',
      studentCode: 'UEMS-2026-9991',
      fullName: 'Abdiisa Cloud Persist',
    });
    dbMod.writeDb(db);
    await dbMod.flushPendingPostgresWrites();

    // Simulate container restart on a brand-new ephemeral disk (wipe local JSON file + cache)
    fs.rmSync(dbMod.DB_FILE, { force: true });
    dbMod.resetDbCacheForTests();

    const secondBoot = await dbMod.hydrateDbFromPostgresIfConfigured();
    assert.equal(secondBoot.storageMode, 'postgres');
    assert.equal(secondBoot.migratedFromFile, false);

    const restoredDb = dbMod.readDb();
    assert.ok(
      restoredDb.students.some((s) => s.id === customId),
      'Student saved to PostgreSQL must survive complete ephemeral disk wipe + restart',
    );
  });

  it('preserves local store when PostgreSQL write fails temporarily', async () => {
    const failingAdapter: PostgresStateAdapter = {
      async ensureTable() {},
      async loadState() {
        return null;
      },
      async saveState() {
        throw new Error('PG connection lost');
      },
      async ping() {
        return false;
      },
    };

    dbMod.setPostgresAdapterForTests(failingAdapter, true);
    const db = dbMod.readDb();
    const localOnlyId = 'stu-pg-fallback-002';
    db.students.unshift({
      ...db.students[0],
      id: localOnlyId,
      studentUuid: 'uuid-pg-fallback-002',
      studentCode: 'UEMS-2026-9992',
      fullName: 'Caaltuu Fallback Safety',
    });
    dbMod.writeDb(db);
    await dbMod.flushPendingPostgresWrites();

    const status = dbMod.getDatabasePersistenceStatus();
    assert.equal(status.lastError, 'PG connection lost');

    const diskParsed = JSON.parse(fs.readFileSync(dbMod.DB_FILE, 'utf-8'));
    assert.ok(
      diskParsed.students.some((s: { id: string }) => s.id === localOnlyId),
      'Local atomic store must retain record even when remote PG write fails',
    );
  });
});
