import type { SmartSuiteState } from '../types/ethioSmartSuite.ts';

export interface OfflineSmartAction {
  id: string;
  label: string;
  endpoint: string;
  method: 'POST' | 'PATCH';
  body: Record<string, unknown>;
  requiresServerConfirmation: boolean;
  queuedAt: string;
  status: 'pending_sync' | 'sync_failed';
  lastError?: string;
}

const SNAPSHOT_KEY = 'esnx_smart_suite_snapshot_v1';
const QUEUE_KEY = 'esnx_smart_suite_offline_queue_v1';
const IDB_NAME = 'esnx_offline_first_rural_v1';
const IDB_STORE = 'kv';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeKv(key: string, value: string): Promise<void> {
  try {
    localStorage.setItem(key, value);
  } catch {
    // quota fallback to IndexedDB
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readKv(key: string): Promise<string | null> {
  const db = await openDb();
  if (db) {
    const idbVal = await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbVal) return idbVal;
  }
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function saveSmartSuiteSnapshot(state: SmartSuiteState): Promise<void> {
  await writeKv(SNAPSHOT_KEY, JSON.stringify({ savedAt: new Date().toISOString(), state }));
}

export async function loadSmartSuiteSnapshot(): Promise<{ savedAt: string; state: SmartSuiteState } | null> {
  const raw = await readKv(SNAPSHOT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { savedAt: string; state: SmartSuiteState };
  } catch {
    return null;
  }
}

export async function loadOfflineQueue(): Promise<OfflineSmartAction[]> {
  const raw = await readKv(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineSmartAction[]) : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineAction(action: Omit<OfflineSmartAction, 'id' | 'queuedAt' | 'status'>): Promise<OfflineSmartAction> {
  const existing = await loadOfflineQueue();
  const item: OfflineSmartAction = {
    ...action,
    id: `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    queuedAt: new Date().toISOString(),
    status: 'pending_sync',
  };
  const updated = [item, ...existing].slice(0, 200);
  await writeKv(QUEUE_KEY, JSON.stringify(updated));
  return item;
}

export async function clearOfflineAction(id: string): Promise<void> {
  const existing = await loadOfflineQueue();
  await writeKv(QUEUE_KEY, JSON.stringify(existing.filter((x) => x.id !== id)));
}

export async function flushOfflineQueue(authToken: string | null): Promise<{ synced: number; failed: number }> {
  const queue = await loadOfflineQueue();
  if (queue.length === 0 || !navigator.onLine || !authToken) {
    return { synced: 0, failed: 0 };
  }
  let synced = 0;
  let failed = 0;
  const remaining: OfflineSmartAction[] = [];

  for (const item of [...queue].reverse()) {
    try {
      const res = await fetch(item.endpoint, {
        method: item.method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(item.body),
      });
      if (res.ok) {
        synced += 1;
      } else {
        failed += 1;
        remaining.unshift({ ...item, status: 'sync_failed', lastError: `HTTP ${res.status}` });
      }
    } catch {
      failed += 1;
      remaining.unshift({ ...item, status: 'pending_sync', lastError: 'Network unavailable' });
    }
  }
  await writeKv(QUEUE_KEY, JSON.stringify(remaining));
  return { synced, failed };
}
