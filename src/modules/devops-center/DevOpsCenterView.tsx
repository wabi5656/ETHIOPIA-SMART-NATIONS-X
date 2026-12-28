import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Boxes,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileArchive,
  FolderOpen,
  GitBranch,
  Github,
  Loader2,
  Play,
  RefreshCw,
  Rocket,
  Server,
  ShieldCheck,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';
import {
  exportFlattenedZipForGitHub,
  getActiveZipPackage,
  ingestZipFile,
  runRetroactiveUpgradeAndAutoActivate,
  ZIP_RUNTIME_EVENT,
  type ZipPackageRecord,
} from '../../utils/zipRuntimeStore.ts';

interface DevOpsStatusResponse {
  checkedAt: string;
  projectName: string;
  node: {
    installed: boolean;
    version: string;
    platform: string;
    arch: string;
    uptimeSeconds: number;
    rssMb: number;
    heapUsedMb: number;
    scripts: string[];
    distBuilt: boolean;
  };
  docker: {
    installed: boolean;
    version: string | null;
    composeAvailable: boolean;
    composeVersion: string | null;
  };
  git: {
    installed: boolean;
    version: string | null;
  };
  server: {
    port: number;
    nodeEnv: string;
    database: {
      mode?: string;
      connected?: boolean;
      persistence?: string;
      detail?: string;
    };
  };
  infraFiles: {
    dockerfile: boolean;
    frontendDockerfile: boolean;
    dockerCompose: boolean;
    dockerignore: boolean;
    gitignore: boolean;
    envExample: boolean;
    ciWorkflow: boolean;
    deployWorkflow: boolean;
    androidWorkflow: boolean;
    autoDeployScript: boolean;
    distBuilt: boolean;
  };
  readiness: {
    passed: number;
    total: number;
    scorePct: number;
  };
  deployWebhookConfigured: boolean;
}

interface DevOpsCenterViewProps {
  onNavigate?: (mod: ModuleKey) => void;
  authToken?: string | null;
  isAdmin?: boolean;
  onRequestAuth?: () => void;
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

function formatUptime(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function sanitizeShellArg(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._ -]+/g, '').trim() || 'ZIP_V9.zip';
}

const INFRA_LABELS: Array<{ key: keyof DevOpsStatusResponse['infraFiles']; label: string }> = [
  { key: 'dockerfile', label: 'Dockerfile' },
  { key: 'frontendDockerfile', label: 'frontend.Dockerfile' },
  { key: 'dockerCompose', label: 'docker-compose.yml' },
  { key: 'dockerignore', label: '.dockerignore' },
  { key: 'gitignore', label: '.gitignore' },
  { key: 'envExample', label: '.env.example' },
  { key: 'ciWorkflow', label: '.github/workflows/ci.yml' },
  { key: 'deployWorkflow', label: '.github/workflows/deploy.yml' },
  { key: 'androidWorkflow', label: '.github/workflows/android-apk.yml' },
  { key: 'autoDeployScript', label: 'scripts/auto-deploy.sh' },
  { key: 'distBuilt', label: 'dist/index.html (Built)' },
];

