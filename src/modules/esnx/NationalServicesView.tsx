import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, CheckCircle2, FileCheck2, Search, ShieldCheck } from 'lucide-react';
import type {
  AuthState,
  EsnxSector,
  ModuleKey,
  NationalServiceItem,
  ServiceRequestRecord,
} from '../../types/uems.ts';

import { NationalOperationsPanel } from './NationalOperationsPanel.tsx';

interface NationalServicesViewProps {
  auth: AuthState;
  authToken?: string | null;
  services: NationalServiceItem[];
  serviceRequests: ServiceRequestRecord[];
  onSubmitServiceRequest: (
    serviceId: string,
    payload: {
      applicantName: string;
      applicantRegion: string;
      temporaryServiceId?: string;
      summary: string;
    },
  ) => Promise<{ ok: boolean; trackingCode?: string; error?: string }>;
  onReviewServiceRequest: (
    requestId: string,
    status: 'in_review' | 'approved' | 'clarification_requested',
    reviewNote: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (module: ModuleKey) => void;
  onRequireAuth: () => void;
}

const SECTOR_OPTIONS: { value: 'all' | EsnxSector; label: string }[] = [
  { value: 'all', label: 'All 15 Sectors' },
  { value: 'government', label: 'Smart Government' },
  { value: 'agriculture', label: 'Smart Agriculture' },
  { value: 'healthcare', label: 'Healthcare' },
  { value: 'education', label: 'Education (UEMS X)' },
  { value: 'employment', label: 'Employment & Skills' },
  { value: 'industry', label: 'Industry' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'energy', label: 'Energy' },
  { value: 'environment', label: 'Environment & Water' },
  { value: 'disaster', label: 'Disaster Response' },
  { value: 'finance', label: 'Digital Finance' },
  { value: 'innovation', label: 'Innovation Hub' },
  { value: 'statistics', label: 'Statistics & Analytics' },
  { value: 'ai', label: 'Multilingual AI' },
  { value: 'transparency', label: 'Transparency Portal' },
];

export const NationalServicesView: React.FC<NationalServicesViewProps> = ({
  auth,
  authToken = null,
  services,
  serviceRequests,
  onSubmitServiceRequest,
  onReviewServiceRequest,
  onNavigate,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState<'all' | EsnxSector>('all');
  const [selectedService, setSelectedService] = useState<NationalServiceItem | null>(null);
  const [applicantName, setApplicantName] = useState('');
  const [applicantRegion, setApplicantRegion] = useState('Oromia — Adama');
  const [temporaryServiceId, setTemporaryServiceId] = useState('');
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((item) => {
      if (sectorFilter !== 'all' && item.sector !== sectorFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.ministryOrAgency.toLowerCase().includes(q) ||
        item.serviceCode.toLowerCase().includes(q)
      );
    });
  }, [services, search, sectorFilter]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    setBusy(true);
    setFeedback(null);
    const res = await onSubmitServiceRequest(selectedService.id, {
      applicantName: applicantName.trim(),
      applicantRegion: applicantRegion.trim(),
      temporaryServiceId: temporaryServiceId.trim() || undefined,
      summary: summary.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Could not submit service request.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `Request queued for human review (${res.trackingCode || 'Tracking issued'}). Temporary Service ID generated if NID absent.`,
    });
    setApplicantName('');
    setTemporaryServiceId('');
    setSummary('');
    setSelectedService(null);
  };

  const handleOfficerReview = async (
    requestId: string,
    status: 'in_review' | 'approved' | 'clarification_requested',
  ) => {
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    const note =
      status === 'approved'
        ? 'Approved after human officer review.'
        : status === 'clarification_requested'
          ? 'Officer requested supporting clarification (service remains open).'
          : 'Assigned to human service desk officer.';
    await onReviewServiceRequest(requestId, status, note);
  };

