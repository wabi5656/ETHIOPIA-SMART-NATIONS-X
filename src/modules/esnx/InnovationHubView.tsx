import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Briefcase,
  FlaskConical,
  Lightbulb,
  Plus,
  Rocket,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  AuthState,
  EmploymentOpportunity,
  InnovationListing,
  ModuleKey,
  SkillsPassportRecord,
} from '../../types/uems.ts';

interface InnovationHubViewProps {
  activeSector: 'B' | 'I' | 'R' | 'Y';
  auth: AuthState;
  listings: InnovationListing[];
  opportunities: EmploymentOpportunity[];
  skillsPassports: SkillsPassportRecord[];
  onSubmitListing: (payload: {
    track: InnovationListing['track'];
    title: string;
    organization: string;
    region: string;
    sector: string;
    stage: InnovationListing['stage'];
    summary: string;
    fundingNeededEtb?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (module: ModuleKey) => void;
  onRequireAuth: () => void;
}

const SECTOR_TITLES: Record<'B' | 'I' | 'R' | 'Y', { titleKey: string; subtitle: string; defaultTrack: InnovationListing['track'] }> = {
  B: {
    titleKey: 'innovation.titleB',
    subtitle: 'B. Business & Investment · ESN-X',
    defaultTrack: 'investment',
  },
  I: {
    titleKey: 'innovation.titleI',
    subtitle: 'I. Innovation & Technology Hub · ESN-X',
    defaultTrack: 'innovation',
  },
  R: {
    titleKey: 'innovation.titleR',
    subtitle: 'R. Research & Development · ESN-X',
    defaultTrack: 'research',
  },
  Y: {
    titleKey: 'innovation.titleY',
    subtitle: 'Y. Youth & Entrepreneurship · ESN-X',
    defaultTrack: 'innovation',
  },
};

export const InnovationHubView: React.FC<InnovationHubViewProps> = ({
  activeSector,
  auth,
  listings,
  opportunities,
  skillsPassports,
  onSubmitListing,
  onNavigate,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const meta = SECTOR_TITLES[activeSector];
  const [trackFilter, setTrackFilter] = useState<'all' | InnovationListing['track']>('all');
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [track, setTrack] = useState<InnovationListing['track']>(meta.defaultTrack);
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [region, setRegion] = useState('Addis Ababa / Finfinne');
  const [sector, setSector] = useState('Innovation & Technology Hub');
  const [stage, setStage] = useState<InnovationListing['stage']>('Prototype');
  const [fundingNeededEtb, setFundingNeededEtb] = useState('');
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listings.filter((item) => {
      if (trackFilter !== 'all' && item.track !== trackFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.organization.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q)
      );
    });
  }, [listings, query, trackFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onSubmitListing({
      track,
      title,
      organization,
      region,
      sector,
      stage,
      summary,
      fundingNeededEtb: fundingNeededEtb ? Number(fundingNeededEtb) : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback(res.error || 'Could not submit listing.');
      return;
    }
    setTitle('');
    setOrganization('');
    setFundingNeededEtb('');
    setSummary('');
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">{t(meta.titleKey)}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('employment.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('employment')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <Briefcase className="h-3.5 w-3.5 text-emerald-600" />
            {t('innovation.opportunityFinderBtn')} ({opportunities.length})
          </button>
          <button
            type="button"
            onClick={() => {
              if (!auth.authenticated) {
                onRequireAuth();
                return;
              }
              setShowForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('innovation.submitProposal')}
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('innovation.titleI')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {listings.filter((l) => l.track === 'innovation').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('innovation.titleR')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {listings.filter((l) => l.track === 'research').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('innovation.titleB')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {listings.filter((l) => l.track === 'investment').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('profiles.skillsPassportTitle')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {skillsPassports.filter((s) => s.consentGranted).length}
          </div>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('innovation.submitProposal')}
          </h3>
          {feedback && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200">
              {feedback}
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <select
              value={track}
              onChange={(e) => setTrack(e.target.value as InnovationListing['track'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="innovation">{t('innovation.titleI')}</option>
              <option value="research">{t('innovation.titleR')}</option>
              <option value="investment">{t('innovation.titleB')}</option>
            </select>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('innovation.proposalTitle')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder={t('innovation.organization')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <input
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder={t('profiles.region')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              aria-label={t('innovation.stage')}
              value={stage}
              onChange={(e) => setStage(e.target.value as InnovationListing['stage'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Idea">Idea</option>
              <option value="Prototype">Prototype</option>
              <option value="Pilot">Pilot</option>
              <option value="Scale-Up">Scale-Up</option>
              <option value="Research Paper">Research Paper</option>
            </select>
            <input
              type="number"
              min={0}
              value={fundingNeededEtb}
              onChange={(e) => setFundingNeededEtb(e.target.value)}
              placeholder={t('innovation.fundingNeeded')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              type="text"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              placeholder={t('profiles.sectorFocus')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={t('dashboard.summaryPlaceholder')}
              className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy ? t('common.loading') : t('common.submit')}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('common.search')}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs dark:border-slate-800 dark:bg-slate-950"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'innovation', 'research', 'investment'] as const).map((tr) => (
            <button
              key={tr}
              type="button"
              onClick={() => setTrackFilter(tr)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                trackFilter === tr
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300'
              }`}
            >
              {tr === 'all' ? t('innovation.allTracks') : tr}
            </button>
          ))}
        </div>
      </div>

      {/* Listings */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {item.code} · {item.track.toUpperCase()} · {item.stage}
                </span>
                <span>{item.sourceLabel}</span>
              </div>
              <h3 className="mt-2 flex items-start gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                {item.track === 'research' ? (
                  <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : item.track === 'investment' ? (
                  <Rocket className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <span>{item.title}</span>
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {item.summary}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>
                {item.organization} · {item.region}
              </span>
              {item.fundingNeededEtb ? (
                <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  ETB {item.fundingNeededEtb.toLocaleString()}
                </span>
              ) : (
                <span className="font-mono">{item.createdAt}</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Consent-Gated National Skills Passport & Digital Skills Academy Bridge */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('innovation.skillsPassportBridge')}
            </h3>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('e-learning')}
              className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {t('nav.e-learning')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin-accounts')}
              className="font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              {t('nav.admin-accounts')}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {skillsPassports
            .filter((p) => p.consentGranted)
            .map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{p.fullName}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {p.passportCode}
                  </span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{p.educationLevel}</p>
                <p className="mt-1 text-slate-500 dark:text-slate-400">{p.verifiedCredentialsSummary}</p>
                <div className="mt-2 font-mono text-[11px] text-slate-500">
                  Skills: {p.skills.join(' · ')}
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
