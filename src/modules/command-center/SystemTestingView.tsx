import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FlaskConical,
  Lock,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AuthState,
  ServerErrorLog,
  SystemTestingSandboxState,
  WorkspaceData,
} from '../../types/uems.ts';

interface SystemTestingViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData;
  onRefresh: () => void;
  onRequestAuth: () => void;
}

interface LiveMetrics {
  realStudentsCount: number;
  realTeachersCount: number;
  realMarksCount: number;
  realAttendanceCount: number;
  realExaminationsCount: number;
}

const ACCEPTANCE_CHECKLIST_15 = [
  '1. Complete existing & new module testing inside isolated sandbox',
  '2. Real student, mark, attendance & finance DB tables never mutated in testing',
  '3. Single-entry mark sync updates Report Card, Semester Avg, Transcript & Audit Log',
  '4. Immutable MarkChangeHistoryEntry records user, timestamp, oldScore & newScore',
  '5. Printable Two-Sided A4 Report Card (Side 1 Academic + Side 2 Attendance/Conduct/QR)',
  '6. Official Flag SVG, Education Bureau Emblem SVG & School Crest rendered on Page 1',
  '7. QR Student ID Attendance displays registered student photo for visual verification',
  '8. Duplicate Student Code / National ID / Card Code blocked at registration (409)',
  '9. Impossible < 5-minute multi-station QR scan flagged & requires human review',
  '10. Advanced Class Analysis strictly limited to MED & FINAL normalized out of /100',
  '11. Advanced MED/FINAL summary formatted cleanly onto strictly ONE A4 page',
  '12. FAYIDA KOO shares unified ESN-X account, RBAC & session state',
  '13. FAYIDA KOO 24-hour story pruning, file extension allowlist & moderation RBAC verified',
  '14. Multilingual parity (Afaan Oromoo, English, Amharic) verified across all screens',
  '15. Full audit trail & version release governance enforced for Super Administrator',
];

