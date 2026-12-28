import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wifi,
} from 'lucide-react';
import type {
  AuthState,
  DeviceSessionInfo,
  InfrastructureCostItem,
  ServerErrorLog,
  SystemModuleFlag,
  TelecomGatewayConfig,
} from '../../types/uems.ts';

interface ServerStatusPayload {
  apiGateway: {
    status: string;
    port: number;
    uptimeSec: number;
    nodeVersion: string;
    pid: number;
  };
  database: {
    engine: string;
    status: string;
    sizeBytes: number;
    recordCounts: Record<string, number>;
  };
  storageAndBackup: {
    dataDirectory: string;
    backupReady: boolean;
    lastAuditAt: string;
  };
  websocket: {
    endpoint: string;
    onlineUsersCount: number;
    onlineUsers: Array<{
      accountId: string;
      userName: string;
      role: string;
      devices: number;
      connectedAt: string;
    }>;
  };
  sessions: {
    activeCount: number;
    items: DeviceSessionInfo[];
  };
  syncStatus: {
    totalSyncEvents: number;
    lastSync: { syncedAt: string; actor: string; summary: string } | null;
  };
  resources: {
    rssMb: number;
    heapUsedMb: number;
    systemTotalMb: number;
    systemFreeMb: number;
    cpuCount: number;
    loadAvg: number[];
  };
  errorLogs: ServerErrorLog[];
  telecomGateway?: TelecomGatewayConfig;
  timestamp: string;
}

interface ServerStatusViewProps {
  auth: AuthState;
  token: string | null;
}

