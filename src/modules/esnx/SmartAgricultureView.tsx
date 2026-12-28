import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Plus, Sprout, TrendingDown, TrendingUp } from 'lucide-react';
import type { AgriAdvisory, AgriMarketPrice, AuthState, ModuleKey } from '../../types/uems.ts';

interface SmartAgricultureViewProps {
  auth: AuthState;
  agriPrices: AgriMarketPrice[];
  agriAdvisories: AgriAdvisory[];
  onSavePrice: (payload: {
    commodity: string;
    category: AgriMarketPrice['category'];
    marketName: string;
    region: string;
    unit: string;
    priceEtb: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onPublishAdvisory: (payload: {
    title: string;
    region: string;
    cropFocus: string;
    severity: AgriAdvisory['severity'];
    summary: string;
    recommendedAction: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (module: ModuleKey) => void;
  onRequireAuth: () => void;
}

export const SmartAgricultureView: React.FC<SmartAgricultureViewProps> = ({
  auth,
  agriPrices,
  agriAdvisories,
  onSavePrice,
  onPublishAdvisory,
  onNavigate,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [showPriceForm, setShowPriceForm] = useState(false);
  const [showAdvisoryForm, setShowAdvisoryForm] = useState(false);

  const [commodity, setCommodity] = useState('');
  const [category, setCategory] = useState<AgriMarketPrice['category']>('Grain');
  const [marketName, setMarketName] = useState('');
  const [region, setRegion] = useState('Oromia');
  const [unit, setUnit] = useState('100 kg (Quintal)');
  const [priceEtb, setPriceEtb] = useState('7200');

  const [advTitle, setAdvTitle] = useState('');
  const [advRegion, setAdvRegion] = useState('Oromia — Arsi & Bale');
  const [advCrop, setAdvCrop] = useState('Wheat & Barley');
  const [advSeverity, setAdvSeverity] = useState<AgriAdvisory['severity']>('advisory');
  const [advSummary, setAdvSummary] = useState('');
  const [advAction, setAdvAction] = useState('');
  const [busy, setBusy] = useState(false);

  const regions = useMemo(
    () => Array.from(new Set(agriPrices.map((p) => p.region))),
    [agriPrices],
  );

  const visiblePrices = useMemo(
    () =>
      regionFilter === 'all'
        ? agriPrices
        : agriPrices.filter((p) => p.region === regionFilter),
    [agriPrices, regionFilter],
  );

  const handlePriceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    const res = await onSavePrice({
      commodity: commodity.trim(),
      category,
      marketName: marketName.trim(),
      region: region.trim(),
      unit: unit.trim(),
      priceEtb: Number(priceEtb),
    });
    setBusy(false);
    if (res.ok) {
      setCommodity('');
      setMarketName('');
      setShowPriceForm(false);
    }
  };

  const handleAdvisorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    const res = await onPublishAdvisory({
      title: advTitle.trim(),
      region: advRegion.trim(),
      cropFocus: advCrop.trim(),
      severity: advSeverity,
      summary: advSummary.trim(),
      recommendedAction: advAction.trim(),
    });
    setBusy(false);
    if (res.ok) {
      setAdvTitle('');
      setAdvSummary('');
      setAdvAction('');
      setShowAdvisoryForm(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('agriculture.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('agriculture.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('ai-assistant')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Bot className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t('agriculture.askAiAgri')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPriceForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('agriculture.updatePrice')}</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <span className="font-mono font-semibold">{t('common.demoData')}:</span> {t('agriculture.subtitle')}
      </div>

      {showPriceForm && (
        <form
          onSubmit={handlePriceSubmit}
          className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-6"
        >
          <input
            type="text"
            required
            value={commodity}
            onChange={(e) => setCommodity(e.target.value)}
            placeholder={t('agriculture.commodity')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 md:col-span-2"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as AgriMarketPrice['category'])}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Grain">Grain</option>
            <option value="Pulse">Pulse</option>
            <option value="Oilseed">Oilseed</option>
            <option value="Coffee & Spice">Coffee &amp; Spice</option>
            <option value="Horticulture">Horticulture</option>
            <option value="Livestock">Livestock</option>
          </select>
          <input
            type="text"
            required
            value={marketName}
            onChange={(e) => setMarketName(e.target.value)}
            placeholder={t('agriculture.marketName')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            placeholder={t('dashboard.colRegion')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              required
              value={priceEtb}
              onChange={(e) => setPriceEtb(e.target.value)}
              placeholder={t('agriculture.priceEtb')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              {t('common.save')}
            </button>
          </div>
          <input
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder={t('agriculture.unit')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 md:col-span-2"
          />
        </form>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sprout className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('agriculture.regionalMarketTitle')} ({visiblePrices.length})
            </h3>
          </div>
          <select
            aria-label={t('agriculture.filterByRegion')}
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">{t('agriculture.allRegions')}</option>
            {regions.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                <th className="px-4 py-2.5">{t('agriculture.commodity')}</th>
                <th className="px-4 py-2.5">{t('agriculture.marketName')}</th>
                <th className="px-4 py-2.5">{t('agriculture.unit')}</th>
                <th className="px-4 py-2.5 text-right">{t('agriculture.priceEtb')}</th>
                <th className="px-4 py-2.5 text-right">{t('agriculture.change')}</th>
                <th className="px-4 py-2.5">{t('agriculture.feedSource')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visiblePrices.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{row.commodity}</p>
                    <p className="text-xs text-slate-500">{row.category}</p>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                    {row.marketName} · {row.region}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{row.unit}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    ETB {row.priceEtb.toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        row.trend === 'up'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : row.trend === 'down'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {row.trend === 'up' && <TrendingUp className="h-3.5 w-3.5" />}
                      {row.trend === 'down' && <TrendingDown className="h-3.5 w-3.5" />}
                      {row.changePct > 0 ? `+${row.changePct}%` : `${row.changePct}%`}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-amber-700 dark:text-amber-400">
                    {row.sourceLabel} · {row.updatedAt}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('agriculture.advisoriesTitle')} ({agriAdvisories.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('dashboard.noticesSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdvisoryForm((v) => !v)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            {showAdvisoryForm ? t('common.close') : t('agriculture.issueAdvisory')}
          </button>
        </div>

        {showAdvisoryForm && (
          <form onSubmit={handleAdvisorySubmit} className="mt-4 space-y-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <input
                type="text"
                required
                value={advTitle}
                onChange={(e) => setAdvTitle(e.target.value)}
                placeholder={t('dashboard.headlinePlaceholder')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 md:col-span-2"
              />
              <input
                type="text"
                required
                value={advRegion}
                onChange={(e) => setAdvRegion(e.target.value)}
                placeholder={t('dashboard.colRegion')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                aria-label={t('agriculture.severity')}
                value={advSeverity}
                onChange={(e) => setAdvSeverity(e.target.value as AgriAdvisory['severity'])}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="advisory">Advisory</option>
                <option value="watch">Watch</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <input
                type="text"
                required
                value={advCrop}
                onChange={(e) => setAdvCrop(e.target.value)}
                placeholder={t('agriculture.cropFocus')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                value={advSummary}
                onChange={(e) => setAdvSummary(e.target.value)}
                placeholder={t('dashboard.summaryPlaceholder')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                required
                value={advAction}
                onChange={(e) => setAdvAction(e.target.value)}
                placeholder={t('agriculture.recommendedAction')}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {t('agriculture.publishAdvisory')}
              </button>
            </div>
          </form>
        )}

        <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {agriAdvisories.map((adv) => (
            <article key={adv.id} className="py-4 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                <span
                  className={`font-semibold uppercase ${
                    adv.severity === 'urgent'
                      ? 'text-red-700 dark:text-red-400'
                      : adv.severity === 'watch'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {adv.severity}
                </span>
                <span>·</span>
                <span>{adv.region}</span>
                <span>·</span>
                <span>{adv.cropFocus}</span>
                <span>·</span>
                <span>{adv.sourceLabel}</span>
                <span>·</span>
                <span className="tabular-nums">{adv.issuedAt}</span>
              </div>
              <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{adv.title}</h4>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{adv.summary}</p>
              <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                {t('agriculture.recommendedAction')}: {adv.recommendedAction}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
