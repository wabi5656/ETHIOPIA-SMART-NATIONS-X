import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Award, BadgeCheck, Building2, GraduationCap, Repeat } from 'lucide-react';
import type { ModuleKey, WorkspaceData } from '../../types/uems.ts';

interface EducationBridgeViewProps {
  workspace: WorkspaceData;
  onNavigate: (module: ModuleKey) => void;
}

export const EducationBridgeView: React.FC<EducationBridgeViewProps> = ({
  workspace,
  onNavigate,
}) => {
  const { t } = useTranslation();
  const validCertificates = workspace.certificates.filter((c) => c.status === 'valid').length;
  const openScholarships = workspace.scholarshipPrograms.filter((s) => s.status === 'open').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('educationBridge.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('educationBridge.subtitle')}
          </p>
        </div>
        <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          {t('common.liveBridge')} · {t('common.active')}
        </span>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('educationBridge.connectedSchools')}</span>
            <Building2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.schools.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('nav.institutions')}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('educationBridge.studentUuids')}</span>
            <BadgeCheck className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.students.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('nav.national-id')}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('educationBridge.qrCertificates')}</span>
            <Award className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {validCertificates}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('nav.certificates')}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{t('educationBridge.transfersScholarships')}</span>
            <Repeat className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.transfers.length} · {openScholarships}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t('nav.scholarships')}</p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('educationBridge.directLaunchTitle')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('educationBridge.subtitle')}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {(
            [
              {
                module: 'national-id',
                title: t('nav.national-id'),
                desc: t('uems.nationalIdTitle'),
              },
              {
                module: 'certificates',
                title: t('nav.certificates'),
                desc: t('uems.certificatesTitle'),
              },
              {
                module: 'scholarships',
                title: t('nav.scholarships'),
                desc: t('uems.scholarshipsTitle'),
              },
              {
                module: 'examinations',
                title: t('nav.examinations'),
                desc: t('uems.examsTitle'),
              },
              {
                module: 'e-learning',
                title: t('nav.e-learning'),
                desc: t('uems.elearningTitle'),
              },
              {
                module: 'command-center',
                title: t('nav.command-center'),
                desc: t('uems.commandCenterTitle'),
              },
            ] as { module: ModuleKey; title: string; desc: string }[]
          ).map((item) => (
            <button
              key={item.module}
              type="button"
              onClick={() => onNavigate(item.module)}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-left hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/60"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <GraduationCap className="h-4 w-4 text-emerald-600" />
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{item.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
