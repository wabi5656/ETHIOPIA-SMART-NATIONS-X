import {
  checkDatabase,
  closeDatabase,
  getPostgresConfigError,
  getPostgresPool,
  isPostgresConfigured,
} from './postgres.ts';

export { checkDatabase, closeDatabase, getPostgresConfigError, getPostgresPool, isPostgresConfigured };

export interface PostgresStateAdapter {
  ensureTable(): Promise<void>;
  loadState<T>(): Promise<T | null>;
  saveState(state: unknown): Promise<void>;
  ping(): Promise<boolean>;
}

const defaultAdapter: PostgresStateAdapter = {
  async ensureTable(): Promise<void> {
    const pool = getPostgresPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        state JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      INSERT INTO app_state (id, state)
      VALUES (1, '{}'::jsonb)
      ON CONFLICT (id) DO NOTHING;
    `);
  },
  async loadState<T>(): Promise<T | null> {
    const pool = getPostgresPool();
    const result = await pool.query('SELECT state FROM app_state WHERE id = 1');
    return (result.rows[0]?.state as T) ?? null;
  },
  async saveState(state: unknown): Promise<void> {
    const pool = getPostgresPool();
    await pool.query(
      `INSERT INTO app_state (id, state, updated_at)
       VALUES (1, $1::jsonb, NOW())
       ON CONFLICT (id)
       DO UPDATE SET state = EXCLUDED.state,
                     updated_at = NOW()`,
      [JSON.stringify(state)],
    );
  },
  async ping(): Promise<boolean> {
    return checkDatabase();
  },
};

export async function ensureAppStateTable(adapter: PostgresStateAdapter = defaultAdapter): Promise<void> {
  await adapter.ensureTable();
}

export async function loadAppState<T>(adapter: PostgresStateAdapter = defaultAdapter): Promise<T | null> {
  return adapter.loadState<T>();
}

export async function saveAppState(
  state: unknown,
  adapter: PostgresStateAdapter = defaultAdapter,
): Promise<void> {
  await adapter.saveState(state);
}

/**
 * Serialized write queue that guarantees writes to PostgreSQL execute in strict order
 * and never race each other during concurrent requests.
 */
export class SerializedPostgresWriter {
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;
  private lastSyncAt: string | null = null;
  private lastError: string | null = null;

  getStatus(): {
    pendingWrites: number;
    lastSyncAt: string | null;
    lastError: string | null;
  } {
    return {
      pendingWrites: this.pending,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
    };
  }

  enqueue(writeFn: () => Promise<void>): Promise<void> {
    this.pending += 1;
    const task = this.queue
      .catch(() => undefined)
      .then(async () => {
        try {
          await writeFn();
          this.lastSyncAt = new Date().toISOString();
          this.lastError = null;
        } catch (err) {
          this.lastError = err instanceof Error ? err.message : 'PostgreSQL write failed';
          throw err;
        } finally {
          this.pending = Math.max(0, this.pending - 1);
        }
      });
    this.queue = task.catch(() => undefined);
    return task;
  }

  async flush(): Promise<void> {
    await this.queue;
  }
}

export const defaultPostgresAdapter = defaultAdapter;
