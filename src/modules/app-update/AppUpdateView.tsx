import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileArchive,
  FolderOpen,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  PowerOff,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';
import {
  activateZipPackage,
  buildSandboxedRuntimeHtml,
  clearLegacyZipHistory,
  CURRENT_AUTO_ENGINE_VERSION,
  deactivateAllZipPackages,
  deduplicateStoredPackages,
  deleteZipPackage,
  downloadPackageAsZip,
  exportFlattenedZipForGitHub,
  getActiveZipPackage,
  getAutoEngineConfig,
  getAutoEngineLog,
  getLegacyZipHistoryEntries,
  getStoredPackageById,
  ingestSelectedFiles,
  ingestZipFile,
  listStoredPackagesMeta,
  MAX_CODE_PREVIEW_BYTES,
  runRetroactiveUpgradeAndAutoActivate,
  saveAutoEngineConfig,
  TEXT_PREVIEW_RE,
  ZIP_RUNTIME_EVENT,
  type AutoEngineConfig,
  type AutoEngineLogEntry,
  type AutoEngineReport,
  type LegacyZipJobEntry,
  type StoredZipFile,
  type ZipPackageMeta,
  type ZipPackageRecord,
} from '../../utils/zipRuntimeStore.ts';

interface AppUpdateViewProps {
  onNavigate?: (mod: ModuleKey) => void;
}

