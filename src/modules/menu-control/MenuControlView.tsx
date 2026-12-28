import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Cloud,
  History,
  Lock,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Users,
} from 'lucide-react';
import type {
  MenuAccessMode,
  MenuPermissionRule,
  MenuPermissionState,
} from '../../types/menuControl.ts';
import type { AuditLogEntry, UserRole } from '../../types/uems.ts';
import { syncMenuPolicyToFirestore } from '../../lib/menuPolicyCloudSync.ts';

interface SelectableUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  status: string;
}

interface Props {
  authToken: string | null;
  userRole: UserRole;
  onRequireAuth: () => void;
  onPolicyUpdated?: () => void;
}

type FilterTab = 'all' | 'category_a' | 'category_b' | 'disabled' | 'sectors' | 'uems' | 'admin';
type ViewTab = 'permissions' | 'snapshots' | 'audit';

export const MenuControlView: React.FC<Props> = ({
  authToken,
  userRole,
  onRequireAuth,
  onPolicyUpdated,
}) => {
  const [serverState, setServerState] = useState<MenuPermissionState | null>(null);
  const [draftRules, setDraftRules] = useState<MenuPermissionRule[]>([]);
  const [selectableUsers, setSelectableUsers] = useState<SelectableUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [platformTargets, setPlatformTargets] = useState<string[]>([
    'Android APK',
    'iOS',
    'PWA',
    'Windows',
    'Linux',
    'macOS',
  ]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cloudNote, setCloudNote] = useState('');
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [viewTab, setViewTab] = useState<ViewTab>('permissions');
  const [expandedUserPickerKey, setExpandedUserPickerKey] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState('');

  const isSuperAdmin = Boolean(authToken && userRole === 'national_admin');

  const loadAdminState = useCallback(async () => {
    if (!isSuperAdmin || !authToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/menu-permissions/admin', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        state?: MenuPermissionState;
        selectableUsers?: SelectableUser[];
        auditLogs?: AuditLogEntry[];
        platformSyncTargets?: string[];
        error?: string;
      };
      if (!res.ok || !data.state) {
        setError(data.error || 'Failed to load menu permission settings.');
        return;
      }
      setServerState(data.state);
      setDraftRules(
        data.state.rules.map((r) => ({
          ...r,
          allowedUsernames: [...r.allowedUsernames],
          allowedAccountIds: [...r.allowedAccountIds],
        })),
      );
      setSelectableUsers(Array.isArray(data.selectableUsers) ? data.selectableUsers : []);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
      if (Array.isArray(data.platformSyncTargets) && data.platformSyncTargets.length > 0) {
        setPlatformTargets(data.platformSyncTargets);
      }
    } catch {
      setError('Network error while loading menu permissions.');
    } finally {
      setLoading(false);
    }
  }, [authToken, isSuperAdmin]);

  useEffect(() => {
    void loadAdminState();
  }, [loadAdminState]);

  const dirtyCount = useMemo(() => {
    if (!serverState) return 0;
    const orig = new Map(serverState.rules.map((r) => [r.menuKey, r]));
    let count = 0;
    for (const r of draftRules) {
      const o = orig.get(r.menuKey);
      if (!o) continue;
      if (
        o.enabled !== r.enabled ||
        o.userAccessChecked !== r.userAccessChecked ||
        o.accessMode !== r.accessMode ||
        o.allowedUsernames.join(',') !== r.allowedUsernames.join(',') ||
        o.allowedAccountIds.join(',') !== r.allowedAccountIds.join(',')
      ) {
        count += 1;
      }
    }
    return count;
  }, [draftRules, serverState]);

  const stats = useMemo(() => {
    const total = draftRules.length;
    const catA = draftRules.filter((r) => r.enabled && r.userAccessChecked).length;
    const catB = draftRules.filter((r) => !r.userAccessChecked).length;
    const disabled = draftRules.filter((r) => !r.enabled).length;
    return { total, catA, catB, disabled };
  }, [draftRules]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return draftRules.filter((r) => {
      if (filterTab === 'category_a' && !(r.enabled && r.userAccessChecked)) return false;
      if (filterTab === 'category_b' && r.userAccessChecked) return false;
      if (filterTab === 'disabled' && r.enabled) return false;
      if (filterTab === 'sectors' && r.category !== 'SECTOR_AZ') return false;
      if (filterTab === 'uems' && r.category !== 'UEMS_CORE') return false;
      if (filterTab === 'admin' && r.category !== 'SYSTEM_ADMIN') return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.menuKey.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.routePath.toLowerCase().includes(q)
      );
    });
  }, [draftRules, filterTab, search]);

  const updateRule = (menuKey: string, patch: Partial<MenuPermissionRule>) => {
    setDraftRules((prev) =>
      prev.map((r) => {
        if (r.menuKey !== menuKey || r.protectedAdminOnly) return r;
        const next: MenuPermissionRule = { ...r, ...patch };
        if (!next.userAccessChecked) {
          next.accessMode = 'admin_only';
          next.allowedUsernames = [];
          next.allowedAccountIds = [];
        } else if (next.accessMode === 'admin_only') {
          next.accessMode = 'all_users';
        }
        return next;
      }),
    );
  };

  const toggleSelectedUser = (menuKey: string, user: SelectableUser) => {
    setDraftRules((prev) =>
      prev.map((r) => {
        if (r.menuKey !== menuKey || r.protectedAdminOnly) return r;
        const has =
          r.allowedAccountIds.includes(user.id) ||
          r.allowedUsernames.includes(user.username.toLowerCase());
        const nextUsernames = has
          ? r.allowedUsernames.filter((u) => u !== user.username.toLowerCase())
          : Array.from(new Set([...r.allowedUsernames, user.username.toLowerCase()]));
        const nextIds = has
          ? r.allowedAccountIds.filter((id) => id !== user.id)
          : Array.from(new Set([...r.allowedAccountIds, user.id]));
        return {
          ...r,
          userAccessChecked: true,
          accessMode: 'selected_users',
          allowedUsernames: nextUsernames,
          allowedAccountIds: nextIds,
        };
      }),
    );
  };

  const handleBulkVisibleCategory = (grantToAllUsers: boolean) => {
    const visibleKeys = new Set(filteredRules.filter((r) => !r.protectedAdminOnly).map((r) => r.menuKey));
    setDraftRules((prev) =>
      prev.map((r) =>
        visibleKeys.has(r.menuKey)
          ? {
              ...r,
              userAccessChecked: grantToAllUsers,
              accessMode: grantToAllUsers ? 'all_users' : 'admin_only',
              allowedUsernames: grantToAllUsers ? r.allowedUsernames : [],
              allowedAccountIds: grantToAllUsers ? r.allowedAccountIds : [],
            }
          : r,
      ),
    );
  };

  const handleSaveChanges = async () => {
    if (!authToken || !isSuperAdmin) return;
    setSaving(true);
    setError('');
    setNotice('');
    setCloudNote('');
    try {
      const res = await fetch('/api/menu-permissions/admin', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          rules: draftRules,
          note: saveNote.trim() || 'Super Admin menu permission update',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        saved?: boolean;
        changedCount?: number;
        state?: MenuPermissionState;
        error?: string;
      };
      if (!res.ok || !data.state) {
        setError(data.error || 'Could not save menu permission changes.');
        return;
      }
      setServerState(data.state);
      setDraftRules(
        data.state.rules.map((r) => ({
          ...r,
          allowedUsernames: [...r.allowedUsernames],
          allowedAccountIds: [...r.allowedAccountIds],
        })),
      );
      setSaveNote('');
      setNotice(
        data.changedCount
          ? `Saved v${data.state.version} (${data.changedCount} menu change(s)) and pushed live to connected clients.`
          : 'No changes detected — permissions remain up to date.',
      );
      if (data.changedCount && data.changedCount > 0) {
        const cloudRes = await syncMenuPolicyToFirestore(
          data.state,
          `Policy v${data.state.version}: ${data.changedCount} menu(s) updated`,
        );
        setCloudNote(cloudRes.message);
      }
      await loadAdminState();
      onPolicyUpdated?.();
    } catch {
      setError('Network error while saving changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    if (!authToken || !isSuperAdmin) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/menu-permissions/admin/restore/${encodeURIComponent(snapshotId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        restoredFromVersion?: number;
        state?: MenuPermissionState;
        error?: string;
      };
      if (!res.ok || !data.state) {
        setError(data.error || 'Could not restore previous permission settings.');
        return;
      }
      setNotice(
        `Restored previous permission settings from v${data.restoredFromVersion} into v${data.state.version}.`,
      );
      await loadAdminState();
      onPolicyUpdated?.();
    } catch {
      setError('Network error while restoring snapshot.');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!serverState) return;
    setDraftRules(
      serverState.rules.map((r) => ({
        ...r,
        allowedUsernames: [...r.allowedUsernames],
        allowedAccountIds: [...r.allowedAccountIds],
      })),
    );
    setNotice('Unsaved edits discarded.');
  };

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-amber-600 dark:text-amber-400" />
        <h1 className="mt-4 text-xl font-semibold text-slate-900 dark:text-white">
          Master Admin Menu Control
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          This dashboard is restricted strictly to the Super Administrator account. Ordinary users cannot view or modify menu permissions.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <Lock className="h-4 w-4" />
          Sign In as Super Admin
        </button>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>System Administration</span>
            <span aria-hidden="true">/</span>
            <span>Role &amp; Menu Access</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">v{serverState?.version || 1}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Master Admin Menu Control
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            Check a menu to grant Category A access to all or selected users. Leave it unchecked to keep it Category B (Admin Only) across UI navigation, direct URLs, and backend APIs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAdminState()}
            disabled={loading || saving}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleRestoreSnapshot('previous')}
            disabled={saving || !serverState?.snapshots?.length}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restore Previous
          </button>
          {dirtyCount > 0 && (
            <button
              type="button"
              onClick={handleDiscard}
              disabled={saving}
              className="whitespace-nowrap rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Discard ({dirtyCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSaveChanges()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : dirtyCount > 0 ? `Save Changes (${dirtyCount})` : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <div>{notice}</div>
          {cloudNote && (
            <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-800 dark:text-emerald-300">
              <Cloud className="h-3.5 w-3.5 shrink-0" />
              <span>{cloudNote}</span>
            </div>
          )}
        </div>
      )}

      {/* Flat KPI Summary Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Menus</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Category A · Users</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {stats.catA}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Category B · Admin Only</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.catB}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Disabled</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {stats.disabled}
          </div>
        </div>
      </div>

      {/* Sync Info Line (zero pills) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div>
          Synced live across:{' '}
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {platformTargets.join(' · ')}
          </span>
        </div>
        {serverState && (
          <div className="font-mono tabular-nums">
            Last saved by {serverState.updatedBy} · {serverState.updatedAt.slice(0, 19).replace('T', ' ')}
          </div>
        )}
      </div>

      {/* Primary View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-6">
          {(
            [
              { id: 'permissions', label: `Menus (${stats.total})` },
              { id: 'snapshots', label: `Snapshots (${serverState?.snapshots?.length || 0})` },
              { id: 'audit', label: `Audit Log (${auditLogs.length})` },
            ] as Array<{ id: ViewTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewTab(tab.id)}
              className={`border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                viewTab === tab.id
                  ? 'border-emerald-600 text-slate-900 dark:border-emerald-400 dark:text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {viewTab === 'permissions' && (
          <div className="pb-2">
            <input
              type="text"
              value={saveNote}
              onChange={(e) => setSaveNote(e.target.value)}
              placeholder="Optional audit note for save..."
              className="w-60 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        )}
      </div>

      {viewTab === 'permissions' && (
        <div className="space-y-4">
          {/* Search + Category Filter Bar */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search menu name, key, description, or URL..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/70">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'category_a', label: 'Users (A)' },
                  { id: 'category_b', label: 'Admin Only (B)' },
                  { id: 'disabled', label: 'Disabled' },
                  { id: 'sectors', label: 'Sectors' },
                  { id: 'uems', label: 'Education' },
                  { id: 'admin', label: 'System' },
                ] as Array<{ id: FilterTab; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterTab(f.id)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    filterTab === f.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Showing {filteredRules.length} of {draftRules.length} menus
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleBulkVisibleCategory(true)}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Check visible for Users (A)
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => handleBulkVisibleCategory(false)}
                className="font-medium text-slate-700 hover:underline dark:text-slate-300"
              >
                Set visible Admin Only (B)
              </button>
            </div>
          </div>

          {/* High-Density Menu Permission Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-4 py-3">Menu &amp; Description</th>
                  <th className="px-4 py-3">Category / Status</th>
                  <th className="px-4 py-3">User Access (✓)</th>
                  <th className="px-4 py-3">Audience Scope</th>
                  <th className="px-4 py-3 text-right">Enabled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {loading && draftRules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                      Loading menu permission catalog...
                    </td>
                  </tr>
                ) : filteredRules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                      No menus match your search or filter.
                    </td>
                  </tr>
                ) : (
                  filteredRules.map((rule) => {
                    const pickerOpen = expandedUserPickerKey === rule.menuKey;
                    const categoryLabel = rule.protectedAdminOnly
                      ? 'Locked Admin Only'
                      : !rule.enabled
                        ? 'Disabled'
                        : rule.userAccessChecked
                          ? 'Category A · Authorized'
                          : 'Category B · Admin Only';
                    return (
                      <React.Fragment key={rule.menuKey}>
                        <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="max-w-sm px-4 py-3 align-top">
                            <div className="font-medium text-slate-900 dark:text-white">
                              {rule.name}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {rule.description}
                            </div>
                            <div className="mt-1 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                              {rule.routePath} · {rule.category}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div
                              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                rule.protectedAdminOnly
                                  ? 'text-slate-700 dark:text-slate-300'
                                  : !rule.enabled
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : rule.userAccessChecked
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {rule.protectedAdminOnly ? (
                                <Lock className="h-3.5 w-3.5 shrink-0" />
                              ) : !rule.enabled ? (
                                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                              ) : rule.userAccessChecked ? (
                                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <Lock className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span className="whitespace-nowrap">{categoryLabel}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={rule.userAccessChecked}
                              aria-label={`Allow users access to ${rule.name}`}
                              disabled={rule.protectedAdminOnly}
                              onClick={() =>
                                updateRule(rule.menuKey, {
                                  userAccessChecked: !rule.userAccessChecked,
                                  accessMode: !rule.userAccessChecked ? 'all_users' : 'admin_only',
                                })
                              }
                              className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-200"
                            >
                              {rule.userAccessChecked ? (
                                <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Square className="h-4 w-4 text-slate-400" />
                              )}
                              <span className="whitespace-nowrap">
                                {rule.userAccessChecked ? 'Granted' : 'Admin Only'}
                              </span>
                            </button>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {rule.protectedAdminOnly || !rule.userAccessChecked ? (
                              <span className="text-xs text-slate-400">Super Admin only</span>
                            ) : (
                              <div className="flex flex-col gap-1.5">
                                <select
                                  value={rule.accessMode}
                                  onChange={(e) => {
                                    const nextMode = e.target.value as MenuAccessMode;
                                    updateRule(rule.menuKey, { accessMode: nextMode });
                                    if (nextMode === 'selected_users') {
                                      setExpandedUserPickerKey(rule.menuKey);
                                    } else if (pickerOpen) {
                                      setExpandedUserPickerKey(null);
                                    }
                                  }}
                                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                                >
                                  <option value="all_users">All ordinary users</option>
                                  <option value="selected_users">Selected users only</option>
                                </select>
                                {rule.accessMode === 'selected_users' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedUserPickerKey(pickerOpen ? null : rule.menuKey)
                                    }
                                    className="inline-flex items-center gap-1 text-left text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                                  >
                                    <Users className="h-3.5 w-3.5" />
                                    {rule.allowedUsernames.length} selected ·{' '}
                                    {pickerOpen ? 'Hide list' : 'Choose users'}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={rule.enabled}
                              aria-label={`Enable or disable ${rule.name}`}
                              disabled={rule.protectedAdminOnly}
                              onClick={() =>
                                updateRule(rule.menuKey, { enabled: !rule.enabled })
                              }
                              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                rule.enabled
                                  ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {rule.enabled ? 'On' : 'Off'}
                            </button>
                          </td>
                        </tr>
                        {pickerOpen && rule.userAccessChecked && rule.accessMode === 'selected_users' && (
                          <tr className="bg-slate-50/70 dark:bg-slate-950/40">
                            <td colSpan={5} className="px-6 py-4">
                              <div className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                                Select users authorized to see and use {rule.name}:
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {selectableUsers.map((u) => {
                                  const checked =
                                    rule.allowedAccountIds.includes(u.id) ||
                                    rule.allowedUsernames.includes(u.username.toLowerCase());
                                  return (
                                    <button
                                      key={u.id}
                                      type="button"
                                      onClick={() => toggleSelectedUser(rule.menuKey, u)}
                                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                                        checked
                                          ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-100'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="truncate font-medium">{u.fullName}</div>
                                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                          @{u.username} · {u.role.replace(/_/g, ' ')}
                                        </div>
                                      </div>
                                      {checked && (
                                        <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewTab === 'snapshots' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {!serverState?.snapshots?.length ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No previous permission snapshots yet. Saving a change automatically stores a restorable snapshot here.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {serverState.snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                      <History className="h-4 w-4 text-slate-400" />
                      <span className="font-mono tabular-nums">v{snap.version}</span>
                      <span className="truncate">{snap.summary}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Saved by {snap.savedBy} · {snap.savedAt.slice(0, 19).replace('T', ' ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRestoreSnapshot(snap.id)}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {viewTab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No menu permission audit entries recorded yet.
            </div>
          ) : (
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {String(log.createdAt || '').slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                      {log.actorName} · {log.actorRole}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-700 dark:text-slate-300">
                      {log.action}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                      {log.entityId || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {log.details || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
