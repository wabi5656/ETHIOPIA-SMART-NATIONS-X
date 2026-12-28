import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Fingerprint,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  WifiOff,
} from 'lucide-react';
import type {
  QrAttendanceAuditEntry,
  QrAttendanceCorrection,
  QrAttendanceSecurityAlert,
  QrAttendanceStatus,
} from '../../types/qrClassroomAttendance.ts';

interface Props {
  authToken: string | null;
  userRole: string;
  onRequireAuth: () => void;
}

interface SessionStats {
  registered: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  pendingReview: number;
  alertsCount: number;
  attendancePct: number;
}

interface TeacherSessionView {
  id: string;
  sessionCode: string;
  schoolId: string;
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
  classTitle: string;
  teacherName: string;
  registeredStudentCount: number;
  opensAt: string;
  closesAt: string;
  lateAfterMinutes: number;
  gracePeriodMinutes: number;
  qrRotationSeconds: number;
  sessionStatus: 'scheduled' | 'active' | 'paused' | 'closed';
  currentTokenValue?: string;
  currentTokenExpiresAt?: string;
  stats: SessionStats;
}

interface RecordView {
  id: string;
  sessionId: string;
  sessionTitle: string;
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
  studentId?: string;
  studentName?: string;
  deviceHash?: string;
  status: QrAttendanceStatus;
  verificationNote: string;
  recordedAt: string;
}

interface OpenSessionSummary {
  id: string;
  sessionCode: string;
  classTitle: string;
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
}

interface PendingOfflineSubmission {
  clientSubmissionId: string;
  sessionIdOrCode: string;
  qrToken: string;
  studentId: string;
  queuedAt: string;
}

const TEACHER_ROLES = new Set([
  'teacher',
  'director',
  'school_admin',
  'registrar',
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'university_admin',
]);

const DEVICE_FP_KEY = 'esn_qr_attendance_device_fp_v1';
const OFFLINE_QUEUE_KEY = 'esn_qr_attendance_pending_queue_v1';

const STATUS_STYLE: Record<string, string> = {
  PRESENT: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200',
  LATE: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  ABSENT: 'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200',
  PENDING_REVIEW: 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200',
  EXCUSED: 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200',
};

function getOrCreateDeviceFingerprint(): string {
  try {
    let existing = localStorage.getItem(DEVICE_FP_KEY);
    if (!existing) {
      const rand = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      existing = `dev-${rand}`;
      localStorage.setItem(DEVICE_FP_KEY, existing);
    }
    return existing;
  } catch {
    return `dev-ephemeral-${Date.now()}`;
  }
}

