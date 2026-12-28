import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  Play,
  RefreshCw,
  Server,
  Shield,
  XCircle,
} from 'lucide-react';
import blueprintJson from '../../../firebase-blueprint.json';
import firebaseConfig from '../../../firebase-applet-config.json';
import { BOOTSTRAPPED_ADMIN_EMAIL, testConnection } from '../../lib/firebase.ts';
import { loadMirroredStudentsLocally } from '../../lib/studentCloudSync.ts';
import { GOOGLE_SUPPORTED_LANGUAGES } from '../../utils/googleTranslate.ts';
import { MODULE_ROUTE_MAP } from '../../utils/routeMap.ts';
import type { AuthState, ModuleKey, WorkspaceData } from '../../types/uems.ts';

interface DeveloperMasterSpecViewProps {
  workspace: WorkspaceData;
  authState: AuthState;
  authToken: string | null;
  cloudUserEmail: string | null;
  onNavigate?: (module: ModuleKey) => void;
}

type SpecTab = 'overview' | 'api' | 'database' | 'security' | 'diagnostics';

interface ApiEndpointSpec {
  id: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  auth: string;
  description: string;
  testable?: boolean;
  sampleBody?: Record<string, unknown>;
}

const API_CATALOG: ApiEndpointSpec[] = [
  {
    id: 'health',
    method: 'GET',
    path: '/api/health',
    auth: 'Public',
    description: 'Server health probe & runtime readiness check.',
    testable: true,
  },
  {
    id: 'auth-status',
    method: 'GET',
    path: '/api/auth/status',
    auth: 'Public / Bearer',
    description: 'Returns active session identity, MFA status, and role configuration.',
    testable: true,
  },
  {
    id: 'workspace',
    method: 'GET',
    path: '/api/workspace',
    auth: 'Public (scoped) / Bearer',
    description: 'Fetches scoped schools, students, teachers, marks, attendance, and settings.',
    testable: true,
  },
  {
    id: 'refresh-token',
    method: 'POST',
    path: '/api/v1/auth/refresh',
    auth: 'HttpOnly esn_rt Cookie',
    description: 'Silently rotates session JWT using 365-day HttpOnly refresh cookie.',
    testable: true,
    sampleBody: {},
  },
  {
    id: 'dev-explore',
    method: 'GET',
    path: '/api/enterprise/developer/explore',
    auth: 'Public',
    description: 'Lists approved developer features in the 10-stage release pipeline.',
    testable: true,
  },
  {
    id: 'global-net',
    method: 'GET',
    path: '/api/global-network/overview',
    auth: 'Public',
    description: 'Returns UEMS ∞ global network synchronization overview.',
    testable: true,
  },
  {
    id: 'create-student',
    method: 'POST',
    path: '/api/students',
    auth: 'Bearer (Admin / Director / Registrar)',
    description: 'Registers student with idempotency protection, SHA-256 integrity hash, and Cloud mirror.',
  },
  {
    id: 'restore-students',
    method: 'POST',
    path: '/api/students/restore-batch',
    auth: 'Bearer (national_admin only)',
    description: 'Re-hydrates student records from Cloud Firestore or local backup without duplicates.',
  },
  {
    id: 'archive-student',
    method: 'DELETE',
    path: '/api/students/:id',
    auth: 'Bearer (Super Admin soft-archive)',
    description: 'Protected soft-archive — permanently locked against unauthorized deletion.',
  },
  {
    id: 'sync-batch',
    method: 'POST',
    path: '/api/sync/batch',
    auth: 'Bearer',
    description: 'Replays queued offline IndexedDB operations cleanly on reconnect.',
  },
];

const RBAC_MATRIX = [
  { role: 'Super Admin (Owner)', auth: 'Firebase verified owner / national_admin', students: 'Create, Read, Update, Restore, Archive', cloud: 'Approve/Disable emails, Delete backups' },
  { role: 'Authorized Admin', auth: 'Firebase /admins/{uid} active=true', students: 'Create, Read, Update owned records', cloud: 'No delete, No admin invites' },
  { role: 'School Admin / Director', auth: 'Server Bearer JWT + School Scope', students: 'Enroll, Promote, Manage school scope', cloud: 'Local backup mirror' },
  { role: 'Registrar', auth: 'Server Bearer JWT + School Scope', students: 'Enroll, Update records, Issue docs', cloud: 'Read scoped' },
  { role: 'Teacher', auth: 'Server Bearer JWT', students: 'Attendance & Marks entry', cloud: 'No delete' },
  { role: 'Student / Parent', auth: 'Server Bearer JWT (Self / Child)', students: 'Read own profile & results only', cloud: 'No write' },
  { role: 'Guest / Preview', auth: 'Unauthenticated', students: 'Public overview only', cloud: 'Denied by default' },
];

