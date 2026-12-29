import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  GitBranch,
  Github,
  KeyRound,
  Lock,
  RefreshCw,
  Server,
  Shield,
  ShieldCheck,
  Terminal,
  Upload,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';

interface SourceManifest {
  projectName: string;
  archiveFilename: string;
  githubArchiveFilename?: string;
  fileCount: number;
  sourceFileCount: number;
  totalUncompressedBytes: number;
  githubRootReadiness?: Array<{ path: string; present: boolean }>;
  excludedForSecurity: string[];
  categories: Array<{ name: string; count: number; bytes: number }>;
}

interface GitHubCenterViewProps {
  onNavigate?: (mod: ModuleKey) => void;
  isOnline?: boolean;
}

const GITHUB_SETTINGS_KEY = 'esnx_github_center_config_v1';
const GITHUB_CHECKLIST_KEY = 'esnx_github_checklist_v1';
const DEFAULT_REPO_URL = 'https://github.com/wabi5656/ETHIOPIA-SMART-NATIONS-X';
const GITHUB_REPO_RE = /^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

const CRUCIAL_CHECKLIST = [
  {
    id: 'no-env',
    title: 'Never commit .env or real passwords / API keys',
    detail: 'Keep .env.example only; put real secrets in GitHub Actions Secrets or Render/Cloud Env Vars.',
  },
  {
    id: 'no-data',
    title: 'Keep live student records (data/) out of GitHub',
    detail: 'data/uems-store.json and .bak backups are automatically ignored by .gitignore and ZIP export.',
  },
  {
    id: 'root-layout',
    title: 'Verify package.json, Dockerfile & frontend.Dockerfile at repo root',
    detail: 'Use the GitHub-Root ZIP download so every config file lands directly at the top level of your repository.',
  },
  {
    id: 'ci-green',
    title: 'Run typecheck & production build before pushing',
    detail: 'The bundled .github/workflows/ci.yml automatically validates TypeScript, Vite build, and secret hygiene on every push.',
  },
  {
    id: 'owner-2fa',
    title: 'Enable Two-Factor Authentication (2FA) on GitHub',
    detail: 'Protect your owner repository and enable main-branch protection so nobody can force-push over your code.',
  },
  {
    id: 'deploy-secrets',
    title: 'Set production secrets on your hosting server',
    detail: 'Configure DATABASE_URL, UEMS_ADMIN_PASSCODE, ESNX_OWNER_SETUP_TOKEN, JWT_SECRET, and REFRESH_SECRET in hosting Secrets.',
  },
  {
    id: 'apk-secrets',
    title: 'Add Android signing secrets only inside GitHub Actions Secrets',
    detail: 'Required only if building signed release APKs via .github/workflows/android-apk.yml.',
  },
];

const HARDENED_GITIGNORE = `node_modules/
build/
dist/
dev-dist/
coverage/
tmp/
.cache/
data/
*.bak
*.sqlite
*.sqlite3
.env*
!.env.example
*.pem
*.key
*.p12
*.pfx
*.keystore
*.jks
google-services.json
firebase-adminsdk*.json
service-account*.json
service_account*.json
*.log
.DS_Store`;

const CI_WORKFLOW_YAML = `name: ESN-X CI & Security Gate

on:
  push:
    branches: [main, master]
  pull_request:
    branches: [main, master]

permissions:
  contents: read

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Block committed secrets or live data
        run: |
          if git ls-files | grep -E '(^|/)\\.env($|\\.)' | grep -v '\\.env\\.example$'; then exit 1; fi
          if git ls-files | grep -E '^data/'; then exit 1; fi
          if git ls-files | grep -E '\\.(pem|key|keystore|jks|p12|pfx)$'; then exit 1; fi
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - run: npm run lint
      - run: npm run build`;

const REQUIRED_SECRET_KEYS = [
  'DATABASE_URL',
  'UEMS_ADMIN_PASSCODE',
  'ESNX_OWNER_SETUP_TOKEN',
  'ESNX_OWNER_USERNAME',
  'ESNX_OWNER_EMAIL',
  'SESSION_SECRET',
  'JWT_SECRET',
  'REFRESH_SECRET',
  'UEMS_FIELD_ENCRYPTION_KEY',
  'UEMS_NID_HMAC_PEPPER',
  'GEMINI_API_KEY (optional)',
  'SMTP_HOST / SMTP_USERNAME / SMTP_PASSWORD (optional)',
];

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

function normalizeGitHubUrl(raw: string): string {
  return raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
}

