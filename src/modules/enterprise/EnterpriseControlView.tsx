import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  HardDriveDownload,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  AuthState,
  EnterpriseBackupRecord,
  InstitutionAdminAssignment,
  InstitutionAdminTier,
  InstitutionalPolicyConfig,
  ProfileAdminMenuPermission,
  SecurityIncidentRecord,
  WorkspaceData,
} from '../../types/uems.ts';

interface MonitoringPayload {
  runtimeHonestyNote: string;
  institutions: { total: number; active: number };
  users: { totalAccounts: number; activeAccounts: number; activeSessions: number; onlineAdmins: number };
  security: {
    failedLoginAttempts: number;
    lockedAccountsCount: number;
    mfaEnabledWorkspace: boolean;
    openSecurityIncidents: number;
    pendingIdentityInvestigations: number;
    auditChain: { valid: boolean; checkedEntries: number; reason: string };
  };
  health: {
    apiStatus: string;
    databaseStatus: string;
    storageMb: number;
    activeAttendanceSessions: number;
    backupCount: number;
    lastBackupAt: string | null;
    uptimeSeconds: number;
  };
  ownerVerified: boolean;
}

interface EnterpriseControlViewProps {
  workspace: WorkspaceData;
  authState: AuthState;
  authToken: string | null;
  onRefreshWorkspace: () => Promise<void>;
}

type TabKey = 'monitoring' | 'institutions' | 'permissions' | 'security' | 'backups';

