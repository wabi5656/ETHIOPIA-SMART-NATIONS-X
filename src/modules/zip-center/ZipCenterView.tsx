import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FileText,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';
import { FayidaKooZipManagerPanel } from '../fayida-koo/FayidaKooZipManagerPanel.tsx';
import { readOfflineQueue } from '../../utils/offlineVault.ts';

interface SourceManifest {
  projectName: string;
  archiveFilename: string;
  githubArchiveFilename?: string;
  allAppArchiveFilename?: string;
  generatedAt: string;
  fileCount: number;
  sourceFileCount: number;
  generatedDocs: string[];
  githubRootReadiness?: Array<{ path: string; present: boolean }>;
  totalUncompressedBytes: number;
  categories: Array<{ name: string; count: number; bytes: number }>;
  excludedForSecurity: string[];
  sampleFiles: Array<{ path: string; bytes: number }>;
}

interface ZipCenterViewProps {
  onNavigate?: (mod: ModuleKey) => void;
  isOnline?: boolean;
  onTriggerSync?: () => Promise<void>;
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

export const ZipCenterView: React.FC<ZipCenterViewProps> = ({
  onNavigate,
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true,
  onTriggerSync,
}) => {
  const [manifest, setManifest] = useState<SourceManifest | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [manifestError, setManifestError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadingGithubZip, setDownloadingGithubZip] = useState(false);
  const [downloadingAllAppZip, setDownloadingAllAppZip] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<{ text: string; warn?: boolean } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [swState, setSwState] = useState<string>('checking');
  const [syncingNow, setSyncingNow] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  const loadManifest = async () => {
    setLoadingManifest(true);
    setManifestError('');
    try {
      const res = await fetch('/api/system/source-manifest');
      const data = await res.json();
      if (!res.ok) {
        setManifestError(data?.error || 'Could not load source package manifest.');
      } else {
        setManifest(data as SourceManifest);
      }
    } catch {
      setManifestError('Offline or unable to reach the server to inspect source files.');
    } finally {
      setLoadingManifest(false);
    }
  };

  useEffect(() => {
    void loadManifest();
    void readOfflineQueue().then((q) => setQueuedCount(q.items.length));
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          if (regs.length > 0 && regs.some((r) => r.active)) {
            setSwState('active');
          } else if (regs.length > 0) {
            setSwState('installing');
          } else {
            setSwState('standby');
          }
        })
        .catch(() => setSwState('unavailable'));
    } else {
      setSwState('unsupported');
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setAppInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
        },
      );
    };
    const onAppInstalled = () => {
      setAppInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const res = await installPrompt.userChoice;
      if (res.outcome === 'accepted') {
        setAppInstalled(true);
        setInstallPrompt(null);
      }
      return;
    }
    setShowInstallGuide((prev) => !prev);
  };

  const handleDownloadSourceZip = async () => {
    setDownloading(true);
    setDownloadStatus(null);
    try {
      const res = await fetch('/api/system/source-zip');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setDownloadStatus({
          text: errData?.error || `Download failed (HTTP ${res.status}).`,
          warn: true,
        });
        return;
      }
      const blob = await res.blob();
      const filename =
        manifest?.archiveFilename || 'ETHIOPIA-SMART-NATIONS-X-source.zip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setDownloadStatus({
        text: `Downloaded ${filename} (${formatBytes(blob.size)}) with full source code and complete documentation.`,
      });
    } catch (err) {
      setDownloadStatus({
        text: `Could not download ZIP archive: ${err instanceof Error ? err.message : 'Network error'}`,
        warn: true,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadGithubZip = async () => {
    setDownloadingGithubZip(true);
    setDownloadStatus(null);
    try {
      const res = await fetch('/api/system/github-root-zip');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setDownloadStatus({
          text: errData?.error || `GitHub-ready ZIP download failed (HTTP ${res.status}).`,
          warn: true,
        });
        return;
      }
      const blob = await res.blob();
      const filename =
        manifest?.githubArchiveFilename || 'ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setDownloadStatus({
        text: `Downloaded ${filename} (${formatBytes(blob.size)}) — all root files (frontend.Dockerfile, Dockerfile, package.json, server.ts, vite.config.ts, tsconfig.json, .gitignore, src/, server/, public/, mobile/, services/, docs/, tests/) are placed directly at ZIP root for GitHub/Render.`,
      });
    } catch (err) {
      setDownloadStatus({
        text: `Could not download GitHub-ready ZIP: ${err instanceof Error ? err.message : 'Network error'}`,
        warn: true,
      });
    } finally {
      setDownloadingGithubZip(false);
    }
  };

  const handleDownloadAllAppZip = async () => {
    setDownloadingAllAppZip(true);
    setDownloadStatus(null);
    try {
      const res = await fetch('/api/system/all-application-zip');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setDownloadStatus({
          text: errData?.error || `all this application ZIP download failed (HTTP ${res.status}).`,
          warn: true,
        });
        return;
      }
      const blob = await res.blob();
      const filename =
        manifest?.allAppArchiveFilename || 'all-this-application-ZIP.zip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setDownloadStatus({
        text: `Downloaded ${filename} (${formatBytes(blob.size)}) — complete running application packed in one ZIP.`,
      });
    } catch (err) {
      setDownloadStatus({
        text: `Could not download all this application ZIP: ${err instanceof Error ? err.message : 'Network error'}`,
        warn: true,
      });
    } finally {
      setDownloadingAllAppZip(false);
    }
  };

  const installCommands = [
    'unzip ETHIOPIA-SMART-NATIONS-X-source.zip',
    'cd ethiopia-smart-nations-x',
    'npm install',
    'cp .env.example .env',
    'npm test && npm run build',
    'NODE_ENV=production npm start',
  ].join('\n');

  const handleCopyCommands = async () => {
    try {
      await navigator.clipboard.writeText(installCommands);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      setCopiedCmd(false);
    }
  };

  const handleSyncNow = async () => {
    if (!onTriggerSync) return;
    setSyncingNow(true);
    try {
      await onTriggerSync();
      const q = await readOfflineQueue();
      setQueuedCount(q.items.length);
    } finally {
      setSyncingNow(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner: Complete Source ZIP Package */}
      <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-br from-[#0f2942] via-[#123d5a] to-[#087f73] p-6 text-white shadow-sm dark:border-emerald-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-md bg-white/10 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-emerald-100 uppercase">
              <FileArchive className="h-3.5 w-3.5" />
              <span>ZIP Center · Complete Source &amp; Docs Package</span>
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight">
              ETHIOPIA SMART NATIONS X
            </h2>
            <p className="mt-1.5 text-sm text-emerald-50/90">
              Install directly on Android, iOS, Windows, macOS, and Linux — or download the complete
              source code, backend APIs, Permanent Student Protection system, and publish-ready
              documentation in one ZIP archive.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                disabled={downloadingAllAppZip || !isOnline}
                onClick={() => void handleDownloadAllAppZip()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-extrabold text-[#0b2d82] shadow-md transition hover:bg-emerald-300 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>
                  {downloadingAllAppZip
                    ? 'Packing all this application ZIP…'
                    : 'all this application ZIP'}
                </span>
              </button>
              <button
                type="button"
                disabled={downloadingGithubZip || !isOnline}
                onClick={() => void handleDownloadGithubZip()}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-3 text-sm font-bold text-[#0f2942] shadow-md transition hover:bg-amber-200 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>
                  {downloadingGithubZip
                    ? 'Packaging GitHub-Root ZIP…'
                    : 'Download GitHub-Root ZIP'}
                </span>
              </button>
              <button
                type="button"
                disabled={downloading || !isOnline}
                onClick={() => void handleDownloadSourceZip()}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#0f2942] shadow-md transition hover:bg-emerald-50 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>
                  {downloading
                    ? 'Packaging Full Source ZIP…'
                    : 'Download Complete Source ZIP'}
                </span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('all-app-zip')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/60 bg-amber-400/20 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/35"
                >
                  <FileArchive className="h-3.5 w-3.5" />
                  <span>Open all this application ZIP</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleInstallPwa()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500/35"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>
                  {appInstalled ? 'App Installed' : 'Install App (PWA)'}
                </span>
              </button>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('student-protection')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Student Protection</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {showInstallGuide && (
          <div className="mt-4 rounded-xl border border-white/20 bg-slate-950/35 p-4 text-xs text-emerald-50">
            <div className="flex items-center justify-between gap-2">
              <strong>How to Install ETHIOPIA SMART NATIONS X on Any Device</strong>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="rounded px-2 py-0.5 text-emerald-100 hover:bg-white/10"
              >
                Close
              </button>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-white/10 p-2.5">
                <strong>Android (Chrome / Edge)</strong>
                <p className="mt-0.5 text-emerald-100/85">Tap browser menu (⋮) → <em>Install app</em> or <em>Add to Home screen</em>.</p>
              </div>
              <div className="rounded-lg bg-white/10 p-2.5">
                <strong>iPhone / iPad (Safari)</strong>
                <p className="mt-0.5 text-emerald-100/85">Tap <em>Share</em> → <em>Add to Home Screen</em> for offline launch.</p>
              </div>
              <div className="rounded-lg bg-white/10 p-2.5">
                <strong>Windows / macOS / Linux</strong>
                <p className="mt-0.5 text-emerald-100/85">Click the install icon in the browser address bar to run as a standalone app.</p>
              </div>
            </div>
          </div>
        )}

        {downloadStatus && (
          <div
            className={`mt-4 rounded-xl border px-4 py-2.5 text-xs font-medium ${
              downloadStatus.warn
                ? 'border-amber-300/60 bg-amber-950/40 text-amber-100'
                : 'border-emerald-300/60 bg-emerald-950/40 text-emerald-100'
            }`}
          >
            {downloadStatus.text}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {loadingManifest ? '…' : manifest?.fileCount ?? '—'}
            </span>
            <span className="text-xs text-emerald-100/80">Total Packaged Files</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {loadingManifest ? '…' : manifest ? formatBytes(manifest.totalUncompressedBytes) : '—'}
            </span>
            <span className="text-xs text-emerald-100/80">Uncompressed Source</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {manifest?.generatedDocs.length ?? 4}
            </span>
            <span className="text-xs text-emerald-100/80">Included Guide Docs</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {isOnline ? 'READY' : 'OFFLINE'}
            </span>
            <span className="text-xs text-emerald-100/80">Archive Server</span>
          </div>
        </div>
      </section>

      {/* Live Manifest Breakdown + Installation Commands */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <HardDrive className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Included Source Code &amp; Documentation</span>
            </h3>
            <button
              type="button"
              onClick={() => void loadManifest()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Refresh</span>
            </button>
          </div>

          {manifestError ? (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              {manifestError}
            </div>
          ) : manifest ? (
            <div className="mt-4 space-y-4">
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {manifest.categories.map((cat) => (
                  <div key={cat.name} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{cat.name}</span>
                    <span className="shrink-0 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {cat.count} files · {formatBytes(cat.bytes)}
                    </span>
                  </div>
                ))}
              </div>

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <FileText className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Generated Documentation Bundled Inside ZIP</span>
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {manifest.generatedDocs.map((doc) => (
                    <div
                      key={doc}
                      className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 font-mono text-[11px] font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate">{doc}</span>
                    </div>
                  ))}
                </div>
              </div>

              {manifest.githubRootReadiness && manifest.githubRootReadiness.length > 0 && (
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>GitHub &amp; Render Root Checklist (Included in GitHub-Root ZIP)</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {manifest.githubRootReadiness.map((item) => (
                      <div
                        key={item.path}
                        className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 font-mono text-[10px] ${
                          item.present
                            ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                            : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span className="truncate">{item.path}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">Security Exclusions: </strong>
                {manifest.excludedForSecurity.join(' · ')}
              </div>
            </div>
          ) : (
            <div className="mt-4 py-8 text-center text-xs text-slate-500">Scanning workspace files…</div>
          )}
        </section>

        <section className="space-y-4 lg:col-span-5">
          {/* Quick Install Instructions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <Terminal className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>Quick Installation Guide</span>
              </h3>
              <button
                type="button"
                onClick={() => void handleCopyCommands()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copiedCmd ? (
                  <>
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
              {installCommands}
            </pre>
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Supports Node.js 20+ on Linux, Windows, macOS, and Docker. Android/iOS install directly via browser PWA prompt.
            </p>
          </div>

          {/* Cross-Platform PWA & Offline Sync Status */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Smartphone className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>PWA, Offline &amp; Auto-Sync Status</span>
            </h3>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  {isOnline ? <Wifi className="h-3.5 w-3.5 text-emerald-600" /> : <WifiOff className="h-3.5 w-3.5 text-amber-600" />}
                  Connectivity
                </span>
                <strong className={isOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                  {isOnline ? 'Online' : 'Offline Mode (Cached)'}
                </strong>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                <span className="text-slate-600 dark:text-slate-400">Service Worker</span>
                <strong className="font-mono uppercase text-slate-800 dark:text-slate-200">{swState}</strong>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                <span className="text-slate-600 dark:text-slate-400">IndexedDB Sync Queue</span>
                <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {queuedCount} pending
                </strong>
              </div>
              {onTriggerSync && (
                <button
                  type="button"
                  disabled={!isOnline || syncingNow || queuedCount === 0}
                  onClick={() => void handleSyncNow()}
                  className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45"
                >
                  {syncingNow ? 'Synchronizing Offline Queue…' : 'Sync Pending Offline Changes Now'}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Existing FAYIDA KOO Local ZIP Manager & ZIP Code Menu */}
      <FayidaKooZipManagerPanel onNavigate={onNavigate} />
    </div>
  );
};
