import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, KeyRound, Shield, ShieldCheck, UserCheck } from 'lucide-react';
import type { AuthState, Language, UserRole, WorkspaceData } from '../../types/uems.ts';

interface SecurityAuditViewProps {
  workspace: WorkspaceData;
  lang: Language;
  authState: AuthState;
  onSwitchRole: (role: Exclude<UserRole, 'viewer'>) => Promise<void>;
  onReviewApproval: (approvalId: string, decision: 'approved' | 'rejected', reviewNote: string) => Promise<boolean>;
  onBeginMfaEnroll: () => Promise<{ secretBase32: string; otpauthUri: string; currentCode: string } | null>;
  onConfirmMfaEnroll: (code: string) => Promise<boolean>;
  onDisableMfa: (code: string) => Promise<boolean>;
}

const ROLES: { role: Exclude<UserRole, 'viewer'>; label: string; scope: string }[] = [
  { role: 'national_admin', label: 'National Administrator', scope: 'National governance, MFA setup, institutions, payment policy & full audit' },
  { role: 'regional_admin', label: 'Regional Administrator', scope: 'Multi-school regional oversight, institution registration & transfers' },
  { role: 'zonal_admin', label: 'Zonal Administrator', scope: 'Zonal education supervision, multi-school registration & audit' },
  { role: 'city_admin', label: 'City Administrator', scope: 'Metropolitan/city-wide institution oversight & approvals' },
  { role: 'school_admin', label: 'School Administrator', scope: 'Campus administration, enrollments, transfers & biometric devices' },
  { role: 'director', label: 'School Director', scope: 'Academic oversight, registration activation & official document sign-off' },
  { role: 'registrar', label: 'Registrar', scope: 'National Student Identity UUIDs, Temporary IDs & cross-tier transfers' },
  { role: 'teacher', label: 'Teacher', scope: 'Mark List entry, attendance, behaviour notes & e-learning courses' },
  { role: 'exam_officer', label: 'Examination Officer', scope: 'Examination grading oversight, rosters, transcripts & certificates' },
  { role: 'finance', label: 'Finance Officer', scope: 'Verify registration bank references, fee invoices & ledger' },
  { role: 'student', label: 'Student', scope: 'Scoped strictly to own UUID identity, marks, courses & attendance' },
  { role: 'parent', label: 'Parent / Guardian', scope: 'Scoped strictly to linked children, marks, fees & consents' },
  { role: 'university_admin', label: 'University Administrator', scope: 'Higher education admissions, incoming transfers & degree records' },
];

