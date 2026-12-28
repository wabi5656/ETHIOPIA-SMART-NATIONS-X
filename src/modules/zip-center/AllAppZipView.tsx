import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FileText,
  FolderArchive,
  FolderOpen,
  Github,
  HardDrive,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';

interface AllAppFileEntry {
  path: string;
  category: string;
  bytes: number;
}

interface AllAppZipManifest {
  archiveLabel: string;
  archiveFilename: string;
  downloadUrl: string;
  projectName: string;
  generatedAt: string;
  sourceFileCount: number;
  generatedDocCount: number;
  totalFileCount: number;
  totalUncompressedBytes: number;
  categories: Array<{ name: string; count: number; bytes: number }>;
  generatedDocs: string[];
  excludedForSecurity: string[];
  files: AllAppFileEntry[];
}

interface AllAppZipViewProps {
  onNavigate?: (mod: ModuleKey) => void;
  isOnline?: boolean;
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

export const AllAppZipView: React.FC<AllAppZipViewProps> = ({
  onNavigate,
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true,
}) => {
  const [manifest, setManifest] = useState<AllAppZipManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [layout, setLayout] = useState<'root' | 'folder'>('root');
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const loadFiles = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/system/all-application-zip/files');
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not inspect application files.');
      } else {
        setManifest(data as AllAppZipManifest);
      }
    } catch {
      setError('Unable to reach server while scanning application files.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFiles();
  }, []);

  const downloadEndpoint =
    layout === 'folder'
      ? '/api/system/all-application-zip?layout=folder'
      : '/api/system/all-application-zip';

  const handleDownload = async () => {
    setDownloading(true);
    setStatusMsg(null);
    try {
      const res = await fetch(downloadEndpoint);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setStatusMsg({
          text: errData?.error || `Download failed (HTTP ${res.status}).`,
          warn: true,
        });
        return;
      }
      const blob = await res.blob();
      const filename = manifest?.archiveFilename || 'all-this-application-ZIP.zip';
      const fileCountHeader = res.headers.get('X-Archive-File-Count');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setStatusMsg({
        text: `Downloaded ${filename} (${formatBytes(blob.size)}${
          fileCountHeader ? ` · ${fileCountHeader} files` : ''
        }). All application code, assets, configs, and docs are packed in one ZIP.`,
      });
    } catch (err) {
      setStatusMsg({
        text: `Could not download ZIP: ${err instanceof Error ? err.message : 'Network error'}`,
        warn: true,
      });
    } finally {
      setDownloading(false);
    }
  };

  const quickCommands =
    layout === 'folder'
      ? [
          'unzip all-this-application-ZIP.zip',
          'cd all-this-application-ZIP',
          'npm install',
          'cp .env.example .env',
          'npm run build',
          'NODE_ENV=production npm start',
        ].join('\n')
      : [
          'unzip all-this-application-ZIP.zip -d ethiopia-smart-nations-x',
          'cd ethiopia-smart-nations-x',
          'npm install',
          'cp .env.example .env',
          'npm run build',
          'NODE_ENV=production npm start',
        ].join('\n');

  const handleCopy = async (text: string, which: 'cmd' | 'url') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'cmd') {
        setCopiedCmd(true);
        window.setTimeout(() => setCopiedCmd(false), 1800);
      } else {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 1800);
      }
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const filteredFiles = useMemo(() => {
    if (!manifest) return [];
    const q = searchQuery.trim().toLowerCase();
    return manifest.files.filter((file) => {
      if (selectedCategory !== 'ALL' && file.category !== selectedCategory) return false;
      if (!q) return true;
      return file.path.toLowerCase().includes(q) || file.category.toLowerCase().includes(q);
    });
  }, [manifest, searchQuery, selectedCategory]);

  const directDownloadUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${downloadEndpoint}` : downloadEndpoint;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-amber-300/70 bg-gradient-to-br from-[#0b2d82] via-[#0f3460] to-[#065f46] p-6 text-white shadow-sm dark:border-amber-700/60">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-md bg-white/10 px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider text-amber-200 uppercase">
              <FolderArchive className="h-3.5 w-3.5" />
              <span>ZIP · Complete Single Archive</span>
            </div>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
              all this application ZIP
            </h2>
            <p className="mt-1.5 text-sm text-blue-50/90">
              Everything used by <strong>ETHIOPIA SMART NATIONS X</strong> — frontend, backend,
              configs, Firebase rules &amp; blueprint, PWA icons, mobile project, scripts, tests,
              and documentation — bundled cleanly in one downloadable ZIP file.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:items-end">
            <button
              type="button"
              disabled={downloading || !isOnline}
              onClick={() => void handleDownload()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-300 px-5 py-3.5 text-sm font-extrabold text-[#0b2d82] shadow-lg transition hover:bg-amber-200 disabled:opacity-50 sm:w-auto"
            >
              <Download className="h-5 w-5" />
              <span>
                {downloading
                  ? 'Creating all this application ZIP…'
                  : 'Download all this application ZIP'}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(directDownloadUrl, 'url')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                {copiedUrl ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Link Copied' : 'Copy Download Link'}</span>
              </button>
              {onNavigate && (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('zip-center')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    <FileArchive className="h-3.5 w-3.5" />
                    <span>ZIP Toolkit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('github-center')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    <Github className="h-3.5 w-3.5" />
                    <span>GitHub</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ZIP Structure Toggle */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-blue-100">Archive Layout:</span>
          <button
            type="button"
            onClick={() => setLayout('root')}
            className={`rounded-lg border px-3 py-1 text-xs font-bold transition ${
              layout === 'root'
                ? 'border-amber-200 bg-white text-[#0b2d82]'
                : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            Root Files (GitHub / Direct Run)
          </button>
          <button
            type="button"
            onClick={() => setLayout('folder')}
            className={`rounded-lg border px-3 py-1 text-xs font-bold transition ${
              layout === 'folder'
                ? 'border-amber-200 bg-white text-[#0b2d82]'
                : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            Single Folder (all-this-application-ZIP/)
          </button>
        </div>

        {statusMsg && (
          <div
            className={`mt-4 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              statusMsg.warn
                ? 'border-amber-300/70 bg-amber-950/50 text-amber-100'
                : 'border-emerald-300/70 bg-emerald-950/50 text-emerald-100'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Summary Metrics */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {loading ? '…' : manifest?.totalFileCount ?? '—'}
            </span>
            <span className="text-xs text-blue-100/85">Total Files Inside</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {loading ? '…' : manifest ? formatBytes(manifest.totalUncompressedBytes) : '—'}
            </span>
            <span className="text-xs text-blue-100/85">Uncompressed Size</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {loading ? '…' : manifest?.categories.length ?? '—'}
            </span>
            <span className="text-xs text-blue-100/85">Application Layers</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
            <span className="block font-mono text-xl font-bold tabular-nums">
              {isOnline ? 'READY' : 'OFFLINE'}
            </span>
            <span className="text-xs text-blue-100/85">ZIP Download Status</span>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </div>
      )}

      {/* Breakdown + Quick Start */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <HardDrive className="h-4 w-4 text-[#0b2d82] dark:text-blue-400" />
              <span>Included Application Layers</span>
            </h3>
            <button
              type="button"
              onClick={() => void loadFiles()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Rescan</span>
            </button>
          </div>

          {manifest ? (
            <div className="mt-4 space-y-4">
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {manifest.categories.map((cat) => (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedCategory(selectedCategory === cat.name ? 'ALL' : cat.name)}
                    className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                      selectedCategory === cat.name ? 'bg-blue-50/80 dark:bg-blue-950/40' : ''
                    }`}
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{cat.name}</span>
                    <span className="shrink-0 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {cat.count} files · {formatBytes(cat.bytes)}
                    </span>
                  </button>
                ))}
              </div>

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <FileText className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Included Manifest &amp; Guides ({manifest.generatedDocs.length})</span>
                </h4>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {manifest.generatedDocs.map((doc) => (
                    <div
                      key={doc}
                      className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 font-mono text-[10px] font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                    >
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate">{doc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 py-8 text-center text-xs text-slate-500">
              Scanning all application files…
            </div>
          )}
        </section>

        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <Terminal className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>Run After Download</span>
              </h3>
              <button
                type="button"
                onClick={() => void handleCopy(quickCommands, 'cmd')}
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
              {quickCommands}
            </pre>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Works on Node.js 20+, Docker, Render, GitHub, Windows, macOS, and Linux.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Safety Exclusions (Automatic)</span>
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Secrets and temporary build caches are never bundled inside the ZIP:
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(manifest?.excludedForSecurity || []).map((item) => (
                <span
                  key={item}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Complete Searchable File Explorer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <FolderOpen className="h-4 w-4 text-[#0b2d82] dark:text-blue-400" />
            <span>
              All Packaged Files ({filteredFiles.length}
              {manifest ? ` / ${manifest.sourceFileCount}` : ''})
            </span>
          </h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search file path..."
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="ALL">All Layers</option>
              {(manifest?.categories || []).map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name} ({cat.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 max-h-96 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
          {filteredFiles.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              {loading ? 'Loading file list…' : 'No files match your filter.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredFiles.map((file) => (
                <div
                  key={file.path}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">
                      {file.path}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                    {formatBytes(file.bytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
