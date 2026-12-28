import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  DatabaseBackup,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  Student,
  StudentDeletionRequest,
  StudentEncryptedBackupRecord,
  StudentProtectionAuditEntry,
  StudentProtectionSummary,
  UserRole,
} from '../../types/uems.ts';

interface ProtectionOverviewResponse {
  isGlobalSuperAdmin: boolean;
  mfaEnabled: boolean;
  summary: StudentProtectionSummary;
  archivedStudents: Student[];
  activeStudents: Array<{
    id: string;
    studentUuid: string;
    studentCode: string;
    fullName: string;
    schoolId: string;
    gradeLevel: string;
    section: string;
    enrollmentDate: string;
    status: string;
    integrityHash: string;
    protectedFieldsLocked: boolean;
  }>;
  deletionRequests: StudentDeletionRequest[];
  auditEntries: StudentProtectionAuditEntry[];
  securityAlerts: StudentProtectionAuditEntry[];
  encryptedBackups: StudentEncryptedBackupRecord[];
  autoBackupEnabled: boolean;
}

interface StudentProtectionViewProps {
  authToken?: string | null;
  currentRole?: UserRole;
  onRequireAuth?: () => void;
  onRefreshWorkspace?: () => Promise<void>;
}

type ProtectionTab = 'vault' | 'approvals' | 'audit' | 'backups' | 'security';

