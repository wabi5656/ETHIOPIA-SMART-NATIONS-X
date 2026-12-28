import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Globe,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type {
  BrainAgentDefinition,
  EsnxV3CountryConfig,
  EsnxV3ModuleStatusItem,
  EsnxV3ProblemCase,
  ProblemWorkflowStage,
} from '../../types/esnxV3Brain.ts';

interface Props {
  authToken: string | null;
  userRole: string;
  onRequireAuth: () => void;
}

interface OverviewData {
  agents: BrainAgentDefinition[];
  moduleStatusRegistry: EsnxV3ModuleStatusItem[];
  workflowStages: ProblemWorkflowStage[];
  countryConfigs: EsnxV3CountryConfig[];
  analytics: {
    reported: number;
    verified: number;
    awaitingApproval: number;
    resolved: number;
    appealed: number;
    avgSatisfaction: number | null;
  };
  governanceNotice: string;
}

const OPERATOR_ROLES = new Set([
  'national_admin', 'regional_admin', 'zonal_admin', 'city_admin',
  'school_admin', 'director', 'registrar', 'university_admin',
  'healthcare_pro', 'public_servant',
]);

export const EsnxV3BrainView: React.FC<Props> = ({ authToken, userRole, onRequireAuth }) => {
  const isOperator = OPERATOR_ROLES.has(userRole);
  const [tab, setTab] = useState<'overview' | 'cases' | 'countries'>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [cases, setCases] = useState<EsnxV3ProblemCase[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/esnx-v3/public-overview');
      if (res.ok) setOverview(await res.json());
    } catch {
      // offline
    }
  }, []);

  const fetchCases = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/esnx-v3/cases', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const d = await res.json();
        setCases(d.cases || []);
      }
    } catch {
      setError('Unable to load cases.');
    }
  }, [authToken]);

  useEffect(() => {
    void fetchOverview();
    if (authToken) void fetchCases();
  }, [authToken, fetchOverview, fetchCases]);

  const handleSubmitCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/esnx-v3/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ title, description }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to submit case.');
      setTitle('');
      setDescription('');
      setNotice(`Case ${d.caseRecord.caseCode} routed to ${d.caseRecord.assignedAgent} agent (${d.caseRecord.responsibleDepartment}).`);
      void fetchCases();
      void fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Case submission failed.');
    }
  };

  const handleAdvance = async (id: string, targetStage: ProblemWorkflowStage, humanApprove = false) => {
    if (!authToken) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/esnx-v3/cases/${encodeURIComponent(id)}/advance`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ targetStage, humanApprove }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Cannot advance stage.');
      return;
    }
    setNotice(`Case ${d.caseRecord.caseCode} moved to ${d.caseRecord.workflowStage}.`);
    void fetchCases();
    void fetchOverview();
  };

  return (
    <div className="w-full max-w-full space-y-4 overflow-x-hidden">
      <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-5 dark:border-indigo-900/60 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Sparkles className="h-5 w-5" />
              </span>
              <h1 className="break-words text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                ESN-X v3.0 Global Autonomous Intelligence Brain
              </h1>
            </div>
            <p className="break-words text-xs text-slate-600 sm:text-sm dark:text-slate-300">
              {overview?.governanceNotice || '10 specialized AI agents, 12-stage problem-to-solution engine, honest operational status matrix, and global localization profiles.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => { void fetchOverview(); if (authToken) void fetchCases(); }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', label: 'AI Agents & Status Matrix', icon: ShieldCheck },
            { id: 'cases', label: 'Problem-to-Solution Engine', icon: Workflow },
            { id: 'countries', label: 'Global Profiles', icon: Globe },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              tab === id
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {label}
          </button>
        ))}
      </div>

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

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Reported Cases', value: overview?.analytics.reported ?? 0 },
              { label: 'Verified', value: overview?.analytics.verified ?? 0 },
              { label: 'Awaiting Approval', value: overview?.analytics.awaitingApproval ?? 0 },
              { label: 'Resolved', value: overview?.analytics.resolved ?? 0 },
              { label: 'Appealed', value: overview?.analytics.appealed ?? 0 },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
                <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{stat.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Honest Module Operational Status Matrix</h2>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {(overview?.moduleStatusRegistry || []).map((m) => (
                <div key={m.moduleKey} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{m.moduleName}</div>
                    <div className="text-[11px] text-slate-500">
                      {m.domainGroup}
                      {m.externalDependency ? ` · External: ${m.externalDependency}` : ''}
                    </div>
                  </div>
                  <div className={`shrink-0 text-[11px] font-bold ${
                    m.operationalStatus === 'VERIFIED' || m.operationalStatus === 'IMPLEMENTED'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : m.operationalStatus === 'BLOCKED BY EXTERNAL DEPENDENCY'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}>
                    {m.operationalStatus}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">10 Specialized AI Agents (Human Approval Required)</h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {(overview?.agents || []).map((agent) => (
                <div key={agent.key} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <Bot className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span className="truncate">{agent.name}</span>
                  </div>
                  <p className="mt-1 break-words text-[11px] text-slate-600 dark:text-slate-300">{agent.mission}</p>
                  <div className="mt-1 text-[10px] text-slate-500">Scope: {agent.permissionScope}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'cases' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmitCase} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Report Problem (Auto-Classified to Specialized Agent)</h2>
            <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Brief title (e.g. Overcharged minibus fare on Bole route)" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} required minLength={6} rows={3} placeholder="Describe the issue clearly. No automatic guilt declaration is ever made." className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">Submit Case</button>
          </form>

          {!authToken ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900">
              Sign in to view and track your submitted cases.
            </div>
          ) : (
            <div className="space-y-2.5">
              {cases.map((c) => (
                <div key={c.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {c.caseCode} · {c.title}
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                      {c.workflowStage} · Agent: {c.assignedAgent}
                    </div>
                  </div>
                  <p className="break-words text-xs text-slate-700 dark:text-slate-300">{c.description}</p>
                  <div className="text-[11px] text-slate-500">
                    Department: {c.responsibleDepartment} · Human Approved: {c.humanApproved ? 'Yes' : 'Pending'}
                  </div>
                  {isOperator && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void handleAdvance(c.id, 'VERIFY', false)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold">VERIFY</button>
                      <button type="button" onClick={() => void handleAdvance(c.id, 'HUMAN_APPROVAL', true)} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">Human Approve</button>
                      <button type="button" onClick={() => void handleAdvance(c.id, 'ACTION', false)} className="rounded-lg border border-indigo-300 px-2.5 py-1 text-[11px] font-semibold text-indigo-800">ACTION</button>
                      <button type="button" onClick={() => void handleAdvance(c.id, 'CLOSE_CASE', false)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold">CLOSE</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'countries' && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(overview?.countryConfigs || []).map((cfg) => (
            <div key={cfg.countryCode} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {cfg.countryName} ({cfg.countryCode})
              </div>
              <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Language: {cfg.defaultLanguage} ({cfg.supportedLanguages.join(', ')}) · Currency: {cfg.currencyCode} · Calendar: {cfg.calendarSystem}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Timezone: {cfg.timeZone}</div>
              <p className="mt-2 break-words text-xs text-slate-700 dark:text-slate-200">{cfg.dataProtectionNote}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
