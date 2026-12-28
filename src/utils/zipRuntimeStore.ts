import JSZip from 'jszip';

export type ZipBundleKind = 'web-app' | 'built-web-app' | 'source-project' | 'data-pack' | 'media-docs';

export interface StoredZipFile {
  path: string;
  mime: string;
  size: number;
  data: ArrayBuffer;
}

export interface ZipPackageSummary {
  htmlCount: number;
  cssCount: number;
  jsCount: number;
  tsCount: number;
  jsonCount: number;
  imageCount: number;
  otherCount: number;
}

export interface ZipPackageRecord {
  id: string;
  name: string;
  filename: string;
  sizeBytes: number;
  totalUncompressedBytes: number;
  fileCount: number;
  version: number;
  uploadedAt: string;
  activatedAt?: string;
  isActive: boolean;
  entryHtml?: string;
  bundleKind: ZipBundleKind;
  detectedStack: string;
  canRunLive: boolean;
  hasPackageJson: boolean;
  packageJsonName?: string;
  packageJsonScripts?: string[];
  strippedRootFolder?: string;
  hasDockerfile?: boolean;
  hasDockerCompose?: boolean;
  engineVersion?: number;
  autoProcessedAt?: string;
  retroMigrated?: boolean;
  summary: ZipPackageSummary;
  files: StoredZipFile[];
}

export interface ZipPackageMeta extends Omit<ZipPackageRecord, 'files'> {
  filePaths: string[];
}

export interface AutoEngineConfig {
  autoMigratePastUploads: boolean;
  autoFlattenFolders: boolean;
  autoActivateOnUpload: boolean;
  autoActivateLatestIfNone: boolean;
}

export interface AutoEngineReport {
  ranAt: string;
  scannedCount: number;
  upgradedCount: number;
  flattenedCount: number;
  deduplicatedCount?: number;
  freedBytes?: number;
  autoActivatedId?: string;
  autoActivatedName?: string;
  missingLegacyJobs: LegacyZipJobEntry[];
}

export interface AutoEngineLogEntry {
  id: string;
  timestamp: string;
  action: 'retro_upgrade' | 'auto_activate' | 'upload_activate' | 'manual_update' | 'dedupe';
  message: string;
}

export interface LegacyZipJobEntry {
  id: string;
  filename: string;
  sizeBytes: number;
  fileCount: number;
  action?: string;
  createdAt: string;
}

export const ZIP_RUNTIME_EVENT = 'esnx:zip-runtime-updated';
export const CURRENT_AUTO_ENGINE_VERSION = 2;

const DB_NAME = 'esnx_live_zip_runtime_v1';
const DB_VERSION = 1;
const STORE_NAME = 'packages';
const AUTO_ENGINE_CONFIG_KEY = 'esnx_auto_zip_engine_v1';
const AUTO_ENGINE_LOG_KEY = 'esnx_auto_engine_log_v1';
const LEGACY_ZIP_JOBS_KEY = 'fayidaKooZipJobs_v1';

const DEFAULT_AUTO_ENGINE_CONFIG: AutoEngineConfig = {
  autoMigratePastUploads: true,
  autoFlattenFolders: true,
  autoActivateOnUpload: true,
  autoActivateLatestIfNone: true,
};

