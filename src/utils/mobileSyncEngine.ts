import type { ModuleKey } from '../types/uems.ts';

export type SyncItemStatus =
  | 'pending'
  | 'synchronizing'
  | 'synchronized'
  | 'failed'
  | 'requires_action';

export interface MobileSyncQueueItem {
  idempotencyKey: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payloadSummary: string;
  status: SyncItemStatus;
  attempts: number;
  maxAttempts: number;
  nextRetryAtMs: number;
  lastError?: string;
  createdAt: string;
  confirmedAt?: string;
}

const SYNC_QUEUE_KEY = 'esnx_v4_mobile_sync_queue_v1';
const RECENT_APPS_KEY = 'esnx_v4_recent_apps_v1';

/**
 * Pure exponential retry backoff (capped at 5 minutes) to preserve battery & slow 2G/3G data.
 */
export function computeRetryDelayMs(attempts: number, baseMs = 2_000, maxMs = 300_000): number {
  const safeAttempts = Math.max(1, Math.round(attempts));
  return Math.min(maxMs, baseMs * 2 ** (safeAttempts - 1));
}

/**
 * Validates that passwords, tokens, and secrets are never placed into local sync metadata.
 */
export function isSafeOfflineSummary(text: string): boolean {
  return !/(password|passwd|secret|bearer\s+[a-z0-9\-_.]+|private[_\s]?key)/i.test(text);
}

/**
 * Pure deduplication helper preventing duplicate queued operations with the same idempotencyKey.
 */
export function enqueueIdempotentOperation(
  queue: MobileSyncQueueItem[],
  item: Omit<MobileSyncQueueItem, 'status' | 'attempts' | 'nextRetryAtMs' | 'createdAt'>,
): { queue: MobileSyncQueueItem[]; added: boolean } {
  if (queue.some((q) => q.idempotencyKey === item.idempotencyKey)) {
    return { queue, added: false };
  }
  const safeSummary = isSafeOfflineSummary(item.payloadSummary)
    ? item.payloadSummary.slice(0, 140)
    : '[redacted-sensitive-summary]';
  const entry: MobileSyncQueueItem = {
    ...item,
    payloadSummary: safeSummary,
    status: 'pending',
    attempts: 0,
    nextRetryAtMs: Date.now(),
    createdAt: new Date().toISOString(),
  };
  return { queue: [entry, ...queue].slice(0, 100), added: true };
}

/**
 * Pure state transition helper: NEVER transitions to `synchronized` without explicit serverConfirmed === true.
 */
export function applySyncOutcome(
  item: MobileSyncQueueItem,
  outcome: { serverConfirmed: boolean; error?: string; requiresUserAction?: boolean; nowMs?: number },
): MobileSyncQueueItem {
  const now = outcome.nowMs ?? Date.now();
  if (outcome.serverConfirmed) {
    return {
      ...item,
      status: 'synchronized',
      attempts: item.attempts + 1,
      lastError: undefined,
      confirmedAt: new Date(now).toISOString(),
    };
  }
  if (outcome.requiresUserAction) {
    return {
      ...item,
      status: 'requires_action',
      attempts: item.attempts + 1,
      lastError: outcome.error || 'User review required before retrying.',
    };
  }
  const nextAttempts = item.attempts + 1;
  return {
    ...item,
    status: nextAttempts >= item.maxAttempts ? 'failed' : 'pending',
    attempts: nextAttempts,
    nextRetryAtMs: now + computeRetryDelayMs(nextAttempts),
    lastError: outcome.error || 'Network unavailable — will retry automatically.',
  };
}

export function readSyncQueue(): MobileSyncQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MobileSyncQueueItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function countPendingSyncItems(): number {
  let count = readSyncQueue().filter((q) => q.status === 'pending' || q.status === 'synchronizing' || q.status === 'requires_action').length;
  if (typeof window !== 'undefined') {
    try {
      const qrRaw = window.localStorage.getItem('esn_qr_attendance_pending_queue_v1');
      if (qrRaw) {
        const parsed = JSON.parse(qrRaw) as unknown[];
        if (Array.isArray(parsed)) count += parsed.length;
      }
    } catch {
      // ignore
    }
  }
  return count;
}

export function readRecentApps(): ModuleKey[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_APPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ModuleKey[];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function recordRecentApp(key: ModuleKey): ModuleKey[] {
  const prev = readRecentApps();
  const next = [key, ...prev.filter((k) => k !== key)].slice(0, 8);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_APPS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota
    }
  }
  return next;
}
