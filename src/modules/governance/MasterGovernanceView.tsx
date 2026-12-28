import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FileCheck2,
  GitBranch,
  KeyRound,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Workflow,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  InspectionTabPanel,
  RbacAbacTabPanel,
  ReleasesTabPanel,
  WorkflowsTabPanel,
  type InspectionSummaryData,
} from './GlobalGovernanceTabs.tsx';
import type {
  AdminCreationRequest,
  AdminHierarchyNode,
  ApprovalWorkflowConfig,
  AuthState,
  CentralCommentArchiveEvent,
  DynamicPermissionGrant,
  EmergencyAccessLog,
  EncryptedBackupSnapshot,
  GlobalCustomRole,
  HierarchicalComment,
  ModuleGovernanceRecord,
  ModuleKey,
  ModuleLifecycleStatus,
  OutboxEventRecord,
  RbacPermission,
  SignedReleaseProposal,
  UniversalApprovalRequest,
  WorkspaceData,
} from '../../types/uems.ts';

interface MasterGovernanceViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData;
  onRefresh: () => Promise<void>;
  onRequestAuth: () => void;
}

const ALL_PERMISSIONS: RbacPermission[] = [
  'VIEW',
  'CREATE',
  'EDIT',
  'DELETE',
  'APPROVE',
  'REJECT',
  'EXPORT',
  'MANAGE_USERS',
  'MANAGE_ADMINS',
  'MANAGE_MODULES',
  'FULL_CONTROL',
];

const ALL_LIFECYCLES: ModuleLifecycleStatus[] = [
  'DEVELOPMENT',
  'TESTING',
  'SECURITY_REVIEW',
  'PENDING_APPROVAL',
  'APPROVED',
  'ACTIVE',
  'MAINTENANCE',
  'SUSPENDED',
  'DISABLED',
  'ARCHIVED',
];

