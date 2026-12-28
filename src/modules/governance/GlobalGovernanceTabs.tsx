import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FileCheck2,
  HardDriveDownload,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Workflow,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  ApprovalWorkflowConfig,
  DynamicPermissionGrant,
  EmergencyAccessLog,
  EncryptedBackupSnapshot,
  ExternalIntegrationStatus,
  FrontendErrorReport,
  GlobalCustomRole,
  ModuleGovernanceRecord,
  ModuleKey,
  RbacPermission,
  ServerErrorLog,
  SignedReleaseProposal,
  UniversalApprovalRequest,
  UserRole,
} from '../../types/uems.ts';

export interface InspectionSummaryData {
  health: {
    status: string;
    uptimeSeconds: number;
    nodeVersion: string;
    dbBytes: number;
    totalRecords: number;
    activeModulesCount: number;
    totalModulesCount: number;
    openFrontendErrors: number;
    serverErrorsCount: number;
    emergencyGrantsActive: number;
  };
  configurationChecks: Array<{
    key: string;
    label: string;
    status: 'pass' | 'warn' | 'fail';
    detail: string;
  }>;
  integrations: ExternalIntegrationStatus[];
  serverErrors: ServerErrorLog[];
  frontendErrors: FrontendErrorReport[];
}

export type ApiCallFn = <T = Record<string, unknown>>(
  url: string,
  method?: 'GET' | 'POST' | 'DELETE',
  body?: unknown,
) => Promise<{ ok: boolean; data?: T; error?: string }>;

interface SharedProps {
  isMaster: boolean;
  apiCall: ApiCallFn;
  modules: ModuleGovernanceRecord[];
  onReload: () => Promise<void>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}

