import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BookOpenCheck,
  Compass,
  Database,
  Layers,
  ServerCog,
  ShieldAlert,
} from 'lucide-react';
import type { InstitutionTier, Language, WorkspaceData } from '../../types/uems.ts';

interface CommandCenterViewProps {
  workspace: WorkspaceData;
  lang: Language;
}

interface ApiDocsPayload {
  service: string;
  version: string;
  phases: { phase: number; name: string; status: string }[];
  endpoints: { method: string; path: string; auth: string; description: string }[];
}

const TIER_GROUPS: { group: string; tiers: InstitutionTier[] }[] = [
  { group: 'Early & General Education', tiers: ['kindergarten', 'primary', 'secondary', 'preparatory'] },
  { group: 'Technical & Tertiary', tiers: ['tvet', 'college', 'university'] },
  { group: 'Postgraduate & Lifelong', tiers: ['masters', 'phd', 'continuing_education'] },
];

export const CommandCenterView: React.FC<CommandCenterViewProps> = ({ workspace }) => {
  const { t } = useTranslation();
  const [apiDocs, setApiDocs] = useState<ApiDocsPayload | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/system/api-docs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ApiDocsPayload | null) => {
        if (mounted && data) setApiDocs(data);
      })
      .catch(() => {
        /* ignore offline docs fetch error */
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* National Ecosystem Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <Compass className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.commandCenterTitle')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('uems.commandSubtitle')}
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {workspace.academicYear}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {TIER_GROUPS.map((grp) => {
            const count = workspace.schools.filter((s) =>
              grp.tiers.includes(s.institutionTier),
            ).length;
            const studentCount = workspace.students.filter((stu) => {
              const sch = workspace.schools.find((s) => s.id === stu.schoolId);
              return sch && grp.tiers.includes(sch.institutionTier);
            }).length;
            return (
              <div
                key={grp.group}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {grp.group}
                </p>
                <div className="mt-2 flex items-baseline justify-between">
                  <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {count} {t('uems.institutionsCount')}
                  </p>
                  <p className="font-mono text-xs text-blue-700 tabular-nums dark:text-blue-400">
                    {studentCount} {t('uems.learnersCount')}
                  </p>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {t('uems.tiersLabel')}: {grp.tiers.join(', ')}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Honest External Integration Status */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <ServerCog className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.externalConnectors')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('uems.externalConnectorsDesc')}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {workspace.integrations.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.name}
                </p>
                <span
                  className={`font-mono text-xs font-medium ${
                    item.status === 'not_configured'
                      ? 'text-amber-700 dark:text-amber-400'
                      : item.status === 'manual_workflow_only'
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.status === 'not_configured'
                    ? 'Not Configured'
                    : item.status === 'manual_workflow_only'
                      ? 'Manual Verification Only'
                      : 'Planned (Phase 5)'}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">{t('uems.aiGovernanceGuardrail')}</p>
            <p className="mt-0.5 leading-relaxed">
              {t('uems.aiGovernanceBody')}
            </p>
          </div>
        </div>
      </section>

      {/* Implementation Phases & API Reference */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <Layers className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.phaseDeliveryStatus')}
            </h2>
          </div>

          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {(apiDocs?.phases || []).map((p) => (
              <div key={p.phase} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <span className="text-slate-800 dark:text-slate-200">
                  <strong className="font-mono text-slate-500">P{p.phase}</strong> {p.name}
                </span>
                <span
                  className={`font-mono font-medium shrink-0 ${
                    p.status.startsWith('active')
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : p.status === 'planned'
                        ? 'text-slate-400'
                        : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {p.status}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.liveApiReference')}
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-500">
              <Database className="h-3.5 w-3.5" />
              <span>PostgreSQL + Express</span>
            </span>
          </div>

          <div className="mt-3 max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {(apiDocs?.endpoints || []).map((ep) => (
              <div key={`${ep.method}-${ep.path}`} className="py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                    {ep.method}
                  </span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">{ep.path}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-500 dark:text-slate-400">{ep.auth}</span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{ep.description}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <AlertTriangle className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span>
              Production PostgreSQL migrations are located in <code className="font-mono">server/sql/migrations/001_uems_x_phase1.sql</code> and container orchestration in <code className="font-mono">docker-compose.yml</code>.
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