export const GitHubCenterView: React.FC<GitHubCenterViewProps> = ({
  onNavigate,
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true,
}) => {
  const [repoInput, setRepoInput] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GITHUB_SETTINGS_KEY) || '{}') as { repoUrl?: string };
      if (saved.repoUrl && GITHUB_REPO_RE.test(saved.repoUrl)) return saved.repoUrl;
    } catch {
      // Ignore invalid local preference
    }
    return DEFAULT_REPO_URL;
  });
  const [branchInput, setBranchInput] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GITHUB_SETTINGS_KEY) || '{}') as { branch?: string };
      if (saved.branch && /^[A-Za-z0-9._/-]+$/.test(saved.branch)) return saved.branch;
    } catch {
      // Ignore invalid local preference
    }
    return 'main';
  });
  const [savedNotice, setSavedNotice] = useState<{ text: string; warn?: boolean } | null>(null);
  const [manifest, setManifest] = useState<SourceManifest | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [downloadingRootZip, setDownloadingRootZip] = useState(false);
  const [downloadingFullZip, setDownloadingFullZip] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [templateTab, setTemplateTab] = useState<'gitignore' | 'ci' | 'secrets'>('gitignore');

  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(GITHUB_CHECKLIST_KEY) || '{}') as Record<string, boolean>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const cleanRepoUrl = useMemo(() => {
    const normalized = normalizeGitHubUrl(repoInput);
    return GITHUB_REPO_RE.test(normalized) ? normalized : DEFAULT_REPO_URL;
  }, [repoInput]);

  const cleanBranch = useMemo(() => {
    const trimmed = branchInput.trim();
    return /^[A-Za-z0-9._/-]+$/.test(trimmed) ? trimmed : 'main';
  }, [branchInput]);

  const loadManifest = async () => {
    setLoadingManifest(true);
    try {
      const res = await fetch('/api/system/source-manifest');
      if (res.ok) {
        const data = (await res.json()) as SourceManifest;
        setManifest(data);
      }
    } finally {
      setLoadingManifest(false);
    }
  };

  useEffect(() => {
    void loadManifest();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(GITHUB_CHECKLIST_KEY, JSON.stringify(checkedItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [checkedItems]);

  const handleSaveRepoConfig = () => {
    const normalized = normalizeGitHubUrl(repoInput);
    if (!GITHUB_REPO_RE.test(normalized)) {
      setSavedNotice({
        text: 'Enter a valid GitHub repository URL such as https://github.com/username/repo-name.',
        warn: true,
      });
      return;
    }
    const nextBranch = cleanBranch;
    try {
      localStorage.setItem(
        GITHUB_SETTINGS_KEY,
        JSON.stringify({ repoUrl: normalized, branch: nextBranch }),
      );
    } catch {
      // Ignore quota errors
    }
    setRepoInput(normalized);
    setBranchInput(nextBranch);
    setSavedNotice({ text: `Saved target repository: ${normalized} (${nextBranch}).` });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback visual feedback
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleDownloadArchive = async (kind: 'github' | 'full') => {
    const isGithub = kind === 'github';
    if (isGithub) setDownloadingRootZip(true);
    else setDownloadingFullZip(true);
    setDownloadMsg(null);
    try {
      const endpoint = isGithub ? '/api/system/github-root-zip' : '/api/system/source-zip';
      const fallbackName = isGithub
        ? 'ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip'
        : 'ETHIOPIA-SMART-NATIONS-X-source.zip';
      const res = await fetch(endpoint);
      if (!res.ok) {
        setDownloadMsg({ text: `Download failed (HTTP ${res.status}).`, warn: true });
        return;
      }
      const blob = await res.blob();
      const filename = isGithub
        ? manifest?.githubArchiveFilename || fallbackName
        : manifest?.archiveFilename || fallbackName;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setDownloadMsg({
        text: `Downloaded ${filename} (${formatBytes(blob.size)}) — ready to upload directly to ${cleanRepoUrl}.`,
      });
    } catch (err) {
      setDownloadMsg({
        text: `Could not download archive: ${err instanceof Error ? err.message : 'Network error'}`,
        warn: true,
      });
    } finally {
      if (isGithub) setDownloadingRootZip(false);
      else setDownloadingFullZip(false);
    }
  };

  const readinessItems = manifest?.githubRootReadiness || [];
  const presentCount = readinessItems.filter((r) => r.present).length;
  const completedChecks = CRUCIAL_CHECKLIST.filter((item) => checkedItems[item.id]).length;

  const firstUploadCommands = [
    'unzip ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip -d esn-x',
    'cd esn-x',
    'git init -b ' + cleanBranch,
    'git status --short  # confirm NO .env or data/ appears',
    'git add .',
    'git commit -m "Initial upload: Ethiopia Smart Nations X"',
    `git remote add origin ${cleanRepoUrl}.git`,
    `git push -u origin ${cleanBranch}`,
  ].join('\n');

  const updateRepoCommands = [
    `git checkout ${cleanBranch}`,
    `git pull --rebase origin ${cleanBranch}`,
    'npm run lint && npm run build',
    'git status --short',
    'git add .',
    'git commit -m "Update: Ethiopia Smart Nations X"',
    `git push origin ${cleanBranch}`,
  ].join('\n');

  const releaseTagCommands = [
    'git tag -a v1.0.0 -m "ESN-X Production Release v1.0.0"',
    'git push origin v1.0.0',
  ].join('\n');

  const safetyCheckCommand = `git ls-files | grep -E '(^|/)\\.env($|\\.)|^data/|\\.(pem|key|keystore|jks)$' | grep -v '\\.env\\.example$' || echo "CLEAN: No secrets or live data tracked"`;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-900 via-[#0f2942] to-[#0b5c55] p-5 text-white shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              <Github className="h-3.5 w-3.5" />
              <span>GitHub Center · Upload, CI/CD &amp; Security</span>
            </span>
            <h2 className="mt-2.5 text-xl font-bold tracking-tight sm:text-2xl">
              Upload Everything Safely to GitHub
            </h2>
            <p className="mt-1 text-xs text-slate-200 sm:text-sm">
              Koodii application kanaa hunda, Dockerfile, workflow CI, fi qajeelfama nageenyaa GitHub irratti salphaatti fe&apos;i — <code className="font-mono">.env</code> fi daataan barattootaa <code className="font-mono">data/</code> akka hin baane ofumaan eegama.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingRootZip || !isOnline}
              onClick={() => void handleDownloadArchive('github')}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-md transition hover:bg-amber-200 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              <span>{downloadingRootZip ? 'Packaging…' : 'Download GitHub-Root ZIP'}</span>
            </button>
            <a
              href={cleanRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 sm:text-sm"
            >
              <Github className="h-4 w-4" />
              <span>Open GitHub Repo</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {loadingManifest ? '…' : `${presentCount}/${readinessItems.length || 0}`}
            </b>
            <span className="text-[11px] text-slate-200">Root Files Ready</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {loadingManifest ? '…' : manifest?.fileCount ?? '—'}
            </b>
            <span className="text-[11px] text-slate-200">Packaged Files</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg tabular-nums">
              {completedChecks}/{CRUCIAL_CHECKLIST.length}
            </b>
            <span className="text-[11px] text-slate-200">Crucial Checks Done</span>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 p-3">
            <b className="block font-mono text-lg">PROTECTED</b>
            <span className="text-[11px] text-slate-200">Secrets &amp; data/ Blocked</span>
          </div>
        </div>
      </section>

      {downloadMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            downloadMsg.warn
              ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
          }`}
        >
          {downloadMsg.text}
        </div>
      )}

      {/* Repository Link & Direct GitHub Quick Actions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <GitBranch className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <span>Target GitHub Repository &amp; Quick Upload Links</span>
          </h3>
          <button
            type="button"
            disabled={downloadingFullZip || !isOnline}
            onClick={() => void handleDownloadArchive('full')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <FileArchive className="h-3.5 w-3.5" />
            <span>{downloadingFullZip ? 'Packaging…' : 'Full Source ZIP'}</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <input
            type="url"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="https://github.com/username/repo-name"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-7 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={branchInput}
            onChange={(e) => setBranchInput(e.target.value)}
            placeholder="main"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={handleSaveRepoConfig}
            className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 sm:col-span-2"
          >
            Save Repo
          </button>
        </div>

        {savedNotice && (
          <p
            className={`mt-2 text-xs font-medium ${
              savedNotice.warn ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {savedNotice.text}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Repo Home', href: cleanRepoUrl, icon: Github },
            { label: 'Upload Files', href: `${cleanRepoUrl}/upload/${encodeURIComponent(cleanBranch)}`, icon: Upload },
            { label: 'Actions (CI/APK)', href: `${cleanRepoUrl}/actions`, icon: RefreshCw },
            { label: 'Releases', href: `${cleanRepoUrl}/releases`, icon: FileArchive },
            { label: 'Secrets', href: `${cleanRepoUrl}/settings/secrets/actions`, icon: KeyRound },
            { label: 'Mobile Developer Studio', href: 'https://github.com/codespaces/new?repo=wabi5656/ETHIOPIA-SMART-NATIONS-X', icon: Terminal },
            { label: 'Quick Code Editor', href: 'https://github.dev/wabi5656/ETHIOPIA-SMART-NATIONS-X', icon: Code2 },
            { label: 'New Repo', href: 'https://github.com/new', icon: GitBranch },
          ].map((link) => {
            const Icon = link.icon;
            return (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-emerald-950/30"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="truncate">{link.label}</span>
              </a>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
        <div className="flex items-start gap-3">
          <Terminal className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Develop ESN-X from your phone</h3>
            <p className="mt-1 text-xs leading-5 text-slate-700 dark:text-slate-300">
              Open Mobile Developer Studio to edit the real GitHub project in a cloud computer, or Quick Code Editor for lightweight file edits. Sign in to the GitHub account that owns this repository. Save and commit your changes to the main branch (or open a pull request); GitHub Actions will validate and publish supported builds. Codespaces availability and billing depend on your GitHub account.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href="https://github.com/codespaces/new?repo=wabi5656/ETHIOPIA-SMART-NATIONS-X" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">
                <Terminal className="h-4 w-4" /> Open Mobile Developer Studio
              </a>
              <a href="https://github.dev/wabi5656/ETHIOPIA-SMART-NATIONS-X" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                <Code2 className="h-4 w-4" /> Quick Code Editor
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Main Grid: Live Readiness Audit + Crucial Checklist */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Crucial Pre-Upload Checklist</span>
            </h3>
            <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
              {completedChecks}/{CRUCIAL_CHECKLIST.length}
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {CRUCIAL_CHECKLIST.map((item) => {
              const checked = Boolean(checkedItems[item.id]);
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition ${
                    checked
                      ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                  />
                  <div>
                    <strong className="block text-slate-900 dark:text-slate-100">{item.title}</strong>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">{item.detail}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Live GitHub Root Readiness Audit</span>
            </h3>
            <button
              type="button"
              onClick={() => void loadManifest()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Re-scan</span>
            </button>
          </div>

          {loadingManifest ? (
            <p className="mt-4 text-xs text-slate-500">Scanning workspace files…</p>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {readinessItems.map((item) => (
                  <div
                    key={item.path}
                    className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[11px] ${
                      item.present
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                        : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.path}</span>
                  </div>
                ))}
              </div>
              {manifest && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <strong className="inline-flex items-center gap-1 text-slate-800 dark:text-slate-200">
                    <Lock className="h-3 w-3 text-emerald-700" />
                    Automatically Excluded from GitHub ZIP:
                  </strong>
                  <p className="mt-1">{manifest.excludedForSecurity.join(' · ')}</p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Copyable Git Commands */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
          <Terminal className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <span>Copy-Paste GitHub Upload &amp; Sync Commands</span>
        </h3>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[
            { id: 'cmd-first', title: '1. First-Time Upload (New Repository)', cmd: firstUploadCommands },
            { id: 'cmd-update', title: '2. Update Existing Repository', cmd: updateRepoCommands },
            { id: 'cmd-tag', title: '3. Create Release Tag', cmd: releaseTagCommands },
            { id: 'cmd-safe', title: '4. Pre-Push Secret Leak Check', cmd: safetyCheckCommand },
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
              <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                {block.cmd}
              </pre>
            </div>
          ))}
        </div>
      </section>

      {/* Crucial Templates */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <Shield className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <span>Crucial Repository Templates (Already Applied in Workspace)</span>
          </h3>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: 'gitignore' as const, label: '.gitignore' },
              { id: 'ci' as const, label: '.github/workflows/ci.yml' },
              { id: 'secrets' as const, label: 'Required Secrets' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTemplateTab(t.id)}
                className={`rounded-lg px-3 py-1.5 font-semibold ${
                  templateTab === t.id
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3">
          {templateTab === 'gitignore' ? (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCopy('tpl-ignore', HARDENED_GITIGNORE)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                >
                  {copiedId === 'tpl-ignore' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId === 'tpl-ignore' ? 'Copied' : 'Copy .gitignore'}</span>
                </button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3.5 font-mono text-[11px] text-emerald-300">
                {HARDENED_GITIGNORE}
              </pre>
            </div>
          ) : templateTab === 'ci' ? (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCopy('tpl-ci', CI_WORKFLOW_YAML)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                >
                  {copiedId === 'tpl-ci' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedId === 'tpl-ci' ? 'Copied' : 'Copy ci.yml'}</span>
                </button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3.5 font-mono text-[11px] text-emerald-300">
                {CI_WORKFLOW_YAML}
              </pre>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {REQUIRED_SECRET_KEYS.map((keyName) => (
                <div
                  key={keyName}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                >
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span className="truncate">{keyName}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Related App Navigation */}
      {onNavigate && (
        <section className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('zip-center')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileArchive className="h-3.5 w-3.5 text-emerald-700" />
            <span>Back to ZIP Toolkit</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('app-update')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5 text-emerald-700" />
            <span>Open Update Center</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('server-status')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Server className="h-3.5 w-3.5 text-emerald-700" />
            <span>Server Status</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Shield className="h-3.5 w-3.5 text-emerald-700" />
            <span>Security Center</span>
          </button>
        </section>
      )}
    </div>
  );
};