const ALL_ACTIONS: RbacPermission[] = ['VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'REJECT', 'EXPORT', 'FULL_CONTROL'];

export const RbacAbacTabPanel: React.FC<
  SharedProps & {
    roles: GlobalCustomRole[];
    grants: DynamicPermissionGrant[];
    emergencyLogs: EmergencyAccessLog[];
  }
> = ({ isMaster, apiCall, modules, roles, grants, emergencyLogs, onReload, onFeedback }) => {
  const { t } = useTranslation();

  // Custom role form
  const [roleCode, setRoleCode] = useState('ZONE_INSPECTOR');
  const [roleDisplay, setRoleDisplay] = useState('Zone Compliance Inspector');
  const [roleBase, setRoleBase] = useState<UserRole>('zonal_admin');
  const [roleModule, setRoleModule] = useState<ModuleKey>('academic-records');
  const [roleActions, setRoleActions] = useState<RbacPermission[]>(['VIEW', 'APPROVE']);

  // Dynamic grant form
  const [grantUser, setGrantUser] = useState('regional.admin');
  const [grantModule, setGrantModule] = useState<ModuleKey>('examinations');
  const [grantRegion, setGrantRegion] = useState('Oromia');
  const [grantClearance, setGrantClearance] = useState<'standard' | 'elevated' | 'restricted' | 'top_secret'>('elevated');
  const [grantExpiresAt, setGrantExpiresAt] = useState('2027-06-30T23:59:59.000Z');
  const [grantTemporary, setGrantTemporary] = useState(true);

  // Policy evaluator
  const [evalUser, setEvalUser] = useState('regional.admin');
  const [evalRole, setEvalRole] = useState<UserRole>('regional_admin');
  const [evalModule, setEvalModule] = useState<ModuleKey>('examinations');
  const [evalAction, setEvalAction] = useState<RbacPermission>('VIEW');
  const [evalRegion, setEvalRegion] = useState('Oromia');
  const [evalResult, setEvalResult] = useState<{ allowed: boolean; source: string; reason: string } | null>(null);

  // Emergency break-glass form
  const [emgUser, setEmgUser] = useState('regional.admin');
  const [emgHours, setEmgHours] = useState(4);
  const [emgReason, setEmgReason] = useState('Urgent national exam roster verification incident');

  const createRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/roles', 'POST', {
      roleCode,
      displayName: roleDisplay,
      baseRole: roleBase,
      allowedModules: [roleModule],
      actions: roleActions,
    });
    if (res.ok) {
      onFeedback({ type: 'ok', text: `Custom governance role ${roleCode} created.` });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Could not create custom role.' });
    }
  };

  const createGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/grants', 'POST', {
      subjectUsername: grantUser,
      moduleKey: grantModule,
      actions: ['VIEW', 'APPROVE'],
      abacAttributes: { region: grantRegion || undefined, clearanceLevel: grantClearance },
      temporaryAccess: grantTemporary,
      expiresAt: grantTemporary ? grantExpiresAt : undefined,
    });
    if (res.ok) {
      onFeedback({ type: 'ok', text: `ABAC grant issued for ${grantUser} on ${grantModule}.` });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Could not create grant.' });
    }
  };

  const revokeGrant = async (id: string) => {
    const res = await apiCall(`/api/global-gov/grants/${id}/revoke`, 'POST', { reason: 'Revoked via Governance UI' });
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Dynamic permission grant revoked.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Could not revoke grant.' });
    }
  };

  const runEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall<{ allowed: boolean; source: string; reason: string }>('/api/global-gov/grants/evaluate', 'POST', {
      subjectUsername: evalUser,
      subjectRole: evalRole,
      moduleKey: evalModule,
      action: evalAction,
      attributes: { region: evalRegion || undefined, clearanceLevel: grantClearance },
    });
    if (res.ok && res.data) {
      setEvalResult(res.data);
    } else {
      onFeedback({ type: 'err', text: res.error || 'Evaluation failed.' });
    }
  };

  const triggerBreakGlass = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/emergency-access', 'POST', {
      granteeUsername: emgUser,
      expiresInHours: emgHours,
      scopeModules: ['examinations', 'academic-records'],
      reason: emgReason,
    });
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Break-glass access recorded in immutable log.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Could not authorize emergency access.' });
    }
  };

  const revokeBreakGlass = async (id: string) => {
    const res = await apiCall(`/api/global-gov/emergency-access/${id}/revoke`, 'POST');
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Emergency access closed early; immutable digest preserved.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Revocation failed.' });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Roles, Active ABAC Grants & Break-Glass Log */}
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.customRolesTitle')} ({roles.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {roles.map((r) => (
              <div key={r.id} className="px-5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    {r.roleCode} · {r.tenantCode}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    base:{r.baseRole} · {r.status}
                  </span>
                </div>
                <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{r.displayName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {r.actions.join(', ')} · {r.allowedModules.join(', ')}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.abacGrantsTitle')} ({grants.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {grants.length === 0 ? (
              <p className="px-5 py-4 text-xs text-slate-500">{t('common.noData')}</p>
            ) : (
              grants.map((g) => (
                <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {g.subjectUsername} {'->'} {g.moduleKey}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {g.actions.join(', ')} · {g.status} · region:{g.abacAttributes.region || '*'} · clearance:{g.abacAttributes.clearanceLevel || '*'}
                      {g.expiresAt ? ` · exp:${g.expiresAt.slice(0, 10)}` : ''}
                    </p>
                  </div>
                  {isMaster && g.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => void revokeGrant(g.id)}
                      className="shrink-0 whitespace-nowrap rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.emergencyBreakGlassTitle')} ({emergencyLogs.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {emergencyLogs.length === 0 ? (
              <p className="px-5 py-4 text-xs text-slate-500">{t('common.noData')}</p>
            ) : (
              emergencyLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.granteeUsername} · {log.reason}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      exp:{log.expiresAt.slice(0, 16)} · digest:{log.immutableDigest.slice(0, 16)} · {log.revokedAt ? 'REVOKED' : 'ACTIVE'}
                    </p>
                  </div>
                  {isMaster && !log.revokedAt && (
                    <button
                      type="button"
                      onClick={() => void revokeBreakGlass(log.id)}
                      className="shrink-0 whitespace-nowrap rounded border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-800 dark:border-amber-800 dark:text-amber-300"
                    >
                      End Early
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right: Forms + Live Evaluator */}
      <div className="space-y-6 lg:col-span-5">
        <form onSubmit={runEvaluate} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-emerald-600" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Live ABAC Policy Evaluator</h4>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="text" value={evalUser} onChange={(e) => setEvalUser(e.target.value)} placeholder="Subject username" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="text" value={evalRole} onChange={(e) => setEvalRole(e.target.value as UserRole)} placeholder="Subject role" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select value={evalModule} onChange={(e) => setEvalModule(e.target.value as ModuleKey)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              {modules.map((m) => <option key={m.moduleKey} value={m.moduleKey}>{m.moduleKey}</option>)}
            </select>
            <select value={evalAction} onChange={(e) => setEvalAction(e.target.value as RbacPermission)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              {ALL_ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <input type="text" value={evalRegion} onChange={(e) => setEvalRegion(e.target.value)} placeholder="Region" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900">
            Evaluate Access Decision
          </button>
          {evalResult && (
            <div className={`rounded-lg border px-3 py-2 text-xs ${evalResult.allowed ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'}`}>
              <span className="font-mono font-bold">{evalResult.allowed ? 'ALLOW' : 'DENY'} ({evalResult.source})</span> — {evalResult.reason}
            </div>
          )}
        </form>

        {isMaster && (
          <>
            <form onSubmit={createGrant} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Issue Dynamic RBAC + ABAC Grant</h4>
              <input type="text" required value={grantUser} onChange={(e) => setGrantUser(e.target.value)} placeholder="Username" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <div className="grid grid-cols-2 gap-2">
                <select value={grantModule} onChange={(e) => setGrantModule(e.target.value as ModuleKey)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                  {modules.map((m) => <option key={m.moduleKey} value={m.moduleKey}>{m.displayName}</option>)}
                </select>
                <input type="text" value={grantRegion} onChange={(e) => setGrantRegion(e.target.value)} placeholder="Region predicate" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={grantClearance} onChange={(e) => setGrantClearance(e.target.value as typeof grantClearance)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                  <option value="standard">standard</option>
                  <option value="elevated">elevated</option>
                  <option value="restricted">restricted</option>
                  <option value="top_secret">top_secret</option>
                </select>
                <input type="text" value={grantExpiresAt} onChange={(e) => setGrantExpiresAt(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={grantTemporary} onChange={(e) => setGrantTemporary(e.target.checked)} />
                <span>Temporary Time-Bounded Grant</span>
              </label>
              <button type="submit" className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800">
                Assign Dynamic Grant
              </button>
            </form>

            <form onSubmit={createRole} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Create Custom Role</h4>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" required value={roleCode} onChange={(e) => setRoleCode(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input type="text" required value={roleDisplay} onChange={(e) => setRoleDisplay(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" value={roleBase} onChange={(e) => setRoleBase(e.target.value as UserRole)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <select value={roleModule} onChange={(e) => setRoleModule(e.target.value as ModuleKey)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                  {modules.map((m) => <option key={m.moduleKey} value={m.moduleKey}>{m.moduleKey}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px]">
                {ALL_ACTIONS.slice(0, 6).map((act) => {
                  const active = roleActions.includes(act);
                  return (
                    <label key={act} className="flex items-center gap-1">
                      <input type="checkbox" checked={active} onChange={() => setRoleActions((prev) => active ? prev.filter((x) => x !== act) : [...prev, act])} />
                      <span>{act}</span>
                    </label>
                  );
                })}
              </div>
              <button type="submit" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100">
                Save Custom Role
              </button>
            </form>

            <form onSubmit={triggerBreakGlass} className="space-y-2.5 rounded-xl border border-amber-200 bg-white p-5 dark:border-amber-900/60 dark:bg-slate-900">
              <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-300">Authorize Break-Glass Emergency Access</h4>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" required value={emgUser} onChange={(e) => setEmgUser(e.target.value)} placeholder="Grantee username" className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <input type="number" min={1} max={72} value={emgHours} onChange={(e) => setEmgHours(Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <input type="text" required minLength={10} value={emgReason} onChange={(e) => setEmgReason(e.target.value)} placeholder="Mandatory legal/audit justification (min 10 chars)" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <button type="submit" className="w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700">
                Issue Audited Break-Glass Access
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export const WorkflowsTabPanel: React.FC<
  SharedProps & {
    workflows: ApprovalWorkflowConfig[];
    approvals: UniversalApprovalRequest[];
  }
> = ({ isMaster, apiCall, workflows, approvals, onReload, onFeedback }) => {
  const { t } = useTranslation();
  const [wfCode, setWfCode] = useState('WF-TRANSCRIPT-SIGN');
  const [wfName, setWfName] = useState('Official Transcript Multi-Level Sign-Off');
  const [wfOp, setWfOp] = useState('official_transcript_release');
  const [wfMode, setWfMode] = useState<'single_level' | 'multi_level' | 'auto_routed'>('multi_level');

  const [reqWorkflowCode, setReqWorkflowCode] = useState(workflows[0]?.workflowCode || 'WF-INST-ONBOARD');
  const [reqTitle, setReqTitle] = useState('');
  const [reqSummary, setReqSummary] = useState('');
  const [decisionNote, setDecisionNote] = useState<Record<string, string>>({});

  const createWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/workflows', 'POST', {
      workflowCode: wfCode,
      name: wfName,
      operationType: wfOp,
      approvalMode: wfMode,
      conflictOfInterestGuard: true,
      steps:
        wfMode === 'single_level'
          ? [{ stepOrder: 1, stepLabel: 'Super Admin Approval', requiredRole: 'national_admin' }]
          : [
              { stepOrder: 1, stepLabel: 'Director / Regional Review', requiredRole: 'director' },
              { stepOrder: 2, stepLabel: 'Super Admin Sign-Off', requiredRole: 'national_admin' },
            ],
    });
    if (res.ok) {
      onFeedback({ type: 'ok', text: `Workflow ${wfCode} activated with conflict-of-interest protection.` });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Failed to create workflow.' });
    }
  };

  const submitApprovalRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/approvals', 'POST', {
      workflowCode: reqWorkflowCode,
      title: reqTitle,
      payloadSummary: reqSummary,
    });
    if (res.ok) {
      setReqTitle('');
      setReqSummary('');
      onFeedback({ type: 'ok', text: 'Universal approval request queued and stage reviewer notified.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Could not submit request.' });
    }
  };

  const decide = async (id: string, decision: 'approved' | 'rejected' | 'returned_for_correction' | 'delegated') => {
    const res = await apiCall(`/api/global-gov/approvals/${id}/decide`, 'POST', {
      decision,
      comment: decisionNote[id] || `Recorded ${decision}`,
      delegatedToUsername: decision === 'delegated' ? 'director.finfinne' : undefined,
    });
    if (res.ok) {
      onFeedback({ type: 'ok', text: `Decision "${decision}" recorded with full audit & notification dispatch.` });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Decision blocked.' });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <Workflow className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.universalApprovalQueueTitle')} ({approvals.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {approvals.length === 0 ? (
              <p className="px-5 py-4 text-xs text-slate-500">{t('common.noData')}</p>
            ) : (
              approvals.map((r) => (
                <div key={r.id} className="space-y-2 px-5 py-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {r.workflowCode} · step {r.currentStepOrder}/{r.steps.length}
                    </span>
                    <span className="font-mono uppercase text-slate-500">{r.status}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{r.title}</p>
                  <p className="text-slate-600 dark:text-slate-300">{r.payloadSummary}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    Requester: {r.requesterUsername} · Steps: {r.steps.map((s) => `${s.stepOrder}.${s.stepLabel}[${s.status}]`).join(' -> ')}
                  </p>
                  {(r.status === 'pending' || r.status === 'in_review' || r.status === 'returned_for_correction') && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={decisionNote[r.id] || ''}
                        onChange={(e) => setDecisionNote((p) => ({ ...p, [r.id]: e.target.value }))}
                        placeholder="Decision note..."
                        className="min-w-[140px] flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button type="button" onClick={() => void decide(r.id, 'approved')} className="shrink-0 whitespace-nowrap rounded bg-emerald-700 px-2.5 py-1 font-medium text-white">Approve</button>
                      <button type="button" onClick={() => void decide(r.id, 'returned_for_correction')} className="shrink-0 whitespace-nowrap rounded border border-amber-300 px-2.5 py-1 font-medium text-amber-800 dark:border-amber-800 dark:text-amber-300">Return</button>
                      <button type="button" onClick={() => void decide(r.id, 'rejected')} className="shrink-0 whitespace-nowrap rounded border border-rose-300 px-2.5 py-1 font-medium text-rose-700 dark:border-rose-800 dark:text-rose-300">Reject</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.workflowConfigsTitle')} ({workflows.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {workflows.map((w) => (
              <div key={w.id} className="px-5 py-3 text-xs">
                <div className="flex justify-between font-mono text-[11px] text-slate-500">
                  <span className="font-bold text-slate-800 dark:text-slate-200">{w.workflowCode}</span>
                  <span>{w.approvalMode} · COI Guard: {w.conflictOfInterestGuard ? 'ON' : 'OFF'}</span>
                </div>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{w.name}</p>
                <p className="text-slate-500">{w.steps.map((s) => `${s.stepOrder}. ${s.stepLabel} (${s.requiredRole})`).join(' -> ')}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-6 lg:col-span-5">
        <form onSubmit={submitApprovalRequest} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Submit Approval Request</h4>
          <select value={reqWorkflowCode} onChange={(e) => setReqWorkflowCode(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
            {workflows.map((w) => <option key={w.id} value={w.workflowCode}>{w.workflowCode} — {w.name}</option>)}
          </select>
          <input type="text" required value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} placeholder="Request title" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <textarea rows={3} required value={reqSummary} onChange={(e) => setReqSummary(e.target.value)} placeholder="Verification details..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <button type="submit" className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800">
            Submit to Workflow
          </button>
        </form>

        {isMaster && (
          <form onSubmit={createWorkflow} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Define New Approval Workflow</h4>
            <input type="text" required value={wfCode} onChange={(e) => setWfCode(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="text" required value={wfName} onChange={(e) => setWfName(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" required value={wfOp} onChange={(e) => setWfOp(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <select value={wfMode} onChange={(e) => setWfMode(e.target.value as typeof wfMode)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                <option value="single_level">single_level</option>
                <option value="multi_level">multi_level</option>
                <option value="auto_routed">auto_routed</option>
              </select>
            </div>
            <button type="submit" className="w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100">
              Create Workflow Template
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const InspectionTabPanel: React.FC<
  SharedProps & {
    inspection: InspectionSummaryData | null;
    backups: EncryptedBackupSnapshot[];
  }
> = ({ isMaster, apiCall, inspection, backups, onReload, onFeedback }) => {
  const { t } = useTranslation();
  const [errRoute, setErrRoute] = useState('/system/master-governance');
  const [errMessage, setErrMessage] = useState('');

  const createBackup = async () => {
    const res = await apiCall('/api/global-gov/backups', 'POST', {});
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Encrypted AES-256-GCM snapshot generated with SHA-256 checksum.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Backup creation failed.' });
    }
  };

  const verifyBackup = async (id: string) => {
    const res = await apiCall(`/api/global-gov/backups/${id}/verify`, 'POST');
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Snapshot checksum verified & marked restore_tested.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Verification failed.' });
    }
  };

  const reportDiagnosticError = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/errors/frontend', 'POST', {
      routePath: errRoute,
      errorMessage: errMessage,
      severity: 'warn',
    });
    if (res.ok) {
      setErrMessage('');
      onFeedback({ type: 'ok', text: 'Client diagnostic event logged.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Failed to log error.' });
    }
  };

  const resolveFrontendErr = async (id: string) => {
    const res = await apiCall(`/api/global-gov/errors/frontend/${id}/resolve`, 'POST');
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Frontend error report marked resolved.' });
      await onReload();
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('governance.systemInspectionTitle')}
              </h3>
            </div>
            {inspection && (
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {inspection.health.status.toUpperCase()} · {inspection.health.nodeVersion} · {inspection.health.totalRecords} records
              </span>
            )}
          </div>
          {inspection ? (
            <div className="mt-4 space-y-2.5">
              {inspection.configurationChecks.map((chk) => (
                <div key={chk.key} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 text-xs last:border-0 dark:border-slate-800">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{chk.label}</p>
                    <p className="text-slate-500 dark:text-slate-400">{chk.detail}</p>
                  </div>
                  <span className={`inline-flex shrink-0 items-center gap-1 font-mono font-semibold ${chk.status === 'pass' ? 'text-emerald-700 dark:text-emerald-400' : chk.status === 'warn' ? 'text-amber-700 dark:text-amber-300' : 'text-rose-700 dark:text-rose-400'}`}>
                    {chk.status === 'pass' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                    {chk.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500">Refresh governance view to load live diagnostics.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Runtime Error Logs (Frontend {inspection?.frontendErrors.length || 0} · Server {inspection?.serverErrors.length || 0})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(inspection?.frontendErrors || []).map((ferr) => (
              <div key={ferr.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{ferr.routePath} · {ferr.errorMessage}</p>
                  <p className="font-mono text-[11px] text-slate-500">{ferr.severity} · {ferr.reportedBy} · {ferr.resolved ? 'RESOLVED' : 'OPEN'}</p>
                </div>
                {isMaster && !ferr.resolved && (
                  <button type="button" onClick={() => void resolveFrontendErr(ferr.id)} className="shrink-0 rounded border border-emerald-300 px-2 py-1 text-xs font-medium text-emerald-700">
                    Resolve
                  </button>
                )}
              </div>
            ))}
            {(inspection?.frontendErrors.length || 0) === 0 && (
              <p className="px-5 py-4 text-xs text-slate-500">No open frontend exceptions recorded.</p>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-600" />
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('governance.backupVaultTitle')}</h4>
            </div>
            {isMaster && (
              <button type="button" onClick={() => void createBackup()} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800">
                <HardDriveDownload className="h-3.5 w-3.5" />
                <span>Create Snapshot</span>
              </button>
            )}
          </div>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {backups.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">{t('common.noData')}</p>
            ) : (
              backups.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 py-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{b.snapshotCode}</p>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {b.encryptionCipher} · {b.recordCount} recs · {b.verificationStatus}
                    </p>
                  </div>
                  {isMaster && (
                    <button type="button" onClick={() => void verifyBackup(b.id)} className="shrink-0 whitespace-nowrap rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200">
                      Verify Checksum
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <form onSubmit={reportDiagnosticError} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Log Frontend Diagnostic Event</h4>
          <input type="text" required value={errRoute} onChange={(e) => setErrRoute(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
          <input type="text" required value={errMessage} onChange={(e) => setErrMessage(e.target.value)} placeholder="Diagnostic note or error message..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <button type="submit" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100">
            Submit Diagnostic Report
          </button>
        </form>
      </div>
    </div>
  );
};

export const ReleasesTabPanel: React.FC<
  SharedProps & {
    releases: SignedReleaseProposal[];
  }
> = ({ isMaster, apiCall, modules, releases, onReload, onFeedback }) => {
  const { t } = useTranslation();
  const [versionTag, setVersionTag] = useState('v2026.12.19-patch');
  const [targetModule, setTargetModule] = useState<ModuleKey>('master-governance');
  const [changeSummary, setChangeSummary] = useState('');
  const [stagingTestsPassed, setStagingTestsPassed] = useState(true);
  const [securityScanPassed, setSecurityScanPassed] = useState(true);

  const proposeRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/global-gov/releases', 'POST', {
      versionTag,
      targetModule,
      changeSummary,
      stagingTestsPassed,
      securityScanPassed,
      rollbackVersionTag: 'v2026.12.18-global',
    });
    if (res.ok) {
      setChangeSummary('');
      onFeedback({ type: 'ok', text: `Release proposal ${versionTag} submitted for signed governance gate.` });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Proposal rejected.' });
    }
  };

  const decideRelease = async (id: string, status: 'approved' | 'deployed' | 'rejected') => {
    const res = await apiCall(`/api/global-gov/releases/${id}/decision`, 'POST', { status });
    if (res.ok) {
      onFeedback({ type: 'ok', text: `Release status updated to ${status}.` });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Release gate blocked decision.' });
    }
  };

  const rollbackRelease = async (id: string) => {
    const res = await apiCall(`/api/global-gov/releases/${id}/rollback`, 'POST');
    if (res.ok) {
      onFeedback({ type: 'ok', text: 'Release rolled back cleanly with audit trail.' });
      await onReload();
    } else {
      onFeedback({ type: 'err', text: res.error || 'Rollback failed.' });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <FileCheck2 className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('governance.releasePipelineTitle')} ({releases.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {releases.map((rel) => (
            <div key={rel.id} className="space-y-2 px-5 py-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {rel.versionTag} · {rel.targetModule}
                </span>
                <span className="font-mono uppercase text-emerald-700 dark:text-emerald-400">{rel.status}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{rel.changeSummary}</p>
              <p className="font-mono text-[11px] text-slate-500">
                Staging Tests: {rel.stagingTestsPassed ? 'PASS' : 'FAIL'} · Security Scan: {rel.securityScanPassed ? 'PASS' : 'FAIL'} · Rollback: {rel.rollbackVersionTag}
              </p>
              {rel.signatureDigest && (
                <p className="truncate font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  Signed SHA-256: {rel.signatureDigest}
                </p>
              )}
              {isMaster && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {rel.status === 'staging_review' && (
                    <>
                      <button type="button" onClick={() => void decideRelease(rel.id, 'deployed')} className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 font-medium text-white">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Sign & Deploy</span>
                      </button>
                      <button type="button" onClick={() => void decideRelease(rel.id, 'rejected')} className="inline-flex items-center gap-1 rounded border border-rose-300 px-2.5 py-1 font-medium text-rose-700">
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                    </>
                  )}
                  {(rel.status === 'deployed' || rel.status === 'approved') && (
                    <button type="button" onClick={() => void rollbackRelease(rel.id)} className="inline-flex items-center gap-1 rounded border border-amber-300 px-2.5 py-1 font-medium text-amber-800 dark:border-amber-800 dark:text-amber-300">
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Rollback</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={proposeRelease} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Propose Controlled Modification</h4>
        <input type="text" required value={versionTag} onChange={(e) => setVersionTag(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
        <select value={targetModule} onChange={(e) => setTargetModule(e.target.value as ModuleKey)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
          {modules.map((m) => <option key={m.moduleKey} value={m.moduleKey}>{m.displayName}</option>)}
        </select>
        <textarea rows={3} required value={changeSummary} onChange={(e) => setChangeSummary(e.target.value)} placeholder="Describe schema/config/feature modification..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={stagingTestsPassed} onChange={(e) => setStagingTestsPassed(e.target.checked)} />
          <span>Staging Automated Tests Verified</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={securityScanPassed} onChange={(e) => setSecurityScanPassed(e.target.checked)} />
          <span>Security & Access Policy Scan Passed</span>
        </label>
        <button type="submit" className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800">
          Submit Release Proposal
        </button>
      </form>
    </div>
  );
};