export const DevOpsCenterView: React.FC<DevOpsCenterViewProps> = ({
  onNavigate,
  authToken,
  isAdmin = false,
  onRequestAuth,
}) => {
  const [tab, setTab] = useState<'pipeline' | 'nodejs' | 'docker'>('pipeline');
  const [status, setStatus] = useState<DevOpsStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState('');

  const [activePkg, setActivePkg] = useState<ZipPackageRecord | null>(null);
  const [ingesting, setIngesting] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [pipelineMsg, setPipelineMsg] = useState<{ text: string; warn?: boolean } | null>(null);

  const [verifyingBuild, setVerifyingBuild] = useState(false);
  const [buildResult, setBuildResult] = useState<{
    ok: boolean;
    durationMs?: number;
    output: string;
  } | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [scanningPast, setScanningPast] = useState(false);
  const zipInputId = useRef(`devops-zip-${Math.random().toString(36).slice(2, 7)}`).current;

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setStatusError('');
    try {
      const res = await fetch('/api/system/devops/status');
      const data = (await res.json()) as DevOpsStatusResponse & { error?: string };
      if (!res.ok) {
        setStatusError(data.error || `Failed to read runtime status (HTTP ${res.status}).`);
      } else {
        setStatus(data);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Network error reading DevOps status.');
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadActivePkg = useCallback(async () => {
    const pkg = await getActiveZipPackage();
    setActivePkg(pkg);
  }, []);

  useEffect(() => {
    void loadStatus();
    void loadActivePkg();
    const onZipUpdated = () => {
      void loadActivePkg();
    };
    window.addEventListener(ZIP_RUNTIME_EVENT, onZipUpdated);
    return () => window.removeEventListener(ZIP_RUNTIME_EVENT, onZipUpdated);
  }, [loadStatus, loadActivePkg]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Visual confirmation fallback
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleAutoExtractZip = async (file: File | undefined) => {
    if (!file) return;
    setIngesting(true);
    setPipelineMsg(null);
    try {
      const pkg = await ingestZipFile(file, { activate: true });
      setActivePkg(pkg);
      const flattenedNote = pkg.strippedRootFolder
        ? ` Folder "${pkg.strippedRootFolder}/" was flattened to repo root automatically.`
        : '';
      const dockerNote =
        pkg.hasDockerfile || pkg.hasDockerCompose
          ? ` Docker config detected (${[
              pkg.hasDockerfile ? 'Dockerfile' : '',
              pkg.hasDockerCompose ? 'docker-compose' : '',
            ]
              .filter(Boolean)
              .join(' + ')}).`
          : '';
      setPipelineMsg({
        text: `Auto-extracted "${pkg.name}" (${pkg.fileCount} files).${flattenedNote}${dockerNote}`,
      });
    } catch (err) {
      setPipelineMsg({
        text: `Could not auto-extract ZIP: ${err instanceof Error ? err.message : 'Invalid archive'}`,
        warn: true,
      });
    } finally {
      setIngesting(false);
    }
  };

  const handleExportGitHubZip = async () => {
    if (!activePkg) return;
    setExportingZip(true);
    setPipelineMsg(null);
    try {
      const res = await exportFlattenedZipForGitHub(activePkg);
      setPipelineMsg({
        text: `Downloaded ${res.filename} (${res.fileCount} safe files included, ${res.excludedCount} secret/build file(s) excluded).`,
      });
    } catch (err) {
      setPipelineMsg({
        text: `Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setExportingZip(false);
    }
  };

  const handleVerifyBuild = async () => {
    if (!authToken || !isAdmin) {
      if (onRequestAuth) onRequestAuth();
      return;
    }
    setVerifyingBuild(true);
    setBuildResult(null);
    try {
      const res = await fetch('/api/system/devops/verify-build', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        durationMs?: number;
        output?: string;
        error?: string;
      };
      setBuildResult({
        ok: Boolean(res.ok && data.ok),
        durationMs: data.durationMs,
        output: data.output || data.error || `HTTP ${res.status}`,
      });
    } catch (err) {
      setBuildResult({
        ok: false,
        output: err instanceof Error ? err.message : 'Network error during build check.',
      });
    } finally {
      setVerifyingBuild(false);
    }
  };

  const handleRetroScan = async () => {
    setScanningPast(true);
    setPipelineMsg(null);
    try {
      const report = await runRetroactiveUpgradeAndAutoActivate({ forceReprocess: true });
      await loadActivePkg();
      setPipelineMsg({
        text: `Retroactive upgrade complete: scanned ${report.scannedCount} past/current package(s), upgraded ${report.upgradedCount}, flattened ${report.flattenedCount} folder(s)${
          report.autoActivatedName ? `, auto-started "${report.autoActivatedName}"` : ''
        }.`,
      });
    } catch (err) {
      setPipelineMsg({
        text: `Scan failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        warn: true,
      });
    } finally {
      setScanningPast(false);
    }
  };

  const targetZipName = sanitizeShellArg(activePkg?.filename || 'ZIP V9.zip');
  const autoDeployCmd = `bash scripts/auto-deploy.sh "${targetZipName}"`;
  const fullAutoPipelineCmd = `AUTO_PUSH_GITHUB=true AUTO_DEPLOY_DOCKER=true bash scripts/auto-deploy.sh "${targetZipName}"`;
  const scanPastZipsCmd = 'bash scripts/auto-deploy.sh --scan incoming/';
  const watchFutureZipsCmd = 'AUTO_PUSH_GITHUB=true AUTO_DEPLOY_DOCKER=true bash scripts/auto-deploy.sh --watch incoming/';
  const dockerUpCmd = 'docker compose config --quiet && docker compose up -d --build';
  const dockerLogsCmd = 'docker compose logs -f --tail=100';
  const dockerBuildCmd = 'docker build -t esnx-app:local .';
  const nodeBuildCmd = 'npm install && npm run lint && npm run build';

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-900 via-[#0f2942] to-[#0b5c55] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              <Boxes className="h-3.5 w-3.5" />
              <span>Node.js · Docker · Auto Build &amp; Deploy</span>
            </span>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight sm:text-2xl">
              Automated ZIP → GitHub → Build → Server Center
            </h2>
            <p className="mt-1 text-xs text-slate-200 sm:text-sm">
              ZIP akka fe&apos;ameen ofumaan Extract fi Flatten (e.g. <code className="font-mono">UEMS_GLOBAL_EDITION V9/</code> → root) godhi, GitHub-Root ZIP qopheessi, fi haala Node.js, Docker fi Server qoradhu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loadingStatus}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Refresh Live Status</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {loadingStatus ? '…' : status?.node.version || 'N/A'}
            </b>
            <span className="text-[11px] text-slate-200">Node.js Runtime</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg">
              {loadingStatus ? '…' : status?.docker.installed ? 'READY' : 'EXTERNAL HOST'}
            </b>
            <span className="text-[11px] text-slate-200">Docker Engine</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {loadingStatus ? '…' : status ? `${status.readiness.passed}/${status.readiness.total}` : '—'}
            </b>
            <span className="text-[11px] text-slate-200">Deploy Config Files</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {status ? `${status.readiness.scorePct}%` : '…'}
            </b>
            <span className="text-[11px] text-slate-200">Pipeline Readiness</span>
          </div>
        </div>
      </section>

      {statusError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {statusError}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[
          { id: 'pipeline' as const, label: 'Auto Pipeline (ZIP → GitHub → Server)', icon: Rocket },
          { id: 'nodejs' as const, label: 'Node.js Runtime & Build Check', icon: Terminal },
          { id: 'docker' as const, label: 'Docker & Server Deployment', icon: Server },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: AUTO PIPELINE */}
      {tab === 'pipeline' && (
        <div className="space-y-6">
          {/* 5-Stage Pipeline Overview */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              End-to-End Automated Pipeline Stages
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-5">
              {[
                { step: '1', title: 'Auto-Extract ZIP', desc: 'Unzips safely on upload (blocks path traversal)', done: Boolean(activePkg) },
                { step: '2', title: 'Flatten Folder', desc: 'Strips nested wrapper (e.g. UEMS_GLOBAL_EDITION V9/)', done: Boolean(activePkg) },
                { step: '3', title: 'GitHub Update', desc: 'Clean root ZIP export + auto-push script', done: Boolean(status?.infraFiles.ciWorkflow) },
                { step: '4', title: 'Node & Docker Build', desc: 'TypeScript check, Vite build & Dockerfile build', done: Boolean(status?.infraFiles.dockerfile && status?.infraFiles.deployWorkflow) },
                { step: '5', title: 'Server Deploy', desc: 'Health-checked Compose up or HTTPS webhook', done: Boolean(status?.deployWebhookConfigured) },
              ].map((s) => (
                <div
                  key={s.step}
                  className={`rounded-xl border p-3 text-xs ${
                    s.done
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      STAGE {s.step}
                    </span>
                    {s.done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <span className="font-mono text-[10px] text-slate-500">HOST</span>
                    )}
                  </div>
                  <p className="mt-1 font-bold text-slate-900 dark:text-slate-100">{s.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{s.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Auto-Extract ZIP Dropzone */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Upload className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Drop Any Project ZIP (Auto-Extract &amp; Flatten)</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Fakkeenyaaf <code className="font-mono">ZIP V9.zip</code> asitti fe&apos;i — systemichi ofumaan Extract godha, folder keessaa (fkn <code className="font-mono">UEMS_GLOBAL_EDITION V9/</code>) gara root tti qopheessa, akkasumas GitHub-Root ZIP qulqulluu ni uuma.
            </p>

            <input
              id={zipInputId}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream,multipart/x-zip"
              className="sr-only"
              onChange={(e) => {
                void handleAutoExtractZip(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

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
                void handleAutoExtractZip(e.dataTransfer.files?.[0]);
              }}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center text-xs transition ${
                dragActive
                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30'
                  : 'border-emerald-300 bg-emerald-50/30 hover:bg-emerald-50/70 dark:border-emerald-800 dark:bg-slate-950/60'
              }`}
            >
              {ingesting ? (
                <>
                  <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Auto-extracting &amp; flattening wrapper folder…
                  </span>
                </>
              ) : (
                <>
                  <FolderOpen className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Tap or Drop ZIP Archive Here (e.g. ZIP V9.zip)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Auto-extracts locally, detects Dockerfile/package.json, and strips nested wrapper folders automatically.
                  </span>
                </>
              )}
            </label>

            {pipelineMsg && (
              <div
                className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                  pipelineMsg.warn
                    ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                }`}
              >
                {pipelineMsg.text}
              </div>
            )}

            {activePkg && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Active Extracted Package
                    </p>
                    <h4 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                      {activePkg.name} ({activePkg.filename})
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {activePkg.detectedStack} · {activePkg.fileCount} files · {formatBytes(activePkg.totalUncompressedBytes)}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
                      {activePkg.strippedRootFolder && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-blue-900 dark:bg-blue-950 dark:text-blue-200">
                          Flattened: {activePkg.strippedRootFolder}/ → /
                        </span>
                      )}
                      {activePkg.hasDockerfile && (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                          Dockerfile Ready
                        </span>
                      )}
                      {activePkg.hasDockerCompose && (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
                          docker-compose Ready
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={exportingZip}
                      onClick={() => void handleExportGitHubZip()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {exportingZip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      <span>Download GitHub-Root ZIP</span>
                    </button>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('app-update')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Play className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Run Live in Update</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Automated Script Runner Commands */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                  <Terminal className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>One-Command Auto Deploy &amp; Watch (Past · Current · Future)</span>
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Use <code className="font-mono">--scan</code> to process every past ZIP in chronological order, or <code className="font-mono">--watch</code> so every future ZIP dropped into <code className="font-mono">incoming/</code> auto-extracts, builds, pushes to GitHub, and deploys.
                </p>
              </div>
              <button
                type="button"
                disabled={scanningPast}
                onClick={() => void handleRetroScan()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173b5e] disabled:opacity-50"
              >
                {scanningPast ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>{scanningPast ? 'Scanning…' : 'Scan & Upgrade Past Uploads'}</span>
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
              {[
                { id: 'sh-verify', title: '1. Auto Extract + Flatten + Build Verify (Single ZIP)', cmd: autoDeployCmd },
                { id: 'sh-full', title: '2. Full Auto (GitHub Push + Docker Server Deploy)', cmd: fullAutoPipelineCmd },
                { id: 'sh-scan', title: '3. Retroactive Batch: Process ALL Past ZIPs in incoming/', cmd: scanPastZipsCmd },
                { id: 'sh-watch', title: '4. Auto-Watch: Handle ALL Past + Future ZIPs Automatically', cmd: watchFutureZipsCmd },
              ].map((block) => (
                <div key={block.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <strong className="text-xs text-slate-900 dark:text-slate-100">{block.title}</strong>
                    <button
                      type="button"
                      onClick={() => void handleCopy(block.id, block.cmd)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {copiedId === block.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === block.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                    {block.cmd}
                  </pre>
                </div>
              ))}
            </div>
            <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
              <strong>Security Guarantee:</strong> <code className="font-mono">scripts/auto-deploy.sh</code> and <code className="font-mono">.github/workflows/deploy.yml</code> block path traversal, <code className="font-mono">.env</code> secrets, keystores, and live <code className="font-mono">data/</code> records automatically before building or pushing.
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: NODE.JS */}
      {tab === 'nodejs' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                  <Terminal className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>Live Node.js Environment</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {status?.projectName || 'Loading…'} · Checked {status ? new Date(status.checkedAt).toLocaleTimeString() : '…'}
                </p>
              </div>
              <button
                type="button"
                disabled={verifyingBuild}
                onClick={() => void handleVerifyBuild()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {verifyingBuild ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                <span>{verifyingBuild ? 'Checking TypeScript…' : isAdmin ? 'Verify TypeScript Build' : 'Sign In (Admin) to Verify Build'}</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'Node Version', value: status?.node.version || '—' },
                { label: 'Platform / Arch', value: status ? `${status.node.platform}/${status.node.arch}` : '—' },
                { label: 'Uptime', value: status ? formatUptime(status.node.uptimeSeconds) : '—' },
                { label: 'Memory (RSS)', value: status ? `${status.node.rssMb} MB` : '—' },
                { label: 'Heap Used', value: status ? `${status.node.heapUsedMb} MB` : '—' },
                { label: 'dist/ Build', value: status?.node.distBuilt ? 'BUILT' : 'NOT BUILT' },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <span className="block text-[10px] uppercase tracking-wider text-slate-500">{stat.label}</span>
                  <b className="mt-0.5 block font-mono text-xs text-slate-900 dark:text-slate-100">{stat.value}</b>
                </div>
              ))}
            </div>

            {buildResult && (
              <div
                className={`mt-4 rounded-xl border p-3 text-xs ${
                  buildResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-red-200 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    {buildResult.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
                    <span>{buildResult.ok ? 'TypeScript Build Check Passed' : 'TypeScript Check Reported Issues'}</span>
                  </span>
                  {typeof buildResult.durationMs === 'number' && (
                    <span className="font-mono text-[11px]">{(buildResult.durationMs / 1000).toFixed(2)}s</span>
                  )}
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                  {buildResult.output}
                </pre>
              </div>
            )}

            <div className="mt-4">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Available package.json Scripts</h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(status?.node.scripts || []).map((scriptName) => (
                  <span
                    key={scriptName}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    npm run {scriptName}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-2 flex items-center justify-between gap-2">
                <strong className="text-xs">Node.js Production Build Command</strong>
                <button
                  type="button"
                  onClick={() => void handleCopy('node-build', nodeBuildCmd)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                >
                  {copiedId === 'node-build' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId === 'node-build' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                {nodeBuildCmd}
              </pre>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DOCKER & SERVER */}
      {tab === 'docker' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">Docker Engine</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                {status?.docker.installed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Server className="h-4 w-4 text-amber-600" />
                )}
                <span>{status?.docker.installed ? 'Installed on Host' : 'Run on Docker Host'}</span>
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                {status?.docker.version || 'Docker CLI not present in this preview container.'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">Docker Compose &amp; Git</p>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                Compose: {status?.docker.composeAvailable ? 'Available' : 'External'} · Git: {status?.git.installed ? 'Installed' : 'External'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                {status?.git.version || 'Git CLI not present in this preview container.'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">Active Server &amp; Webhook</p>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                Port {status?.server.port || 3000} · {status?.server.nodeEnv || 'development'}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Deploy Webhook Secret: {status?.deployWebhookConfigured ? 'Configured' : 'Not set (GitHub Actions secret)'}
              </p>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Infrastructure &amp; CI/CD Files Readiness</span>
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {INFRA_LABELS.map((item) => {
                const ok = Boolean(status?.infraFiles[item.key]);
                return (
                  <div
                    key={item.key}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 font-mono text-[11px] ${
                      ok
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                    }`}
                  >
                    {ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <XCircle className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <GitBranch className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Docker Build &amp; Server Deploy Commands</span>
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
              {[
                { id: 'dk-up', title: 'Validate & Deploy Compose', cmd: dockerUpCmd },
                { id: 'dk-build', title: 'Standalone Docker Build', cmd: dockerBuildCmd },
                { id: 'dk-logs', title: 'Tail Server Logs', cmd: dockerLogsCmd },
              ].map((block) => (
                <div key={block.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <strong className="text-xs">{block.title}</strong>
                    <button
                      type="button"
                      onClick={() => void handleCopy(block.id, block.cmd)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                    >
                      {copiedId === block.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedId === block.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                    {block.cmd}
                  </pre>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Quick Cross-Navigation */}
      {onNavigate && (
        <section className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('zip-center')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileArchive className="h-3.5 w-3.5 text-emerald-700" />
            <span>ZIP Toolkit</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('github-center')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Github className="h-3.5 w-3.5 text-emerald-700" />
            <span>GitHub Center</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('app-update')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5 text-emerald-700" />
            <span>Update Center</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('server-status')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Server className="h-3.5 w-3.5 text-emerald-700" />
            <span>Server Status</span>
          </button>
        </section>
      )}
    </div>
  );
};