export const DeveloperMasterSpecView: React.FC<DeveloperMasterSpecViewProps> = ({
  workspace,
  authState,
  authToken,
  cloudUserEmail,
  onNavigate,
}) => {
  const [tab, setTab] = useState<SpecTab>('overview');
  const [copiedMsg, setCopiedMsg] = useState('');
  const [apiResults, setApiResults] = useState<
    Record<string, { status: number; ms: number; ok: boolean; body: string }>
  >({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [diagResults, setDiagResults] = useState<
    Array<{ name: string; ok: boolean; detail: string; ms: number }>
  >([]);
  const [runningDiag, setRunningDiag] = useState(false);

  const entityEntries = useMemo(
    () =>
      Object.entries(
        (blueprintJson as { entities: Record<string, { description?: string; required?: string[]; properties?: Record<string, { type?: string; maxLength?: number }> }> }).entities || {},
      ),
    [],
  );

  const collectionEntries = useMemo(
    () =>
      Object.entries(
        (blueprintJson as { firestore: Record<string, { description?: string; schema?: { $ref?: string } }> }).firestore || {},
      ),
    [],
  );

  const totalModules = useMemo(() => Object.keys(MODULE_ROUTE_MAP).length, []);

  const flashCopied = (msg: string) => {
    setCopiedMsg(msg);
    window.setTimeout(() => setCopiedMsg(''), 2500);
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied(`${label} copied.`);
    } catch {
      flashCopied('Copy failed.');
    }
  };

  const runApiTest = async (spec: ApiEndpointSpec) => {
    setTestingId(spec.id);
    const start = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (spec.method !== 'GET') headers['Content-Type'] = 'application/json';
      const res = await fetch(spec.path, {
        method: spec.method,
        headers,
        credentials: 'include',
        ...(spec.method !== 'GET' ? { body: JSON.stringify(spec.sampleBody || {}) } : {}),
      });
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Leave plain text
      }
      setApiResults((prev) => ({
        ...prev,
        [spec.id]: {
          status: res.status,
          ms: Math.round(performance.now() - start),
          ok: res.ok,
          body: formatted.slice(0, 1400),
        },
      }));
    } catch (err) {
      setApiResults((prev) => ({
        ...prev,
        [spec.id]: {
          status: 0,
          ms: Math.round(performance.now() - start),
          ok: false,
          body: err instanceof Error ? err.message : 'Network error',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const runFullDiagnostics = async () => {
    setRunningDiag(true);
    const checks: Array<{ name: string; ok: boolean; detail: string; ms: number }> = [];

    // 1. Backend /api/health
    {
      const t0 = performance.now();
      try {
        const res = await fetch('/api/health');
        checks.push({
          name: 'Express Backend API (/api/health)',
          ok: res.ok,
          detail: `HTTP ${res.status}`,
          ms: Math.round(performance.now() - t0),
        });
      } catch {
        checks.push({
          name: 'Express Backend API (/api/health)',
          ok: false,
          detail: 'Unreachable',
          ms: Math.round(performance.now() - t0),
        });
      }
    }

    // 2. Auth status
    {
      const t0 = performance.now();
      try {
        const res = await fetch('/api/auth/status');
        checks.push({
          name: 'Session & Auth Gateway (/api/auth/status)',
          ok: res.ok,
          detail: `HTTP ${res.status} · Role: ${authState.role}`,
          ms: Math.round(performance.now() - t0),
        });
      } catch {
        checks.push({
          name: 'Session & Auth Gateway (/api/auth/status)',
          ok: false,
          detail: 'Unreachable',
          ms: Math.round(performance.now() - t0),
        });
      }
    }

    // 3. Firestore reachability
    {
      const t0 = performance.now();
      const reachable = await testConnection();
      checks.push({
        name: 'Cloud Firestore Reachability',
        ok: reachable,
        detail: `${firebaseConfig.firestoreDatabaseId} (${cloudUserEmail || 'not signed in'})`,
        ms: Math.round(performance.now() - t0),
      });
    }

    // 4. IndexedDB local mirror
    {
      const t0 = performance.now();
      const mirrored = await loadMirroredStudentsLocally();
      checks.push({
        name: 'IndexedDB Offline Student Mirror',
        ok: typeof indexedDB !== 'undefined',
        detail: `${mirrored.length} student record(s) mirrored locally`,
        ms: Math.round(performance.now() - t0),
      });
    }

    // 5. Service Worker / PWA
    {
      const t0 = performance.now();
      const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      const regs = swSupported ? await navigator.serviceWorker.getRegistrations().catch(() => []) : [];
      checks.push({
        name: 'PWA Service Worker & Offline Cache',
        ok: swSupported,
        detail: regs.length > 0 ? `${regs.length} active service worker(s)` : 'Ready (installable)',
        ms: Math.round(performance.now() - t0),
      });
    }

    setDiagResults(checks);
    setRunningDiag(false);
  };

  const buildSpecPayload = () => ({
    name: 'ETHIOPIA SMART NATIONS X — Developer Master Specification',
    generatedAt: new Date().toISOString(),
    ownerEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    activeCloudEmail: cloudUserEmail,
    activeRole: authState.role,
    runtime: {
      totalModules,
      supportedLanguages: GOOGLE_SUPPORTED_LANGUAGES.length,
      schools: workspace.schools.length,
      students: workspace.students.length,
      teachers: workspace.teachers.length,
    },
    firebase: {
      projectId: firebaseConfig.projectId,
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
      collections: collectionEntries.map(([path]) => path),
    },
    apiEndpoints: API_CATALOG,
    rbacMatrix: RBAC_MATRIX,
    blueprint: blueprintJson,
  });

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    downloadFile(
      'ESNX_Developer_Master_Specification.json',
      JSON.stringify(buildSpecPayload(), null, 2),
      'application/json',
    );
    flashCopied('JSON spec downloaded.');
  };

  const handleExportMarkdown = () => {
    const md = [
      '# ETHIOPIA SMART NATIONS X — Developer Master Specification',
      `Generated: ${new Date().toISOString()}`,
      `Owner Email: ${BOOTSTRAPPED_ADMIN_EMAIL}`,
      `Cloud Database: ${firebaseConfig.firestoreDatabaseId} (${firebaseConfig.projectId})`,
      `Total Modules: ${totalModules} | Languages: ${GOOGLE_SUPPORTED_LANGUAGES.length}+`,
      '',
      '## API Endpoints',
      ...API_CATALOG.map((e) => `- \`${e.method} ${e.path}\` (${e.auth}) — ${e.description}`),
      '',
      '## Firestore Collections',
      ...collectionEntries.map(([path, info]) => `- \`${path}\` — ${info.description || ''}`),
      '',
      '## RBAC Security Matrix',
      ...RBAC_MATRIX.map((r) => `- **${r.role}**: ${r.students} | Cloud: ${r.cloud}`),
    ].join('\n');
    downloadFile('ESNX_Developer_Master_Specification.md', md, 'text/markdown');
    flashCopied('Markdown spec downloaded.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
              <FileCode2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>Developer Master Specification (Active Console)</span>
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-slate-600 dark:text-slate-300">
              Live architectural specification, API tester, Firestore schema &amp; security blueprint, RBAC matrix, and runtime diagnostics for ETHIOPIA SMART NATIONS X.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .MD</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .JSON</span>
            </button>
          </div>
        </div>

        {copiedMsg && (
          <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {copiedMsg}
          </p>
        )}

        {/* Navigation Tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
          {(
            [
              { id: 'overview', label: 'Architecture & Overview', icon: Server },
              { id: 'api', label: 'Live API Explorer', icon: Code2 },
              { id: 'database', label: 'Firestore Schema & Blueprint', icon: Database },
              { id: 'security', label: 'Security & RBAC Matrix', icon: Shield },
              { id: 'diagnostics', label: 'Live Diagnostics', icon: Activity },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'Active Modules', value: String(totalModules) },
              { label: 'Google Languages', value: `${GOOGLE_SUPPORTED_LANGUAGES.length}+` },
              { label: 'Registered Students', value: String(workspace.students.length) },
              { label: 'Schools / Institutions', value: String(workspace.schools.length) },
              { label: 'Teachers', value: String(workspace.teachers.length) },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{stat.label}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Core Technical Stack
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <li><strong>Frontend:</strong> React + TypeScript + Vite + Tailwind CSS v4 + PWA Workbox</li>
                <li><strong>Backend:</strong> Express (`server.ts`, port 3000) with `HttpOnly` 365-day refresh sessions</li>
                <li><strong>Permanent Cloud DB:</strong> Google Cloud Firestore ({firebaseConfig.firestoreDatabaseId})</li>
                <li><strong>Offline Mirror:</strong> IndexedDB student vault + encrypted offline sync queue</li>
                <li><strong>Multilingual Engine:</strong> Native `om`/`en`/`am` JSON + Google Translate 130+ languages (RTL aware)</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Quick Admin Shortcuts
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {onNavigate && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate('cloud-account-link')}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      Google / Email Cloud Link →
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('developer-portal')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Developer Portal →
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('devops-center')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Node.js &amp; Docker Center →
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('app-update')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      ZIP Update Engine →
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Live API Explorer */}
      {tab === 'api' && (
        <div className="space-y-3">
          {API_CATALOG.map((spec) => {
            const result = apiResults[spec.id];
            const methodTone =
              spec.method === 'GET'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : spec.method === 'POST'
                  ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
            return (
              <div
                key={spec.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${methodTone}`}>
                        {spec.method}
                      </span>
                      <code className="break-all font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {spec.path}
                      </code>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {spec.auth}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {spec.description}
                    </p>
                  </div>
                  {spec.testable && (
                    <button
                      type="button"
                      disabled={testingId === spec.id}
                      onClick={() => void runApiTest(spec)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-800"
                    >
                      <Play className="h-3 w-3" />
                      <span>{testingId === spec.id ? 'Testing…' : 'Run Live Test'}</span>
                    </button>
                  )}
                </div>

                {result && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-950 p-3 text-[11px] text-slate-100 dark:border-slate-700">
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px]">
                      <span className={result.ok ? 'text-emerald-400' : 'text-amber-400'}>
                        HTTP {result.status} · {result.ms} ms
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyToClipboard(result.body, 'Response')}
                        className="text-slate-400 hover:text-white"
                      >
                        Copy
                      </button>
                    </div>
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px]">
                      {result.body}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Database Blueprint */}
      {tab === 'database' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs text-slate-700 dark:text-slate-300">
              <strong>Firestore DB:</strong> <code className="font-mono">{firebaseConfig.firestoreDatabaseId}</code>
            </div>
            <button
              type="button"
              onClick={() => void copyToClipboard(JSON.stringify(blueprintJson, null, 2), 'firebase-blueprint.json')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Blueprint JSON</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {entityEntries.map(([name, entity]) => (
              <div
                key={name}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h4 className="font-mono text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  {name}
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {entity.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {Object.entries(entity.properties || {}).map(([field, meta]) => (
                    <span
                      key={field}
                      className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {field}: {meta.type || 'any'}
                      {meta.maxLength ? ` (≤${meta.maxLength})` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Security & RBAC */}
      {tab === 'security' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
            Role-Based Access Control (RBAC) &amp; Security Matrix
          </h3>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Authentication</th>
                <th className="py-2 pr-3">Student Records</th>
                <th className="py-2">Cloud Firestore Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {RBAC_MATRIX.map((row) => (
                <tr key={row.role}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">
                    {row.role}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{row.auth}</td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{row.students}</td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-300">{row.cloud}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 5: Live Diagnostics */}
      {tab === 'diagnostics' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Live End-to-End Runtime Diagnostics
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Tests Backend API, Auth Gateway, Cloud Firestore, IndexedDB Mirror, and Service Worker right now.
              </p>
            </div>
            <button
              type="button"
              disabled={runningDiag}
              onClick={() => void runFullDiagnostics()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${runningDiag ? 'animate-spin' : ''}`} />
              <span>{runningDiag ? 'Running Checks…' : 'Run Full Diagnostics'}</span>
            </button>
          </div>

          {diagResults.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950">
              Click <strong>Run Full Diagnostics</strong> to verify every live service.
            </p>
          ) : (
            <div className="space-y-2">
              {diagResults.map((c) => (
                <div
                  key={c.name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-center gap-2.5">
                    {c.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    )}
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</p>
                      <p className="text-[11px] text-slate-500">{c.detail}</p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{c.ms} ms</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
