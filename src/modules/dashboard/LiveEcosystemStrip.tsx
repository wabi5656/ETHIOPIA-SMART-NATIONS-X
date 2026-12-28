import React, { useEffect, useState } from 'react';
import { Activity, Database, RefreshCw } from 'lucide-react';
import type { LiveEcosystemStats } from '../../types/smartMarks.ts';

export const LiveEcosystemStrip: React.FC = () => {
  const [stats, setStats] = useState<LiveEcosystemStats | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/dashboard/live-stats');
      if (!res.ok) return;
      const data = (await res.json()) as LiveEcosystemStats;
      setStats(data);
    } catch {
      // leave previous values visible
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchStats();
  }, []);

  if (!stats) return null;

  const metrics = [
    { label: 'Registered Users', value: stats.totalUsers },
    { label: 'Students', value: stats.totalStudents },
    { label: 'Teachers', value: stats.totalTeachers },
    { label: 'Schools', value: stats.totalSchools },
    { label: 'Universities', value: stats.totalUniversities },
    { label: 'Admins', value: stats.totalAdmins },
    { label: 'Active Users', value: stats.activeUsers },
    { label: 'Pending Reg.', value: stats.pendingRegistrations },
    { label: 'Saved Marks', value: stats.totalMarkRecords },
    { label: 'Certificates', value: stats.totalCertificates },
  ];

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
          <Activity className="h-4 w-4 text-emerald-600" />
          <span>Miracle X Live Database Statistics</span>
          <span
            className={`ml-1 inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
              stats.serviceStatus === 'healthy'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            <Database className="h-3 w-3" />
            {stats.databaseStatus.connected ? 'DB Connected' : 'DB Degraded'} · {stats.memoryMb} MB
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fetchStats()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
          >
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{m.label}</p>
            <p className="font-mono text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
              {m.value}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