export const ServerStatusView: React.FC<ServerStatusViewProps> = ({ auth, token }) => {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<ServerStatusPayload | null>(null);
  const [moduleFlags, setModuleFlags] = useState<SystemModuleFlag[]>([]);
  const [costs, setCosts] = useState<InfrastructureCostItem[]>([]);
  const [privacyNotice, setPrivacyNotice] = useState<string>('');
  const [costProvider, setCostProvider] = useState('');
  const [costMonthlyUsd, setCostMonthlyUsd] = useState('0');
  const [costNotes, setCostNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = { 'Accept-Language': i18n.language || 'om' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/system/server-status', { headers });
      if (res.ok) {
        setData((await res.json()) as ServerStatusPayload);
      }
      if (token && (auth.role === 'national_admin' || auth.role === 'regional_admin')) {
        const adminRes = await fetch('/api/v1/admin/overview', { headers });
        if (adminRes.ok) {
          const overview = (await adminRes.json()) as {
            moduleFlags?: SystemModuleFlag[];
            infrastructureCosts?: InfrastructureCostItem[];
            privacyBoundary?: string;
          };
          setModuleFlags(overview.moduleFlags || []);
          setCosts(overview.infrastructureCosts || []);
          setPrivacyNotice(overview.privacyBoundary || '');
        }
      }
    } finally {
      setLoading(false);
    }
  }, [token, auth.role, i18n.language]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleToggleModule = async (key: SystemModuleFlag['key'], nextEnabled: boolean) => {
    if (!token) return;
    const res = await fetch(`/api/v1/admin/modules/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (res.ok) {
      const payload = (await res.json()) as { moduleFlags?: SystemModuleFlag[] };
      if (payload.moduleFlags) setModuleFlags(payload.moduleFlags);
    }
  };

  const handleAddCost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !costProvider.trim()) return;
    const res = await fetch('/api/v1/admin/costs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        category: 'Hosting & Compute',
        provider: costProvider.trim(),
        monthlyUsd: Number(costMonthlyUsd) || 0,
        billingStatus: 'planned',
        notes: costNotes.trim(),
      }),
    });
    if (res.ok) {
      const payload = (await res.json()) as { infrastructureCosts?: InfrastructureCostItem[] };
      if (payload.infrastructureCosts) setCosts(payload.infrastructureCosts);
      setCostProvider('');
      setCostNotes('');
    }
  };

  const handleRevoke = async (jti: string) => {
    if (!token) return;
    const res = await fetch(`/api/auth/sessions/${jti}/revoke`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Accept-Language': i18n.language || 'om',
      },
    });
    if (res.ok) {
      setRevokedNotice(t('common.sessionRevoked'));
      void loadStatus();
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Server className="w-4 h-4" />
            <span>{t('serverStatus.title')}</span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{t('serverStatus.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          className="min-h-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('common.refresh')}</span>
        </button>
      </div>

      {revokedNotice && (
        <div className="p-3 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs">
          {revokedNotice}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('serverStatus.apiGateway')}</span>
                <Activity className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-lg font-bold mt-1 text-emerald-700 dark:text-emerald-400 uppercase">
                {data.apiGateway.status}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                Port {data.apiGateway.port} · {data.apiGateway.uptimeSec}s
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('serverStatus.databaseStatus')}</span>
                <Database className="w-4 h-4 text-sky-500" />
              </div>
              <div className="text-lg font-bold mt-1 text-slate-900 dark:text-white uppercase">
                {data.database.status}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                {Math.round(data.database.sizeBytes / 1024)} KB · {data.database.recordCounts.users} users
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('serverStatus.onlineUsers')}</span>
                <Wifi className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {data.websocket.onlineUsersCount}
              </div>
              <div className="text-xs font-mono text-slate-500 mt-1">{data.websocket.endpoint}</div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('serverStatus.resourceUsage')}</span>
                <Cpu className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {data.resources.heapUsedMb} / {data.resources.rssMb} MB
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                {data.resources.cpuCount} CPU · Load {data.resources.loadAvg[0]}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  <span>{t('serverStatus.activeSessions')}</span>
                </h3>
                <span className="font-mono text-xs text-slate-500">{data.sessions.activeCount}</span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.sessions.items.map((s) => (
                  <div key={s.jti} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{s.userName}</div>
                      <div className="text-slate-500">
                        {s.deviceLabel} · {s.role}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevoke(s.jti)}
                      className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300 cursor-pointer"
                    >
                      {t('serverStatus.revokeSession')}
                    </button>
                  </div>
                ))}
                {data.sessions.items.length === 0 && (
                  <p className="text-xs text-slate-500 py-2">{t('common.noResults')}</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-sky-600" />
                <span>{t('serverStatus.storageStatus')} & {t('serverStatus.syncStatus')}</span>
              </h3>
              <div className="text-xs space-y-1.5 text-slate-700 dark:text-slate-300">
                <div>{data.database.engine}</div>
                <div className="font-mono">{data.storageAndBackup.dataDirectory}</div>
                <div>
                  {t('serverStatus.backupReady')}:{' '}
                  <span className="font-semibold text-emerald-600">
                    {data.storageAndBackup.backupReady ? t('common.yes') : t('common.no')}
                  </span>
                </div>
                <div>
                  {t('serverStatus.syncStatus')}:{' '}
                  <span className="font-mono">{data.syncStatus.totalSyncEvents}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-200 mb-2">
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                  <span>{t('serverStatus.errorLogs')}</span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {data.errorLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2 rounded bg-slate-50 dark:bg-slate-800/60 text-xs font-mono flex justify-between gap-2"
                    >
                      <span className="truncate">{log.path} · {log.message}</span>
                      <span className="text-amber-600 shrink-0">{log.code}</span>
                    </div>
                  ))}
                  {data.errorLogs.length === 0 && (
                    <div className="text-xs text-slate-500">{t('common.noResults')}</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Owner & Admin Privacy Boundary + Module Activation + Cost Ledger */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 text-xs text-slate-700 dark:text-slate-200 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">{t('serverStatus.ownerPrivacyTitle')}</p>
              <p className="mt-1 leading-relaxed">{privacyNotice || t('serverStatus.ownerPrivacyDesc')}</p>
            </div>
          </div>

          {moduleFlags.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('serverStatus.moduleActivationTitle')}
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {moduleFlags.map((mod) => (
                    <div key={mod.key} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{mod.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{mod.adapterMode}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleModule(mod.key, !mod.enabled)}
                        disabled={auth.role !== 'national_admin'}
                        className={`px-3 py-1 rounded-lg font-medium border ${
                          mod.enabled
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {mod.enabled ? t('common.active') : t('common.inactive')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('serverStatus.costLedgerTitle')}
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {costs.map((c) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{c.provider}</div>
                        <div className="text-slate-500">{c.category} · {c.notes}</div>
                      </div>
                      <span className="font-mono font-semibold tabular-nums">${c.monthlyUsd}/mo</span>
                    </div>
                  ))}
                </div>
                {auth.role === 'national_admin' && (
                  <form onSubmit={handleAddCost} className="pt-2 flex flex-wrap gap-2 border-t border-slate-100 dark:border-slate-800">
                    <input
                      type="text"
                      value={costProvider}
                      onChange={(e) => setCostProvider(e.target.value)}
                      placeholder="Provider / Service"
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="number"
                      value={costMonthlyUsd}
                      onChange={(e) => setCostMonthlyUsd(e.target.value)}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-xs font-medium"
                    >
                      {t('serverStatus.addCostBtn')}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