export const EnterpriseControlView: React.FC<EnterpriseControlViewProps> = ({
  workspace,
  authState,
  authToken,
  onRefreshWorkspace,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabKey>('monitoring');
  const [monitoring, setMonitoring] = useState<MonitoringPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [instAdmins, setInstAdmins] = useState<InstitutionAdminAssignment[]>(
    workspace.enterprise?.institutionAdmins || [],
  );
  const [policies, setPolicies] = useState<InstitutionalPolicyConfig[]>(
    workspace.enterprise?.institutionalPolicies || [],
  );
  const [menuPerms, setMenuPerms] = useState<ProfileAdminMenuPermission[]>(
    workspace.enterprise?.profileMenuPermissions || [],
  );
  const [incidents, setIncidents] = useState<SecurityIncidentRecord[]>(
    workspace.enterprise?.securityIncidents || [],
  );
  const [backups, setBackups] = useState<EnterpriseBackupRecord[]>(
    workspace.enterprise?.backups || [],
  );

  const [newAdmin, setNewAdmin] = useState({
    schoolId: workspace.schools[0]?.id || '',
    username: '',
    fullName: '',
    adminTier: 'assistant_admin' as InstitutionAdminTier,
    department: '',
  });
  const [incidentDraft, setIncidentDraft] = useState({
    severity: 'medium' as SecurityIncidentRecord['severity'],
    category: 'unauthorized_access',
    summary: '',
  });
  const [backupLabel, setBackupLabel] = useState('');

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadData = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const [monRes, admRes, permRes, incRes, bkpRes] = await Promise.all([
        fetch('/api/enterprise/monitoring', { headers: headers() }),
        fetch('/api/enterprise/institution-admins', { headers: headers() }),
        fetch('/api/enterprise/profile-menu-permissions', { headers: headers() }),
        fetch('/api/enterprise/security-incidents', { headers: headers() }),
        fetch('/api/enterprise/backups', { headers: headers() }),
      ]);
      if (monRes.ok) setMonitoring((await monRes.json()) as MonitoringPayload);
      if (admRes.ok) {
        const d = (await admRes.json()) as {
          institutionAdmins: InstitutionAdminAssignment[];
          institutionalPolicies: InstitutionalPolicyConfig[];
        };
        setInstAdmins(d.institutionAdmins || []);
        setPolicies(d.institutionalPolicies || []);
      }
      if (permRes.ok) {
        const d = (await permRes.json()) as { permissions: ProfileAdminMenuPermission[] };
        setMenuPerms(d.permissions || []);
      }
      if (incRes.ok) {
        const d = (await incRes.json()) as { incidents: SecurityIncidentRecord[] };
        setIncidents(d.incidents || []);
      }
      if (bkpRes.ok) {
        const d = (await bkpRes.json()) as { backups: EnterpriseBackupRecord[] };
        setBackups(d.backups || []);
      }
    } finally {
      setLoading(false);
    }
  }, [authToken, headers]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const isGlobalOwner = authState.role === 'national_admin';

  const handleAssignAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch('/api/enterprise/institution-admins', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(newAdmin),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Could not assign administrator.' });
      return;
    }
    setNewAdmin({ ...newAdmin, username: '', fullName: '', department: '' });
    setFeedback({ kind: 'ok', text: 'Institution administrator assigned and audited.' });
    await loadData();
    await onRefreshWorkspace();
  };

  const handleToggleMenuPerm = async (item: ProfileAdminMenuPermission) => {
    setFeedback(null);
    const res = await fetch(`/api/enterprise/profile-menu-permissions/${encodeURIComponent(item.menuKey)}`, {
      method: 'PUT',
      headers: headers(),
      body: JSON.stringify({ enabledGlobally: !item.enabledGlobally }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Only the verified Global Super Admin can change menu permissions.' });
      return;
    }
    setFeedback({ kind: 'ok', text: `${item.label} set to ${!item.enabledGlobally ? 'Enabled' : 'Disabled'}.` });
    await loadData();
    await onRefreshWorkspace();
  };

  const handleVerifyAudit = async () => {
    const res = await fetch('/api/enterprise/audit/verify', { headers: headers() });
    const data = (await res.json().catch(() => ({}))) as { valid?: boolean; reason?: string };
    setFeedback({
      kind: data.valid ? 'ok' : 'err',
      text: data.reason || 'Audit chain verification completed.',
    });
  };

  const handleReportIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/enterprise/security-incidents', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(incidentDraft),
    });
    if (res.ok) {
      setIncidentDraft({ severity: 'medium', category: 'unauthorized_access', summary: '' });
      setFeedback({ kind: 'ok', text: 'Security incident recorded in immutable audit ledger.' });
      await loadData();
    }
  };

  const handleCreateBackup = async () => {
    setFeedback(null);
    const res = await fetch('/api/enterprise/backups/create', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ label: backupLabel || undefined }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Backup creation requires verified Global Owner.' });
      return;
    }
    setBackupLabel('');
    setFeedback({ kind: 'ok', text: 'Verified backup snapshot created with SHA-256 checksum.' });
    await loadData();
  };

  const handleVerifyBackup = async (id: string) => {
    const res = await fetch(`/api/enterprise/backups/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      headers: headers(),
    });
    const data = (await res.json().catch(() => ({}))) as { valid?: boolean; error?: string };
    setFeedback({
      kind: data.valid ? 'ok' : 'err',
      text: data.valid ? 'Backup SHA-256 integrity verified.' : data.error || 'Integrity mismatch detected.',
    });
  };

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'monitoring', label: t('enterprise.tabs.monitoring'), icon: Activity },
    { key: 'institutions', label: t('enterprise.tabs.institutions'), icon: Building2 },
    { key: 'permissions', label: t('enterprise.tabs.permissions'), icon: Lock },
    { key: 'security', label: t('enterprise.tabs.security'), icon: AlertTriangle },
    { key: 'backups', label: t('enterprise.tabs.backups'), icon: HardDriveDownload },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('enterprise.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('enterprise.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading || !authToken}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {!authToken && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          Sign in as an authorized Institution Administrator or verified Global Super Administrator to access live monitoring, permissions, security logs, and backups.
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'monitoring' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Registered Institutions</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {monitoring ? `${monitoring.institutions.active}/${monitoring.institutions.total}` : workspace.schools.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Active Sessions / Admins</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {monitoring ? `${monitoring.users.activeSessions} · ${monitoring.users.onlineAdmins}` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Failed Logins / Locked</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {monitoring ? `${monitoring.security.failedLoginAttempts} / ${monitoring.security.lockedAccountsCount}` : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500">Storage / Backups</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {monitoring ? `${monitoring.health.storageMb} MB · ${monitoring.health.backupCount}` : '—'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Immutable Security Audit Hash Chain
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {monitoring?.security.auditChain.reason || 'Verify cryptographic integrity of recorded administrative actions.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleVerifyAudit()}
              disabled={!authToken}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Verify Audit Integrity</span>
            </button>
          </div>

          {monitoring?.runtimeHonestyNote && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{monitoring.runtimeHonestyNote}</p>
          )}
        </div>
      )}

      {tab === 'institutions' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleAssignAdmin(e)}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <select
              value={newAdmin.schoolId}
              onChange={(e) => setNewAdmin({ ...newAdmin, schoolId: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {workspace.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Username"
              value={newAdmin.username}
              onChange={(e) => setNewAdmin({ ...newAdmin, username: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newAdmin.fullName}
              onChange={(e) => setNewAdmin({ ...newAdmin, fullName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={newAdmin.adminTier}
              onChange={(e) => setNewAdmin({ ...newAdmin, adminTier: e.target.value as InstitutionAdminTier })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="institution_admin">Institution Administrator</option>
              <option value="assistant_admin">Assistant Administrator</option>
              <option value="department_admin">Department Administrator</option>
              <option value="staff_manager">Authorized Staff Manager</option>
            </select>
            <button
              type="submit"
              disabled={!authToken}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              Assign Admin
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Administrator</th>
                  <th className="px-4 py-2.5 font-medium">Institution</th>
                  <th className="px-4 py-2.5 font-medium">Role Tier</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {instAdmins.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No institution administrators assigned yet.
                    </td>
                  </tr>
                ) : (
                  instAdmins.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {a.fullName}
                        <div className="text-[11px] font-mono text-slate-500">{a.username}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{a.schoolName}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {a.adminTier.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-2.5 text-emerald-700 dark:text-emerald-400">{a.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {policies.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Institution</th>
                    <th className="px-4 py-2.5 font-medium">Country / Calendar</th>
                    <th className="px-4 py-2.5 font-medium">Grading System</th>
                    <th className="px-4 py-2.5 font-medium">Currency / Lang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {policies.map((p) => (
                    <tr key={p.schoolId}>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{p.schoolName}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {p.countryCode} · {p.academicCalendar}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{p.gradingSystem}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                        {p.currencyCode} · {p.defaultLanguage}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'permissions' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 font-medium">Profile Administration Item</th>
                <th className="px-4 py-2.5 font-medium">Global Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Owner Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {menuPerms.map((item) => (
                <tr key={item.menuKey}>
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{item.label}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                    {item.enabledGlobally ? 'Active' : 'Deactivated'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      disabled={!isGlobalOwner}
                      onClick={() => void handleToggleMenuPerm(item)}
                      className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {item.enabledGlobally ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleReportIncident(e)}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <select
              value={incidentDraft.severity}
              onChange={(e) =>
                setIncidentDraft({ ...incidentDraft, severity: e.target.value as SecurityIncidentRecord['severity'] })
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <input
              type="text"
              required
              placeholder="Summary of security alert or incident"
              value={incidentDraft.summary}
              onChange={(e) => setIncidentDraft({ ...incidentDraft, summary: e.target.value })}
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={!authToken}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              Record Alert
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Severity</th>
                  <th className="px-4 py-2.5 font-medium">Summary</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Reported By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {incidents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No open security incidents reported.
                    </td>
                  </tr>
                ) : (
                  incidents.map((inc) => (
                    <tr key={inc.id}>
                      <td className="px-4 py-2.5 font-medium uppercase text-amber-700 dark:text-amber-400">
                        {inc.severity}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">{inc.summary}</td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{inc.status}</td>
                      <td className="px-4 py-2.5 text-slate-500">{inc.reportedBy}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backups' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <input
              type="text"
              placeholder="Backup snapshot label (optional)"
              value={backupLabel}
              onChange={(e) => setBackupLabel(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              disabled={!isGlobalOwner}
              onClick={() => void handleCreateBackup()}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              Create Verified Backup
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Snapshot</th>
                  <th className="px-4 py-2.5 font-medium">Size</th>
                  <th className="px-4 py-2.5 font-medium">SHA-256 Prefix</th>
                  <th className="px-4 py-2.5 font-medium text-right">Integrity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {backups.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No backup snapshots recorded yet.
                    </td>
                  </tr>
                ) : (
                  backups.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {b.label}
                        <div className="font-mono text-[11px] text-slate-500">{b.createdAt.slice(0, 19).replace('T', ' ')}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {(b.sizeBytes / 1024).toFixed(1)} KB
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{b.sha256Hash.slice(0, 16)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={!isGlobalOwner}
                          onClick={() => void handleVerifyBackup(b.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Verify</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