export const QrClassroomAttendanceView: React.FC<Props> = ({ authToken, userRole, onRequireAuth }) => {
  const isTeacher = TEACHER_ROLES.has(userRole);
  const [tab, setTab] = useState<'student' | 'teacher' | 'audit'>(isTeacher ? 'teacher' : 'student');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Student state
  const [deviceFp] = useState<string>(() => getOrCreateDeviceFingerprint());
  const [deviceLabel, setDeviceLabel] = useState('My Phone');
  const [studentIdInput, setStudentIdInput] = useState('');
  const [sessionInput, setSessionInput] = useState('');
  const [qrTokenInput, setQrTokenInput] = useState('');
  const [myRecords, setMyRecords] = useState<RecordView[]>([]);
  const [myDevices, setMyDevices] = useState<Array<{ id: string; deviceLabel: string; platform: string; status: string }>>([]);
  const [openSessions, setOpenSessions] = useState<OpenSessionSummary[]>([]);
  const [pendingQueue, setPendingQueue] = useState<PendingOfflineSubmission[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as PendingOfflineSubmission[]) : [];
    } catch {
      return [];
    }
  });

  // Teacher state
  const [sessions, setSessions] = useState<TeacherSessionView[]>([]);
  const [records, setRecords] = useState<RecordView[]>([]);
  const [alerts, setAlerts] = useState<QrAttendanceSecurityAlert[]>([]);
  const [corrections, setCorrections] = useState<QrAttendanceCorrection[]>([]);
  const [auditLogs, setAuditLogs] = useState<QrAttendanceAuditEntry[]>([]);
  const [countdown, setCountdown] = useState<number>(0);
  const [activeSessionId, setActiveSessionId] = useState<string>('');

  // Create session form
  const [gradeLabel, setGradeLabel] = useState('Grade 9');
  const [sectionLabel, setSectionLabel] = useState('A');
  const [subjectName, setSubjectName] = useState('');
  const [registeredCount, setRegisteredCount] = useState(35);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [lateAfterMinutes, setLateAfterMinutes] = useState(10);
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(5);
  const [qrRotationSeconds, setQrRotationSeconds] = useState(25);

  // Correction drafts
  const [corStatus, setCorStatus] = useState<Record<string, QrAttendanceStatus>>({});
  const [corReason, setCorReason] = useState<Record<string, string>>({});

  const persistQueue = (next: PendingOfflineSubmission[]) => {
    setPendingQueue(next);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  };

  const fetchStudentHistory = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/qr-attendance/my-history', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const d = await res.json();
      setMyRecords(d.records || []);
      setMyDevices(d.devices || []);
      setOpenSessions(d.openSessions || []);
    } catch {
      // offline friendly
    }
  }, [authToken]);

  const fetchTeacherDashboard = useCallback(async () => {
    if (!authToken || !isTeacher) return;
    try {
      const res = await fetch('/api/qr-attendance/teacher/dashboard', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const d = await res.json();
      const loadedSessions: TeacherSessionView[] = d.sessions || [];
      setSessions(loadedSessions);
      setRecords(d.records || []);
      setAlerts(d.alerts || []);
      setCorrections(d.corrections || []);
      setAuditLogs(d.auditLogs || []);
      if (!activeSessionId && loadedSessions.length > 0) {
        setActiveSessionId(loadedSessions[0].id);
      }
    } catch {
      setError('Could not load teacher attendance dashboard.');
    }
  }, [authToken, isTeacher, activeSessionId]);

  useEffect(() => {
    if (!authToken) return;
    void fetchStudentHistory();
    if (isTeacher) void fetchTeacherDashboard();
  }, [authToken, isTeacher, fetchStudentHistory, fetchTeacherDashboard]);

  const selectedSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];

  // Countdown for rotating QR token display
  useEffect(() => {
    if (!selectedSession?.currentTokenExpiresAt || selectedSession.sessionStatus !== 'active') {
      setCountdown(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((new Date(selectedSession.currentTokenExpiresAt!).getTime() - Date.now()) / 1000));
      setCountdown(remaining);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [selectedSession?.currentTokenExpiresAt, selectedSession?.sessionStatus]);

  const handleBindDevice = async () => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/qr-attendance/devices/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          deviceFingerprint: deviceFp,
          deviceLabel,
          studentId: studentIdInput || undefined,
          platform: navigator.userAgent.slice(0, 35) || 'Web',
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Device binding failed.');
      setNotice(d.note || 'Device bound and hashed securely.');
      void fetchStudentHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Device binding failed.');
    }
  };

  const submitCheckIn = async (payload: PendingOfflineSubmission, fromQueue = false) => {
    if (!authToken) {
      onRequireAuth();
      return false;
    }
    try {
      const res = await fetch(`/api/qr-attendance/sessions/${encodeURIComponent(payload.sessionIdOrCode)}/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          qrToken: payload.qrToken,
          deviceFingerprint: deviceFp,
          studentId: payload.studentId || undefined,
          clientSubmissionId: payload.clientSubmissionId,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Check-in rejected by server.');
        return false;
      }
      if (d.confirmed === true) {
        setNotice(
          `Server confirmed: ${d.record.status} (${d.record.sessionTitle}) — ${d.record.verificationNote}`,
        );
        if (!fromQueue) setQrTokenInput('');
        void fetchStudentHistory();
        if (isTeacher) void fetchTeacherDashboard();
        return true;
      }
      return false;
    } catch {
      // Network unavailable — keep in pending queue (NEVER mark PRESENT locally!)
      if (!fromQueue) {
        persistQueue([payload, ...pendingQueue]);
        setNotice('Offline: submission saved in Pending Queue. It is NOT marked PRESENT until the server confirms.');
      }
      return false;
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const payload: PendingOfflineSubmission = {
      clientSubmissionId: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      sessionIdOrCode: sessionInput.trim(),
      qrToken: qrTokenInput.trim(),
      studentId: studentIdInput.trim(),
      queuedAt: new Date().toISOString(),
    };
    await submitCheckIn(payload, false);
  };

  const handleFlushQueue = async () => {
    if (!authToken || !pendingQueue.length) return;
    setError(null);
    const remaining: PendingOfflineSubmission[] = [];
    for (const item of pendingQueue) {
      const ok = await submitCheckIn(item, true);
      if (!ok) remaining.push(item);
    }
    persistQueue(remaining);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/qr-attendance/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          gradeLabel,
          sectionLabel,
          subjectName,
          registeredStudentCount: registeredCount,
          durationMinutes,
          lateAfterMinutes,
          gracePeriodMinutes,
          qrRotationSeconds,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not start session.');
      setSubjectName('');
      setActiveSessionId(d.session.id);
      setNotice(`Started session ${d.session.sessionCode} with rotating QR token.`);
      void fetchTeacherDashboard();
      void fetchStudentHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Session creation failed.');
    }
  };

  const handleRotateToken = async (sessionId: string) => {
    if (!authToken) return;
    setError(null);
    try {
      const res = await fetch(`/api/qr-attendance/sessions/${encodeURIComponent(sessionId)}/rotate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Rotation failed.');
      setNotice(`Rotated QR token for ${d.sessionCode}. Expires in ${d.rotationSeconds}s.`);
      void fetchTeacherDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rotation failed.');
    }
  };

  const handleSetSessionStatus = async (sessionId: string, sessionStatus: 'active' | 'paused' | 'closed') => {
    if (!authToken) return;
    setError(null);
    try {
      const res = await fetch(`/api/qr-attendance/sessions/${encodeURIComponent(sessionId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ sessionStatus }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Status update failed.');
      setNotice(`Session ${d.session.sessionCode} set to ${sessionStatus}.`);
      void fetchTeacherDashboard();
      void fetchStudentHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleCorrectRecord = async (recordId: string, currentStatus: QrAttendanceStatus) => {
    if (!authToken) return;
    const reason = (corReason[recordId] || '').trim();
    if (!reason) {
      setError('A documented reason is required for every attendance correction.');
      return;
    }
    setError(null);
    try {
      const res = await fetch(`/api/qr-attendance/records/${encodeURIComponent(recordId)}/correct`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ status: corStatus[recordId] || currentStatus, reason }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Correction failed.');
      setCorReason((p) => ({ ...p, [recordId]: '' }));
      setNotice(`Correction audited: ${d.record.status}.`);
      void fetchTeacherDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Correction failed.');
    }
  };

  const handleCopyToken = (val: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(val);
      setNotice('Rotating QR token copied.');
    }
  };

  return (
    <div className="w-full max-w-full space-y-4 overflow-x-hidden">
      {/* Header */}
      <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-5 dark:border-indigo-900/60 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <ClipboardCheck className="h-5 w-5" />
              </span>
              <h1 className="break-words text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                Ethio Smart Attendance &amp; Identity Verification X
              </h1>
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
                v1.0
              </span>
            </div>
            <p className="break-words text-xs text-slate-600 sm:text-sm dark:text-slate-300">
              Zero name-call classroom check-in with rotating time-limited QR tokens, hashed device binding, private duplicate/proxy alerts, and offline pending queue.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void fetchStudentHistory();
              if (isTeacher) void fetchTeacherDashboard();
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('student')}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
            tab === 'student'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          <Fingerprint className="h-3.5 w-3.5 shrink-0" />
          Student Check-In
        </button>
        <button
          type="button"
          onClick={() => setTab('teacher')}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
            tab === 'teacher'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
          Teacher Live Board
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
            tab === 'audit'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          Audit Log
        </button>
      </div>

      {!authToken && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="break-words font-semibold">Sign in required for verified attendance records.</p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Sign In
          </button>
        </div>
      )}

      {error && (
        <div className="break-words rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 break-words rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{notice}</span>
        </div>
      )}

      {/* TAB 1: STUDENT CHECK-IN */}
      {tab === 'student' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">1. Bind Your Authorized Device</h2>
            <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-300">
              A salted SHA-256 hash binds this device to your account to prevent proxy sharing. Adding a second phone triggers approval review.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <input
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="Device label"
                className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <input
                value={studentIdInput}
                onChange={(e) => setStudentIdInput(e.target.value)}
                placeholder="Student ID (optional)"
                className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="button"
                onClick={() => void handleBindDevice()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Register This Device
              </button>
            </div>
            {myDevices.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {myDevices.map((d) => (
                  <span
                    key={d.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {d.deviceLabel} · {d.status}
                  </span>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleStudentSubmit}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">2. Check In With Rotating Classroom QR Token</h2>
            {openSessions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {openSessions.map((ses) => (
                  <button
                    key={ses.id}
                    type="button"
                    onClick={() => setSessionInput(ses.sessionCode)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-200"
                  >
                    {ses.sessionCode} · {ses.classTitle}
                  </button>
                ))}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                value={sessionInput}
                onChange={(e) => setSessionInput(e.target.value)}
                required
                placeholder="Session code or ID (e.g. CLS-ABC12)"
                className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <input
                value={qrTokenInput}
                onChange={(e) => setQrTokenInput(e.target.value)}
                required
                placeholder="Rotating QR token from board"
                className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Submit Attendance
            </button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Status is NEVER shown as PRESENT until the server confirms persistence.
            </p>
          </form>

          {pendingQueue.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950 dark:text-amber-100">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  Offline Pending Queue ({pendingQueue.length}) — Not Confirmed Yet
                </div>
                <button
                  type="button"
                  onClick={() => void handleFlushQueue()}
                  className="rounded-lg bg-amber-700 px-3 py-1 text-xs font-semibold text-white"
                >
                  Retry Sync
                </button>
              </div>
              {pendingQueue.map((q) => (
                <div key={q.clientSubmissionId} className="break-words text-[11px] text-amber-900 dark:text-amber-200">
                  PENDING SYNC · {q.sessionIdOrCode} · queued {new Date(q.queuedAt).toLocaleTimeString()}
                </div>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              My Private Attendance History ({myRecords.length})
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Strictly scoped to your account. Other students&apos; attendance records are never accessible.
            </p>
            {!myRecords.length ? (
              <p className="mt-2 text-xs text-slate-500">No attendance records yet.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {myRecords.map((r) => (
                  <div
                    key={r.id}
                    className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="break-words text-xs font-bold text-slate-900 dark:text-white">{r.sessionTitle}</span>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[r.status] || ''}`}>
                        {r.status}
                      </span>
                    </div>
                    <div className="mt-1 break-words text-[11px] text-slate-600 dark:text-slate-300">
                      {r.verificationNote} · {new Date(r.recordedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TEACHER LIVE BOARD */}
      {tab === 'teacher' && (
        <div className="space-y-4">
          {!isTeacher ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              The Teacher Live Board and private verification alerts are restricted to authorized teachers and school administrators.
            </div>
          ) : (
            <>
              <form
                onSubmit={handleCreateSession}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Start New Rotating QR Classroom Session</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <input
                    value={gradeLabel}
                    onChange={(e) => setGradeLabel(e.target.value)}
                    placeholder="Grade"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    value={sectionLabel}
                    onChange={(e) => setSectionLabel(e.target.value)}
                    placeholder="Section"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    value={subjectName}
                    onChange={(e) => setSubjectName(e.target.value)}
                    required
                    placeholder="Subject name (e.g. Mathematics)"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white sm:col-span-2"
                  />
                  <input
                    type="number"
                    min={1}
                    value={registeredCount}
                    onChange={(e) => setRegisteredCount(Number(e.target.value) || 35)}
                    placeholder="Registered students"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 45)}
                    placeholder="Duration (min)"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={lateAfterMinutes}
                    onChange={(e) => setLateAfterMinutes(Number(e.target.value) || 10)}
                    placeholder="Late after (min)"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    min={10}
                    max={120}
                    value={qrRotationSeconds}
                    onChange={(e) => setQrRotationSeconds(Number(e.target.value) || 25)}
                    placeholder="QR rotation (sec)"
                    className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    Grace period (min):
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={gracePeriodMinutes}
                      onChange={(e) => setGracePeriodMinutes(Number(e.target.value) || 0)}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </label>
                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Start Session
                  </button>
                </div>
              </form>

              {sessions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSessionId(s.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        selectedSession?.id === s.id
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {s.sessionCode} · {s.classTitle}
                    </button>
                  ))}
                </div>
              )}

              {selectedSession && (
                <div className="space-y-4 rounded-2xl border border-indigo-200 bg-white p-4 dark:border-indigo-900/60 dark:bg-slate-900">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="break-words text-base font-bold text-slate-900 dark:text-white">
                        {selectedSession.classTitle}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Code: {selectedSession.sessionCode} · Status: {selectedSession.sessionStatus.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRotateToken(selectedSession.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Rotate Token
                      </button>
                      {selectedSession.sessionStatus === 'active' ? (
                        <button
                          type="button"
                          onClick={() => void handleSetSessionStatus(selectedSession.id, 'paused')}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          Pause
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleSetSessionStatus(selectedSession.id, 'active')}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSetSessionStatus(selectedSession.id, 'closed')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-900"
                      >
                        <Square className="h-3.5 w-3.5" />
                        Close
                      </button>
                    </div>
                  </div>

                  {/* Rotating QR token display */}
                  {selectedSession.currentTokenValue && selectedSession.sessionStatus === 'active' && (
                    <div className="rounded-xl border border-dashed border-indigo-400 bg-indigo-50/70 p-4 text-center dark:border-indigo-700 dark:bg-indigo-950/30">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-800 dark:text-indigo-200">
                        Active Rotating QR Token
                      </div>
                      <div className="mt-2 break-all font-mono text-lg font-bold tracking-wider text-slate-900 sm:text-2xl dark:text-white">
                        {selectedSession.currentTokenValue}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-xs text-indigo-900 dark:text-indigo-200">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Clock className="h-3.5 w-3.5" />
                          Expires in {countdown}s
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyToken(selectedSession.currentTokenValue!)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-900 shadow-sm dark:bg-slate-800 dark:text-indigo-100"
                        >
                          <Copy className="h-3 w-3" />
                          Copy
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Live stats */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                    {[
                      { label: 'Registered', value: selectedSession.stats.registered },
                      { label: 'Present', value: selectedSession.stats.present },
                      { label: 'Late', value: selectedSession.stats.late },
                      { label: 'Absent', value: selectedSession.stats.absent },
                      { label: 'Excused', value: selectedSession.stats.excused },
                      { label: 'Review', value: selectedSession.stats.pendingReview },
                      { label: 'Alerts', value: selectedSession.stats.alertsCount },
                      { label: 'Rate', value: `${selectedSession.stats.attendancePct}%` },
                    ].map((tile) => (
                      <div
                        key={tile.label}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center dark:border-slate-700 dark:bg-slate-800/60"
                      >
                        <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                          {tile.label}
                        </div>
                        <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">{tile.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Private security alerts (teacher only) */}
              {alerts.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-900/60 dark:bg-orange-950/30">
                  <div className="flex items-center gap-2 text-sm font-bold text-orange-950 dark:text-orange-100">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Private Verification Alerts — Teacher Only ({alerts.length})
                  </div>
                  <p className="text-[11px] text-orange-900 dark:text-orange-200">
                    Never displayed publicly to students. Suspicious attempts are held as PENDING_REVIEW for respectful private verification.
                  </p>
                  {alerts.slice(0, 15).map((a) => (
                    <div
                      key={a.id}
                      className="min-w-0 rounded-lg border border-orange-200 bg-white p-2.5 text-xs dark:border-orange-900/50 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {a.alertType} ({a.severity})
                        </span>
                        <span className="text-[11px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                      </div>
                      <div className="mt-0.5 break-words text-[11px] text-slate-700 dark:text-slate-300">
                        {a.studentNamePrivate || a.studentId || 'Account'} · {a.details}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Student records & corrections */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Classroom Check-In Records &amp; Manual Corrections ({records.length})
                </h3>
                {!records.length ? (
                  <p className="text-xs text-slate-500">No student check-ins recorded yet.</p>
                ) : (
                  records.map((r) => (
                    <div
                      key={r.id}
                      className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 break-words text-xs font-bold text-slate-900 dark:text-white">
                          {r.studentName || r.studentId} · {r.sessionTitle}
                        </div>
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[r.status] || ''}`}>
                          {r.status}
                        </span>
                      </div>
                      <div className="break-words text-[11px] text-slate-600 dark:text-slate-300">
                        {r.verificationNote} · {new Date(r.recordedAt).toLocaleString()}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <select
                          value={corStatus[r.id] || r.status}
                          onChange={(e) => setCorStatus((p) => ({ ...p, [r.id]: e.target.value as QrAttendanceStatus }))}
                          className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        >
                          <option value="PRESENT">PRESENT</option>
                          <option value="LATE">LATE</option>
                          <option value="ABSENT">ABSENT</option>
                          <option value="PENDING_REVIEW">PENDING_REVIEW</option>
                          <option value="EXCUSED">EXCUSED</option>
                        </select>
                        <input
                          value={corReason[r.id] || ''}
                          onChange={(e) => setCorReason((p) => ({ ...p, [r.id]: e.target.value }))}
                          placeholder="Correction reason (required)"
                          className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCorrectRecord(r.id, r.status)}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Apply Audited Correction
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: AUDIT LOG */}
      {tab === 'audit' && (
        <div className="space-y-4">
          {!isTeacher ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Corrections and security audit trails are visible only to authorized teachers and administrators.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Teacher Corrections ({corrections.length})
                </h2>
                {!corrections.length ? (
                  <p className="mt-2 text-xs text-slate-500">No corrections recorded yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {corrections.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {c.previousStatus} → {c.newStatus} ({c.changedByName})
                        </div>
                        <div className="break-words text-[11px] text-slate-600 dark:text-slate-300">
                          {c.reason} · {new Date(c.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Attendance Audit Trail ({auditLogs.length})
                </h2>
                {!auditLogs.length ? (
                  <p className="mt-2 text-xs text-slate-500">No audit entries yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {auditLogs.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50"
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">{a.action}</span>
                          <span className="text-[11px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                        </div>
                        <div className="break-words text-[11px] text-slate-600 dark:text-slate-300">
                          {a.actorRole} · {a.details}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