function formatBytes(n: number): string {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const StudentProtectionView: React.FC<StudentProtectionViewProps> = ({
  authToken,
  onRequireAuth,
  onRefreshWorkspace,
}) => {
  const [tab, setTab] = useState<ProtectionTab>('vault');
  const [data, setData] = useState<ProtectionOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);

  // Archive / Deletion request modal state
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; code: string; name: string } | null>(null);
  const [archiveMode, setArchiveMode] = useState<'archive' | 'request_delete'>('archive');
  const [archiveReason, setArchiveReason] = useState('');

  // Step 2 Permanent Delete Approval state (Global Super Admin + Password + MFA)
  const [approveTarget, setApproveTarget] = useState<StudentDeletionRequest | null>(null);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [approvalReason, setApprovalReason] = useState('');

  // Backup state
  const [backupLabel, setBackupLabel] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<StudentEncryptedBackupRecord | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreReason, setRestoreReason] = useState('');

  // MFA Enrollment state
  const [mfaEnrollment, setMfaEnrollment] = useState<{
    secretBase32: string;
    otpauthUri: string;
    currentCode: string;
  } | null>(null);
  const [mfaVerifyInput, setMfaVerifyInput] = useState('');

  // Integrity Check Result
  const [integrityReport, setIntegrityReport] = useState<{
    totalChecked: number;
    validCount: number;
    mismatchCount: number;
    mismatches: Array<{ id: string; studentCode: string; fullName: string }>;
  } | null>(null);

  const apiCall = useCallback(
    async <T,>(url: string, method = 'GET', body?: Record<string, unknown>) => {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      if (body) headers['Content-Type'] = 'application/json';
      const res = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data: json as T & { error?: string } };
    },
    [authToken],
  );

  const loadOverview = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await apiCall<ProtectionOverviewResponse>('/api/student-protection/overview');
      if (res.ok) {
        setData(res.data);
      } else {
        setNotice({ text: res.data?.error || 'Could not load protection overview.', tone: 'err' });
      }
    } finally {
      setLoading(false);
    }
  }, [apiCall, authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSubmitArchiveOrRequest = async () => {
    if (!archiveTarget) return;
    const endpoint =
      archiveMode === 'archive'
        ? `/api/student-protection/students/${encodeURIComponent(archiveTarget.id)}/archive`
        : `/api/student-protection/students/${encodeURIComponent(archiveTarget.id)}/deletion-request`;
    const res = await apiCall(endpoint, 'POST', { reason: archiveReason });
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Action blocked.', tone: 'err' });
      return;
    }
    setNotice({
      text:
        archiveMode === 'archive'
          ? `${archiveTarget.name} safely archived. All original records remain intact.`
          : `Step 1 complete: ${archiveTarget.name} soft-archived and deletion request sent to Global Super Admin.`,
      tone: 'ok',
    });
    setArchiveTarget(null);
    setArchiveReason('');
    await loadOverview();
    if (onRefreshWorkspace) await onRefreshWorkspace();
  };

  const handleRestoreStudent = async (student: Student) => {
    const res = await apiCall(`/api/student-protection/students/${encodeURIComponent(student.id)}/restore`, 'POST', {
      reason: 'Restored by Global Super Admin from Protection Dashboard.',
    });
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Restore failed.', tone: 'err' });
      return;
    }
    setNotice({ text: `${student.fullName} restored successfully.`, tone: 'ok' });
    await loadOverview();
    if (onRefreshWorkspace) await onRefreshWorkspace();
  };

  const handleRejectRequest = async (reqItem: StudentDeletionRequest) => {
    const res = await apiCall(
      `/api/student-protection/deletion-requests/${encodeURIComponent(reqItem.id)}/reject`,
      'POST',
      { reason: 'Rejected by Global Super Admin — record remains preserved.' },
    );
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Could not reject request.', tone: 'err' });
      return;
    }
    setNotice({ text: `Deletion request for ${reqItem.studentName} rejected.`, tone: 'ok' });
    await loadOverview();
  };

  const handleApprovePermanentDelete = async () => {
    if (!approveTarget) return;
    const res = await apiCall(
      `/api/student-protection/deletion-requests/${encodeURIComponent(approveTarget.id)}/approve-permanent-delete`,
      'POST',
      {
        confirmPhrase,
        password: adminPassword,
        mfaCode,
        reason: approvalReason,
      },
    );
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Permanent deletion rejected.', tone: 'err' });
      return;
    }
    setNotice({
      text: `Authorized permanent deletion completed for ${approveTarget.studentName}. Pre-delete AES-256-GCM encrypted backup saved.`,
      tone: 'warn',
    });
    setApproveTarget(null);
    setConfirmPhrase('');
    setAdminPassword('');
    setMfaCode('');
    setApprovalReason('');
    await loadOverview();
    if (onRefreshWorkspace) await onRefreshWorkspace();
  };

  const handleCreateBackup = async () => {
    const res = await apiCall<{ backup: StudentEncryptedBackupRecord }>(
      '/api/student-protection/backups',
      'POST',
      { label: backupLabel.trim() || undefined },
    );
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Failed to create encrypted backup.', tone: 'err' });
      return;
    }
    setBackupLabel('');
    setNotice({ text: `Encrypted AES-256-GCM backup created (${res.data.backup.id}).`, tone: 'ok' });
    await loadOverview();
  };

  const handleVerifyBackup = async (b: StudentEncryptedBackupRecord) => {
    const res = await apiCall<{ valid: boolean; studentCount: number | null; error?: string }>(
      `/api/student-protection/backups/${encodeURIComponent(b.id)}/verify`,
      'POST',
    );
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Verification failed.', tone: 'err' });
      return;
    }
    setNotice({
      text: res.data.valid
        ? `Backup ${b.id} verified: AES-256-GCM decryption valid (${res.data.studentCount} students readable).`
        : `Backup ${b.id} warning: ${res.data.error || 'Corrupted or missing.'}`,
      tone: res.data.valid ? 'ok' : 'err',
    });
    await loadOverview();
  };

  const handleRestoreFromBackup = async () => {
    if (!restoreTarget) return;
    const res = await apiCall<{ restoredStudentsCount: number }>(
      `/api/student-protection/backups/${encodeURIComponent(restoreTarget.id)}/restore`,
      'POST',
      { password: restorePassword, reason: restoreReason },
    );
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Restore failed.', tone: 'err' });
      return;
    }
    setNotice({
      text: `Recovery complete: ${res.data.restoredStudentsCount} missing student record(s) restored from encrypted backup.`,
      tone: 'ok',
    });
    setRestoreTarget(null);
    setRestorePassword('');
    setRestoreReason('');
    await loadOverview();
    if (onRefreshWorkspace) await onRefreshWorkspace();
  };

  const handleRunIntegrityCheck = async () => {
    const res = await apiCall<{
      totalChecked: number;
      validCount: number;
      mismatchCount: number;
      mismatches: Array<{ id: string; studentCode: string; fullName: string }>;
    }>('/api/student-protection/verify-integrity', 'POST');
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Integrity check failed.', tone: 'err' });
      return;
    }
    setIntegrityReport(res.data);
    setNotice({
      text:
        res.data.mismatchCount === 0
          ? `All ${res.data.totalChecked} student records passed SHA-256 integrity verification.`
          : `Warning: ${res.data.mismatchCount} integrity mismatch(es) detected!`,
      tone: res.data.mismatchCount === 0 ? 'ok' : 'err',
    });
  };

  const handleStartMfaEnroll = async () => {
    const res = await apiCall<{ secretBase32: string; otpauthUri: string; currentCode: string }>(
      '/api/student-protection/mfa/enroll',
      'POST',
    );
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Could not start MFA enrollment.', tone: 'err' });
      return;
    }
    setMfaEnrollment(res.data);
    setMfaVerifyInput(res.data.currentCode || '');
  };

  const handleConfirmMfaEnroll = async () => {
    const res = await apiCall('/api/student-protection/mfa/verify-enroll', 'POST', {
      code: mfaVerifyInput,
    });
    if (!res.ok) {
      setNotice({ text: res.data?.error || 'Invalid 6-digit MFA code.', tone: 'err' });
      return;
    }
    setMfaEnrollment(null);
    setMfaVerifyInput('');
    setNotice({ text: 'MFA (TOTP) enabled for Global Super Admin sensitive operations.', tone: 'ok' });
    await loadOverview();
  };

  if (!authToken) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-emerald-700 dark:text-emerald-400" />
        <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">
          Permanent Student Registration Protection
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
          Administrator sign-in is required to view archived student records, security audit logs,
          encrypted backups, and two-step deletion approvals.
        </p>
        {onRequireAuth && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-5 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Sign In as Administrator
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-2xl border border-emerald-200 bg-white p-5 dark:border-emerald-900/60 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>PERMANENT RECORD VAULT</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
              Permanent Student Registration Protection &amp; Admin Authorization
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No ordinary user, teacher, or limited admin can delete registered students. Permanent deletion requires Global Super Admin authority, explicit confirmation phrase, password verification, 6-digit MFA, and an automatic pre-delete AES-256-GCM encrypted backup.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                data?.isGlobalSuperAdmin
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
              }`}
            >
              {data?.isGlobalSuperAdmin ? 'Global Super Admin Verified' : 'Limited Admin (View / Request Only)'}
            </span>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <b className="block font-mono text-2xl tabular-nums text-slate-900 dark:text-slate-100">
              {data?.summary.totalRegistered ?? 0}
            </b>
            <span className="text-[11px] text-slate-500">Total Registered</span>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <b className="block font-mono text-2xl tabular-nums text-emerald-800 dark:text-emerald-300">
              {data?.summary.activeCount ?? 0}
            </b>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400">Active Records</span>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
            <b className="block font-mono text-2xl tabular-nums text-amber-800 dark:text-amber-300">
              {data?.summary.archivedCount ?? 0}
            </b>
            <span className="text-[11px] text-amber-700 dark:text-amber-400">Archived (Soft)</span>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 dark:border-sky-900/60 dark:bg-sky-950/20">
            <b className="block font-mono text-2xl tabular-nums text-sky-800 dark:text-sky-300">
              {data?.summary.pendingDeletionRequests ?? 0}
            </b>
            <span className="text-[11px] text-sky-700 dark:text-sky-400">Pending Approvals</span>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50/50 p-3 dark:border-red-900/60 dark:bg-red-950/20">
            <b className="block font-mono text-2xl tabular-nums text-red-800 dark:text-red-300">
              {data?.summary.blockedAttemptsCount ?? 0}
            </b>
            <span className="text-[11px] text-red-700 dark:text-red-400">Blocked Attempts</span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <b className="block font-mono text-2xl tabular-nums text-slate-900 dark:text-slate-100">
              {data?.summary.backupCount ?? 0}
            </b>
            <span className="text-[11px] text-slate-500">Encrypted Backups</span>
          </div>
        </div>
      </section>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.tone === 'err'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200'
              : notice.tone === 'warn'
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'vault', label: 'Vault & Recovery' },
            { id: 'approvals', label: `Two-Step Approvals (${data?.summary.pendingDeletionRequests ?? 0})` },
            { id: 'audit', label: `Security Audit & Alerts (${data?.summary.blockedAttemptsCount ?? 0})` },
            { id: 'backups', label: 'Encrypted Backups' },
            { id: 'security', label: 'MFA & Integrity Check' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
              tab === item.id
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Vault & Recovery */}
      {tab === 'vault' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Archive className="h-4 w-4 text-amber-600" />
              <span>Archived / Soft-Deleted Records ({data?.archivedStudents.length ?? 0})</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Original grades, attendance, identity, and invoice records remain preserved here until restored or permanently deleted with Global Super Admin MFA.
            </p>
            <div className="mt-3 space-y-2.5">
              {!data?.archivedStudents.length ? (
                <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  No archived student records.
                </div>
              ) : (
                data.archivedStudents.map((stu) => (
                  <div
                    key={stu.id}
                    className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/20"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <strong className="text-slate-900 dark:text-slate-100">{stu.fullName}</strong>
                        <div className="font-mono text-[11px] text-slate-500">
                          {stu.studentCode} · {stu.gradeLevel}-{stu.section}
                        </div>
                        <div className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                          Archived by {stu.archivedBy || 'Admin'}: {stu.archiveReason || 'Soft archived'}
                        </div>
                      </div>
                      {data.isGlobalSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleRestoreStudent(stu)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Protected Active Students ({data?.activeStudents.length ?? 0})</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Immutable fields (ID, name, enrollment date) are locked with SHA-256 integrity hashes.
            </p>
            <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {(data?.activeStudents || []).slice(0, 40).map((stu) => (
                <div
                  key={stu.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{stu.fullName}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {stu.studentCode} · {stu.gradeLevel}-{stu.section} · SHA256:{stu.integrityHash.slice(0, 8)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setArchiveTarget({ id: stu.id, code: stu.studentCode, name: stu.fullName });
                        setArchiveMode('archive');
                        setArchiveReason('');
                      }}
                      className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                    >
                      Soft Archive
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setArchiveTarget({ id: stu.id, code: stu.studentCode, name: stu.fullName });
                        setArchiveMode('request_delete');
                        setArchiveReason('');
                      }}
                      className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
                    >
                      Request Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Two-Step Deletion Approvals */}
      {tab === 'approvals' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Two-Step Deletion Approval Queue
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Step 1 archives the student safely. Step 2 permanently removes the record ONLY after Global Super Admin enters confirmation phrase, password, 6-digit MFA code, and reason.
          </p>
          <div className="mt-4 space-y-3">
            {!data?.deletionRequests.length ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                No deletion requests recorded.
              </div>
            ) : (
              data.deletionRequests.map((reqItem) => (
                <div
                  key={reqItem.id}
                  className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-slate-900 dark:text-slate-100">
                          {reqItem.studentName}
                        </strong>
                        <span className="font-mono text-[11px] text-slate-500">{reqItem.studentCode}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            reqItem.status === 'pending_super_admin'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                              : reqItem.status === 'approved_permanently_deleted'
                                ? 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          }`}
                        >
                          {reqItem.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">
                        <strong>Reason:</strong> {reqItem.reason}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Requested by {reqItem.requestedBy} ({reqItem.requestedByRole}) ·{' '}
                        {new Date(reqItem.createdAt).toLocaleString()}
                      </p>
                      {reqItem.snapshotBackupId && (
                        <p className="mt-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          Pre-Delete Encrypted Backup: {reqItem.snapshotBackupId}
                        </p>
                      )}
                    </div>
                    {reqItem.status === 'pending_super_admin' && data.isGlobalSuperAdmin && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRejectRequest(reqItem)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setApproveTarget(reqItem);
                            setConfirmPhrase('');
                            setAdminPassword('');
                            setMfaCode('');
                            setApprovalReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Authorize Permanent Delete (MFA)</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 3: Security Audit & Blocked Attempt Alerts */}
      {tab === 'audit' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <ShieldAlert className="h-4 w-4 text-red-600" />
            <span>Security Activity History &amp; Blocked Attempts</span>
          </h3>
          <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {!data?.auditEntries.length ? (
              <div className="p-6 text-center text-xs text-slate-500">No security audit entries yet.</div>
            ) : (
              data.auditEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={`p-3 text-xs ${
                    entry.blocked ? 'bg-red-50/60 dark:bg-red-950/20' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          entry.blocked || entry.severity === 'critical'
                            ? 'bg-red-600 text-white'
                            : entry.severity === 'warning'
                              ? 'bg-amber-200 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                              : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {entry.action}
                      </span>
                      {entry.studentName && (
                        <strong className="text-slate-900 dark:text-slate-100">
                          {entry.studentName} ({entry.studentCode})
                        </strong>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(entry.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{entry.reason}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Actor: {entry.actorName} ({entry.actorRole})
                    {entry.details ? ` · ${entry.details}` : ''}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 4: Encrypted Backups & Restore */}
      {tab === 'backups' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <DatabaseBackup className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>AES-256-GCM Encrypted Student Vault Backups</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Automatic backups run on new student registrations and immediately before any authorized permanent deletion.
              </p>
            </div>
            {data?.isGlobalSuperAdmin && (
              <div className="flex flex-wrap gap-2">
                <input
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder="Optional backup label…"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => void handleCreateBackup()}
                  className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Create Encrypted Backup
                </button>
              </div>
            )}
          </div>

          {!data?.isGlobalSuperAdmin ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              Encrypted vault backups can only be managed and restored by the verified Global Super Admin.
            </div>
          ) : !data.encryptedBackups.length ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              No encrypted backups yet. Register a student or click Create Encrypted Backup.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.encryptedBackups.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <strong className="text-slate-900 dark:text-slate-100">{b.label}</strong>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                        {b.encryptionAlg}
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {b.trigger}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {b.studentCount} students ({b.archivedCount} archived) · {formatBytes(b.byteLength)} · SHA256:{b.sha256Checksum.slice(0, 12)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Created {new Date(b.createdAt).toLocaleString()} · Verified {b.restoreTestCount}x ({b.lastVerifyStatus || 'pending'})
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleVerifyBackup(b)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      Verify Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRestoreTarget(b);
                        setRestorePassword('');
                        setRestoreReason('');
                      }}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      Restore Missing
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: MFA & Integrity Check */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Multi-Factor Authentication (TOTP MFA)</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              MFA is strictly mandatory before authorizing permanent student record deletion.
            </p>
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              Status:{' '}
              <strong className={data?.mfaEnabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {data?.mfaEnabled ? 'ACTIVE (6-Digit TOTP Enforced)' : 'NOT YET ENROLLED'}
              </strong>
            </div>

            {data?.isGlobalSuperAdmin && !data.mfaEnabled && !mfaEnrollment && (
              <button
                type="button"
                onClick={() => void handleStartMfaEnroll()}
                className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Enroll TOTP MFA Now
              </button>
            )}

            {mfaEnrollment && (
              <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
                <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                  Save this secret key in Google Authenticator / Authy:
                </p>
                <div className="break-all rounded-lg bg-slate-950 p-2.5 font-mono text-xs text-emerald-300">
                  {mfaEnrollment.secretBase32}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Enter the current 6-digit code to activate MFA protection:
                </p>
                <div className="flex gap-2">
                  <input
                    value={mfaVerifyInput}
                    onChange={(e) => setMfaVerifyInput(e.target.value)}
                    placeholder="6-digit code"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => void handleConfirmMfaEnroll()}
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Activate
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>SHA-256 Student Integrity Audit</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Verifies that student UUID, Student ID, full name, enrollment date, and school ID have not been tampered with directly in storage.
            </p>
            {data?.isGlobalSuperAdmin && (
              <button
                type="button"
                onClick={() => void handleRunIntegrityCheck()}
                className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                Run Integrity Check on All Students
              </button>
            )}
            {integrityReport && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
                <p>
                  Checked: <strong>{integrityReport.totalChecked}</strong> · Valid:{' '}
                  <strong className="text-emerald-700">{integrityReport.validCount}</strong> · Mismatches:{' '}
                  <strong className={integrityReport.mismatchCount > 0 ? 'text-red-700' : 'text-emerald-700'}>
                    {integrityReport.mismatchCount}
                  </strong>
                </p>
                {integrityReport.mismatches.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-red-700">
                    {integrityReport.mismatches.map((m) => (
                      <li key={m.id}>
                        {m.fullName} ({m.studentCode})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* INLINE MODAL: Soft Archive / Request Deletion */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {archiveMode === 'archive' ? 'Soft Archive Student Record' : 'Step 1: Request Permanent Deletion'}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              Target: <strong>{archiveTarget.name}</strong> ({archiveTarget.code}). Original data will be preserved safely.
            </p>
            <textarea
              rows={3}
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder={
                archiveMode === 'archive'
                  ? 'Enter archive reason (min 5 characters)…'
                  : 'Enter detailed reason for Global Super Admin review (min 8 characters)…'
              }
              className="mt-3 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitArchiveOrRequest()}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                  archiveMode === 'archive'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {archiveMode === 'archive' ? 'Confirm Soft Archive' : 'Submit Deletion Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE MODAL: Step 2 Permanent Delete (Global Super Admin + Password + MFA) */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-red-300 bg-white p-6 shadow-2xl dark:border-red-900 dark:bg-slate-900">
            <div className="flex items-start gap-2.5 text-red-700 dark:text-red-400">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="text-base font-bold">Step 2: Authorize Permanent Deletion</h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  An AES-256-GCM encrypted backup snapshot will automatically be created before removing{' '}
                  <strong>{approveTarget.studentName}</strong> ({approveTarget.studentCode}).
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Type exact confirmation phrase:{' '}
                  <code className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    PERMANENTLY DELETE {approveTarget.studentCode}
                  </code>
                </label>
                <input
                  value={confirmPhrase}
                  onChange={(e) => setConfirmPhrase(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Super Admin Password / Passcode
                  </label>
                  <input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    6-Digit TOTP MFA Code
                  </label>
                  <input
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Final Authorization Reason (min 8 chars)
                </label>
                <textarea
                  rows={2}
                  value={approvalReason}
                  onChange={(e) => setApprovalReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleApprovePermanentDelete()}
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                Verify MFA &amp; Permanently Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE MODAL: Restore from Encrypted Backup */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Restore Missing Records from Backup
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Restores missing students from <strong>{restoreTarget.label}</strong> without overwriting newer registrations.
            </p>
            <div className="mt-3 space-y-2.5 text-xs">
              <input
                type="password"
                value={restorePassword}
                onChange={(e) => setRestorePassword(e.target.value)}
                placeholder="Super Admin password / passcode"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                placeholder="Recovery reason (optional)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreFromBackup()}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Confirm Recovery
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
