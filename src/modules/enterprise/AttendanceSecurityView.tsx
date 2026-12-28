import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Download,
  Play,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { enqueueOfflineOperation, readOfflineQueue, type OfflineQueuedItem } from '../../utils/offlineVault.ts';
import type {
  IdentityInvestigationStatus,
  SmartIdentityInvestigationRecord,
  WorkspaceData,
} from '../../types/uems.ts';

interface AttendanceSecurityViewProps {
  workspace: WorkspaceData;
  authToken: string | null;
  offlineSimulated: boolean;
}

export const AttendanceSecurityView: React.FC<AttendanceSecurityViewProps> = ({
  workspace,
  authToken,
  offlineSimulated,
}) => {
  const { t } = useTranslation();
  const [sessionActive, setSessionActive] = useState(false);
  const [classroomName, setClassroomName] = useState('Grade 10 — Section A');
  const [selectedStudentId, setSelectedStudentId] = useState(workspace.students[0]?.id || '');
  const [issueMode, setIssueMode] = useState('');
  const [verifiedCount, setVerifiedCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [silentMode, setSilentMode] = useState(false);
  const [volume, setVolume] = useState(80);
  const [audioLang, setAudioLang] = useState<'om' | 'en' | 'am'>('om');
  const [vibrateEnabled, setVibrateEnabled] = useState(true);
  const [feedback, setFeedback] = useState<string>('');
  const [investigations, setInvestigations] = useState<SmartIdentityInvestigationRecord[]>(
    workspace.enterprise?.identityInvestigations || [],
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedItem[]>([]);

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadInvestigations = useCallback(async () => {
    if (!authToken) return;
    const res = await fetch('/api/enterprise/identity-investigations', { headers: headers() });
    if (res.ok) {
      const data = (await res.json()) as { investigations: SmartIdentityInvestigationRecord[] };
      setInvestigations(data.investigations || []);
    }
  }, [authToken, headers]);

  useEffect(() => {
    void loadInvestigations();
    void readOfflineQueue().then((q) => setOfflineQueue(q.items.filter((i) => i.type === 'attendance')));
  }, [loadInvestigations]);

  const speakNeutralAlert = (text: string) => {
    if (!audioEnabled || silentMode) return;
    if (vibrateEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([120, 60, 120]);
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.volume = Math.max(0, Math.min(1, volume / 100));
        utter.lang = audioLang === 'am' ? 'am-ET' : audioLang === 'om' ? 'om-ET' : 'en-US';
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      } catch {
        // silent fallback if speech synthesis is unavailable
      }
    }
  };

  const handleCheckIdentity = async () => {
    const student = workspace.students.find((s) => s.id === selectedStudentId);
    if (!student) return;

    if (offlineSimulated || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      const queued = await enqueueOfflineOperation({
        type: 'attendance',
        label: `Attendance: ${student.fullName} (${classroomName})`,
        payload: { studentId: student.id, date: new Date().toISOString().slice(0, 10), status: 'Present' },
        syncState: 'waiting_sync',
      });
      setOfflineQueue(queued.items.filter((i) => i.type === 'attendance'));
      setFeedback('Saved Locally — Waiting for Synchronization.');
      return;
    }

    const res = await fetch('/api/enterprise/attendance/check-identity', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        studentId: student.id,
        classroomName,
        detectedIssueType: issueMode || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      status?: string;
      audioMessage?: Record<'en' | 'om' | 'am', string>;
      error?: string;
    };
    if (!res.ok && res.status !== 202) {
      setFeedback(data.error || 'Verification check requires staff sign-in.');
      return;
    }
    const msg = data.audioMessage?.[audioLang] || data.audioMessage?.en || 'Verification processed.';
    speakNeutralAlert(msg);
    if (data.verified) {
      setVerifiedCount((c) => c + 1);
      setFeedback(`Verified Present: ${student.fullName}`);
    } else {
      setPendingCount((c) => c + 1);
      setFeedback(`PENDING IDENTITY VERIFICATION: ${msg}`);
      await loadInvestigations();
    }
  };

  const handleUpdateInvestigation = async (id: string, status: IdentityInvestigationStatus) => {
    const res = await fetch(`/api/enterprise/identity-investigations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadInvestigations();
  };

  const exportCsv = () => {
    const rows = [
      ['ID', 'StudentCode', 'StudentName', 'Classroom', 'AlertType', 'Status', 'DetectedAt'].join(','),
      ...investigations.map((inv) =>
        [inv.id, inv.studentCode, `"${inv.studentName.replace(/"/g, '""')}"`, `"${inv.classroomName.replace(/"/g, '""')}"`, inv.alertType, inv.status, inv.detectedAt].join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'uems-attendance-identity-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('attendanceSec.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('attendanceSec.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          {!sessionActive ? (
            <button
              type="button"
              onClick={() => {
                setSessionActive(true);
                setFeedback(`Attendance session started for ${classroomName}.`);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Play className="h-3.5 w-3.5" />
              <span>START ATTENDANCE</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSessionActive(false);
                setFeedback(`Session stopped. Verified: ${verifiedCount}, Pending Verification: ${pendingCount}.`);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5" />
              <span>STOP ATTENDANCE</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Registered Students</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{workspace.students.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Verified Present</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {verifiedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Pending Verification</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {pendingCount + investigations.filter((i) => i.status === 'new_alert' || i.status === 'pending_review').length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Waiting Offline Sync</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{offlineQueue.length}</p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {feedback}
        </div>
      )}

      {/* Verification & Smart Audio Alert Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Multi-Layer Identity Check
          </h3>
          <input
            type="text"
            value={classroomName}
            onChange={(e) => setClassroomName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {workspace.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.studentCode} — {s.fullName}
              </option>
            ))}
          </select>
          <select
            value={issueMode}
            onChange={(e) => setIssueMode(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Normal Verification (ID / QR / NFC / Digital)</option>
            <option value="card_owner_mismatch">Simulate Card Owner Mismatch Alert</option>
            <option value="duplicate_registration">Simulate Duplicate ID Alert</option>
            <option value="conflicting_session">Simulate Conflicting Session Alert</option>
            <option value="unauthorized_classroom">Simulate Unauthorized Classroom ID</option>
          </select>
          <button
            type="button"
            onClick={() => void handleCheckIdentity()}
            disabled={!selectedStudentId}
            className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
          >
            Verify Student Identity
          </button>
          <p className="text-[11px] text-slate-500">
            Suspicious alerts pause verification for human review only; no student is ever automatically accused or blocked.
          </p>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Smart Neutral Audio Alerts
            </h3>
            <button
              type="button"
              onClick={() => setAudioEnabled((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700"
            >
              {audioEnabled && !silentMode ? <Volume2 className="h-3.5 w-3.5 text-emerald-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
              <span>{audioEnabled ? 'Enabled' : 'Disabled'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500">Alert Language</span>
              <select
                value={audioLang}
                onChange={(e) => setAudioLang(e.target.value as 'om' | 'en' | 'am')}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="om">Afaan Oromoo</option>
                <option value="am">አማርኛ (Amharic)</option>
                <option value="en">English</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Volume ({volume}%)</span>
              <input
                type="range"
                min={0}
                max={100}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={silentMode}
                onChange={(e) => setSilentMode(e.target.checked)}
              />
              <span>Silent Mode</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={vibrateEnabled}
                onChange={(e) => setVibrateEnabled(e.target.checked)}
              />
              <span>Vibration Alerts</span>
            </label>
          </div>
          <p className="text-[11px] text-slate-500">
            Privacy Protection: Audio notifications use neutral verification phrases without announcing personal student details aloud.
          </p>
        </section>
      </div>

      {/* Identity Security Investigation Center */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Identity Security Investigation Center
            </h3>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
          >
            <Download className="h-3 w-3" /> Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 font-medium">Student / ID</th>
                <th className="px-4 py-2.5 font-medium">Classroom / Alert</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Review Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {investigations.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                    No pending identity verification alerts.
                  </td>
                </tr>
              ) : (
                investigations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {inv.studentName}
                      <div className="font-mono text-[11px] text-slate-500">{inv.studentCode}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                        {inv.alertType.replace(/_/g, ' ')}
                      </span>
                      <div className="text-[11px] text-slate-500">{inv.classroomName}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                      {inv.status.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleUpdateInvestigation(inv.id, 'pending_review')}
                        className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50 dark:border-slate-700"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateInvestigation(inv.id, 'false_alarm')}
                        className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50 dark:border-slate-700"
                      >
                        False Alarm
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateInvestigation(inv.id, 'resolved')}
                        className="rounded border border-emerald-200 px-2 py-1 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400"
                      >
                        Resolve
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
