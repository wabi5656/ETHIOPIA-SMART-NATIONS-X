import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  FileCheck2,
  HeartHandshake,
  Landmark,
  MapPin,
  MessageSquarePlus,
  Scale,
  ShieldCheck,
  Truck,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  AuthState,
  CitizenFeedbackItem,
  ModuleKey,
  NationalServiceItem,
  PublicProjectItem,
  TourismSiteItem,
} from '../../types/uems.ts';

export type GovernanceSectorCode = 'J' | 'L' | 'O' | 'P' | 'Q' | 'S' | 'T' | 'U' | 'V' | 'Z';

interface PublicGovernanceViewProps {
  sectorCode: GovernanceSectorCode;
  auth: AuthState;
  projects: PublicProjectItem[];
  feedbackItems: CitizenFeedbackItem[];
  services: NationalServiceItem[];
  tourismSites: TourismSiteItem[];
  onCreateProject: (payload: {
    title: string;
    sector: string;
    region: string;
    implementingAgency: string;
    budgetEtb: number;
    progressPct: number;
    status: PublicProjectItem['status'];
    expectedCompletion: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSubmitFeedback: (payload: {
    category: CitizenFeedbackItem['category'];
    sector: string;
    region: string;
    submitterName: string;
    subject: string;
    details: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRespondFeedback: (
    id: string,
    status: 'in_review' | 'resolved',
    officerResponse: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (module: ModuleKey) => void;
  onRequireAuth: () => void;
}

const SECTOR_META: Record<
  GovernanceSectorCode,
  {
    navKey: string;
    subtitle: string;
    readiness: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  J: {
    navKey: 'nav.sector-j',
    subtitle: 'J. Justice & Legal Information · ESN-X',
    readiness: 'ESN-X Active',
    icon: Scale,
  },
  L: {
    navKey: 'nav.sector-l',
    subtitle: 'L. Land & Property Services · ESN-X',
    readiness: 'ESN-X Active',
    icon: Landmark,
  },
  O: {
    navKey: 'nav.sector-o',
    subtitle: 'O. Online Government Services · ESN-X',
    readiness: 'ESN-X Active',
    icon: FileCheck2,
  },
  P: {
    navKey: 'nav.sector-p',
    subtitle: 'P. Public Participation · ESN-X',
    readiness: 'ESN-X Active',
    icon: MessageSquarePlus,
  },
  Q: {
    navKey: 'nav.sector-q',
    subtitle: 'Q. Quality Assurance · ESN-X',
    readiness: 'ESN-X Active',
    icon: ShieldCheck,
  },
  S: {
    navKey: 'nav.sector-s',
    subtitle: 'S. Smart City & Tourism · ESN-X',
    readiness: 'ESN-X Active',
    icon: Building2,
  },
  T: {
    navKey: 'nav.sector-t',
    subtitle: 'T. Transportation & Logistics · ESN-X',
    readiness: 'ESN-X Active',
    icon: Truck,
  },
  U: {
    navKey: 'nav.sector-u',
    subtitle: 'U. Utilities & Energy · ESN-X',
    readiness: 'ESN-X Active',
    icon: Zap,
  },
  V: {
    navKey: 'nav.sector-v',
    subtitle: 'V. Volunteer & Community · ESN-X',
    readiness: 'ESN-X Active',
    icon: HeartHandshake,
  },
  Z: {
    navKey: 'nav.sector-z',
    subtitle: 'Z. Zero Hunger & Early Warning · ESN-X',
    readiness: 'ESN-X Active',
    icon: AlertTriangle,
  },
};

export const PublicGovernanceView: React.FC<PublicGovernanceViewProps> = ({
  sectorCode,
  auth,
  projects,
  feedbackItems,
  services,
  tourismSites,
  onCreateProject,
  onSubmitFeedback,
  onRespondFeedback,
  onNavigate,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const meta = SECTOR_META[sectorCode];
  const Icon = meta.icon;

  // Citizen Feedback Form
  const [fbCategory, setFbCategory] = useState<CitizenFeedbackItem['category']>('suggestion');
  const [fbRegion, setFbRegion] = useState('Oromia — Finfinne');
  const [fbSubmitter, setFbSubmitter] = useState(auth.authenticated ? auth.userName : '');
  const [fbSubject, setFbSubject] = useState('');
  const [fbDetails, setFbDetails] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Officer Feedback Reply
  const [replyId, setReplyId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  // Public Project Form
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [prjTitle, setPrjTitle] = useState('');
  const [prjRegion, setPrjRegion] = useState('Oromia');
  const [prjAgency, setPrjAgency] = useState('Regional Development Bureau');
  const [prjBudget, setPrjBudget] = useState('5000000');
  const [prjProgress, setPrjProgress] = useState('35');

  const isOfficer = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'director',
    'public_servant',
  ].includes(auth.role);

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbBusy(true);
    setNotice(null);
    const res = await onSubmitFeedback({
      category: fbCategory,
      sector: t(meta.navKey),
      region: fbRegion,
      submitterName: fbSubmitter || auth.userName || 'Citizen',
      subject: fbSubject,
      details: fbDetails,
    });
    setFbBusy(false);
    if (!res.ok) {
      setNotice(res.error || t('common.error'));
      return;
    }
    setFbSubject('');
    setFbDetails('');
    setNotice(t('common.success'));
  };

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    const res = await onCreateProject({
      title: prjTitle,
      sector: t(meta.navKey),
      region: prjRegion,
      implementingAgency: prjAgency,
      budgetEtb: Number(prjBudget),
      progressPct: Number(prjProgress),
      status: 'in_progress',
      expectedCompletion: '2027-08-30',
    });
    if (!res.ok) {
      setNotice(res.error || t('common.error'));
      return;
    }
    setPrjTitle('');
    setShowProjectForm(false);
    setNotice(t('common.success'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Icon className="h-5 w-5 text-emerald-600" />
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{t(meta.navKey)}</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('services.subtitle')}</p>
          <p className="mt-1 font-mono text-xs text-amber-700 dark:text-amber-400">{t('common.liveBridge')} · {t('common.demoData')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sectorCode === 'Q' && (
            <button
              type="button"
              onClick={() => onNavigate('certificates')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('nav.certificates')}
            </button>
          )}
          {(sectorCode === 'U' || sectorCode === 'T') && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              <WifiOff className="h-3.5 w-3.5 text-emerald-600" />
              {t('nav.settings')}
            </button>
          )}
          {sectorCode === 'Z' && (
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-500"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {t('nav.notifications')}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Public Project Tracker */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.projectTracker')} ({projects.length} · {t('common.demoData')})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('dashboard.regionalCoverageSub')}
            </p>
          </div>
          {isOfficer && (
            <button
              type="button"
              onClick={() => setShowProjectForm((prev) => !prev)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              + {t('governance.addProject')}
            </button>
          )}
        </div>

        {showProjectForm && (
          <form onSubmit={handleProjectSubmit} className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-5 dark:border-slate-800 dark:bg-slate-950">
            <input
              type="text"
              value={prjTitle}
              onChange={(e) => setPrjTitle(e.target.value)}
              placeholder="Project Title"
              className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              required
            />
            <input
              type="text"
              value={prjRegion}
              onChange={(e) => setPrjRegion(e.target.value)}
              placeholder="Region"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="number"
              min={1}
              value={prjBudget}
              onChange={(e) => setPrjBudget(e.target.value)}
              placeholder="Budget ETB"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              required
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                max={100}
                value={prjProgress}
                onChange={(e) => setPrjProgress(e.target.value)}
                placeholder="%"
                className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button type="submit" className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white">
                {t('common.save')}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {projects.map((prj) => (
            <div
              key={prj.id}
              className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] text-slate-500">
                    {prj.projectCode} · {prj.region} · {prj.implementingAgency}
                  </span>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {prj.title}
                  </h4>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    ETB {prj.budgetEtb.toLocaleString()}
                  </div>
                  <div className="text-slate-500">{prj.expectedCompletion}</div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{ width: `${prj.progressPct}%` }}
                  />
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {prj.progressPct}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Smart Tourism Showcase on Smart City (S) or Volunteer & Community (V) */}
      {(sectorCode === 'S' || sectorCode === 'V') && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-2">
            <Compass className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.smartTourism')} ({tourismSites.length} · {t('common.demoData')})
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {tourismSites.map((site) => (
              <div
                key={site.id}
                className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
              >
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                  <span>{site.siteCode} · {site.category}</span>
                  <span>{site.bestSeason}</span>
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {site.name}
                </h4>
                <p className="mt-1 flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <MapPin className="h-3.5 w-3.5" />
                  {site.region} · {site.heritageStatus}
                </p>
                <p className="mt-1.5 text-slate-600 dark:text-slate-300">{site.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Citizen Feedback Center */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleFeedbackSubmit}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('governance.feedbackCenter')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('common.humanReviewRequired')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value as CitizenFeedbackItem['category'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="suggestion">Suggestion</option>
              <option value="service_issue">Service Issue</option>
              <option value="complaint">Complaint</option>
              <option value="compliment">Compliment</option>
            </select>
            <input
              type="text"
              value={fbRegion}
              onChange={(e) => setFbRegion(e.target.value)}
              placeholder={t('profiles.region')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <input
            type="text"
            value={fbSubmitter}
            onChange={(e) => setFbSubmitter(e.target.value)}
            placeholder={t('auth.fullNamePlaceholder')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            required
          />
          <input
            type="text"
            value={fbSubject}
            onChange={(e) => setFbSubject(e.target.value)}
            placeholder={t('dashboard.headlinePlaceholder')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            required
          />
          <textarea
            rows={3}
            value={fbDetails}
            onChange={(e) => setFbDetails(e.target.value)}
            placeholder={t('dashboard.summaryPlaceholder')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            required
          />
          <button
            type="submit"
            disabled={fbBusy}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {fbBusy ? t('common.loading') : t('governance.submitFeedback')}
          </button>
        </form>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('governance.trackedFeedbackTitle')} ({feedbackItems.length})
            </h3>
            <span className="font-mono text-[11px] text-slate-500">
              {services.length} {t('dashboard.cardSectorsUnit')}
            </span>
          </div>
          <div className="space-y-3">
            {feedbackItems.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-500">
                    {item.ticketCode} · {item.category.replace('_', ' ').toUpperCase()} · {item.region}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold uppercase ${
                      item.status === 'resolved'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {item.status === 'resolved' ? t('governance.resolved') : t('governance.inReview')}
                  </span>
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.subject}
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{item.details}</p>
                {item.officerResponse && (
                  <div className="mt-2 flex items-start gap-1.5 rounded bg-slate-50 px-3 py-2 text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>
                      <strong>{item.respondedBy || 'Officer'}:</strong> {item.officerResponse}
                    </span>
                  </div>
                )}
                {isOfficer && item.status !== 'resolved' && (
                  <div className="mt-2">
                    {replyId === item.id ? (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={t('governance.respondFeedback')}
                          className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!replyText.trim()) return;
                            await onRespondFeedback(item.id, 'resolved', replyText.trim());
                            setReplyId(null);
                            setReplyText('');
                          }}
                          className="rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white"
                        >
                          {t('governance.resolveBtn')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setReplyId(item.id)}
                        className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {t('governance.respondFeedback')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
