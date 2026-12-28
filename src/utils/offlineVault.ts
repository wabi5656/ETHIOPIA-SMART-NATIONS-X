export type OfflineSyncState =
  | 'saved_locally'
  | 'waiting_sync'
  | 'synced'
  | 'requires_review';

export interface OfflineQueuedItem {
  clientId: string;
  idempotencyKey?: string;
  type: 'student' | 'attendance' | 'mark';
  label: string;
  queuedAt: string;
  payload: Record<string, unknown>;
  retryCount?: number;
  syncState?: OfflineSyncState;
  lastError?: string;
  lastAttemptAt?: string;
  serverId?: string;
}

export interface OfflineSyncResult {
  clientId: string;
  type: string;
  status: string;
  detail: string;
  serverId?: string;
  studentUuid?: string;
  duplicatePrevented?: boolean;
}

export interface OfflineCachedResource {
  id: string;
  title: string;
  resourceType: string;
  courseTitle: string;
  cachedAt: string;
}

const VAULT_STORAGE_KEY = 'uemsx_offline_vault_v1';
const CACHE_STORAGE_KEY = 'uemsx_offline_resources_v1';
const DEVICE_KEY_STORAGE = 'uemsx_offline_key_v1';
const IDB_NAME = 'uems_enterprise_offline_v2';
const IDB_STORE = 'kv_store';

function openOfflineIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openOfflineIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string | null): Promise<boolean> {
  const db = await openOfflineIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (value === null) store.delete(key);
      else store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function getVaultCryptoKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return null;
  }
  let rawHex = window.localStorage.getItem(DEVICE_KEY_STORAGE);
  if (!rawHex || rawHex.length !== 64) {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    rawHex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    window.localStorage.setItem(DEVICE_KEY_STORAGE, rawHex);
  }
  const keyBytes = new Uint8Array(
    (rawHex.match(/.{2}/g) || []).map((pair) => parseInt(pair, 16)),
  );
  return window.crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function readOfflineQueue(): Promise<{
  items: OfflineQueuedItem[];
  encryptedPayloadPreview: string;
}> {
  if (typeof window === 'undefined') {
    return { items: [], encryptedPayloadPreview: '' };
  }
  const raw = (await idbGet(VAULT_STORAGE_KEY)) || window.localStorage.getItem(VAULT_STORAGE_KEY);
  if (!raw) {
    return { items: [], encryptedPayloadPreview: '' };
  }
  try {
    const key = await getVaultCryptoKey();
    if (!key) {
      const parsed = JSON.parse(raw) as OfflineQueuedItem[];
      return { items: Array.isArray(parsed) ? parsed : [], encryptedPayloadPreview: raw.slice(0, 64) };
    }
    const envelope = JSON.parse(raw) as { alg: string; iv: string; data: string };
    if (!envelope?.iv || !envelope?.data) {
      return { items: [], encryptedPayloadPreview: '' };
    }
    const iv = base64ToBytes(envelope.iv);
    const cipherBytes = base64ToBytes(envelope.data);
    const plainBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      new Uint8Array(cipherBytes),
    );
    const decoded = new TextDecoder().decode(plainBuffer);
    const parsed = JSON.parse(decoded) as OfflineQueuedItem[];
    return {
      items: Array.isArray(parsed) ? parsed : [],
      encryptedPayloadPreview: `${envelope.alg}:${envelope.iv.slice(0, 12)}...${envelope.data.slice(0, 24)}`,
    };
  } catch {
    return { items: [], encryptedPayloadPreview: '' };
  }
}

