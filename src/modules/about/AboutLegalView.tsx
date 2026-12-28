import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, FileText, HelpCircle, Info, ShieldCheck, UserCheck } from 'lucide-react';

type LegalTab = 'about' | 'instructions' | 'privacy' | 'terms' | 'help';

export const AboutLegalView: React.FC = () => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<LegalTab>('about');

  const tabs: Array<{ id: LegalTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'about', label: t('about.aboutTab'), icon: Info },
    { id: 'instructions', label: t('about.instructionsTab'), icon: BookOpen },
    { id: 'privacy', label: t('about.privacyTab'), icon: ShieldCheck },
    { id: 'terms', label: t('about.termsTab'), icon: FileText },
    { id: 'help', label: t('about.helpTab'), icon: HelpCircle },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('about.title')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('common.tagline')}</p>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs">
            <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <div className="text-slate-500 dark:text-slate-400">{t('about.ownerHeading')}</div>
              <div className="font-bold text-emerald-800 dark:text-emerald-300">{t('common.founderName')}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === item.id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        {tab === 'about' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('about.aboutTab')}</h3>
            <p className="leading-relaxed">{t('about.aboutBody')}</p>
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                {t('about.ownerHeading')}: {t('common.founderName')}
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {t('common.appName')} · UEMS X · Ethiopia Smart Call X
              </div>
            </div>
          </div>
        )}

        {tab === 'instructions' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('about.instructionsTab')}</h3>
            <p className="leading-relaxed">{t('about.instructionsBody')}</p>
          </div>
        )}

        {tab === 'privacy' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('about.privacyTab')}</h3>
            <p className="leading-relaxed">{t('about.privacyBody')}</p>
          </div>
        )}

        {tab === 'terms' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('about.termsTab')}</h3>
            <p className="leading-relaxed">{t('about.termsBody')}</p>
          </div>
        )}

        {tab === 'help' && (
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('about.helpTab')}</h3>
            <p className="leading-relaxed">{t('about.helpBody')}</p>
          </div>
        )}
      </div>
    </div>
  );
};
