import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Briefcase, CheckCircle2, Plus } from 'lucide-react';
import type {
  AuthState,
  EmploymentApplication,
  EmploymentOpportunity,
} from '../../types/uems.ts';

interface EmploymentSkillsViewProps {
  auth: AuthState;
  opportunities: EmploymentOpportunity[];
  applications: EmploymentApplication[];
  onPostOpportunity: (payload: {
    title: string;
    organization: string;
    category: EmploymentOpportunity['category'];
    opportunityType: EmploymentOpportunity['opportunityType'];
    region: string;
    salaryOrStipendEtb?: number;
    deadline: string;
    slots: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onApplyOpportunity: (
    opportunityId: string,
    payload: {
      applicantName: string;
      region: string;
      contactInfo: string;
      skillSummary: string;
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onReviewApplication: (
    applicationId: string,
    status: 'shortlisted' | 'accepted' | 'clarification_requested',
    reviewNote: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRequireAuth: () => void;
}

export const EmploymentSkillsView: React.FC<EmploymentSkillsViewProps> = ({
  auth,
  opportunities,
  applications,
  onPostOpportunity,
  onApplyOpportunity,
  onReviewApplication,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [typeFilter, setTypeFilter] = useState<'all' | EmploymentOpportunity['opportunityType']>('all');
  const [showPostForm, setShowPostForm] = useState(false);
  const [selectedOpp, setSelectedOpp] = useState<EmploymentOpportunity | null>(null);

  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [category, setCategory] = useState<EmploymentOpportunity['category']>('Digital & ICT');
  const [opportunityType, setOpportunityType] =
    useState<EmploymentOpportunity['opportunityType']>('job');
  const [region, setRegion] = useState('Addis Ababa / Finfinne');
  const [salaryOrStipendEtb, setSalaryOrStipendEtb] = useState('16000');
  const [slots, setSlots] = useState('15');
  const [deadline, setDeadline] = useState('2027-05-30');

  const [applicantName, setApplicantName] = useState('');
  const [applicantRegion, setApplicantRegion] = useState('Oromia');
  const [contactInfo, setContactInfo] = useState('');
  const [skillSummary, setSkillSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const isOfficer = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ].includes(auth.role);

  const filteredOpps = useMemo(
    () =>
      typeFilter === 'all'
        ? opportunities
        : opportunities.filter((o) => o.opportunityType === typeFilter),
    [opportunities, typeFilter],
  );

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    const res = await onPostOpportunity({
      title: title.trim(),
      organization: organization.trim(),
      category,
      opportunityType,
      region: region.trim(),
      salaryOrStipendEtb: Number(salaryOrStipendEtb) || undefined,
      deadline,
      slots: Number(slots) || 10,
    });
    setBusy(false);
    if (res.ok) {
      setTitle('');
      setOrganization('');
      setShowPostForm(false);
      setMessage('Opportunity posted to national catalog.');
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOpp) return;
    setBusy(true);
    const res = await onApplyOpportunity(selectedOpp.id, {
      applicantName: applicantName.trim(),
      region: applicantRegion.trim(),
      contactInfo: contactInfo.trim(),
      skillSummary: skillSummary.trim(),
    });
    setBusy(false);
    if (res.ok) {
      setApplicantName('');
      setContactInfo('');
      setSkillSummary('');
      setSelectedOpp(null);
      setMessage('Application submitted for Ministry of Labor / host review.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('employment.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('employment.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowPostForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showPostForm ? t('common.close') : t('employment.postOpportunity')}</span>
        </button>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {message}
        </div>
      )}

      {showPostForm && (
        <form
          onSubmit={handlePost}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Role or Training Title"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 md:col-span-2"
            />
            <input
              type="text"
              required
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="Ministry / Employer / TVET"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={opportunityType}
              onChange={(e) =>
                setOpportunityType(e.target.value as EmploymentOpportunity['opportunityType'])
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="job">Job Placement</option>
              <option value="training">TVET / Skills Training</option>
              <option value="apprenticeship">Apprenticeship</option>
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as EmploymentOpportunity['category'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Digital & ICT">Digital &amp; ICT</option>
              <option value="Agriculture & Agri-Tech">Agriculture &amp; Agri-Tech</option>
              <option value="TVET & Manufacturing">TVET &amp; Manufacturing</option>
              <option value="Healthcare">Healthcare</option>
              <option value="Education">Education</option>
              <option value="Public Service">Public Service</option>
            </select>
            <input
              type="text"
              required
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Region"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              min={0}
              value={salaryOrStipendEtb}
              onChange={(e) => setSalaryOrStipendEtb(e.target.value)}
              placeholder="Salary/Stipend ETB"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              min={1}
              value={slots}
              onChange={(e) => setSlots(e.target.value)}
              placeholder="Slots"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {t('employment.postOpportunity')}
            </button>
          </div>
          <input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </form>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('employment.openOppsTitle')} ({filteredOpps.length})
            </h3>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
            {(['all', 'job', 'training', 'apprenticeship'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTypeFilter(tab)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                  typeFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {tab === 'all' ? t('common.all') : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {filteredOpps.map((opp) => (
            <div key={opp.id} className="flex flex-col justify-between gap-4 py-4 lg:flex-row lg:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{opp.code}</span>
                  <span>·</span>
                  <span className="uppercase">{opp.opportunityType}</span>
                  <span>·</span>
                  <span>{opp.category}</span>
                  <span>·</span>
                  <span className="text-amber-700 dark:text-amber-400">{opp.sourceLabel}</span>
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{opp.title}</h4>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {opp.organization} · {opp.region} ·{' '}
                  <span className="font-mono tabular-nums">
                    {opp.salaryOrStipendEtb ? `ETB ${opp.salaryOrStipendEtb.toLocaleString()}` : 'TBD'}
                  </span>{' '}
                  · <span className="font-mono tabular-nums">{opp.slots} {t('employment.slots')}</span> · {t('employment.deadline')}{' '}
                  <span className="font-mono tabular-nums">{opp.deadline}</span>
                </p>
              </div>
              <button
                type="button"
                disabled={opp.status !== 'open'}
                onClick={() => setSelectedOpp(opp)}
                className="shrink-0 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {opp.status === 'open' ? t('employment.applyNow') : t('employment.closed')}
              </button>
            </div>
          ))}
        </div>
      </section>

      {selectedOpp && (
        <form
          onSubmit={handleApply}
          className="space-y-3 rounded-xl border border-blue-200 bg-white p-5 dark:border-blue-900 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('employment.applyNow')}: {selectedOpp.title} ({selectedOpp.code})
            </h3>
            <button
              type="button"
              onClick={() => setSelectedOpp(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              {t('common.cancel')}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              placeholder={t('services.applicantName')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={applicantRegion}
              onChange={(e) => setApplicantRegion(e.target.value)}
              placeholder={t('profiles.region')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <textarea
            rows={2}
            required
            value={skillSummary}
            onChange={(e) => setSkillSummary(e.target.value)}
            placeholder={t('profiles.skillsSummary')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {t('employment.submitApplication')}
          </button>
        </form>
      )}

      {applications.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            {t('employment.applicationsTitle')} ({applications.length})
          </h3>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {applications.map((app) => (
              <div key={app.id} className="flex flex-col justify-between gap-3 py-3.5 lg:flex-row lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400 uppercase">
                      {app.status.replace(/_/g, ' ')}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">{app.submittedAt}</span>
                    <span>·</span>
                    <span>{app.region}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {app.applicantName} — {app.opportunityTitle}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{app.skillSummary}</p>
                </div>
                {isOfficer && app.status !== 'accepted' && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void onReviewApplication(app.id, 'shortlisted', 'Shortlisted by skills officer.')
                      }
                      className="rounded-lg border border-blue-300 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
                    >
                      {t('employment.shortlist')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onReviewApplication(app.id, 'accepted', 'Accepted for cohort / interview.')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t('employment.accept')}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