function formatBytes(n: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export const AppUpdateView: React.FC<AppUpdateViewProps> = ({ onNavigate }) => {
  const [packages, setPackages] = useState<ZipPackageMeta[]>([]);
  const [activePkg, setActivePkg] = useState<ZipPackageRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [updatingNow, setUpdatingNow] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; warn?: boolean } | null>(null);

  const [runnerTab, setRunnerTab] = useState<'live' | 'files'>('live');
  const [expanded, setExpanded] = useState(false);
  const [iframeKey, setIframeKey] = useState(1);
  const [fileFilter, setFileFilter] = useState('');
  const [codePreview, setCodePreview] = useState<{ path: string; content: string } | null>(null);
  const [engineConfig, setEngineConfig] = useState<AutoEngineConfig>(() => getAutoEngineConfig());
  const [engineLog, setEngineLog] = useState<AutoEngineLogEntry[]>(() => getAutoEngineLog());
  const [lastReport, setLastReport] = useState<AutoEngineReport | null>(null);
  const [legacyMissing, setLegacyMissing] = useState<LegacyZipJobEntry[]>([]);
  const [scanningAll, setScanningAll] = useState(false);

  const zipInputId = useRef(`update-zip-upload-${Math.random().toString(36).slice(2, 7)}`).current;
  const filesInputId = useRef(`update-files-upload-${Math.random().toString(36).slice(2, 7)}`).current;

  const refreshState = useCallback(async () => {
    const [metas, active] = await Promise.all([listStoredPackagesMeta(), getActiveZipPackage()]);
    setPackages(metas);
    setActivePkg(active);
    setEngineConfig(getAutoEngineConfig());
    setEngineLog(getAutoEngineLog());
    setLegacyMissing(getLegacyZipHistoryEntries(metas.map((m) => m.filename)));
    if (active && active.bundleKind === 'source-project') {
      setRunnerTab('files');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void runRetroactiveUpgradeAndAutoActivate()
      .then((report) => {
        setLastReport(report);
        return refreshState();
      })
      .catch(() => refreshState());
    const handler = () => {
      void refreshState();
    };
    window.addEventListener(ZIP_RUNTIME_EVENT, handler);
    return () => window.removeEventListener(ZIP_RUNTIME_EVENT, handler);
  }, [refreshState]);

  const sandboxHtml = useMemo(() => {
    if (!activePkg) return '';
    return buildSandboxedRuntimeHtml(activePkg);
  }, [activePkg]);

  const filteredFiles = useMemo(() => {
    if (!activePkg) return [];
    const q = fileFilter.trim().toLowerCase();
    if (!q) return activePkg.files;
    return activePkg.files.filter((f) => f.path.toLowerCase().includes(q));
  }, [activePkg, fileFilter]);

  const duplicateCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const p of packages) {
      const key = `${(p.filename || p.name).toLowerCase().trim()}|${p.sizeBytes || 0}|${p.fileCount || 0}`;
      if (seen.has(key)) dups += 1;
      else seen.add(key);
    }
    return dups;
  }, [packages]);

  const handleUploadZip = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setStatusMsg(null);
    setCodePreview(null);
    try {
      const record = await ingestZipFile(file, { activate: true });
      await refreshState();
      setRunnerTab(record.bundleKind === 'source-project' ? 'files' : 'live');
      setIframeKey((k) => k + 1);
      setStatusMsg({
        text: record.canRunLive
          ? `"${record.name}" uploaded & activated (${record.fileCount} files). It is now running live below!`
          : `"${record.name}" uploaded & activated in Code Inspector (${record.fileCount} files). Uncompiled source needs a build step to run as a web app.`,
      });
    } catch (err) {
      setStatusMsg({
        text: `Upload failed: ${err instanceof Error ? err.message : 'Invalid ZIP file.'}`,
        warn: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    setBusy(true);
    setStatusMsg(null);
    setCodePreview(null);
    try {
      const record = await ingestSelectedFiles(Array.from(fileList), { activate: true });
      await refreshState();
      setRunnerTab(record.bundleKind === 'source-project' ? 'files' : 'live');
      setIframeKey((k) => k + 1);
      setStatusMsg({
        text: record.canRunLive
          ? `"${record.name}" loaded & activated (${record.fileCount} files). Running live below!`
          : `"${record.name}" loaded in Code Inspector (${record.fileCount} files).`,
      });
    } catch (err) {
      setStatusMsg({
        text: `Upload failed: ${err instanceof Error ? err.message : 'Could not read selected files.'}`,
        warn: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApplyUpdate = async (targetId?: string) => {
    setUpdatingNow(true);
    setStatusMsg(null);
    try {
      // Refresh service worker / app shell cache safely without touching auth or student data
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
      }

      const chosenId = targetId || activePkg?.id || packages[0]?.id;
      if (chosenId) {
        const activated = await activateZipPackage(chosenId);
        await refreshState();
        if (activated) {
          setRunnerTab(activated.bundleKind === 'source-project' ? 'files' : 'live');
          setIframeKey((k) => k + 1);
          setStatusMsg({
            text: `Update complete! "${activated.name}" (v${activated.version}) is active and running now.`,
          });
          return;
        }
      }

      setStatusMsg({
        text: 'App caches checked. Upload a .zip file or web files below to activate them immediately.',
      });
    } catch (err) {
      setStatusMsg({
        text: `Update error: ${err instanceof Error ? err.message : 'Unable to apply update.'}`,
        warn: true,
      });
    } finally {
      setUpdatingNow(false);
    }
  };

  const handlePreviewFile = (file: StoredZipFile) => {
    if (file.size > MAX_CODE_PREVIEW_BYTES) {
      setStatusMsg({
        text: `${file.path} is ${formatBytes(file.size)}. Download the package ZIP to open large files.`,
        warn: true,
      });
      return;
    }
    const text = new TextDecoder('utf-8').decode(file.data);
    setCodePreview({ path: file.path, content: text });
  };

  const handleDownloadActive = async (id: string) => {
    const pkg = await getStoredPackageById(id);
    if (!pkg) return;
    await downloadPackageAsZip(pkg);
  };

  const handleExportGitHubReady = async (id: string) => {
    const pkg = await getStoredPackageById(id);
    if (!pkg) return;
    try {
      const res = await exportFlattenedZipForGitHub(pkg);
      setStatusMsg({
        text: `Exported ${res.filename} (${res.fileCount} safe files, ${res.excludedCount} secret/build file(s) excluded).`,
      });
    } catch (err) {
      setStatusMsg({
        text: `GitHub export failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    }
  };

  const handleToggleConfig = (key: keyof AutoEngineConfig) => {
    const updated = saveAutoEngineConfig({ [key]: !engineConfig[key] });
    setEngineConfig(updated);
  };

  const handleRunRetroactiveScan = async (forceReprocess: boolean) => {
    setScanningAll(true);
    setStatusMsg(null);
    try {
      const report = await runRetroactiveUpgradeAndAutoActivate({ forceReprocess });
      setLastReport(report);
      await refreshState();
      setIframeKey((k) => k + 1);
      if (report.scannedCount === 0 && report.missingLegacyJobs.length === 0) {
        setStatusMsg({
          text: 'Auto-Engine is armed (ON) for current & future uploads. Upload any .zip archive below to run it automatically.',
        });
      } else {
        setStatusMsg({
          text: `Retroactive scan complete: scanned ${report.scannedCount} package(s), upgraded ${report.upgradedCount}, flattened ${report.flattenedCount} wrapper folder(s)${
            report.deduplicatedCount ? `, removed ${report.deduplicatedCount} duplicate(s)` : ''
          }${report.autoActivatedName ? `, auto-started "${report.autoActivatedName}"` : ''}.`,
        });
      }
    } catch (err) {
      setStatusMsg({
        text: `Retroactive scan failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setScanningAll(false);
    }
  };

  const handleRemoveDuplicates = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const result = await deduplicateStoredPackages();
      await refreshState();
      if (result.removedCount > 0) {
        setStatusMsg({
          text: `Removed ${result.removedCount} duplicate ZIP package(s) and freed ~${formatBytes(result.freedBytes)} of phone storage.`,
        });
      } else {
        setStatusMsg({ text: 'No duplicate ZIP packages found. Storage is already clean.' });
      }
    } catch (err) {
      setStatusMsg({
        text: `Cleanup failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearLegacyHistory = () => {
    clearLegacyZipHistory();
    setLegacyMissing([]);
    setStatusMsg({ text: 'Old ZIP job history cleared.' });
  };

  const handleDeactivate = async () => {
    await deactivateAllZipPackages();
    setCodePreview(null);
    await refreshState();
    setStatusMsg({ text: 'Active ZIP package stopped. It remains saved below if you want to reactivate it.' });
  };

  const handleDelete = async (id: string, name: string) => {
    await deleteZipPackage(id);
    if (activePkg?.id === id) setCodePreview(null);
    await refreshState();
    setStatusMsg({ text: `Removed "${name}" from local Update storage.` });
  };

  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-x-hidden sm:space-y-6">
      {/* Hero Banner: One-Tap Update & Live ZIP Activation */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-[#0f2942] via-[#0e4a52] to-[#087f73] p-4 text-white shadow-sm dark:border-emerald-900 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-100">
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Update · Live ZIP Activation</span>
            </span>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight sm:text-2xl">
              Update &amp; Run Uploaded ZIP Packages
            </h2>
            <p className="mt-1 text-xs text-emerald-50/90 sm:text-sm">
              ZIP ykn fayila web fe&apos;amte hunda asitti <strong>Update</strong> tuquun yeruma sana active godhii hojii eegalsiisi. HTML/CSS/JS fi built web apps kallattiin as keessatti hojjetu.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={updatingNow || busy}
              onClick={() => void handleApplyUpdate()}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-[#0f2942] shadow-md transition hover:bg-amber-200 disabled:opacity-50"
            >
              {updatingNow ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>{updatingNow ? 'Updating…' : 'Update & Run Now'}</span>
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('zip-center')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-xs font-semibold text-white hover:bg-white/20"
              >
                <FileArchive className="h-4 w-4" />
                <span>ZIP Toolkit</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">{packages.length}</b>
            <span className="text-[11px] text-emerald-100/80">Uploaded Packages</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block truncate font-mono text-lg">
              {activePkg ? `ACTIVE v${activePkg.version}` : 'NONE'}
            </b>
            <span className="text-[11px] text-emerald-100/80">Runtime Status</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {activePkg ? activePkg.fileCount : 0}
            </b>
            <span className="text-[11px] text-emerald-100/80">Active Files</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {activePkg ? formatBytes(activePkg.totalUncompressedBytes) : '0 B'}
            </b>
            <span className="text-[11px] text-emerald-100/80">Bundle Size</span>
          </div>
        </div>
      </section>

      {statusMsg && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            statusMsg.warn
              ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="shrink-0 rounded p-0.5 hover:bg-black/5"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Auto-Engine: Past, Current & Future Uploads */}
      <section className="min-w-0 overflow-hidden rounded-xl border border-emerald-200 bg-white p-4 dark:border-emerald-900/60 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="break-words">Auto-Pilot Engine (Past · Current · Future)</span>
              </h3>
              <span className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
                ENGINE v{CURRENT_AUTO_ENGINE_VERSION} ACTIVE
              </span>
            </div>
            <p className="mt-1 break-words text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Waan duraan fe&apos;ame duubatti deebi&apos;ee sirreessee ni hojjisiisa; isa ammaa fi isa fuula duraas 100% ofumaan Extract, Flatten fi Active godha.
            </p>
          </div>
          <button
            type="button"
            disabled={scanningAll || busy}
            onClick={() => void handleRunRetroactiveScan(true)}
            className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#173b5e] disabled:opacity-50 sm:w-auto sm:py-2"
          >
            {scanningAll ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 shrink-0" />}
            <span>{scanningAll ? 'Scanning…' : 'Scan & Run All Past/Current'}</span>
          </button>
        </div>

        <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              { key: 'autoMigratePastUploads', label: 'Auto-Upgrade Past Uploads', desc: 'Re-index, deduplicate & repair older packages on load' },
              { key: 'autoFlattenFolders', label: 'Auto-Flatten Folders', desc: 'Strip wrapper folders (e.g. V9/) to root' },
              { key: 'autoActivateOnUpload', label: 'Auto-Run Current & Future', desc: 'Start every uploaded ZIP immediately' },
              { key: 'autoActivateLatestIfNone', label: 'Auto-Start Latest if Idle', desc: 'Run newest runnable past ZIP automatically' },
            ] as const
          ).map((opt) => {
            const on = engineConfig[opt.key];
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleToggleConfig(opt.key)}
                className={`flex min-w-0 flex-col items-start rounded-lg border p-2.5 text-left text-xs transition ${
                  on
                    ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                }`}
              >
                <div className="flex w-full min-w-0 items-center justify-between gap-2">
                  <strong className="min-w-0 break-words text-slate-900 dark:text-slate-100">{opt.label}</strong>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      on ? 'bg-emerald-700 text-white' : 'bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {on ? 'ON' : 'OFF'}
                  </span>
                </div>
                <span className="mt-0.5 break-words text-[11px] text-slate-600 dark:text-slate-400">{opt.desc}</span>
              </button>
            );
          })}
        </div>

        {lastReport && (
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            <span>Last scan: {new Date(lastReport.ranAt).toLocaleTimeString()}</span>
            <span>· Scanned: {lastReport.scannedCount}</span>
            <span>· Upgraded: {lastReport.upgradedCount}</span>
            <span>· Flattened: {lastReport.flattenedCount}</span>
            {typeof lastReport.deduplicatedCount === 'number' && lastReport.deduplicatedCount > 0 && (
              <span className="text-emerald-700 dark:text-emerald-400">
                · Deduped: {lastReport.deduplicatedCount}
              </span>
            )}
            {lastReport.autoActivatedName && (
              <span className="break-all text-emerald-700 dark:text-emerald-400">
                · Auto-Started: {lastReport.autoActivatedName}
              </span>
            )}
          </div>
        )}

        {legacyMissing.length > 0 && (
          <div className="mt-3 min-w-0 overflow-hidden rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <strong className="min-w-0 break-words">
                Earlier ZIPs Found in Job History ({legacyMissing.length}) — Re-upload once or clear old history
              </strong>
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor={zipInputId}
                  className="cursor-pointer rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  Re-upload ZIP
                </label>
                <button
                  type="button"
                  onClick={handleClearLegacyHistory}
                  className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                >
                  Clear Old History
                </button>
              </div>
            </div>
            <p className="mt-1 break-words text-[11px] opacity-90">
              These older archives were recorded before the Auto-Engine saved file bytes locally:
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {legacyMissing.map((item) => (
                <span
                  key={item.id}
                  className="max-w-full break-all rounded border border-amber-300 bg-white px-2 py-0.5 font-mono text-[11px] text-amber-950 dark:border-amber-800 dark:bg-slate-950 dark:text-amber-200"
                >
                  {item.filename} ({item.fileCount} files)
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Upload & Activate Zone */}
      <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Upload className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Upload ZIP or Web Files to Activate</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Choose a <code className="font-mono">.zip</code> package or HTML/CSS/JS/JSON files — they activate automatically on upload.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              id={zipInputId}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream,multipart/x-zip"
              className="sr-only"
              onChange={(e) => {
                void handleUploadZip(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <label
              htmlFor={zipInputId}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 ${busy ? 'pointer-events-none opacity-50' : ''}`}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileArchive className="h-3.5 w-3.5" />}
              <span>{busy ? 'Activating…' : 'Upload & Activate ZIP'}</span>
            </label>

            <input
              id={filesInputId}
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                void handleUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <label
              htmlFor={filesInputId}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 ${busy ? 'pointer-events-none opacity-50' : ''}`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Upload Files</span>
            </label>
          </div>
        </div>

        <label
          htmlFor={zipInputId}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files;
            if (!dropped || !dropped.length) return;
            if (dropped.length === 1 && /\.zip$/i.test(dropped[0].name)) {
              void handleUploadZip(dropped[0]);
            } else {
              void handleUploadFiles(dropped);
            }
          }}
          className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center text-xs transition ${
            dragActive
              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
              : 'border-slate-300 bg-slate-50/70 hover:border-emerald-500 hover:bg-emerald-50/40 dark:border-slate-700 dark:bg-slate-950/50'
          }`}
        >
          <Upload className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Tap here to upload a .zip archive or drop files directly
          </span>
          <span className="text-[11px] text-slate-500">
            ZIP / HTML / CSS / JS / JSON / images — asitti tuquun yeruma sana hojii eegalsiisi (50 MB max).
          </span>
        </label>
      </section>

      {/* Active Live Runner */}
      {activePkg && (
        <section
          className={`rounded-xl border border-emerald-300 bg-white shadow-sm dark:border-emerald-800 dark:bg-slate-900 ${
            expanded ? 'fixed inset-3 z-50 flex flex-col overflow-hidden p-4' : 'p-5'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <h3 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
                  {activePkg.name}
                </h3>
                <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {activePkg.detectedStack}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {activePkg.filename} · v{activePkg.version} · {activePkg.fileCount} file(s) · {formatBytes(activePkg.totalUncompressedBytes)}
                {activePkg.entryHtml ? ` · Entry: ${activePkg.entryHtml}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRunnerTab('live')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                  runnerTab === 'live'
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Play className="h-3.5 w-3.5" />
                <span>Live View</span>
              </button>
              <button
                type="button"
                onClick={() => setRunnerTab('files')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                  runnerTab === 'files'
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Files ({activePkg.fileCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                title="Reload package"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Exit fullscreen' : 'Fullscreen'}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadActive(activePkg.id)}
                title="Download ZIP"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleDeactivate()}
                title="Stop package"
                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
              >
                <PowerOff className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {activePkg.bundleKind === 'source-project' && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                This ZIP contains uncompiled source code ({activePkg.detectedStack}
                {activePkg.packageJsonScripts?.length
                  ? ` · scripts: ${activePkg.packageJsonScripts.join(', ')}`
                  : ''}
                ). Browse and inspect every file below. To run it interactively directly inside ESN-X, upload its built <code className="font-mono">dist/</code> or HTML/CSS/JS bundle.
              </span>
            </div>
          )}

          {runnerTab === 'live' ? (
            <div
              className={`mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 ${
                expanded ? 'min-h-0 flex-1' : 'h-[480px]'
              }`}
            >
              <iframe
                key={`${activePkg.id}-${iframeKey}`}
                title={`ESN-X Active Package: ${activePkg.name}`}
                srcDoc={sandboxHtml}
                sandbox="allow-scripts allow-forms allow-modals allow-popups"
                referrerPolicy="no-referrer"
                className="h-full w-full border-0 bg-white"
              />
            </div>
          ) : (
            <div className={`mt-3 space-y-3 ${expanded ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Search files in active package..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {filteredFiles.slice(0, 200).map((f) => {
                  const previewable = TEXT_PREVIEW_RE.test(f.path) && f.size <= MAX_CODE_PREVIEW_BYTES;
                  return (
                    <div key={f.path} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-slate-800 dark:text-slate-200">{f.path}</p>
                        <p className="font-mono text-[10px] text-slate-500">{formatBytes(f.size)}</p>
                      </div>
                      {previewable && (
                        <button
                          type="button"
                          onClick={() => handlePreviewFile(f)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Eye className="h-3 w-3" />
                          <span>View</span>
                        </button>
                      )}
                    </div>
                  );
                })}
                {filteredFiles.length > 200 && (
                  <p className="p-2.5 text-center text-[11px] text-slate-500">
                    Showing first 200 of {filteredFiles.length} files. Use search to filter.
                  </p>
                )}
              </div>
              {codePreview && (
                <div className="rounded-lg border border-slate-300 bg-slate-950 text-slate-100 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs">
                    <span className="truncate font-mono text-emerald-300">{codePreview.path}</span>
                    <button
                      type="button"
                      onClick={() => setCodePreview(null)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <pre className="max-h-72 overflow-auto p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                    {codePreview.content}
                  </pre>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Saved / Uploaded Packages List */}
      <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
            <FileArchive className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span className="break-words">Uploaded Packages (Ready for Update)</span>
          </h3>
          {packages.length > 1 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemoveDuplicates()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                {duplicateCount > 0 ? `Remove Duplicates (${duplicateCount})` : 'Check Duplicates'}
              </span>
            </button>
          )}
        </div>
        <div className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {loading ? (
            <div className="p-5 text-center text-xs text-slate-500">Loading saved packages…</div>
          ) : !packages.length ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No ZIP packages uploaded yet. Use <strong>Upload &amp; Activate ZIP</strong> above or send files from <strong>ZIP Toolkit → Files &amp; Folders</strong>.
            </div>
          ) : (
            packages.map((pkg) => (
              <div key={pkg.id} className="flex min-w-0 flex-col gap-3 px-3 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-3.5">
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="min-w-0 break-words text-sm text-slate-900 dark:text-slate-100">
                      {pkg.name}
                    </strong>
                    {pkg.isActive && (
                      <span className="shrink-0 rounded bg-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        ACTIVE v{pkg.version}
                      </span>
                    )}
                    <span className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {pkg.detectedStack}
                    </span>
                  </div>
                  <p className="mt-1 break-all text-[11px] leading-snug text-slate-500">
                    {pkg.filename}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                    {pkg.fileCount} file(s) · {formatBytes(pkg.totalUncompressedBytes)} · {new Date(pkg.uploadedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 sm:w-auto">
                  <button
                    type="button"
                    disabled={updatingNow}
                    onClick={() => void handleApplyUpdate(pkg.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    <span>{pkg.isActive ? 'Re-run' : 'Update & Run'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportGitHubReady(pkg.id)}
                    title="Export GitHub-Root Ready ZIP"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                  >
                    GitHub ZIP
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadActive(pkg.id)}
                    aria-label={`Download ${pkg.name}`}
                    className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(pkg.id, pkg.name)}
                    aria-label={`Delete ${pkg.name}`}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Auto-Engine Activity Log */}
      {engineLog.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Recent Auto-Engine Activity (Past · Current · Future)
          </h3>
          <div className="mt-2.5 max-h-48 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {engineLog.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="text-slate-800 dark:text-slate-200">{entry.message}</span>
                <span className="shrink-0 font-mono text-[10px] text-slate-500">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sandbox Security Notice */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-2.5 text-slate-600 dark:text-slate-300">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>
            Uploaded ZIP packages run inside an isolated browser sandbox with zero access to your sign-in session, cookies, server secrets, or student database records. Files stay stored locally inside your browser (IndexedDB).
          </span>
        </div>
      </section>
    </div>
  );
};