export const MasterGovernanceView: React.FC<MasterGovernanceViewProps> = ({
  auth,
  token,
  workspace,
  onRefresh,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'hierarchy' | 'comments' | 'modules' | 'rbac-abac' | 'workflows' | 'inspection' | 'releases'>('hierarchy');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Live API states
  const [nodes, setNodes] = useState<AdminHierarchyNode[]>(workspace.adminHierarchy || []);
  const [requests, setRequests] = useState<AdminCreationRequest[]>(workspace.adminCreationRequests || []);
  const [comments, setComments] = useState<HierarchicalComment[]>(workspace.hierarchicalComments || []);
  const [archiveEvents, setArchiveEvents] = useState<CentralCommentArchiveEvent[]>(
    workspace.centralCommentArchive || [],
  );
  const [outboxEvents, setOutboxEvents] = useState<OutboxEventRecord[]>(workspace.outboxEvents || []);
  const [chainValid, setChainValid] = useState<boolean>(true);
  const [modules, setModules] = useState<ModuleGovernanceRecord[]>(workspace.moduleGovernance || []);
  const [globalRoles, setGlobalRoles] = useState<GlobalCustomRole[]>(workspace.globalCustomRoles || []);
  const [abacGrants, setAbacGrants] = useState<DynamicPermissionGrant[]>(workspace.dynamicPermissionGrants || []);
  const [emergencyLogs, setEmergencyLogs] = useState<EmergencyAccessLog[]>(workspace.emergencyAccessLogs || []);
  const [workflowConfigs, setWorkflowConfigs] = useState<ApprovalWorkflowConfig[]>(workspace.approvalWorkflowConfigs || []);
  const [universalApprovals, setUniversalApprovals] = useState<UniversalApprovalRequest[]>(workspace.universalApprovalRequests || []);
  const [inspectionSummary, setInspectionSummary] = useState<InspectionSummaryData | null>(null);
  const [backupSnapshots, setBackupSnapshots] = useState<EncryptedBackupSnapshot[]>(workspace.backupSnapshots || []);
  const [releaseProposals, setReleaseProposals] = useState<SignedReleaseProposal[]>(workspace.signedReleaseProposals || []);

  // Forms
  const [requesterUuid, setRequesterUuid] = useState(workspace.adminHierarchy?.[0]?.adminUuid || '');
  const [parentUuid, setParentUuid] = useState(workspace.adminHierarchy?.[0]?.adminUuid || '');
  const [proposedCode, setProposedCode] = useState('ADMIN-B1');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRoleTitle, setNewRoleTitle] = useState('Zone Administrator');
  const [scopeType, setScopeType] = useState<'REGION' | 'ZONE' | 'CITY' | 'SCHOOL'>('ZONE');
  const [scopeName, setScopeName] = useState('East Hararghe');
  const [canCreateSubAdminsRequested, setCanCreateSubAdminsRequested] = useState(true);
  const [activateDirectly, setActivateDirectly] = useState(true);

  const [commentSenderUuid, setCommentSenderUuid] = useState(
    workspace.adminHierarchy?.[workspace.adminHierarchy.length - 1]?.adminUuid || '',
  );
  const [commentSubject, setCommentSubject] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [commentCategory, setCommentCategory] = useState<HierarchicalComment['category']>('OPERATIONS');
  const [commentPriority, setCommentPriority] = useState<HierarchicalComment['priority']>('HIGH');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const [assignUsername, setAssignUsername] = useState('teacher.demo');
  const [assignModuleKey, setAssignModuleKey] = useState<ModuleKey>('academic-records');
  const [assignPermissions, setAssignPermissions] = useState<RbacPermission[]>(['VIEW', 'CREATE', 'EDIT']);
  const [assignExpiresAt, setAssignExpiresAt] = useState('2027-08-31');

  const isMaster = auth.role === 'national_admin';

  const apiCall = useCallback(
    async <T = Record<string, unknown>>(
      url: string,
      method: 'GET' | 'POST' | 'DELETE' = 'GET',
      body?: unknown,
    ): Promise<{ ok: boolean; data?: T; error?: string }> => {
      if (!token) {
        onRequestAuth();
        return { ok: false, error: t('common.authRequired') };
      }
      try {
        const res = await fetch(url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = (await res.json().catch(() => ({}))) as T & { error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Operation failed.' };
        return { ok: true, data };
      } catch {
        return { ok: false, error: 'Network error.' };
      }
    },
    [token, onRequestAuth, t],
  );

  const loadGovernanceData = useCallback(async () => {
    if (!token) return;
    const [hRes, mRes] = await Promise.all([
      apiCall<{ nodes: AdminHierarchyNode[]; creationRequests: AdminCreationRequest[] }>('/api/admins/hierarchy'),
      apiCall<{ modules: ModuleGovernanceRecord[] }>('/api/governance/modules'),
    ]);
    if (hRes.ok && hRes.data) {
      setNodes(hRes.data.nodes);
      setRequests(hRes.data.creationRequests);
      if (!requesterUuid && hRes.data.nodes[0]) setRequesterUuid(hRes.data.nodes[0].adminUuid);
      if (!parentUuid && hRes.data.nodes[0]) setParentUuid(hRes.data.nodes[0].adminUuid);
      if (!commentSenderUuid && hRes.data.nodes.length > 0) {
        setCommentSenderUuid(hRes.data.nodes[hRes.data.nodes.length - 1].adminUuid);
      }
    }
    if (mRes.ok && mRes.data) setModules(mRes.data.modules);

    const [rRes, gRes, wRes, uRes, relRes] = await Promise.all([
      apiCall<{ roles: GlobalCustomRole[] }>('/api/global-gov/roles'),
      apiCall<{ grants: DynamicPermissionGrant[] }>('/api/global-gov/grants'),
      apiCall<{ workflows: ApprovalWorkflowConfig[] }>('/api/global-gov/workflows'),
      apiCall<{ requests: UniversalApprovalRequest[] }>('/api/global-gov/approvals'),
      apiCall<{ releases: SignedReleaseProposal[] }>('/api/global-gov/releases'),
    ]);
    if (rRes.ok && rRes.data) setGlobalRoles(rRes.data.roles);
    if (gRes.ok && gRes.data) setAbacGrants(gRes.data.grants);
    if (wRes.ok && wRes.data) setWorkflowConfigs(wRes.data.workflows);
    if (uRes.ok && uRes.data) setUniversalApprovals(uRes.data.requests);
    if (relRes.ok && relRes.data) setReleaseProposals(relRes.data.releases);

    if (isMaster) {
      const [cRes, aRes, eRes, iRes, bRes] = await Promise.all([
        apiCall<{ comments: HierarchicalComment[]; outboxEvents: OutboxEventRecord[] }>('/api/master/comments'),
        apiCall<{ chainIntegrityValid: boolean; archive: CentralCommentArchiveEvent[] }>('/api/master/comment-archive'),
        apiCall<{ emergencyLogs: EmergencyAccessLog[] }>('/api/global-gov/emergency-access'),
        apiCall<InspectionSummaryData>('/api/global-gov/inspection/summary'),
        apiCall<{ snapshots: EncryptedBackupSnapshot[] }>('/api/global-gov/backups'),
      ]);
      if (cRes.ok && cRes.data) {
        setComments(cRes.data.comments);
        setOutboxEvents(cRes.data.outboxEvents);
      }
      if (aRes.ok && aRes.data) {
        setChainValid(aRes.data.chainIntegrityValid);
        setArchiveEvents(aRes.data.archive);
      }
      if (eRes.ok && eRes.data) setEmergencyLogs(eRes.data.emergencyLogs);
      if (iRes.ok && iRes.data) setInspectionSummary(iRes.data);
      if (bRes.ok && bRes.data) setBackupSnapshots(bRes.data.snapshots);
    }
  }, [token, isMaster, apiCall, requesterUuid, parentUuid, commentSenderUuid]);

  useEffect(() => {
    void loadGovernanceData();
  }, [loadGovernanceData]);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await apiCall('/api/admins/create-request', 'POST', {
      requesterAdminUuid: requesterUuid,
      parentAdminUuid: parentUuid,
      proposedCode,
      fullName: newFullName,
      email: newEmail,
      roleTitle: newRoleTitle,
      scopeType,
      scopeName,
      canCreateSubAdminsRequested,
      activateDirectly: isMaster && activateDirectly,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Failed to submit admin request.' });
      return;
    }
    setNewFullName('');
    setNewEmail('');
    setFeedback({ type: 'ok', text: 'Administrator node / approval request recorded cleanly.' });
    await loadGovernanceData();
    await onRefresh();
  };

  const handleDelegation = async (adminUuid: string, grant: boolean) => {
    const res = await apiCall(
      `/api/admins/${adminUuid}/${grant ? 'grant-delegation' : 'revoke-delegation'}`,
      'POST',
    );
    if (res.ok) {
      setFeedback({ type: 'ok', text: grant ? 'CREATE_ADMIN delegation granted.' : 'Delegation revoked.' });
      await loadGovernanceData();
      await onRefresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed.' });
    }
  };

  const handleReviewAdminReq = async (requestId: string, approve: boolean) => {
    const res = await apiCall(
      `/api/admins/${requestId}/${approve ? 'approve-creation' : 'reject-creation'}`,
      'POST',
      { grantSubDelegation: true },
    );
    if (res.ok) {
      setFeedback({ type: 'ok', text: approve ? 'Sub-administrator approved.' : 'Sub-administrator rejected.' });
      await loadGovernanceData();
      await onRefresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed.' });
    }
  };

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await apiCall('/api/comments/create', 'POST', {
      senderAdminUuid: commentSenderUuid,
      subject: commentSubject,
      body: commentBody,
      category: commentCategory,
      priority: commentPriority,
    });
    setBusy(false);
    if (res.ok) {
      setCommentSubject('');
      setCommentBody('');
      setFeedback({
        type: 'ok',
        text: 'Comment escalated upward through ancestor hierarchy and archived cryptographically.',
      });
      await loadGovernanceData();
      await onRefresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Could not escalate comment.' });
    }
  };

  const handleCommentAction = async (
    commentUuid: string,
    action: 'reply' | 'forward' | 'review' | 'delete-request',
    payload?: unknown,
  ) => {
    const res = await apiCall(`/api/comments/${commentUuid}/${action}`, 'POST', payload);
    if (res.ok) {
      if (action === 'reply') setReplyDrafts((p) => ({ ...p, [commentUuid]: '' }));
      setFeedback({ type: 'ok', text: `Comment ${action} recorded and preserved in Central Archive.` });
      await loadGovernanceData();
      await onRefresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Action failed.' });
    }
  };

  const handleAssignModule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiCall('/api/governance/modules/assign', 'POST', {
      assigneeUsername: assignUsername,
      moduleKey: assignModuleKey,
      permissions: assignPermissions,
      expiresAt: assignExpiresAt,
    });
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Assigned ${assignModuleKey} to ${assignUsername}.` });
      await loadGovernanceData();
      await onRefresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed to assign module.' });
    }
  };

  const handleTransitionModule = async (
    key: ModuleKey,
    lifecycleStatus: ModuleLifecycleStatus,
    testsPassed: boolean,
    securityApproved: boolean,
  ) => {
    const res = await apiCall(`/api/governance/modules/${key}/lifecycle`, 'POST', {
      lifecycleStatus,
      testsPassed,
      securityApproved,
    });
    if (res.ok) {
      setFeedback({ type: 'ok', text: `${key} transitioned to ${lifecycleStatus}.` });
      await loadGovernanceData();
      await onRefresh();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Lifecycle transition rejected.' });
    }
  };

  if (!token) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
          {t('governance.title')}
        </h2>
        <p className="mt-1 text-sm text-slate-500">{t('common.authRequired')}</p>
        <button
          type="button"
          onClick={onRequestAuth}
          className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
        >
          {t('common.login')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t('governance.title')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('governance.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setTab('hierarchy')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'hierarchy' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>{t('governance.hierarchyTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('comments')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'comments' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{t('governance.commentsTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('modules')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'modules' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{t('governance.modulesTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('rbac-abac')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'rbac-abac' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{t('governance.rbacAbacTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('workflows')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'workflows' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Workflow className="h-3.5 w-3.5" />
              <span>{t('governance.workflowsTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('inspection')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'inspection' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>{t('governance.inspectionTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('releases')}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'releases' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>{t('governance.releasesTab')}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadGovernanceData()}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            title={t('common.refresh')}
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: MULTI-LEVEL ADMIN HIERARCHY & DELEGATIONS */}
      {tab === 'hierarchy' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('governance.treeTitle')}
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {nodes.map((node) => (
                  <div key={node.adminUuid} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div style={{ paddingLeft: `${node.hierarchyLevel * 18}px` }}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          {node.code}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {node.fullName}
                        </span>
                        <span className="text-xs text-slate-500">({node.roleTitle})</span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {node.hierarchyPath.join(' -> ')} · {node.scopeType}: {node.scopeName}
                      </p>
                    </div>
                    {isMaster && node.parentAdminUuid !== null && (
                      <div className="flex items-center gap-2">
                        {node.canCreateSubAdmins ? (
                          <button
                            type="button"
                            onClick={() => void handleDelegation(node.adminUuid, false)}
                            className="rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                          >
                            {t('governance.revokeDelegation')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDelegation(node.adminUuid, true)}
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>{t('governance.grantDelegation')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {isMaster && requests.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('governance.approvalQueue')}
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {requests.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {r.proposedCode} · {r.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {r.roleTitle} · {r.scopeType}: {r.scopeName} · Status: {r.status}
                        </p>
                      </div>
                      {r.status === 'PENDING_ADMIN_A_APPROVAL' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReviewAdminReq(r.id, true)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewAdminReq(r.id, false)}
                            className="inline-flex items-center gap-1 rounded border border-red-300 px-3 py-1 text-xs font-medium text-red-700"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Create / Request Child Admin Form */}
          <form
            onSubmit={handleCreateAdmin}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('governance.createAdminTitle')}
              </h3>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Requester Admin Node
              </label>
              <select
                value={requesterUuid}
                onChange={(e) => setRequesterUuid(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {nodes.map((n) => (
                  <option key={n.adminUuid} value={n.adminUuid}>
                    {n.code} — {n.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Parent Branch Node
              </label>
              <select
                value={parentUuid}
                onChange={(e) => setParentUuid(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {nodes.map((n) => (
                  <option key={n.adminUuid} value={n.adminUuid}>
                    {n.code} — {n.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={proposedCode}
                onChange={(e) => setProposedCode(e.target.value)}
                placeholder="ADMIN-B1"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value as 'REGION' | 'ZONE' | 'CITY' | 'SCHOOL')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="REGION">REGION</option>
                <option value="ZONE">ZONE</option>
                <option value="CITY">CITY</option>
                <option value="SCHOOL">SCHOOL</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder={t('uems.fullName')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="admin-b1@uems.edu.et"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                value={newRoleTitle}
                onChange={(e) => setNewRoleTitle(e.target.value)}
                placeholder="Role Title"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={scopeName}
                onChange={(e) => setScopeName(e.target.value)}
                placeholder="Scope Name"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={canCreateSubAdminsRequested}
                onChange={(e) => setCanCreateSubAdminsRequested(e.target.checked)}
              />
              <span>Request CREATE_ADMIN Delegation</span>
            </label>
            {isMaster && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={activateDirectly}
                  onChange={(e) => setActivateDirectly(e.target.checked)}
                />
                <span>Activate Immediately (Root ADMIN-A Direct Creation)</span>
              </label>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              <Plus className="mr-1 inline h-4 w-4" />
              {t('governance.submitAdminBtn')}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: UPWARD COMMENT ESCALATION & CRYPTOGRAPHIC ARCHIVE */}
      {tab === 'comments' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('governance.escalatedFeed')}
                </h3>
                <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                  Central SHA-256 Chain: {chainValid ? 'VERIFIED' : 'ALERT'} ({archiveEvents.length} events ·{' '}
                  {outboxEvents.length} outbox)
                </span>
              </div>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {comments.length === 0 ? (
                  <p className="py-4 text-sm text-slate-500">{t('common.noData')}</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.commentUuid} className="space-y-2 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {c.recipientChain.join(' -> ')}
                        </span>
                        <span className="font-mono text-[11px] uppercase text-slate-500">
                          {c.status} · {c.priority}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{c.subject}</p>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{c.body}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={replyDrafts[c.commentUuid] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [c.commentUuid]: e.target.value }))
                          }
                          placeholder="Reply upward/downward..."
                          className="min-w-[180px] flex-1 rounded border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleCommentAction(c.commentUuid, 'reply', {
                              body: replyDrafts[c.commentUuid] || 'Reviewed by Master Controller.',
                            })
                          }
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCommentAction(c.commentUuid, 'review', { status: 'RESOLVED' })
                          }
                          className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Resolve
                        </button>
                        {!c.localSoftDeleted && (
                          <button
                            type="button"
                            onClick={() => void handleCommentAction(c.commentUuid, 'delete-request')}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Local Soft-Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Immutable Archive Proof Panel */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('governance.centralArchiveTitle')}
              </h3>
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto font-mono text-[11px] text-slate-600 dark:text-slate-400">
                {archiveEvents.slice(0, 12).map((evt) => (
                  <div key={evt.archiveEventUuid} className="rounded border border-slate-100 p-2 dark:border-slate-800">
                    <div className="flex justify-between font-semibold text-slate-800 dark:text-slate-200">
                      <span>
                        {evt.actorCode} · {evt.actionType}
                      </span>
                      <span>{evt.recordedAt.slice(0, 10)}</span>
                    </div>
                    <div className="truncate">Chain: [{evt.recipientChain.join(' -> ')}]</div>
                    <div className="truncate text-emerald-700 dark:text-emerald-400">
                      SHA-256: {evt.eventHash}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleCreateComment}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.sendEscalatedComment')}
            </h3>
            <select
              value={commentSenderUuid}
              onChange={(e) => setCommentSenderUuid(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {nodes.map((n) => (
                <option key={n.adminUuid} value={n.adminUuid}>
                  From: {n.code} ({n.hierarchyPath.join(' -> ')})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={commentCategory}
                onChange={(e) => setCommentCategory(e.target.value as HierarchicalComment['category'])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="OPERATIONS">OPERATIONS</option>
                <option value="ACADEMIC">ACADEMIC</option>
                <option value="DISCIPLINE">DISCIPLINE</option>
                <option value="SECURITY">SECURITY</option>
                <option value="SUPPORT">SUPPORT</option>
              </select>
              <select
                value={commentPriority}
                onChange={(e) => setCommentPriority(e.target.value as HierarchicalComment['priority'])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={commentSubject}
              onChange={(e) => setCommentSubject(e.target.value)}
              placeholder="Subject..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={4}
              required
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder="Escalation details (automatically routed upward through all ancestor admins to ADMIN-A)..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              {t('governance.escalateBtn')}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: MODULE RBAC DISTRIBUTION & LIFECYCLE CONTROL */}
      {tab === 'modules' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
            <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('governance.moduleRegistryTitle')} ({modules.length})
              </h3>
            </div>
            <div className="max-h-[540px] overflow-y-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-950/50">
                    <th className="px-4 py-2.5">Module & Route</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Checks</th>
                    <th className="px-4 py-2.5">Lifecycle Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {modules.map((m) => (
                    <tr key={m.moduleKey}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{m.displayName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{m.routePath}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">{m.category}</td>
                      <td className="px-3 py-2.5">
                        <span className={m.testsPassed && m.securityApproved ? 'text-emerald-700' : 'text-amber-700'}>
                          Tests: {m.testsPassed ? 'PASS' : 'PENDING'} · Sec: {m.securityApproved ? 'OK' : 'PENDING'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        {isMaster ? (
                          <select
                            value={m.lifecycleStatus}
                            onChange={(e) =>
                              void handleTransitionModule(
                                m.moduleKey,
                                e.target.value as ModuleLifecycleStatus,
                                m.testsPassed,
                                m.securityApproved,
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                          >
                            {ALL_LIFECYCLES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-mono font-semibold">{m.lifecycleStatus}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={handleAssignModule}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('governance.distributeModuleTitle')}
              </h3>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Assignee Username
              </label>
              <input
                type="text"
                required
                value={assignUsername}
                onChange={(e) => setAssignUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Target Module / Sector
              </label>
              <select
                value={assignModuleKey}
                onChange={(e) => setAssignModuleKey(e.target.value as ModuleKey)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {modules.map((m) => (
                  <option key={m.moduleKey} value={m.moduleKey}>
                    {m.displayName} ({m.routePath})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                RBAC Permissions
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_PERMISSIONS.map((perm) => {
                  const checked = assignPermissions.includes(perm);
                  return (
                    <label key={perm} className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setAssignPermissions((prev) =>
                            checked ? prev.filter((p) => p !== perm) : [...prev, perm],
                          )
                        }
                      />
                      <span>{perm}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Access Expiry Date
              </label>
              <input
                type="date"
                value={assignExpiresAt}
                onChange={(e) => setAssignExpiresAt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              {t('governance.assignBtn')}
            </button>
          </form>
        </div>
      )}

      {tab === 'rbac-abac' && (
        <RbacAbacTabPanel
          isMaster={isMaster}
          apiCall={apiCall}
          modules={modules}
          roles={globalRoles}
          grants={abacGrants}
          emergencyLogs={emergencyLogs}
          onReload={loadGovernanceData}
          onFeedback={setFeedback}
        />
      )}

      {tab === 'workflows' && (
        <WorkflowsTabPanel
          isMaster={isMaster}
          apiCall={apiCall}
          modules={modules}
          workflows={workflowConfigs}
          approvals={universalApprovals}
          onReload={loadGovernanceData}
          onFeedback={setFeedback}
        />
      )}

      {tab === 'inspection' && (
        <InspectionTabPanel
          isMaster={isMaster}
          apiCall={apiCall}
          modules={modules}
          inspection={inspectionSummary}
          backups={backupSnapshots}
          onReload={loadGovernanceData}
          onFeedback={setFeedback}
        />
      )}

      {tab === 'releases' && (
        <ReleasesTabPanel
          isMaster={isMaster}
          apiCall={apiCall}
          modules={modules}
          releases={releaseProposals}
          onReload={loadGovernanceData}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
};