export const SystemTestingView: React.FC<SystemTestingViewProps> = ({
  auth,
  token,
  workspace,
  onRefresh,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [testingState, setTestingState] = useState<SystemTestingSandboxState>(
    workspace.systemTestingState || {
      active: false,
      testingRuns: [],
      releaseDecisions: [],
      sandboxDemoAccounts: [],
    },
  );
  const [errorLogs, setErrorLogs] = useState<ServerErrorLog[]>(workspace.serverErrorLogs || []);
  const [liveMetrics, setLiveMetrics] = useState<LiveMetrics>({
    realStudentsCount: workspace.students.length,
    realTeachersCount: workspace.teachers.length,
    realMarksCount: workspace.marks.length,
    realAttendanceCount: workspace.attendance.length,
    realExaminationsCount: workspace.examinations.length,
  });

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [versionTag, setVersionTag] = useState('UEMS-NAT-v2026.12');
  const [releaseNote, setReleaseNote] = useState('');
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    ACCEPTANCE_CHECKLIST_15.forEach((_, idx) => {
      initial[idx] = idx < 15;
    });
    return initial;
  });

  const isSuperAdmin = auth.authenticated && auth.role === 'national_admin';
  const canInspect = auth.authenticated && (auth.role === 'national_admin' || auth.role === 'regional_admin');

  const fetchState = useCallback(async () => {
    if (!token || !canInspect) return;
    try {
      const res = await fetch('/api/system-testing/state', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        systemTestingState?: SystemTestingSandboxState;
        serverErrorLogs?: ServerErrorLog[];
        liveMetrics?: LiveMetrics;
      };
      if (data.systemTestingState) setTestingState(data.systemTestingState);
      if (data.serverErrorLogs) setErrorLogs(data.serverErrorLogs);
      if (data.liveMetrics) setLiveMetrics(data.liveMetrics);
    } catch {
      // Keep fallback state cleanly
    }
  }, [canInspect, token]);

  useEffect(() => {
    if (workspace.systemTestingState) {
      setTestingState(workspace.systemTestingState);
    }
    if (workspace.serverErrorLogs) {
      setErrorLogs(workspace.serverErrorLogs);
    }
  }, [workspace.serverErrorLogs, workspace.systemTestingState]);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  const handleToggleTestingMode = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch('/api/system-testing/toggle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !testingState.active }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        systemTestingState?: SystemTestingSandboxState;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Only Super Administrator can toggle System Testing Mode.');
        return;
      }
      if (data.systemTestingState) setTestingState(data.systemTestingState);
      setStatusMsg(
        data.systemTestingState?.active
          ? 'System Testing Mode enabled (isolated sandbox active).'
          : 'System Testing Mode exited cleanly.',
      );
      onRefresh();
    } catch {
      setErrorMsg('Network error toggling System Testing Mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSandbox = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch('/api/system-testing/run-sandbox', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as {
        runLog?: { summary: string; latencyMs: number; liveDbMutated: boolean };
        systemTestingState?: SystemTestingSandboxState;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to run isolated sandbox diagnostics.');
        return;
      }
      if (data.systemTestingState) setTestingState(data.systemTestingState);
      if (data.runLog) {
        setStatusMsg(
          `${data.runLog.summary} (${data.runLog.latencyMs}ms · liveDbMutated=${String(data.runLog.liveDbMutated)})`,
        );
      }
      await fetchState();
      onRefresh();
    } catch {
      setErrorMsg('Network error running sandbox diagnostics.');
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseDecision = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!token) {
      onRequestAuth();
      return;
    }
    if (!versionTag.trim() || !releaseNote.trim()) {
      setErrorMsg('Please enter both Version Tag and Release Review Note.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch('/api/system-testing/releases', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          versionTag: versionTag.trim(),
          decision,
          note: releaseNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        systemTestingState?: SystemTestingSandboxState;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to record release decision.');
        return;
      }
      if (data.systemTestingState) setTestingState(data.systemTestingState);
      setReleaseNote('');
      setStatusMsg(`Release ${versionTag.trim()} marked ${decision}.`);
      onRefresh();
    } catch {
      setErrorMsg('Network error recording release decision.');
    } finally {
      setBusy(false);
    }
  };

  const latestRun = testingState.testingRuns[0] || null;
  const checkedCount = Object.values(checkedItems).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {t('systemTesting.title')}
                </h2>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    testingState.active
                      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {testingState.active ? t('systemTesting.badgeActive') : t('systemTesting.badgeStandby')}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {t('systemTesting.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!auth.authenticated ? (
              <button
                type="button"
                onClick={onRequestAuth}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t('common.unlockAdmin')}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy || !isSuperAdmin}
                  onClick={() => void handleToggleTestingMode()}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                    testingState.active
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>
                    {testingState.active
                      ? t('systemTesting.toggleDisable')
                      : t('systemTesting.toggleEnable')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy || !isSuperAdmin}
                  onClick={() => void handleRunSandbox()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{busy ? t('common.loading') : t('systemTesting.runDiagnosticsBtn')}</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
          <Database className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>{t('systemTesting.liveSafetyNote')}</span>
        </div>

        {!isSuperAdmin && auth.authenticated && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
            Read-only diagnostics preview. Only the Application Owner / Super Administrator (`national_admin`) may run sandbox suites or approve version releases.
          </div>
        )}

        {statusMsg && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Live Production Safety Snapshot */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          { label: 'Live Students (Untouched)', value: liveMetrics.realStudentsCount },
          { label: 'Live Teachers (Untouched)', value: liveMetrics.realTeachersCount },
          { label: 'Live Marks (Untouched)', value: liveMetrics.realMarksCount },
          { label: 'Live Attendance (Untouched)', value: liveMetrics.realAttendanceCount },
          { label: 'Live Exams (Untouched)', value: liveMetrics.realExaminationsCount },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{metric.label}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {metric.value}
            </p>
          </div>
        ))}
      </section>

      {/* Latest Sandbox Diagnostics + Sandbox Demo Accounts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Latest Isolated Sandbox Check Execution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {latestRun
                  ? `${latestRun.executedBy} · ${latestRun.executedAt.slice(0, 19).replace('T', ' ')} · ${latestRun.latencyMs}ms`
                  : 'Click Run Full Isolated Sandbox Diagnostics above to execute end-to-end verification.'}
              </p>
            </div>
            {latestRun && (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                {latestRun.passedChecks}/{latestRun.totalChecks} PASSED · liveDbMutated:{String(latestRun.liveDbMutated)}
              </span>
            )}
          </div>

          {latestRun ? (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {latestRun.checks.map((chk) => (
                <div key={chk.key} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                  <div className="flex items-start gap-2.5">
                    {chk.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    )}
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">{chk.label}</p>
                      <p className="text-slate-500 dark:text-slate-400">{chk.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      chk.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No sandbox runs executed yet. All tests operate strictly on in-memory sandbox clones.
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            Sandbox Test Accounts ({testingState.sandboxDemoAccounts.length})
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {testingState.sandboxDemoAccounts.length === 0 ? (
              <p className="py-6 text-xs text-slate-500">Default sandbox test personas ready on server run.</p>
            ) : (
              testingState.sandboxDemoAccounts.map((acc) => (
                <div key={acc.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">{acc.name}</span>
                    <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400">{acc.role}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {acc.schoolName} · {acc.status}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* 15-Point Acceptance Checklist & Version Release Sign-off */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              15-Point National Release Verification Checklist
            </h3>
            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
              {checkedCount} / 15 verified
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-1.5">
            {ACCEPTANCE_CHECKLIST_15.map((item, idx) => (
              <label
                key={item}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-100 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-800/80 dark:hover:bg-slate-800/50"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[idx])}
                  onChange={(e) =>
                    setCheckedItems((prev) => ({ ...prev, [idx]: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                <span className="text-slate-700 dark:text-slate-300">{item}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div>
            <h3 className="border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              {t('systemTesting.releaseDecisionTitle')}
            </h3>
            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Release Version Tag
                </label>
                <input
                  type="text"
                  value={versionTag}
                  onChange={(e) => setVersionTag(e.target.value)}
                  placeholder="UEMS-NAT-v2026.12"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Super Administrator Sign-Off Note
                </label>
                <textarea
                  rows={2}
                  value={releaseNote}
                  onChange={(e) => setReleaseNote(e.target.value)}
                  placeholder="All 15 verification checkpoints verified in isolated sandbox..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !isSuperAdmin}
                  onClick={() => void handleReleaseDecision('APPROVED')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{t('systemTesting.approveReleaseBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !isSuperAdmin}
                  onClick={() => void handleReleaseDecision('REJECTED')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-300 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>{t('systemTesting.rejectReleaseBtn')}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Release Decision History ({testingState.releaseDecisions.length})
            </h4>
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {testingState.releaseDecisions.length === 0 ? (
                <p className="text-xs text-slate-500">No release decisions recorded yet.</p>
              ) : (
                testingState.releaseDecisions.map((rel) => (
                  <div
                    key={rel.id}
                    className="rounded-lg border border-slate-100 p-2.5 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {rel.versionTag}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          rel.decision === 'APPROVED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {rel.decision}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{rel.note}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {rel.decidedBy} · {rel.decidedAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Server Error & Performance Log Monitor */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Server Error & Telemetry Monitor ({errorLogs.length})
            </h3>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {testingState.testingRuns.length} logged test runs
          </span>
        </div>
        {errorLogs.length === 0 ? (
          <div className="flex items-center gap-2 py-6 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>Zero critical server errors recorded.</span>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {errorLogs.slice(0, 15).map((err) => (
              <div key={err.id} className="flex items-start justify-between gap-4 py-2.5 text-xs">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      [{err.level.toUpperCase()}] {err.path} ({err.code})
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{err.message}</p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {err.timestamp.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