export async function writeOfflineQueue(items: OfflineQueuedItem[]): Promise<string> {
  if (typeof window === 'undefined') return '';
  if (items.length === 0) {
    await idbSet(VAULT_STORAGE_KEY, null);
    window.localStorage.removeItem(VAULT_STORAGE_KEY);
    return '';
  }
  const json = JSON.stringify(items);
  const key = await getVaultCryptoKey();
  if (!key) {
    await idbSet(VAULT_STORAGE_KEY, json);
    window.localStorage.setItem(VAULT_STORAGE_KEY, json);
    return '';
  }
  const iv = new Uint8Array(12);
  window.crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(json);
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded,
  );
  const envelope = {
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
  const serialized = JSON.stringify(envelope);
  const savedToIdb = await idbSet(VAULT_STORAGE_KEY, serialized);
  if (!savedToIdb) {
    window.localStorage.setItem(VAULT_STORAGE_KEY, serialized);
  } else {
    window.localStorage.setItem(VAULT_STORAGE_KEY, serialized);
  }
  return `${envelope.alg}:${envelope.iv.slice(0, 12)}...${envelope.data.slice(0, 24)}`;
}

export async function enqueueOfflineOperation(
  item: Omit<OfflineQueuedItem, 'clientId' | 'queuedAt'>,
): Promise<{ items: OfflineQueuedItem[]; preview: string; clientId: string }> {
  const current = await readOfflineQueue();
  const clientId = item.idempotencyKey || `off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const next: OfflineQueuedItem = {
    ...item,
    clientId,
    idempotencyKey: clientId,
    queuedAt: new Date().toISOString(),
    retryCount: item.retryCount ?? 0,
    syncState: item.syncState ?? 'waiting_sync',
  };
  const updated = [next, ...current.items.filter((existing) => existing.clientId !== clientId)];
  const preview = await writeOfflineQueue(updated);
  return { items: updated, preview, clientId };
}

/**
 * Removes ONLY items explicitly confirmed as `synced` by the server.
 * Conflicted, errored, or unacknowledged records remain safely persisted
 * in the encrypted local queue for review or retry.
 */
export async function updateOfflineQueueAfterSync(
  allItems: OfflineQueuedItem[],
  results: OfflineSyncResult[],
): Promise<{
  remaining: OfflineQueuedItem[];
  removedCount: number;
  reviewCount: number;
}> {
  const resultMap = new Map(results.map((r) => [r.clientId, r]));
  const now = new Date().toISOString();
  const remaining: OfflineQueuedItem[] = [];
  let removedCount = 0;
  let reviewCount = 0;

  for (const item of allItems) {
    const res = resultMap.get(item.clientId);
    if (!res) {
      // Unacknowledged item — preserve untouched for next sync attempt
      remaining.push(item);
      continue;
    }
    if (res.status === 'synced') {
      removedCount += 1;
      continue;
    }
    reviewCount += 1;
    remaining.push({
      ...item,
      syncState: 'requires_review',
      retryCount: (item.retryCount ?? 0) + 1,
      lastAttemptAt: now,
      lastError: res.detail || `Sync ${res.status}`,
    });
  }

  await writeOfflineQueue(remaining);
  return { remaining, removedCount, reviewCount };
}

export async function clearOfflineQueue(): Promise<void> {
  await writeOfflineQueue([]);
}

export async function saveOfflineSnapshot<T>(key: string, value: T): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify({ savedAt: new Date().toISOString(), value });
    const ok = await idbSet(`snap_${key}`, serialized);
    if (!ok) window.localStorage.setItem(`uems_snap_${key}`, serialized);
  } catch {
    // quota full — preserve existing cache without throwing
  }
}

export async function readOfflineSnapshot<T>(key: string): Promise<{ savedAt: string; value: T } | null> {
  if (typeof window === 'undefined') return null;
  try {
    const raw = (await idbGet(`snap_${key}`)) || window.localStorage.getItem(`uems_snap_${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as { savedAt: string; value: T };
  } catch {
    return null;
  }
}

export function readCachedOfflineResources(): OfflineCachedResource[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineCachedResource[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function cacheOfflineResources(resources: OfflineCachedResource[]): OfflineCachedResource[] {
  if (typeof window === 'undefined') return resources;
  window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(resources));
  return resources;
}
