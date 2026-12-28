import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  Bot,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  Download,
  FilePlus2,
  FolderGit2,
  HardDrive,
  Lock,
  Play,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import type { AuthState, Language } from '../../types/uems.ts';
import {
  buildZipArchive,
  DATABASE_SNIPPETS,
  runLocalOfflineAiTask,
  STUDIO_TEMPLATES,
  type StudioFile,
  type StudioProject,
} from '../../utils/offlineStudioTools.ts';

const STUDIO_STORAGE_KEY = 'esnx_offline_dev_studio_projects_v1';

interface LocalToolchainItem {
  id: string;
  name: string;
  category: string;
  installedOnHost: boolean;
  versionOrNote: string;
  offlineCapable: boolean;
  freeOpenSource: boolean;
  installHint: string;
}

interface EnvProbePayload {
  studioName: string;
  hostPlatform: string;
  internetRequiredForCoreStudio: boolean;
  subscriptionRequired: boolean;
  tools: LocalToolchainItem[];
  ollama: { running: boolean; models: string[]; detail: string };
}

interface SqliteResultItem {
  statement: string;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  rowcount?: number;
}

interface OfflineDevStudioViewProps {
  auth: AuthState;
  token: string | null;
  lang: Language;
  offlineSimulated: boolean;
  onRequestAuth: () => void;
}

type StudioTab = 'ide' | 'software' | 'database' | 'ai' | 'security' | 'export';

function createInitialProject(): StudioProject {
  const first = STUDIO_TEMPLATES[0];
  return {
    id: 'offline-app-01',
    name: 'Oromia Offline App Studio Project',
    appCategory: first.category,
    updatedAt: new Date().toISOString(),
    files: first.files.map((f) => ({ ...f })),
    snapshots: [
      {
        id: 'snap-init',
        message: 'Initial offline Android Kotlin + Room scaffold',
        createdAt: new Date().toISOString(),
        fileCount: first.files.length,
      },
    ],
  };
}

