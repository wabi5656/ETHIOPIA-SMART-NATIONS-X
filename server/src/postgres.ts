import { Pool, type PoolConfig } from 'pg';

let poolInstance: Pool | null = null;

/**
 * Returns a credential-free configuration error message when DATABASE_URL is set
 * to something other than a valid postgres:// or postgresql:// connection URL.
 */
export function getPostgresConfigError(): string | null {
  const raw = (process.env.DATABASE_URL || '').trim();
  if (!raw) return null;
  if (!/^postgres(?:ql)?:\/\//i.test(raw)) {
    return 'DATABASE_URL is set but is not a valid postgres:// or postgresql:// connection URL. Using local JSON store until corrected.';
  }
  try {
    const parsed = new URL(raw);
    if (!parsed.hostname) {
      return 'DATABASE_URL is missing a database host. Using local JSON store until corrected.';
    }
    return null;
  } catch {
    return 'DATABASE_URL could not be parsed as a valid PostgreSQL URL. Using local JSON store until corrected.';
  }
}

export function isPostgresConfigured(): boolean {
  const raw = (process.env.DATABASE_URL || '').trim();
  if (!raw) return false;
  return getPostgresConfigError() === null;
}

function buildPoolConfig(connectionString: string): PoolConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const disableSsl =
    (process.env.DATABASE_SSL || '').toLowerCase() === 'false' ||
    (process.env.PGSSLMODE || '').toLowerCase() === 'disable';
  const rejectUnauthorizedEnv = (process.env.DATABASE_SSL_REJECT_UNAUTHORIZED || '').toLowerCase();
  const rejectUnauthorized =
    rejectUnauthorizedEnv === 'true' ? true : rejectUnauthorizedEnv === 'false' ? false : false;

  const useSsl = !disableSsl && (isProd || /neon\.tech|render\.com|supabase\.co|sslmode=require/i.test(connectionString));

  return {
    connectionString,
    ssl: useSsl ? { rejectUnauthorized } : undefined,
    max: Math.max(1, Number(process.env.PG_POOL_MAX) || 5),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };
}

/**
 * Returns the shared PostgreSQL connection pool.
 * Throws cleanly if DATABASE_URL is not configured.
 */
export function getPostgresPool(): Pool {
  if (poolInstance) return poolInstance;
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL is required for PostgreSQL persistence.');
  }
  const pool = new Pool(buildPoolConfig(connectionString));
  pool.on('error', (error) => {
    // Log error message without leaking connection credentials
    console.error('Unexpected PostgreSQL pool error:', error.message);
  });
  poolInstance = pool;
  return pool;
}

export async function checkDatabase(): Promise<boolean> {
  if (!isPostgresConfigured()) return false;
  const pool = getPostgresPool();
  const result = await pool.query('SELECT 1 AS ok');
  return result.rows[0]?.ok === 1;
}

export async function closeDatabase(): Promise<void> {
  if (!poolInstance) return;
  const closing = poolInstance;
  poolInstance = null;
  await closing.end();
}
