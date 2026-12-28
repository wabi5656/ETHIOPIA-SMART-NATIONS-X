import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bot,
  CheckCircle2,
  Droplets,
  Factory,
  HeartPulse,
  ShoppingBag,
  Stethoscope,
} from 'lucide-react';
import type {
  AuthState,
  LocalProductItem,
  ModuleKey,
  NationalServiceItem,
  WaterReportItem,
} from '../../types/uems.ts';

interface WaterMarketplaceTourismViewProps {
  sectorMode: 'water' | 'marketplace' | 'industry' | 'healthcare';
  auth: AuthState;
  waterReports: WaterReportItem[];
  localProducts: LocalProductItem[];
  services: NationalServiceItem[];
  onSubmitWaterReport: (payload: {
    stationOrSite: string;
    region: string;
    resourceType: WaterReportItem['resourceType'];
    qualityStatus: WaterReportItem['qualityStatus'];
    issueSummary: string;
    reportedBy: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onResolveWaterReport: (id: string, status: 'investigating' | 'resolved') => Promise<{ ok: boolean; error?: string }>;
  onAddProduct: (payload: {
    name: string;
    producerName: string;
    category: LocalProductItem['category'];
    region: string;
    unit: string;
    priceEtb: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (module: ModuleKey) => void;
  onRequireAuth: () => void;
}

export const WaterMarketplaceTourismView: React.FC<WaterMarketplaceTourismViewProps> = ({
  sectorMode,
  auth,
  waterReports,
  localProducts,
  services,
  onSubmitWaterReport,
  onResolveWaterReport,
  onAddProduct,
  onNavigate,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [site, setSite] = useState('');
  const [wRegion, setWRegion] = useState('Oromia');
  const [resourceType, setResourceType] = useState<WaterReportItem['resourceType']>('Community Borehole');
  const [qualityStatus, setQualityStatus] = useState<WaterReportItem['qualityStatus']>('advisory');
  const [issueSummary, setIssueSummary] = useState('');
  const [reportedBy, setReportedBy] = useState(auth.authenticated ? auth.userName : '');

  const [prdName, setPrdName] = useState('');
  const [prdProducer, setPrdProducer] = useState(auth.authenticated ? auth.userName : '');
  const [prdCategory, setPrdCategory] = useState<LocalProductItem['category']>('Agri-Produce');
  const [prdRegion, setPrdRegion] = useState('Oromia');
  const [prdUnit, setPrdUnit] = useState('Unit');
  const [prdPrice, setPrdPrice] = useState('950');
  const [notice, setNotice] = useState<string | null>(null);

  const isOfficer = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'director',
    'public_servant',
  ].includes(auth.role);

  const canSell = isOfficer || ['entrepreneur', 'farmer', 'organization'].includes(auth.role);

  if (sectorMode === 'healthcare') {
    const healthServices = services.filter((s) => s.sector === 'healthcare');
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <HeartPulse className="h-5 w-5 text-emerald-600" />
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {t('waterMarketplace.healthcareTitle')}
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t('common.humanReviewRequired')}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onNavigate('ai-assistant')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              <Bot className="h-3.5 w-3.5" />
              {t('dashboard.aiDeskBtn')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('national-services')}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              {t('services.requestBtn')}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          {t('services.nonDenialBanner')}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {healthServices.map((srv) => (
            <div
              key={srv.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                <span>{srv.serviceCode}</span>
                <span>{srv.sourceLabel}</span>
              </div>
              <h3 className="mt-2 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Stethoscope className="h-4 w-4 text-emerald-600" />
                {srv.title}
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{srv.summary}</p>
              <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {srv.ministryOrAgency} · {srv.processingTime}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (sectorMode === 'water') {
    return (
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <Droplets className="h-5 w-5 text-emerald-600" />
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {t('waterMarketplace.waterTitle')}
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('common.demoData')} · {t('waterMarketplace.waterLogTitle')}
          </p>
        </div>

        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await onSubmitWaterReport({
                stationOrSite: site,
                region: wRegion,
                resourceType,
                qualityStatus,
                issueSummary,
                reportedBy: reportedBy || auth.userName || 'Community Reporter',
              });
              if (!res.ok) {
                setNotice(res.error || 'Unable to submit water report.');
                return;
              }
              setSite('');
              setIssueSummary('');
              setNotice('Water monitoring report recorded.');
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('waterMarketplace.reportWaterIssue')}
            </h3>
            <input
              type="text"
              value={site}
              onChange={(e) => setSite(e.target.value)}
              placeholder={t('waterMarketplace.waterLogTitle')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={wRegion}
                onChange={(e) => setWRegion(e.target.value)}
                placeholder={t('profiles.region')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as WaterReportItem['resourceType'])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Community Borehole">Community Borehole</option>
                <option value="River Basin">River Basin</option>
                <option value="Reservoir">Reservoir</option>
                <option value="Urban Supply">Urban Supply</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={qualityStatus}
                onChange={(e) => setQualityStatus(e.target.value as WaterReportItem['qualityStatus'])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="safe">Safe / Normal</option>
                <option value="advisory">Advisory / Maintenance</option>
                <option value="critical">Critical Alert</option>
              </select>
              <input
                type="text"
                value={reportedBy}
                onChange={(e) => setReportedBy(e.target.value)}
                placeholder={t('auth.fullNamePlaceholder')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                required
              />
            </div>
            <textarea
              rows={3}
              value={issueSummary}
              onChange={(e) => setIssueSummary(e.target.value)}
              placeholder={t('dashboard.summaryPlaceholder')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              {t('waterMarketplace.reportWaterIssue')}
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('waterMarketplace.waterLogTitle')} ({waterReports.length} · {t('common.demoData')})
            </h3>
            {waterReports.map((r) => (
              <div
                key={r.id}
                className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="text-slate-500">
                    {r.reportCode} · {r.resourceType} · {r.region}
                  </span>
                  <span
                    className={`font-semibold uppercase ${
                      r.qualityStatus === 'safe'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : r.qualityStatus === 'critical'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {r.qualityStatus} · {r.status}
                  </span>
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {r.stationOrSite}
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{r.issueSummary}</p>
                <div className="mt-2 flex items-center justify-between text-slate-500">
                  <span>{r.reportedBy} ({r.reportedAt})</span>
                  {isOfficer && r.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => void onResolveWaterReport(r.id, 'resolved')}
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t('waterMarketplace.resolveAlert')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Marketplace (X) or Manufacturing & Industry (M)
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {sectorMode === 'industry' ? (
              <Factory className="h-5 w-5 text-emerald-600" />
            ) : (
              <ShoppingBag className="h-5 w-5 text-emerald-600" />
            )}
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {sectorMode === 'industry'
                ? t('waterMarketplace.industryTitle')
                : t('waterMarketplace.marketplaceTitle')}
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('common.demoData')}
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {canSell && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!auth.authenticated) {
              onRequireAuth();
              return;
            }
            const res = await onAddProduct({
              name: prdName,
              producerName: prdProducer || auth.userName,
              category: prdCategory,
              region: prdRegion,
              unit: prdUnit,
              priceEtb: Number(prdPrice),
            });
            if (!res.ok) {
              setNotice(res.error || 'Could not add product listing.');
              return;
            }
            setPrdName('');
            setNotice('Local product published to marketplace catalog (DEMO DATA).');
          }}
          className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            value={prdName}
            onChange={(e) => setPrdName(e.target.value)}
            placeholder={t('waterMarketplace.productName')}
            className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            required
          />
          <input
            type="text"
            value={prdProducer}
            onChange={(e) => setPrdProducer(e.target.value)}
            placeholder={t('waterMarketplace.producerName')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={prdCategory}
            onChange={(e) => setPrdCategory(e.target.value as LocalProductItem['category'])}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Agri-Produce">Agri-Produce</option>
            <option value="Textiles & Leather">Textiles &amp; Leather</option>
            <option value="Handicrafts">Handicrafts</option>
            <option value="Clean Tech">Clean Tech</option>
            <option value="Food Processing">Food Processing</option>
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              value={prdRegion}
              onChange={(e) => setPrdRegion(e.target.value)}
              placeholder={t('profiles.region')}
              className="w-1/2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              min={1}
              value={prdPrice}
              onChange={(e) => setPrdPrice(e.target.value)}
              placeholder={t('agriculture.priceEtb')}
              className="w-1/2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={prdUnit}
              onChange={(e) => setPrdUnit(e.target.value)}
              placeholder={t('agriculture.unit')}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              {t('waterMarketplace.addProduct')}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {localProducts.map((p) => (
          <div
            key={p.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                <span>{p.sku} · {p.category}</span>
                <span>{p.sourceLabel}</span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                {p.name}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {p.producerName} · {p.region}
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="font-mono text-base font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                ETB {p.priceEtb.toLocaleString()} <span className="text-xs font-normal text-slate-500">/ {p.unit}</span>
              </span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {p.inStock ? t('waterMarketplace.available') : t('waterMarketplace.outOfStock')}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