function downloadBinary(filename: string, bytes: Uint8Array, mimeType: string) {
  const blob = new Blob([new Uint8Array(bytes)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadText(filename: string, text: string, mimeType = 'text/plain') {
  const bytes = new TextEncoder().encode(text);
  downloadBinary(filename, bytes, mimeType);
}

export const OfflineDevStudioView: React.FC<OfflineDevStudioViewProps> = ({
  token,
  lang,
  offlineSimulated,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [studioLang, setStudioLang] = useState<'en' | 'om'>(lang === 'om' ? 'om' : 'en');
  const [activeTab, setActiveTab] = useState<StudioTab>('ide');

  const [projects, setProjects] = useState<StudioProject[]>(() => {
    try {
      const raw = window.localStorage.getItem(STUDIO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StudioProject[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fall through cleanly
    }
    return [createInitialProject()];
  });

  const [activeProjectId, setActiveProjectId] = useState<string>(() => projects[0]?.id || 'offline-app-01');
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId],
  );
  const [activeFilePath, setActiveFilePath] = useState<string>(() => activeProject?.files[0]?.path || '');
  const activeFile = useMemo(
    () => activeProject?.files.find((f) => f.path === activeFilePath) || activeProject?.files[0] || null,
    [activeProject, activeFilePath],
  );

  const [newFileName, setNewFileName] = useState('');
  const [snapshotMsg, setSnapshotMsg] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // Software & Compiler Host Probe
  const [envInfo, setEnvInfo] = useState<EnvProbePayload | null>(null);
  const [envLoading, setEnvLoading] = useState(false);
  const [syntaxResult, setSyntaxResult] = useState<{ valid?: boolean; compiler?: string; output?: string } | null>(null);
  const [syntaxBusy, setSyntaxBusy] = useState(false);

  // Database Workbench
  const [dbFlavor, setDbFlavor] = useState<'sqlite' | 'postgresql' | 'mysql' | 'room'>('sqlite');
  const [sqlInput, setSqlInput] = useState(DATABASE_SNIPPETS.sqlite);
  const [sqlTables, setSqlTables] = useState<string[]>([]);
  const [sqlResults, setSqlResults] = useState<SqliteResultItem[]>([]);
  const [sqlError, setSqlError] = useState('');
  const [sqlBusy, setSqlBusy] = useState(false);

  // Local AI Assistant
  const [aiTask, setAiTask] = useState<'explain' | 'generate' | 'bugs' | 'debug' | 'docs'>('explain');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [ollamaModel, setOllamaModel] = useState('qwen2.5-coder:7b');
  const [ollamaBusy, setOllamaBusy] = useState(false);

  // Security local hash tool
  const [hashInput, setHashInput] = useState('');
  const [hashDigest, setHashDigest] = useState('');

  const isOm = studioLang === 'om';

  // Automatic local saving to browser localStorage (works 100% offline)
  useEffect(() => {
    try {
      window.localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore quota edge cases
    }
  }, [projects]);

  useEffect(() => {
    if (activeProject && !activeProject.files.some((f) => f.path === activeFilePath)) {
      setActiveFilePath(activeProject.files[0]?.path || '');
    }
  }, [activeProject, activeFilePath]);

  const updateActiveProject = (updater: (p: StudioProject) => StudioProject) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...updater(p), updatedAt: new Date().toISOString() } : p)),
    );
  };

  const handleLoadTemplate = (templateKey: string) => {
    const tpl = STUDIO_TEMPLATES.find((item) => item.key === templateKey);
    if (!tpl) return;
    const newId = `${tpl.key}-${Date.now().toString(36).slice(-4)}`;
    const nextProj: StudioProject = {
      id: newId,
      name: isOm ? tpl.labelOm : tpl.labelEn,
      appCategory: tpl.category,
      updatedAt: new Date().toISOString(),
      files: tpl.files.map((f) => ({ ...f })),
      snapshots: [
        {
          id: `snap-${Date.now()}`,
          message: `Created from ${tpl.key} template`,
          createdAt: new Date().toISOString(),
          fileCount: tpl.files.length,
        },
      ],
    };
    setProjects((prev) => [nextProj, ...prev]);
    setActiveProjectId(newId);
    setActiveFilePath(tpl.files[0]?.path || '');
    setStatusNotice(isOm ? 'Piroojektiin haaraan oflayiniitti uumameera.' : 'New offline project created & auto-saved locally.');
  };

  const handleFileContentChange = (nextContent: string) => {
    if (!activeFile) return;
    updateActiveProject((p) => ({
      ...p,
      files: p.files.map((f) => (f.path === activeFile.path ? { ...f, content: nextContent } : f)),
    }));
  };

  const handleAddFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFileName.trim().replace(/\.\./g, '').replace(/^\/+/, '');
    if (!cleaned || !activeProject) return;
    if (activeProject.files.some((f) => f.path === cleaned)) return;
    const ext = cleaned.split('.').pop()?.toLowerCase() || '';
    const langGuess: StudioFile['language'] =
      ext === 'py'
        ? 'python'
        : ext === 'cpp' || ext === 'cc' || ext === 'c' || ext === 'h'
          ? 'cpp'
          : ext === 'kt' || ext === 'kts'
            ? 'kotlin'
            : ext === 'html'
              ? 'html'
              : ext === 'css'
                ? 'css'
                : ext === 'sql'
                  ? 'sql'
                  : ext === 'xml'
                    ? 'xml'
                    : ext === 'md'
                      ? 'markdown'
                      : 'javascript';

    updateActiveProject((p) => ({
      ...p,
      files: [...p.files, { path: cleaned, language: langGuess, content: `// Created offline: ${cleaned}\n` }],
    }));
    setActiveFilePath(cleaned);
    setNewFileName('');
  };

  const handleDeleteFile = (filePath: string) => {
    if (!activeProject || activeProject.files.length <= 1) return;
    updateActiveProject((p) => ({
      ...p,
      files: p.files.filter((f) => f.path !== filePath),
    }));
  };

  const handleCreateSnapshot = () => {
    const msg = snapshotMsg.trim() || `Local checkpoint (${activeProject.files.length} files)`;
    updateActiveProject((p) => ({
      ...p,
      snapshots: [
        {
          id: `snap-${Date.now()}`,
          message: msg,
          createdAt: new Date().toISOString(),
          fileCount: p.files.length,
        },
        ...p.snapshots,
      ].slice(0, 20),
    }));
    setSnapshotMsg('');
    setStatusNotice(isOm ? 'Fooyya’insi seenaa naannoo (Git snapshot) keessatti olkaa’ameera.' : 'Local version snapshot saved offline.');
  };

  const handleSyncToLocalHost = async () => {
    if (offlineSimulated) {
      setStatusNotice(isOm ? 'Haala oflayinii keessa jirtu — piroojektiin localStorage keessatti olkaa’ameera.' : 'Offline mode active — project remains auto-saved safely in browser storage.');
      return;
    }
    if (!token) {
      onRequestAuth();
      return;
    }
    try {
      const res = await fetch('/api/dev-studio/projects/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: activeProject.id,
          name: activeProject.name,
          appCategory: activeProject.appCategory,
          files: activeProject.files,
        }),
      });
      const data = await res.json();
      setStatusNotice(
        res.ok
          ? isOm
            ? 'Piroojektiin gara sarvarii naannoo olkaa’ameera.'
            : 'Project synced to local workspace disk storage.'
          : data.error || 'Sync failed',
      );
    } catch {
      setStatusNotice(isOm ? 'Sarvariin naannoo hin qaqqabamne — koodiin localStorage keessa jira.' : 'Server unreachable — project remains saved in offline local storage.');
    }
  };

  const handleProbeEnvironment = async () => {
    if (offlineSimulated) {
      setStatusNotice(isOm ? 'Haala oflayinii keessatti sakatta’iinsi sarvarii dhaabbateera.' : 'Offline mode simulated — local browser tools remain active.');
      return;
    }
    if (!token) {
      onRequestAuth();
      return;
    }
    setEnvLoading(true);
    try {
      const res = await fetch('/api/dev-studio/environment', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) setEnvInfo(data as EnvProbePayload);
      else setStatusNotice(data.error || 'Environment probe failed');
    } catch {
      setStatusNotice(t('common.networkError'));
    } finally {
      setEnvLoading(false);
    }
  };

  const handleCheckActiveFileSyntax = async () => {
    if (!activeFile) return;
    if (offlineSimulated || !token) {
      // Fall back honestly to pure-browser offline diagnostic check!
      const msg = runLocalOfflineAiTask('bugs', [activeFile], studioLang, '');
      setSyntaxResult({ valid: !msg.includes('[HIGH]') && !msg.includes('[SYNTAX]'), compiler: 'Offline Browser Analyzer', output: msg });
      return;
    }
    const langMap: Record<string, string> = { python: 'python', cpp: 'cpp', javascript: 'javascript' };
    const target = langMap[activeFile.language];
    if (!target) {
      const msg = runLocalOfflineAiTask('bugs', [activeFile], studioLang, '');
      setSyntaxResult({ valid: !msg.includes('[SYNTAX]'), compiler: 'Built-in Offline Static Check', output: msg });
      return;
    }
    setSyntaxBusy(true);
    try {
      const res = await fetch('/api/dev-studio/check-syntax', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ language: target, code: activeFile.content }),
      });
      const data = await res.json();
      setSyntaxResult(data as { valid?: boolean; compiler?: string; output?: string });
    } catch {
      setSyntaxResult({ valid: false, compiler: target, output: t('common.networkError') });
    } finally {
      setSyntaxBusy(false);
    }
  };

  const handleRunSqliteTest = async () => {
    if (offlineSimulated) {
      setSqlError(isOm ? 'SQLite qabatamaan hojjechuuf sarvara naannoo (localhost) barbaada.' : 'Live Python SQLite execution uses the localhost endpoint; switch offline simulation off to execute.');
      return;
    }
    if (!token) {
      onRequestAuth();
      return;
    }
    setSqlBusy(true);
    setSqlError('');
    try {
      const res = await fetch('/api/dev-studio/sqlite-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sql: sqlInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSqlError(data.error || 'SQLite execution error');
        return;
      }
      setSqlTables(data.tables || []);
      setSqlResults(data.results || []);
    } catch {
      setSqlError(t('common.networkError'));
    } finally {
      setSqlBusy(false);
    }
  };

  const handleRunLocalAi = () => {
    const out = runLocalOfflineAiTask(aiTask, activeProject.files, studioLang, aiPrompt.trim());
    setAiOutput(out);
  };

  const handleAskLocalOllama = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setOllamaBusy(true);
    try {
      const prompt = `${aiPrompt || 'Explain and review this project briefly.'}\n\nFiles:\n${activeProject.files
        .slice(0, 4)
        .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 2000)}`)
        .join('\n\n')}`;
      const res = await fetch('/api/dev-studio/local-ai/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ model: ollamaModel, prompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiOutput(data.error || 'Local Ollama unavailable');
        return;
      }
      setAiOutput(data.response || '');
    } catch {
      setAiOutput(t('common.networkError'));
    } finally {
      setOllamaBusy(false);
    }
  };

  const handleComputeOfflineHash = async () => {
    if (!hashInput) return;
    if (window.crypto?.subtle) {
      const enc = new TextEncoder();
      const salt = window.crypto.getRandomValues(new Uint8Array(16));
      const keyMaterial = await window.crypto.subtle.importKey('raw', enc.encode(hashInput), 'PBKDF2', false, ['deriveBits']);
      const bits = await window.crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120_000, hash: 'SHA-256' }, keyMaterial, 256);
      const toHex = (arr: Uint8Array) => Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
      setHashDigest(`pbkdf2_sha256$120000$${toHex(salt)}$${toHex(new Uint8Array(bits))}`);
    }
  };

  const handleDownloadZip = () => {
    const zipBytes = buildZipArchive(activeProject.files.map((f) => ({ path: f.path, content: f.content })));
    const safeName = activeProject.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    downloadBinary(`${safeName}.zip`, zipBytes, 'application/zip');
    setStatusNotice(isOm ? 'Paakeejiin .zip oflayiniitti buufameera.' : 'Project .zip archive generated and downloaded offline ($0).');
  };

  const handleImportBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as StudioProject;
      if (!parsed?.id || !Array.isArray(parsed.files)) return;
      setProjects((prev) => [parsed, ...prev.filter((p) => p.id !== parsed.id)]);
      setActiveProjectId(parsed.id);
      setStatusNotice(isOm ? 'Backup piroojektii deebi’ee fe’ameera.' : 'Project backup restored locally.');
    } catch {
      setStatusNotice('Invalid backup JSON file.');
    }
  };

  const htmlPreviewDoc = useMemo(() => {
    const htmlFile = activeProject.files.find((f) => f.language === 'html' || f.path.endsWith('.html'));
    return htmlFile?.content || '';
  }, [activeProject]);

  const offlineFeaturesChecklist = [
    {
      featureEn: 'Multi-file Code Editing & Auto-Save',
      featureOm: 'Koodii Barreessuu fi Ofumaan Olkaa’uu',
      mode: 'offline' as const,
      detailEn: 'Saves every edit instantly to browser localStorage; zero internet required.',
      detailOm: 'Jijjiiramni hundi ofumaan kompiitara/bilbila irratti olkaa’ama.',
    },
    {
      featureEn: 'Project ZIP Export & JSON Backup/Restore',
      featureOm: 'Faayila ZIP fi Backup Buufachuu',
      mode: 'offline' as const,
      detailEn: 'CRC32 ZIP archive is built directly inside browser memory with $0 server cost.',
      detailOm: 'Paakeejii ZIP interneetii malee browser keessatti hojjetama.',
    },
    {
      featureEn: 'Built-in Offline AI (Explain, Bugs, Debug, Docs)',
      featureOm: 'Gargaarsa AI Oflayinii (Ibsa, Dogoggora, Galmee)',
      mode: 'offline' as const,
      detailEn: 'Deterministic rule engine + local Ollama (127.0.0.1:11434) require zero cloud APIs.',
      detailOm: 'Koodii ibsuu fi dogoggora argachuun interneetii hin barbaadu.',
    },
    {
      featureEn: 'HTML / CSS / JS Sandbox Preview & Local PBKDF2 Auth Test',
      featureOm: 'Mul’ata Weebii & Mirkaneessa Icciitii Oflayinii',
      mode: 'offline' as const,
      detailEn: 'Runs natively in browser iframe and Web Crypto API offline.',
      detailOm: 'Browser keessatti interneetii malee hojjeta.',
    },
    {
      featureEn: 'Local Host Compilers (Python3, G++, Node.js) & SQLite',
      featureOm: 'Kompaayilarii Naannoo (Python3, G++, Node.js) & SQLite',
      mode: 'localhost' as const,
      detailEn: 'Runs on your local computer/Termux/localhost server without internet.',
      detailOm: 'Kompiitara keessan ykn Termux irratti interneetii malee hojjeta.',
    },
    {
      featureEn: 'Signed Android .apk / .aab Compilation & First-Time SDK Setup',
      featureOm: 'Android .apk / .aab Ijaaruu fi SDK Jalqabaa Buufachuu',
      mode: 'internet_or_sdk' as const,
      detailEn: 'First SDK/Gradle download needs internet once; afterwards ./gradlew --offline builds APK/AAB fully offline.',
      detailOm: 'Android Studio fi Gradle al-tokko buufachuun interneetii barbaada; sana booda oflayiniitti APK ijaara.',
    },
    {
      featureEn: 'Play Store / Remote GitHub Push / Cloud Publishing',
      featureOm: 'Play Store / GitHub Irratti Maxxansuu',
      mode: 'internet' as const,
      detailEn: 'Uploading releases to external app stores or remote cloud servers requires internet.',
      detailOm: 'Appii gara Play Store ykn sarvarii alaatti erguuf interneetiin barbaachisa.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            {t('devStudio.kicker')}
          </p>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {t('devStudio.title')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            {t('devStudio.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStudioLang('om')}
              className={`px-3 py-1.5 rounded-md transition ${studioLang === 'om' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Afaan Oromoo
            </button>
            <button
              type="button"
              onClick={() => setStudioLang('en')}
              className={`px-3 py-1.5 rounded-md transition ${studioLang === 'en' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
            >
              English
            </button>
          </div>
          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
          >
            <Archive className="w-4 h-4" />
            {t('devStudio.exportZipBtn')}
          </button>
        </div>
      </div>

      {/* Zero-Cost & Offline Readiness Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">{t('devStudio.kpiOfflineEngine')}</p>
          <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
            <WifiOff className="w-4 h-4" />
            {isOm ? '100% Oflayinii & Bilisa ($0)' : '100% Offline & Free ($0)'}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t('devStudio.kpiNoSubscription')}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">{t('devStudio.kpiActiveProject')}</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-1 truncate">{activeProject.name}</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {activeProject.files.length} {t('devStudio.filesCount')} · {activeProject.snapshots.length} {t('devStudio.snapshotsCount')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">{t('devStudio.kpiStorageState')}</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-sky-600" />
            {t('devStudio.autoSavedLocally')}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">{new Date(activeProject.updatedAt).toLocaleTimeString()}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-semibold text-slate-500">{t('devStudio.kpiAiCost')}</p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
            {envInfo?.ollama.running ? `Ollama Local (${envInfo.ollama.models.length})` : t('devStudio.builtInOfflineAi')}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t('devStudio.zeroCloudFee')}</p>
        </div>
      </div>

      {statusNotice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-900/20 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice('')} className="text-xs font-semibold underline">
            {t('common.close')}
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'ide' as StudioTab, label: t('devStudio.tabIde'), icon: Code2 },
          { id: 'software' as StudioTab, label: t('devStudio.tabSoftware'), icon: Terminal },
          { id: 'database' as StudioTab, label: t('devStudio.tabDatabase'), icon: Database },
          { id: 'ai' as StudioTab, label: t('devStudio.tabLocalAi'), icon: Bot },
          { id: 'security' as StudioTab, label: t('devStudio.tabSecurity'), icon: ShieldCheck },
          { id: 'export' as StudioTab, label: t('devStudio.tabBuildExport'), icon: Archive },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OFFLINE MULTI-FILE IDE & PREVIEW */}
      {activeTab === 'ide' && (
        <div className="space-y-4">
          {/* Template launcher & project selector */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('devStudio.selectProjectLabel')}:
              </label>
              <select
                value={activeProject.id}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.appCategory})
                  </option>
                ))}
              </select>

              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleLoadTemplate(e.target.value);
                    e.target.value = '';
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 text-xs font-semibold text-emerald-800 dark:text-emerald-300"
              >
                <option value="">+ {t('devStudio.newFromTemplate')}</option>
                {STUDIO_TEMPLATES.map((tpl) => (
                  <option key={tpl.key} value={tpl.key}>
                    {isOm ? tpl.labelOm : tpl.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCheckActiveFileSyntax}
                disabled={syntaxBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 transition"
              >
                <Play className="w-3.5 h-3.5" />
                {syntaxBusy ? t('common.loading') : t('devStudio.checkSyntaxBtn')}
              </button>
              <button
                type="button"
                onClick={handleSyncToLocalHost}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                <Save className="w-3.5 h-3.5" />
                {t('devStudio.syncLocalDiskBtn')}
              </button>
            </div>
          </div>

          {syntaxResult && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-mono ${
                syntaxResult.valid
                  ? 'border-emerald-200 dark:border-emerald-900/40 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-900 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="font-bold mb-1">{syntaxResult.compiler}</div>
              <pre className="whitespace-pre-wrap">{syntaxResult.output}</pre>
            </div>
          )}

          {/* Main Code Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* File Tree & Offline Snapshots */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t('devStudio.projectFilesHeading')} ({activeProject.files.length})
                </h3>
                <div className="space-y-1 max-h-60 overflow-y-auto">
                  {activeProject.files.map((f) => {
                    const selected = activeFile?.path === f.path;
                    return (
                      <div
                        key={f.path}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs ${
                          selected
                            ? 'bg-emerald-600 text-white font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveFilePath(f.path)}
                          className="text-left truncate flex-1 font-mono"
                        >
                          {f.path}
                        </button>
                        {activeProject.files.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(f.path)}
                            aria-label={`Delete ${f.path}`}
                            className={`p-1 rounded ${selected ? 'hover:bg-emerald-700' : 'hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={handleAddFile} className="flex gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="src/helper.py or App.kt"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    {t('common.add')}
                  </button>
                </form>
              </div>

              {/* Offline Version Control / Snapshots */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FolderGit2 className="w-3.5 h-3.5" />
                  {t('devStudio.localSnapshotsHeading')}
                </h3>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={snapshotMsg}
                    onChange={(e) => setSnapshotMsg(e.target.value)}
                    placeholder={t('devStudio.snapshotPlaceholder')}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleCreateSnapshot}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    {t('devStudio.commitBtn')}
                  </button>
                </div>
                <ul className="space-y-1.5 max-h-40 overflow-y-auto text-xs text-slate-600 dark:text-slate-400">
                  {activeProject.snapshots.map((snap) => (
                    <li key={snap.id} className="border-b border-slate-100 dark:border-slate-800 pb-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{snap.message}</span>
                      <span className="block text-[11px] text-slate-500 tabular-nums">
                        {new Date(snap.createdAt).toLocaleString()} · {snap.fileCount} files
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Editor & Sandbox Preview */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {activeFile?.path || 'No file selected'}
                  </span>
                  <span className="text-slate-500 uppercase font-semibold">{activeFile?.language}</span>
                </div>
                <textarea
                  value={activeFile?.content || ''}
                  onChange={(e) => handleFileContentChange(e.target.value)}
                  spellCheck={false}
                  rows={16}
                  className="w-full p-4 font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 focus:outline-none resize-y"
                />
              </div>

              {htmlPreviewDoc && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t('devStudio.offlineWebPreviewTitle')}
                  </div>
                  <iframe
                    title="Offline Web Sandbox Preview"
                    sandbox="allow-scripts"
                    srcDoc={htmlPreviewDoc}
                    className="w-full h-64 bg-white"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: REQUIRED FREE SOFTWARE & LOCAL SERVER TOOLCHAIN */}
      {activeTab === 'software' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('devStudio.toolchainTitle')}</h3>
              <p className="text-xs text-slate-500 mt-1">{t('devStudio.toolchainDesc')}</p>
            </div>
            <button
              type="button"
              onClick={handleProbeEnvironment}
              disabled={envLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${envLoading ? 'animate-spin' : ''}`} />
              {envLoading ? t('common.loading') : t('devStudio.scanHostToolsBtn')}
            </button>
          </div>

          {envInfo && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{t('devStudio.colSoftware')}</th>
                    <th className="px-4 py-3 font-semibold">{t('devStudio.colStatus')}</th>
                    <th className="px-4 py-3 font-semibold">{t('devStudio.colVersionNote')}</th>
                    <th className="px-4 py-3 font-semibold">{t('devStudio.colOfflineSetup')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {envInfo.tools.map((tool) => (
                    <tr key={tool.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{tool.name}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-bold ${
                            tool.installedOnHost
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {tool.installedOnHost ? t('devStudio.installedBadge') : t('devStudio.externalOrMissingBadge')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-mono text-[11px]">{tool.versionOrNote}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{tool.installHint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Localhost Server Templates (FastAPI, Flask, Node.js, C++) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                name: 'Python FastAPI (Port 8000 · Offline)',
                cmd: 'uvicorn main:app --host 127.0.0.1 --port 8000',
                template: 'python-fastapi-local',
              },
              {
                name: 'Python Flask (Port 5000 · Offline)',
                cmd: 'python3 app.py',
                template: 'python-flask-local',
              },
              {
                name: 'Node.js + Express (Port 3000 · Offline)',
                cmd: 'npm run dev',
                template: 'web-offline-app',
              },
              {
                name: 'C++ Backend Server (g++ -std=c++17)',
                cmd: 'g++ -std=c++17 server.cpp -o server && ./server',
                template: 'cpp-backend-server',
              },
            ].map((srv) => (
              <div key={srv.name} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Server className="w-4 h-4 text-emerald-600" />
                    {srv.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleLoadTemplate(srv.template);
                      setActiveTab('ide');
                    }}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    {t('devStudio.openTemplateBtn')}
                  </button>
                </div>
                <p className="font-mono text-xs bg-slate-50 dark:bg-slate-800 px-3 py-2 rounded-lg text-slate-700 dark:text-slate-300">
                  {srv.cmd}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DATABASE WORKBENCH (SQLite, PostgreSQL, MySQL, Room) */}
      {activeTab === 'database' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('devStudio.dbWorkbenchTitle')}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{t('devStudio.dbWorkbenchDesc')}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['sqlite', 'postgresql', 'mysql', 'room'] as const).map((engine) => (
                  <button
                    key={engine}
                    type="button"
                    onClick={() => {
                      setDbFlavor(engine);
                      setSqlInput(DATABASE_SNIPPETS[engine]);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase transition ${
                      dbFlavor === engine
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {engine}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={sqlInput}
              onChange={(e) => setSqlInput(e.target.value)}
              rows={10}
              spellCheck={false}
              className="w-full p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              {dbFlavor === 'sqlite' && (
                <button
                  type="button"
                  onClick={handleRunSqliteTest}
                  disabled={sqlBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  {sqlBusy ? t('common.loading') : t('devStudio.runSqliteTestBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadText(`${dbFlavor}-schema.${dbFlavor === 'room' ? 'kt' : 'sql'}`, sqlInput)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <Download className="w-3.5 h-3.5" />
                {t('devStudio.downloadSchemaBtn')}
              </button>
            </div>

            {sqlError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 font-mono">{sqlError}</div>
            )}

            {sqlTables.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {t('devStudio.sqliteTablesCreated')}: {sqlTables.join(', ')}
                </p>
                {sqlResults.map((res, idx) =>
                  res.columns && res.rows ? (
                    <div key={idx} className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800">
                          <tr>
                            {res.columns.map((c) => (
                              <th key={c} className="px-3 py-2 font-semibold text-slate-600 dark:text-slate-300">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {res.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {res.columns!.map((c) => (
                                <td key={c} className="px-3 py-2 font-mono text-slate-800 dark:text-slate-200">
                                  {String(row[c] ?? '')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null,
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LOCAL OFFLINE AI ASSISTANT */}
      {activeTab === 'ai' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-600" />
              {t('devStudio.localAiTitle')}
            </h3>
            <p className="text-xs text-slate-500 mt-1">{t('devStudio.localAiDesc')}</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {([
              { id: 'explain', label: t('devStudio.aiTaskExplain') },
              { id: 'generate', label: t('devStudio.aiTaskGenerate') },
              { id: 'bugs', label: t('devStudio.aiTaskBugs') },
              { id: 'debug', label: t('devStudio.aiTaskDebug') },
              { id: 'docs', label: t('devStudio.aiTaskDocs') },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAiTask(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  aiTask === item.id
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            rows={2}
            placeholder={t('devStudio.localAiPromptPlaceholder')}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunLocalAi}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Bot className="w-3.5 h-3.5" />
              {t('devStudio.runOfflineAiBtn')}
            </button>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                aria-label="Local Ollama Model"
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 w-44"
              />
              <button
                type="button"
                onClick={handleAskLocalOllama}
                disabled={ollamaBusy}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {ollamaBusy ? t('common.loading') : t('devStudio.askLocalOllamaBtn')}
              </button>
            </div>
          </div>

          {aiOutput && (
            <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono whitespace-pre-wrap leading-relaxed">
              {aiOutput}
            </pre>
          )}
        </div>
      )}

      {/* TAB 5: SECURITY & ZERO-SUBSCRIPTION COST */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600" />
              {t('devStudio.offlinePasswordHashTitle')}
            </h3>
            <p className="text-xs text-slate-500">{t('devStudio.offlinePasswordHashDesc')}</p>
            <div className="flex gap-2">
              <input
                type="password"
                value={hashInput}
                onChange={(e) => setHashInput(e.target.value)}
                placeholder={t('devStudio.hashInputPlaceholder')}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <button
                type="button"
                onClick={handleComputeOfflineHash}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
              >
                {t('devStudio.generateHashBtn')}
              </button>
            </div>
            {hashDigest && (
              <p className="p-2.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[11px] break-all">
                {hashDigest}
              </p>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('devStudio.costGuaranteeTitle')}</h3>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {t('devStudio.costItem1')}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {t('devStudio.costItem2')}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {t('devStudio.costItem3')}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                {t('devStudio.costItem4')}
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 6: BUILD, EXPORT (ZIP / APK / AAB) & OFFLINE VS ONLINE MATRIX */}
      {activeTab === 'export' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('devStudio.exportZipCardTitle')}</h4>
              <p className="text-xs text-slate-500">{t('devStudio.exportZipCardDesc')}</p>
              <button
                type="button"
                onClick={handleDownloadZip}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Archive className="w-4 h-4" />
                {t('devStudio.exportZipBtn')}
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('devStudio.backupRestoreTitle')}</h4>
              <p className="text-xs text-slate-500">{t('devStudio.backupRestoreDesc')}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => downloadText(`${activeProject.id}-backup.json`, JSON.stringify(activeProject, null, 2), 'application/json')}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('devStudio.backupBtn')}
                </button>
                <label className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {t('devStudio.restoreBtn')}
                  <input type="file" accept=".json" onChange={handleImportBackupJson} className="hidden" />
                </label>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('devStudio.apkAabTitle')}</h4>
              <p className="text-xs text-slate-500">{t('devStudio.apkAabDesc')}</p>
              <p className="font-mono text-[11px] bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded text-slate-700 dark:text-slate-300">
                ./gradlew assembleDebug --offline
                <br />
                ./gradlew bundleRelease --offline
              </p>
            </div>
          </div>

          {/* Explicit Offline vs Internet Separation Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t('devStudio.offlineMatrixTitle')}</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{t('devStudio.colCapability')}</th>
                  <th className="px-4 py-2.5 font-semibold">{t('devStudio.colConnectivity')}</th>
                  <th className="px-4 py-2.5 font-semibold">{t('devStudio.colDetail')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {offlineFeaturesChecklist.map((row) => (
                  <tr key={row.featureEn}>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {isOm ? row.featureOm : row.featureEn}
                    </td>
                    <td className="px-4 py-3 font-bold">
                      {row.mode === 'offline' ? (
                        <span className="text-emerald-700 dark:text-emerald-400">{t('devStudio.badgeOffline100')}</span>
                      ) : row.mode === 'localhost' ? (
                        <span className="text-sky-700 dark:text-sky-400">{t('devStudio.badgeLocalhost')}</span>
                      ) : row.mode === 'internet_or_sdk' ? (
                        <span className="text-amber-700 dark:text-amber-400">{t('devStudio.badgeSdkOnce')}</span>
                      ) : (
                        <span className="text-slate-600 dark:text-slate-400">{t('devStudio.badgeInternetRequired')}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {isOm ? row.detailOm : row.detailEn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