  const openLinkedModule = (service: NationalServiceItem) => {
    if (service.sector === 'education') onNavigate('education-bridge');
    else if (service.sector === 'agriculture') onNavigate('agriculture');
    else if (service.sector === 'employment') onNavigate('employment');
    else if (service.sector === 'finance') onNavigate('finance');
    else if (service.sector === 'ai') onNavigate('ai-assistant');
    else if (service.sector === 'transparency') onNavigate('security');
    else setSelectedService(service);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('services.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('services.subtitle')}
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          {services.length} · {t('common.demoData')} &amp; {t('common.liveBridge')}
        </span>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          {t('services.nonDenialBanner')}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-7">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('services.searchPlaceholder')}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="md:col-span-5">
            <select
              aria-label={t('services.allSectors')}
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value as 'all' | EsnxSector)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {SECTOR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value === 'all' ? t('services.allSectors') : opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800">
          {filteredServices.map((srv) => (
            <div key={srv.id} className="flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{srv.serviceCode}</span>
                  <span>·</span>
                  <span className="uppercase">{srv.sector}</span>
                  <span>·</span>
                  <span
                    className={
                      srv.sourceLabel === 'LIVE UEMS X BRIDGE'
                        ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {srv.sourceLabel}
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">{srv.feeEtb === 0 ? '0 ETB' : `ETB ${srv.feeEtb}`}</span>
                </div>
                <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{srv.title}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{srv.summary}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {srv.ministryOrAgency} · {srv.processingTime}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedService(srv)}
                  className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
                >
                  {t('services.requestBtn')}
                </button>
                {(['education', 'agriculture', 'employment', 'finance', 'ai', 'transparency'].includes(srv.sector)) && (
                  <button
                    type="button"
                    onClick={() => openLinkedModule(srv)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <span>{t('services.openModuleBtn')}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {selectedService && (
        <form
          onSubmit={handleRequestSubmit}
          className="space-y-4 rounded-xl border border-blue-200 bg-white p-5 dark:border-blue-900 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <p className="font-mono text-xs text-blue-700 dark:text-blue-400">{selectedService.serviceCode}</p>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('services.requestBtn')}: {selectedService.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedService(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            >
              {t('common.cancel')}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('services.applicantName')}
              </label>
              <input
                type="text"
                required
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="Chaltu Bekele"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('services.applicantRegion')}
              </label>
              <input
                type="text"
                required
                value={applicantRegion}
                onChange={(e) => setApplicantRegion(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('services.tempIdOptional')}
              </label>
              <input
                type="text"
                value={temporaryServiceId}
                onChange={(e) => setTemporaryServiceId(e.target.value)}
                placeholder="TMP-ESN..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('services.requestSummary')}
            </label>
            <textarea
              rows={2}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={t('services.requestSummary')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <FileCheck2 className="h-4 w-4" />
            <span>{busy ? t('common.loading') : t('services.submitForReviewBtn')}</span>
          </button>
        </form>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('services.queueTitle')} ({serviceRequests.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('common.humanReviewRequired')}
            </p>
          </div>
          {!auth.authenticated && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              {t('services.signInToReview')}
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {serviceRequests.map((req) => (
            <div key={req.id} className="flex flex-col justify-between gap-4 px-5 py-4 lg:flex-row lg:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{req.trackingCode}</span>
                  <span>·</span>
                  <span>{req.temporaryServiceId}</span>
                  <span>·</span>
                  <span
                    className={
                      req.status === 'approved'
                        ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                        : req.status === 'clarification_requested'
                          ? 'font-semibold text-amber-700 dark:text-amber-400'
                          : 'font-semibold text-blue-700 dark:text-blue-400'
                    }
                  >
                    {req.status.replace(/_/g, ' ').toUpperCase()}
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {req.serviceTitle} — {req.applicantName} ({req.applicantRegion})
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{req.summary}</p>
                {req.reviewNote && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    ({req.reviewedBy}): {req.reviewNote}
                  </p>
                )}
              </div>

              {isOfficer && req.status !== 'approved' && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOfficerReview(req.id, 'approved')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{t('services.approve')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOfficerReview(req.id, 'clarification_requested')}
                    className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                  >
                    {t('services.requestClarification')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <NationalOperationsPanel
        auth={auth}
        authToken={authToken}
        onRequireAuth={onRequireAuth}
      />
    </div>
  );
};