export const SecurityAuditView: React.FC<SecurityAuditViewProps> = ({
  workspace,
  authState,
  onSwitchRole,
  onReviewApproval,
  onBeginMfaEnroll,
  onConfirmMfaEnroll,
  onDisableMfa,
}) => {
  const { t } = useTranslation();
  const [mfaSetup, setMfaSetup] = useState<{
    secretBase32: string;
    otpauthUri: string;
    currentCode: string;
  } | null>(null);
  const [totpInput, setTotpInput] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const studentMap = new Map(workspace.students.map((s) => [s.id, s]));
  const pendingApprovals = workspace.documentApprovals.filter((a) => a.status === 'pending');

  const handleStartMfa = async () => {
    setMfaBusy(true);
    const data = await onBeginMfaEnroll();
    setMfaBusy(false);
    if (data) {
      setMfaSetup(data);
      setTotpInput('');
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpInput.trim()) return;
    setMfaBusy(true);
    const ok = await onConfirmMfaEnroll(totpInput.trim());
    setMfaBusy(false);
    if (ok) {
      setMfaSetup(null);
      setTotpInput('');
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpInput.trim()) return;
    setMfaBusy(true);
    const ok = await onDisableMfa(totpInput.trim());
    setMfaBusy(false);
    if (ok) {
      setTotpInput('');
    }
  };

  return (
    <div className="space-y-6">
      {/* ESN-X Data Minimization, PIA & Disaster Recovery Governance */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <Shield className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                ESN-X Privacy Impact Assessment (PIA), Data Minimization &amp; DR Readiness
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mandatory governance safeguards for citizen identity, public service triage, AI oversight, and government data-center continuity
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            AES-256-GCM · SCRYPT · NO AUTO-DENIAL
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 text-xs md:grid-cols-3">
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">Data Minimization &amp; Encryption</p>
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              National IDs are stored strictly as AES-256-GCM ciphertext + keyed HMAC-SHA256 duplicate-prevention digests; only masked references are exposed to UI clients. Temporary Service &amp; Education IDs ensure equitable inclusion.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">Human Oversight &amp; Non-Denial</p>
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              Both UI and API enforce zero automated denial of essential public services, healthcare referrals, or student eligibility. AI recommendations require human officer verification and expose uncertainty notices.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">Backup, Offline Queue &amp; Recovery</p>
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              Atomic temp-file writes protect local JSON stores while PostgreSQL migrations support daily automated snapshots (30-day retention) and encrypted WebCrypto offline sync queues during rural connectivity drops.
            </p>
          </div>
        </div>
      </section>

      {/* Multi-Factor Authentication (TOTP) Management */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <KeyRound className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.mfaTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('uems.mfaSubtitle')}
              </p>
            </div>
          </div>
          <span
            className={`font-mono text-xs font-semibold ${
              authState.mfaEnabled
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {authState.mfaEnabled ? t('uems.mfaActive') : t('uems.mfaInactive')}
          </span>
        </div>

        <div className="mt-4">
          {!authState.authenticated || authState.role !== 'national_admin' ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('common.humanReviewRequired')}
            </p>
          ) : authState.mfaEnabled ? (
            <form onSubmit={handleDisableMfa} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('auth.totpCode')}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpInput}
                  onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={mfaBusy || totpInput.length !== 6}
                className="rounded-lg border border-red-300 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400"
              >
                {t('uems.disableMfa')}
              </button>
            </form>
          ) : !mfaSetup ? (
            <button
              type="button"
              onClick={handleStartMfa}
              disabled={mfaBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{t('uems.enrollMfa')}</span>
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t('auth.totpCode')}:
              </p>
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Base32 Secret:</span>
                  <p className="mt-1 break-all font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {mfaSetup.secretBase32}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">OTPAuth URI:</span>
                  <p className="mt-1 break-all font-mono text-slate-600 dark:text-slate-400">
                    {mfaSetup.otpauthUri}
                  </p>
                </div>
              </div>
              <form onSubmit={handleConfirmMfa} className="flex flex-wrap items-end gap-3 pt-1">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('auth.totpCode')}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpInput}
                    onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-44 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={mfaBusy || totpInput.length !== 6}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {t('uems.verifyActivateMfa')}
                </button>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* RBAC Role Switcher (All 13 UEMS X Roles) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <UserCheck className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.rbacTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authState.authenticated
                  ? `${authState.userName} (${authState.role})`
                  : t('common.readOnlyMode')}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {ROLES.map((item) => {
            const active = authState.authenticated && authState.role === item.role;
            return (
              <button
                key={item.role}
                type="button"
                onClick={() => void onSwitchRole(item.role)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-800/40'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{item.scope}</p>
                <p className="mt-2 font-mono text-xs font-medium text-blue-700 dark:text-blue-400">
                  {active ? t('uems.activeScope') : t('uems.switchRole')}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Pending Official Document Approvals */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.docApprovalQueue')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t('uems.docApprovalDesc')}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {pendingApprovals.length} {t('common.pending')}
          </span>
        </div>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {workspace.documentApprovals.map((apr) => {
            const stu = studentMap.get(apr.studentId);
            return (
              <div key={apr.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium uppercase text-slate-800 dark:text-slate-200">
                      {apr.documentType}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{apr.requestedAt}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium ${
                        apr.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : apr.status === 'rejected'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {apr.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {stu?.fullName || apr.studentId} ({stu?.studentCode})
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{apr.requestedBy}</p>
                </div>

                {apr.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void onReviewApproval(apr.id, 'approved', 'Approved via Security & Governance Desk.')
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t('uems.approve')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onReviewApproval(apr.id, 'rejected', 'Returned for verification.')}
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 whitespace-nowrap"
                    >
                      {t('uems.reject')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Registered User Accounts Registry */}
      {workspace.userAccounts.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('common.account')} ({workspace.userAccounts.length})
            </h2>
            <span className="text-xs text-slate-500">{t('common.verified')}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">{t('auth.username')}</th>
                  <th className="px-4 py-2.5">{t('uems.fullName')}</th>
                  <th className="px-4 py-2.5">{t('auth.role')}</th>
                  <th className="px-4 py-2.5">{t('uems.email')}</th>
                  <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.userAccounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {acc.username}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-800 dark:text-slate-200">{acc.fullName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-emerald-700 dark:text-emerald-400">{acc.role}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{acc.email}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">{acc.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Immutable Audit Trail */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('uems.auditTrail')}</h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {workspace.auditLogs.length} {t('uems.recordsCount')}
          </span>
        </div>

        {workspace.auditLogs.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t('uems.auditRestricted')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Entity</th>
                  <th className="px-4 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {log.actorName} ({log.actorRole})
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-medium text-blue-700 dark:text-blue-400">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {log.entityType}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                      {log.details || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