export function getAutoEngineConfig(): AutoEngineConfig {
  try {
    const raw = localStorage.getItem(AUTO_ENGINE_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_AUTO_ENGINE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AutoEngineConfig>;
    return {
      autoMigratePastUploads:
        typeof parsed.autoMigratePastUploads === 'boolean'
          ? parsed.autoMigratePastUploads
          : DEFAULT_AUTO_ENGINE_CONFIG.autoMigratePastUploads,
      autoFlattenFolders:
        typeof parsed.autoFlattenFolders === 'boolean'
          ? parsed.autoFlattenFolders
          : DEFAULT_AUTO_ENGINE_CONFIG.autoFlattenFolders,
      autoActivateOnUpload:
        typeof parsed.autoActivateOnUpload === 'boolean'
          ? parsed.autoActivateOnUpload
          : DEFAULT_AUTO_ENGINE_CONFIG.autoActivateOnUpload,
      autoActivateLatestIfNone:
        typeof parsed.autoActivateLatestIfNone === 'boolean'
          ? parsed.autoActivateLatestIfNone
          : DEFAULT_AUTO_ENGINE_CONFIG.autoActivateLatestIfNone,
    };
  } catch {
    return { ...DEFAULT_AUTO_ENGINE_CONFIG };
  }
}

export function saveAutoEngineConfig(next: Partial<AutoEngineConfig>): AutoEngineConfig {
  const merged = { ...getAutoEngineConfig(), ...next };
  try {
    localStorage.setItem(AUTO_ENGINE_CONFIG_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
  notifyZipRuntimeUpdated();
  return merged;
}

export function getAutoEngineLog(): AutoEngineLogEntry[] {
  try {
    const raw = localStorage.getItem(AUTO_ENGINE_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AutoEngineLogEntry[]).slice(0, 25) : [];
  } catch {
    return [];
  }
}

function appendAutoEngineLog(action: AutoEngineLogEntry['action'], message: string): void {
  try {
    const current = getAutoEngineLog();
    const entry: AutoEngineLogEntry = {
      id: `eng-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      action,
      message,
    };
    localStorage.setItem(AUTO_ENGINE_LOG_KEY, JSON.stringify([entry, ...current].slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLegacyZipHistoryEntries(existingFilenames?: string[]): LegacyZipJobEntry[] {
  try {
    const raw = localStorage.getItem(LEGACY_ZIP_JOBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const storedSet = new Set((existingFilenames || []).map((n) => n.toLowerCase().trim()));
    const seen = new Set<string>();
    const missing: LegacyZipJobEntry[] = [];
    for (const item of parsed as LegacyZipJobEntry[]) {
      if (!item || typeof item.filename !== 'string') continue;
      const key = item.filename.toLowerCase().trim();
      if (!key || storedSet.has(key) || seen.has(key)) continue;
      if (!/\.zip$/i.test(item.filename)) continue;
      seen.add(key);
      missing.push(item);
    }
    return missing.slice(0, 20);
  } catch {
    return [];
  }
}

export function clearLegacyZipHistory(): void {
  try {
    localStorage.removeItem(LEGACY_ZIP_JOBS_KEY);
  } catch {
    // Ignore storage errors
  }
  notifyZipRuntimeUpdated();
}

export async function deduplicateStoredPackages(): Promise<{
  removedCount: number;
  freedBytes: number;
}> {
  let db: IDBDatabase;
  try {
    db = await openRuntimeDb();
  } catch {
    return { removedCount: 0, freedBytes: 0 };
  }

  const allRows = await new Promise<ZipPackageRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((Array.isArray(req.result) ? req.result : []) as ZipPackageRecord[]);
    req.onerror = () => reject(req.error || new Error('Failed to read packages for deduplication.'));
  });

  const groups = new Map<string, ZipPackageRecord[]>();
  for (const row of allRows) {
    const key = `${(row.filename || row.name).toLowerCase().trim()}|${row.sizeBytes || 0}|${row.fileCount || 0}`;
    const bucket = groups.get(key) || [];
    bucket.push(row);
    groups.set(key, bucket);
  }

  const idsToDelete: string[] = [];
  let freedBytes = 0;
  for (const bucket of groups.values()) {
    if (bucket.length <= 1) continue;
    bucket.sort((a, b) => {
      if (Boolean(a.isActive) !== Boolean(b.isActive)) return a.isActive ? -1 : 1;
      return Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt);
    });
    for (const dup of bucket.slice(1)) {
      idsToDelete.push(dup.id);
      freedBytes += dup.totalUncompressedBytes || dup.sizeBytes || 0;
    }
  }

  if (idsToDelete.length > 0) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of idsToDelete) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to remove duplicate ZIP packages.'));
    });
    const mb = (freedBytes / (1024 * 1024)).toFixed(2);
    appendAutoEngineLog(
      'dedupe',
      `Removed ${idsToDelete.length} duplicate ZIP package(s), freeing ~${mb} MB.`,
    );
    notifyZipRuntimeUpdated();
  }

  return { removedCount: idsToDelete.length, freedBytes };
}

export const MAX_PACKAGE_FILES = 2000;
export const MAX_PACKAGE_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
export const MAX_INLINE_ASSET_BYTES = 6 * 1024 * 1024;
export const MAX_CODE_PREVIEW_BYTES = 250 * 1024;

export const TEXT_PREVIEW_RE =
  /\.(txt|md|json|ts|tsx|js|jsx|mjs|cjs|css|scss|html|htm|xml|svg|csv|sql|py|java|kt|kts|gradle|yml|yaml|env|example|sh|bat|gitignore|toml|ini|conf|log)$/i;

export function sanitizeArchivePath(rawPath: string): string {
  const cleaned = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
  return cleaned.replace(/^\/+/, '').trim();
}

export function guessMimeType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'html':
    case 'htm':
      return 'text/html; charset=utf-8';
    case 'css':
      return 'text/css; charset=utf-8';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'application/javascript; charset=utf-8';
    case 'json':
      return 'application/json; charset=utf-8';
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'ico':
      return 'image/x-icon';
    case 'woff':
      return 'font/woff';
    case 'woff2':
      return 'font/woff2';
    case 'ttf':
      return 'font/ttf';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'pdf':
      return 'application/pdf';
    case 'txt':
    case 'md':
    case 'csv':
    case 'ts':
    case 'tsx':
    case 'jsx':
    case 'py':
    case 'sql':
    case 'yml':
    case 'yaml':
    case 'xml':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function stripCommonRootPrefix(paths: string[]): string {
  if (!paths.length) return '';
  const split = paths.map((p) => p.split('/'));
  if (split.some((parts) => parts.length <= 1)) return '';
  const first = split[0][0];
  if (!first) return '';
  if (split.every((parts) => parts[0] === first)) {
    return `${first}/`;
  }
  return '';
}

function summarizeFiles(files: StoredZipFile[]): ZipPackageSummary {
  const summary: ZipPackageSummary = {
    htmlCount: 0,
    cssCount: 0,
    jsCount: 0,
    tsCount: 0,
    jsonCount: 0,
    imageCount: 0,
    otherCount: 0,
  };
  for (const f of files) {
    const p = f.path.toLowerCase();
    if (/\.(html|htm)$/.test(p)) summary.htmlCount += 1;
    else if (/\.(css|scss)$/.test(p)) summary.cssCount += 1;
    else if (/\.(js|mjs|cjs|jsx)$/.test(p)) summary.jsCount += 1;
    else if (/\.(ts|tsx)$/.test(p)) summary.tsCount += 1;
    else if (/\.json$/.test(p)) summary.jsonCount += 1;
    else if (/\.(png|jpe?g|gif|webp|svg|ico)$/.test(p)) summary.imageCount += 1;
    else summary.otherCount += 1;
  }
  return summary;
}

function pickEntryHtml(files: StoredZipFile[]): { entryHtml?: string; isBuiltSubdir: boolean } {
  const htmlFiles = files
    .map((f) => f.path)
    .filter((p) => /\.(html|htm)$/i.test(p))
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));

  if (!htmlFiles.length) return { isBuiltSubdir: false };

  const preferredOrder = [
    /^dist\/index\.html?$/i,
    /^build\/index\.html?$/i,
    /^out\/index\.html?$/i,
    /^public\/index\.html?$/i,
    /^index\.html?$/i,
    /\/index\.html?$/i,
  ];
  // If dist/index.html or build/index.html exists, prefer it over a raw Vite root index.html referencing /src/main.tsx
  const builtMatch =
    htmlFiles.find((p) => /^dist\/index\.html?$/i.test(p)) ||
    htmlFiles.find((p) => /^build\/index\.html?$/i.test(p)) ||
    htmlFiles.find((p) => /^out\/index\.html?$/i.test(p));
  if (builtMatch) {
    return { entryHtml: builtMatch, isBuiltSubdir: true };
  }

  for (const re of preferredOrder.slice(3)) {
    const found = htmlFiles.find((p) => re.test(p));
    if (found) {
      return { entryHtml: found, isBuiltSubdir: false };
    }
  }
  return { entryHtml: htmlFiles[0], isBuiltSubdir: false };
}

function detectPackageInfo(
  files: StoredZipFile[],
  summary: ZipPackageSummary,
): {
  entryHtml?: string;
  bundleKind: ZipBundleKind;
  detectedStack: string;
  canRunLive: boolean;
  hasPackageJson: boolean;
  packageJsonName?: string;
  packageJsonScripts?: string[];
} {
  const pkgJsonFile = files.find((f) => f.path.toLowerCase() === 'package.json');
  let hasPackageJson = false;
  let packageJsonName: string | undefined;
  let packageJsonScripts: string[] | undefined;

  if (pkgJsonFile && pkgJsonFile.size <= MAX_CODE_PREVIEW_BYTES) {
    hasPackageJson = true;
    try {
      const text = new TextDecoder('utf-8').decode(pkgJsonFile.data);
      const parsed = JSON.parse(text) as { name?: string; scripts?: Record<string, string> };
      if (typeof parsed.name === 'string') packageJsonName = parsed.name;
      if (parsed.scripts && typeof parsed.scripts === 'object') {
        packageJsonScripts = Object.keys(parsed.scripts).slice(0, 12);
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  const { entryHtml, isBuiltSubdir } = pickEntryHtml(files);
  let referencesUncompiledTs = false;
  if (entryHtml) {
    const htmlRecord = files.find((f) => f.path === entryHtml);
    if (htmlRecord && htmlRecord.size <= 512 * 1024) {
      const htmlText = new TextDecoder('utf-8').decode(htmlRecord.data);
      referencesUncompiledTs = /<script[^>]+src=["'][^"']*\.(tsx?|jsx)["']/i.test(htmlText);
    }
  }

  if (isBuiltSubdir && entryHtml) {
    return {
      entryHtml,
      bundleKind: 'built-web-app',
      detectedStack: 'Compiled Web App (dist/build)',
      canRunLive: true,
      hasPackageJson,
      packageJsonName,
      packageJsonScripts,
    };
  }
  if (entryHtml && !referencesUncompiledTs) {
    return {
      entryHtml,
      bundleKind: 'web-app',
      detectedStack: summary.jsCount > 0 ? 'HTML / CSS / JS App' : 'HTML / CSS Web Page',
      canRunLive: true,
      hasPackageJson,
      packageJsonName,
      packageJsonScripts,
    };
  }
  if (hasPackageJson || summary.tsCount > 0) {
    return {
      entryHtml: referencesUncompiledTs ? undefined : entryHtml,
      bundleKind: 'source-project',
      detectedStack: summary.tsCount > 0 ? 'React / TypeScript Source' : 'Node.js Source Project',
      canRunLive: false,
      hasPackageJson,
      packageJsonName,
      packageJsonScripts,
    };
  }
  if (summary.jsonCount > 0 && summary.imageCount === 0) {
    return {
      bundleKind: 'data-pack',
      detectedStack: 'JSON Data Pack',
      canRunLive: true,
      hasPackageJson,
    };
  }
  return {
    bundleKind: 'media-docs',
    detectedStack: 'Files / Media / Documents',
    canRunLive: summary.imageCount > 0 || summary.otherCount > 0,
    hasPackageJson,
  };
}

function openRuntimeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local package database.'));
  });
}

function notifyZipRuntimeUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ZIP_RUNTIME_EVENT));
  }
}

export async function listStoredPackagesMeta(): Promise<ZipPackageMeta[]> {
  try {
    const db = await openRuntimeDb();
    return await new Promise<ZipPackageMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (Array.isArray(req.result) ? req.result : []) as ZipPackageRecord[];
        const metas = rows
          .map(({ files, ...rest }) => ({
            ...rest,
            filePaths: Array.isArray(files) ? files.map((f) => f.path) : [],
          }))
          .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt));
        resolve(metas);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getStoredPackageById(id: string): Promise<ZipPackageRecord | null> {
  try {
    const db = await openRuntimeDb();
    return await new Promise<ZipPackageRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as ZipPackageRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getActiveZipPackage(): Promise<ZipPackageRecord | null> {
  try {
    const db = await openRuntimeDb();
    return await new Promise<ZipPackageRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (Array.isArray(req.result) ? req.result : []) as ZipPackageRecord[];
        const active = rows.find((r) => r.isActive);
        resolve(active || null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function savePackageRecord(record: ZipPackageRecord, makeActive: boolean): Promise<ZipPackageRecord> {
  const db = await openRuntimeDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getAllReq = store.getAll();
    getAllReq.onsuccess = () => {
      const existing = (Array.isArray(getAllReq.result) ? getAllReq.result : []) as ZipPackageRecord[];
      if (makeActive) {
        for (const item of existing) {
          if (item.isActive && item.id !== record.id) {
            store.put({ ...item, isActive: false });
          }
        }
      }
      store.put(record);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store package locally.'));
  });
  notifyZipRuntimeUpdated();
  return record;
}

export async function activateZipPackage(id: string): Promise<ZipPackageRecord | null> {
  const db = await openRuntimeDb();
  const nowIso = new Date().toISOString();
  let activated: ZipPackageRecord | null = null;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (Array.isArray(req.result) ? req.result : []) as ZipPackageRecord[];
      for (const row of rows) {
        if (row.id === id) {
          const next: ZipPackageRecord = {
            ...row,
            isActive: true,
            activatedAt: nowIso,
            version: (row.version || 1) + 1,
          };
          store.put(next);
          activated = next;
        } else if (row.isActive) {
          store.put({ ...row, isActive: false });
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to activate package.'));
  });
  if (activated) {
    const actRec = activated as ZipPackageRecord;
    appendAutoEngineLog('manual_update', `Activated "${actRec.name}" (v${actRec.version}).`);
  }
  notifyZipRuntimeUpdated();
  return activated;
}

/**
 * Retroactively scans, repairs, flattens wrapper folders, and updates metadata on
 * all previously uploaded ZIP packages. If no package is active (and auto-start is enabled),
 * automatically activates the newest runnable package so past uploads work right away.
 */
export async function runRetroactiveUpgradeAndAutoActivate(options?: {
  forceReprocess?: boolean;
}): Promise<AutoEngineReport> {
  const config = getAutoEngineConfig();
  const nowIso = new Date().toISOString();
  const force = Boolean(options?.forceReprocess);

  if (!config.autoMigratePastUploads && !force) {
    return {
      ranAt: nowIso,
      scannedCount: 0,
      upgradedCount: 0,
      flattenedCount: 0,
      missingLegacyJobs: getLegacyZipHistoryEntries(),
    };
  }

  let db: IDBDatabase;
  try {
    db = await openRuntimeDb();
  } catch {
    return {
      ranAt: nowIso,
      scannedCount: 0,
      upgradedCount: 0,
      flattenedCount: 0,
      missingLegacyJobs: getLegacyZipHistoryEntries(),
    };
  }

  const allRows = await new Promise<ZipPackageRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((Array.isArray(req.result) ? req.result : []) as ZipPackageRecord[]);
    req.onerror = () => reject(req.error || new Error('Failed to read stored ZIP packages.'));
  });

  let upgradedCount = 0;
  let flattenedCount = 0;
  const updatedRecords: ZipPackageRecord[] = [];

  for (const row of allRows) {
    const needsUpgrade =
      force ||
      (row.engineVersion || 0) < CURRENT_AUTO_ENGINE_VERSION ||
      typeof row.hasDockerfile !== 'boolean' ||
      typeof row.hasDockerCompose !== 'boolean';

    if (!needsUpgrade) {
      updatedRecords.push(row);
      continue;
    }

    const safeFiles = (Array.isArray(row.files) ? row.files : [])
      .map((f) => ({
        ...f,
        path: sanitizeArchivePath(f.path),
        mime: f.mime || guessMimeType(f.path),
      }))
      .filter((f) => Boolean(f.path) && !f.path.startsWith('__MACOSX/'));

    const commonPrefix = config.autoFlattenFolders
      ? stripCommonRootPrefix(safeFiles.map((f) => f.path))
      : '';
    const normalizedFiles = commonPrefix
      ? safeFiles.map((f) => ({
          ...f,
          path: sanitizeArchivePath(
            f.path.startsWith(commonPrefix) ? f.path.slice(commonPrefix.length) : f.path,
          ),
        }))
      : safeFiles;

    if (commonPrefix) {
      flattenedCount += 1;
    }

    const summary = summarizeFiles(normalizedFiles);
    const detected = detectPackageInfo(normalizedFiles, summary);
    const hasDockerfile = normalizedFiles.some((f) => /(^|\/)dockerfile$/i.test(f.path));
    const hasDockerCompose = normalizedFiles.some((f) =>
      /(^|\/)(docker-compose|compose)\.ya?ml$/i.test(f.path),
    );
    const strippedRootFolder = commonPrefix
      ? commonPrefix.replace(/\/+$/, '')
      : row.strippedRootFolder;

    updatedRecords.push({
      ...row,
      ...detected,
      fileCount: normalizedFiles.length,
      totalUncompressedBytes: normalizedFiles.reduce((sum, f) => sum + (f.size || 0), 0),
      strippedRootFolder,
      hasDockerfile,
      hasDockerCompose,
      engineVersion: CURRENT_AUTO_ENGINE_VERSION,
      autoProcessedAt: nowIso,
      retroMigrated: true,
      summary,
      files: normalizedFiles,
    });
    upgradedCount += 1;
  }

  let autoActivatedId: string | undefined;
  let autoActivatedName: string | undefined;
  const hasActive = updatedRecords.some((r) => r.isActive);

  if (!hasActive && config.autoActivateLatestIfNone && updatedRecords.length > 0) {
    const sorted = [...updatedRecords].sort(
      (a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt),
    );
    const candidate = sorted.find((r) => r.canRunLive) || sorted[0];
    if (candidate) {
      autoActivatedId = candidate.id;
      autoActivatedName = candidate.name;
      for (let i = 0; i < updatedRecords.length; i += 1) {
        if (updatedRecords[i].id === candidate.id) {
          updatedRecords[i] = {
            ...updatedRecords[i],
            isActive: true,
            activatedAt: nowIso,
          };
        }
      }
    }
  }

  if (upgradedCount > 0 || autoActivatedId) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const rec of updatedRecords) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save upgraded packages.'));
    });

    if (upgradedCount > 0) {
      appendAutoEngineLog(
        'retro_upgrade',
        `Retroactively upgraded ${upgradedCount}/${allRows.length} package(s)${
          flattenedCount ? ` (${flattenedCount} wrapper folder(s) flattened)` : ''
        }.`,
      );
    }
    if (autoActivatedName) {
      appendAutoEngineLog(
        'auto_activate',
        `Auto-started "${autoActivatedName}" so past uploads run immediately.`,
      );
    }
    notifyZipRuntimeUpdated();
  }

  const dedupeResult = await deduplicateStoredPackages();
  const finalMetas = dedupeResult.removedCount > 0 ? await listStoredPackagesMeta() : updatedRecords;
  const missingLegacyJobs = getLegacyZipHistoryEntries(finalMetas.map((r) => r.filename));
  return {
    ranAt: nowIso,
    scannedCount: allRows.length,
    upgradedCount,
    flattenedCount,
    deduplicatedCount: dedupeResult.removedCount,
    freedBytes: dedupeResult.freedBytes,
    autoActivatedId,
    autoActivatedName,
    missingLegacyJobs,
  };
}

export async function deactivateAllZipPackages(): Promise<void> {
  const db = await openRuntimeDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (Array.isArray(req.result) ? req.result : []) as ZipPackageRecord[];
      for (const row of rows) {
        if (row.isActive) {
          store.put({ ...row, isActive: false });
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyZipRuntimeUpdated();
}

export async function deleteZipPackage(id: string): Promise<void> {
  const db = await openRuntimeDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyZipRuntimeUpdated();
}

export async function ingestZipFile(
  file: File,
  options?: { activate?: boolean },
): Promise<ZipPackageRecord> {
  const buffer = await file.arrayBuffer();
  const loaded = await JSZip.loadAsync(buffer);
  const rawEntries = Object.values(loaded.files).filter((entry) => !entry.dir);

  const sanitizedPaths = rawEntries
    .map((entry) => ({ entry, path: sanitizeArchivePath(entry.name) }))
    .filter((item) => Boolean(item.path) && !item.path.startsWith('__MACOSX/'));

  if (!sanitizedPaths.length) {
    throw new Error('This ZIP archive contains no readable files.');
  }
  if (sanitizedPaths.length > MAX_PACKAGE_FILES) {
    throw new Error(`Archive contains ${sanitizedPaths.length} files (limit: ${MAX_PACKAGE_FILES}).`);
  }

  const engineConfig = getAutoEngineConfig();
  const commonPrefix = engineConfig.autoFlattenFolders
    ? stripCommonRootPrefix(sanitizedPaths.map((x) => x.path))
    : '';
  const files: StoredZipFile[] = [];
  let totalUncompressed = 0;

  for (const item of sanitizedPaths) {
    const relPath = commonPrefix && item.path.startsWith(commonPrefix)
      ? item.path.slice(commonPrefix.length)
      : item.path;
    const finalPath = sanitizeArchivePath(relPath);
    if (!finalPath) continue;

    const data = await item.entry.async('arraybuffer');
    totalUncompressed += data.byteLength;
    if (totalUncompressed > MAX_PACKAGE_UNCOMPRESSED_BYTES) {
      throw new Error('Archive expands past the 50 MB live activation limit. Remove large binaries or node_modules.');
    }
    files.push({
      path: finalPath,
      mime: guessMimeType(finalPath),
      size: data.byteLength,
      data,
    });
  }

  const summary = summarizeFiles(files);
  const detected = detectPackageInfo(files, summary);
  const hasDockerfile = files.some((f) => /(^|\/)dockerfile$/i.test(f.path));
  const hasDockerCompose = files.some((f) => /(^|\/)(docker-compose|compose)\.ya?ml$/i.test(f.path));
  const strippedRootFolder = commonPrefix ? commonPrefix.replace(/\/+$/, '') : undefined;
  const nowIso = new Date().toISOString();
  const makeActive =
    options?.activate !== undefined ? options.activate : engineConfig.autoActivateOnUpload;
  const cleanName =
    detected.packageJsonName ||
    strippedRootFolder ||
    file.name.replace(/\.zip$/i, '').replace(/[_-]+/g, ' ').trim() ||
    'Uploaded Package';

  const record: ZipPackageRecord = {
    id: `zip-pkg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName.slice(0, 80),
    filename: file.name,
    sizeBytes: file.size,
    totalUncompressedBytes: totalUncompressed,
    fileCount: files.length,
    version: 1,
    uploadedAt: nowIso,
    activatedAt: makeActive ? nowIso : undefined,
    isActive: makeActive,
    strippedRootFolder,
    hasDockerfile,
    hasDockerCompose,
    engineVersion: CURRENT_AUTO_ENGINE_VERSION,
    autoProcessedAt: nowIso,
    retroMigrated: false,
    summary,
    files,
    ...detected,
  };

  const saved = await savePackageRecord(record, makeActive);
  appendAutoEngineLog(
    'upload_activate',
    `Auto-processed "${saved.name}" (${saved.fileCount} files)${
      strippedRootFolder ? ` · flattened "${strippedRootFolder}/"` : ''
    }${makeActive ? ' · ACTIVE' : ''}.`,
  );
  return saved;
}

export async function ingestSelectedFiles(
  selectedFiles: File[],
  options?: { activate?: boolean; name?: string },
): Promise<ZipPackageRecord> {
  if (!selectedFiles.length) {
    throw new Error('Select at least one file first.');
  }
  // If user selected a single .zip file, ingest it directly as a ZIP package
  if (selectedFiles.length === 1 && /\.zip$/i.test(selectedFiles[0].name)) {
    return ingestZipFile(selectedFiles[0], { activate: options?.activate !== false });
  }
  if (selectedFiles.length > MAX_PACKAGE_FILES) {
    throw new Error(`Too many files selected (limit: ${MAX_PACKAGE_FILES}).`);
  }

  const files: StoredZipFile[] = [];
  let totalSize = 0;
  for (const f of selectedFiles) {
    const rawPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const safePath = sanitizeArchivePath(rawPath);
    if (!safePath) continue;
    const data = await f.arrayBuffer();
    totalSize += data.byteLength;
    if (totalSize > MAX_PACKAGE_UNCOMPRESSED_BYTES) {
      throw new Error('Selected files exceed the 50 MB live activation limit.');
    }
    files.push({
      path: safePath,
      mime: f.type || guessMimeType(safePath),
      size: data.byteLength,
      data,
    });
  }

  const engineConfig = getAutoEngineConfig();
  const commonPrefix = engineConfig.autoFlattenFolders
    ? stripCommonRootPrefix(files.map((x) => x.path))
    : '';
  const normalized = commonPrefix
    ? files.map((f) => ({
        ...f,
        path: sanitizeArchivePath(f.path.startsWith(commonPrefix) ? f.path.slice(commonPrefix.length) : f.path),
      }))
    : files;

  const summary = summarizeFiles(normalized);
  const detected = detectPackageInfo(normalized, summary);
  const hasDockerfile = normalized.some((f) => /(^|\/)dockerfile$/i.test(f.path));
  const hasDockerCompose = normalized.some((f) => /(^|\/)(docker-compose|compose)\.ya?ml$/i.test(f.path));
  const strippedRootFolder = commonPrefix ? commonPrefix.replace(/\/+$/, '') : undefined;
  const nowIso = new Date().toISOString();
  const makeActive =
    options?.activate !== undefined ? options.activate : engineConfig.autoActivateOnUpload;
  const fallbackName =
    options?.name ||
    detected.packageJsonName ||
    strippedRootFolder ||
    `Uploaded Bundle (${normalized.length} files)`;

  const record: ZipPackageRecord = {
    id: `zip-pkg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: fallbackName.slice(0, 80),
    filename: `${fallbackName.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase()}.zip`,
    sizeBytes: totalSize,
    totalUncompressedBytes: totalSize,
    fileCount: normalized.length,
    version: 1,
    uploadedAt: nowIso,
    activatedAt: makeActive ? nowIso : undefined,
    isActive: makeActive,
    strippedRootFolder,
    hasDockerfile,
    hasDockerCompose,
    engineVersion: CURRENT_AUTO_ENGINE_VERSION,
    autoProcessedAt: nowIso,
    retroMigrated: false,
    summary,
    files: normalized,
    ...detected,
  };

  const saved = await savePackageRecord(record, makeActive);
  appendAutoEngineLog(
    'upload_activate',
    `Auto-processed "${saved.name}" (${saved.fileCount} files)${
      strippedRootFolder ? ` · flattened "${strippedRootFolder}/"` : ''
    }${makeActive ? ' · ACTIVE' : ''}.`,
  );
  return saved;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function resolveRelativePath(basePath: string, ref: string): string | null {
  const cleanRef = ref.split('#')[0].split('?')[0].trim();
  if (!cleanRef || /^(https?:|data:|blob:|mailto:|tel:|javascript:|\/\/)/i.test(cleanRef)) {
    return null;
  }
  if (cleanRef.startsWith('/')) {
    return sanitizeArchivePath(cleanRef);
  }
  const baseParts = basePath.split('/').slice(0, -1);
  const refParts = cleanRef.split('/');
  const combined = [...baseParts];
  for (const part of refParts) {
    if (!part || part === '.') continue;
    if (part === '..') combined.pop();
    else combined.push(part);
  }
  return sanitizeArchivePath(combined.join('/'));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rewriteCssUrls(
  cssText: string,
  cssPath: string,
  fileMap: Map<string, StoredZipFile>,
): string {
  return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, ref) => {
    const resolved = resolveRelativePath(cssPath, ref);
    if (!resolved) return full;
    const asset = fileMap.get(resolved.toLowerCase());
    if (!asset || asset.size > MAX_INLINE_ASSET_BYTES) return full;
    const b64 = arrayBufferToBase64(asset.data);
    return `url(${quote}data:${asset.mime};base64,${b64}${quote})`;
  });
}

/**
 * Builds a completely self-contained HTML document to execute safely inside
 * a sandboxed iframe (sandbox="allow-scripts allow-forms allow-modals allow-popups",
 * strictly WITHOUT allow-same-origin) so uploaded code runs interactively without
 * any access to the host app's auth session, cookies, or database.
 */
export function buildSandboxedRuntimeHtml(pkg: ZipPackageRecord): string {
  const fileMap = new Map<string, StoredZipFile>();
  for (const f of pkg.files) {
    fileMap.set(f.path.toLowerCase(), f);
  }

  // Case 1: Web app with an HTML entrypoint
  if (pkg.entryHtml) {
    const entry = fileMap.get(pkg.entryHtml.toLowerCase());
    if (entry) {
      let html = new TextDecoder('utf-8').decode(entry.data);
      const entryPath = entry.path;

      // Inline local <link rel="stylesheet" href="...">
      html = html.replace(
        /<link\b[^>]*rel=["']?stylesheet["']?[^>]*href=["']([^"']+)["'][^>]*\/?>/gi,
        (full, href) => {
          const resolved = resolveRelativePath(entryPath, href);
          if (!resolved) return full;
          const cssFile = fileMap.get(resolved.toLowerCase());
          if (!cssFile || cssFile.size > MAX_INLINE_ASSET_BYTES) return full;
          const cssRaw = new TextDecoder('utf-8').decode(cssFile.data);
          const cssRewritten = rewriteCssUrls(cssRaw, cssFile.path, fileMap);
          return `<style data-source="${escapeHtml(cssFile.path)}">\n${cssRewritten}\n</style>`;
        },
      );
      html = html.replace(
        /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']?stylesheet["']?[^>]*\/?>/gi,
        (full, href) => {
          const resolved = resolveRelativePath(entryPath, href);
          if (!resolved) return full;
          const cssFile = fileMap.get(resolved.toLowerCase());
          if (!cssFile || cssFile.size > MAX_INLINE_ASSET_BYTES) return full;
          const cssRaw = new TextDecoder('utf-8').decode(cssFile.data);
          const cssRewritten = rewriteCssUrls(cssRaw, cssFile.path, fileMap);
          return `<style data-source="${escapeHtml(cssFile.path)}">\n${cssRewritten}\n</style>`;
        },
      );

      // Rewrite <script src="..."> to inline <script>
      html = html.replace(
        /<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
        (full, before, src, after) => {
          const resolved = resolveRelativePath(entryPath, src);
          if (!resolved) return full;
          const jsFile = fileMap.get(resolved.toLowerCase());
          if (!jsFile || jsFile.size > MAX_INLINE_ASSET_BYTES) return full;
          const jsText = new TextDecoder('utf-8').decode(jsFile.data).replace(/<\/script>/gi, '<\\/script>');
          const attrs = `${before} ${after}`.replace(/\s+src=["'][^"']*["']/gi, '').trim();
          return `<script ${attrs} data-source="${escapeHtml(jsFile.path)}">\n${jsText}\n</script>`;
        },
      );

      // Rewrite local <img|audio|video|source src="..."> to data: URIs
      html = html.replace(
        /(<(?:img|audio|video|source|link)\b[^>]*\b(?:src|href)=)(["'])([^"']+)\2/gi,
        (full, prefix, quote, ref) => {
          const resolved = resolveRelativePath(entryPath, ref);
          if (!resolved) return full;
          const asset = fileMap.get(resolved.toLowerCase());
          if (!asset || asset.size > MAX_INLINE_ASSET_BYTES) return full;
          if (/^(image|audio|video)\//i.test(asset.mime) || /\.(ico|svg)$/i.test(asset.path)) {
            const b64 = arrayBufferToBase64(asset.data);
            return `${prefix}${quote}data:${asset.mime};base64,${b64}${quote}`;
          }
          return full;
        },
      );

      return html;
    }
  }

  // Case 2: JSON Data Pack / Media / Docs interactive gallery
  if (pkg.bundleKind === 'data-pack') {
    const jsonCards = pkg.files
      .filter((f) => /\.json$/i.test(f.path) && f.size <= MAX_CODE_PREVIEW_BYTES)
      .slice(0, 12)
      .map((f) => {
        const raw = new TextDecoder('utf-8').decode(f.data);
        return `<section style="background:#fff;border:1px solid #d1fae5;border-radius:12px;padding:14px;margin-bottom:12px;">
          <h3 style="margin:0 0 8px;font-family:monospace;font-size:13px;color:#065f46;">${escapeHtml(f.path)}</h3>
          <pre style="margin:0;max-height:260px;overflow:auto;background:#0f172a;color:#a7f3d0;padding:10px;border-radius:8px;font-size:11px;">${escapeHtml(raw)}</pre>
        </section>`;
      })
      .join('\n');
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
      <body style="font-family:system-ui,sans-serif;background:#f0fdf4;color:#0f172a;padding:16px;margin:0;">
        <h2 style="margin:0 0 4px;font-size:18px;color:#064e3b;">${escapeHtml(pkg.name)} — Active Data Pack</h2>
        <p style="margin:0 0 16px;font-size:12px;color:#475569;">${pkg.fileCount} file(s) active inside sandboxed viewer.</p>
        ${jsonCards || '<p>No previewable JSON files under 250 KB.</p>'}
      </body></html>`;
  }

  const mediaCards = pkg.files
    .filter((f) => /^(image\/)/i.test(f.mime) && f.size <= MAX_INLINE_ASSET_BYTES)
    .slice(0, 24)
    .map((f) => {
      const b64 = arrayBufferToBase64(f.data);
      return `<figure style="margin:0;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px;text-align:center;">
        <img src="data:${escapeHtml(f.mime)};base64,${b64}" alt="${escapeHtml(f.path)}" style="max-width:100%;max-height:180px;object-fit:contain;border-radius:6px;" />
        <figcaption style="margin-top:6px;font-size:11px;font-family:monospace;color:#334155;word-break:break-all;">${escapeHtml(f.path)}</figcaption>
      </figure>`;
    })
    .join('\n');

  const fileList = pkg.files
    .slice(0, 80)
    .map(
      (f) =>
        `<li style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:12px;display:flex;justify-content:space-between;gap:12px;"><span>${escapeHtml(f.path)}</span><span style="color:#64748b;">${f.size.toLocaleString()} B</span></li>`,
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:16px;margin:0;">
      <h2 style="margin:0 0 4px;font-size:18px;color:#065f46;">${escapeHtml(pkg.name)}</h2>
      <p style="margin:0 0 14px;font-size:12px;color:#475569;">${escapeHtml(pkg.detectedStack)} · ${pkg.fileCount} file(s) active</p>
      ${mediaCards ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-bottom:16px;">${mediaCards}</div>` : ''}
      <ul style="list-style:none;margin:0;padding:10px 14px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;">${fileList}</ul>
    </body></html>`;
}

export async function downloadPackageAsZip(pkg: ZipPackageRecord): Promise<void> {
  const zip = new JSZip();
  for (const f of pkg.files) {
    zip.file(f.path, f.data);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = pkg.filename.endsWith('.zip') ? pkg.filename : `${pkg.filename}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const GITHUB_EXPORT_EXCLUDED_RE =
  /(^|\/)(node_modules|dist|dev-dist|build|\.git|\.aistudio|data|__MACOSX)(\/|$)|(^|\/)\.env(\.(?!example$).+)?$|\.(pem|key|p12|pfx|keystore|jks|bak|sqlite|sqlite3|log)$/i;
const GITHUB_EXPORT_SECRET_JSON_RE =
  /(^|\/)(google-services\.json|firebase-adminsdk.*\.json|service[-_]account.*\.json)$/i;

export async function exportFlattenedZipForGitHub(
  pkg: ZipPackageRecord,
): Promise<{ filename: string; fileCount: number; excludedCount: number }> {
  const zip = new JSZip();
  let fileCount = 0;
  let excludedCount = 0;
  for (const f of pkg.files) {
    const safe = sanitizeArchivePath(f.path);
    if (!safe || GITHUB_EXPORT_EXCLUDED_RE.test(safe) || GITHUB_EXPORT_SECRET_JSON_RE.test(safe)) {
      excludedCount += 1;
      continue;
    }
    zip.file(safe, f.data);
    fileCount += 1;
  }
  if (fileCount === 0) {
    throw new Error('No safe repository files remained after excluding secrets and build folders.');
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const baseName = (pkg.strippedRootFolder || pkg.name || pkg.filename.replace(/\.zip$/i, ''))
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project';
  const filename = `${baseName}-GITHUB-ROOT-READY.zip`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { filename, fileCount, excludedCount };
}

