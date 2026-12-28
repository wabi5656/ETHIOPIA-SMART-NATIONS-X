import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSignature,
  Home,
  Scale,
  ShoppingBasket,
  Users,
  WifiOff,
} from 'lucide-react';
import type {
  FarmerOfferRecord,
  GovComplaintStatus,
  HouseholdBudgetEntry,
  LegalInformationSource,
  MarketPriceRecord,
  OfficialAuthorityEntry,
  ProductUnitDef,
  RentalContractRecord,
  RentalListingRecord,
  RentIncreaseRequestRecord,
  UnifiedComplaintCase,
} from '../../types/costOfLivingTenant.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface CostOfLivingTenantViewProps {
  authToken: string | null;
  userRole?: string;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

type TabKey = 'prices' | 'budget' | 'coop' | 'rent' | 'contracts' | 'complaints' | 'advisor' | 'status';

interface PublicDir {
  updatedAt: string;
  honestyNotice: string;
  units: ProductUnitDef[];
  marketPrices: MarketPriceRecord[];
  priceComparison: Array<{
    productName: string;
    city: string;
    unitCode: string;
    sampleCount: number;
    verifiedCount: number;
    minPrice: number;
    maxPrice: number;
    avgPrice: number;
    unusualSpread: boolean;
  }>;
  farmerOffers: FarmerOfferRecord[];
  coopPools: Array<{
    id: string;
    title: string;
    productName: string;
    unitCode: string;
    targetQuantity: number;
    unitPrice: number;
    estimatedDeliveryTotal: number;
    city: string;
    status: string;
    membersCount: number;
    pledgedQty: number;
  }>;
  rentalListings: RentalListingRecord[];
  legalSources: LegalInformationSource[];
  officialAuthorities: OfficialAuthorityEntry[];
}

const CACHE_KEY = 'esnx_living_tenant_dir_v1';

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const CostOfLivingTenantView: React.FC<CostOfLivingTenantViewProps> = ({
  authToken,
  userRole,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<TabKey>('prices');
  const [dir, setDir] = useState<PublicDir | null>(null);
  const [offlineCache, setOfflineCache] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Price form
  const [pName, setPName] = useState('');
  const [pUnit, setPUnit] = useState('kg');
  const [pAmt, setPAmt] = useState('');
  const [pCity, setPCity] = useState('Addis Ababa');
  const [pMarket, setPMarket] = useState('');

  // Discrepancy
  const [dProd, setDProd] = useState('');
  const [dAdv, setDAdv] = useState('');
  const [dCharged, setDCharged] = useState('');
  const [dSeller, setDSeller] = useState('');
  const [dReceipt, setDReceipt] = useState('');

  // Farmer offer
  const [fProd, setFProd] = useState('');
  const [fQty, setFQty] = useState('10');
  const [fPrice, setFPrice] = useState('');
  const [fDeliv, setFDeliv] = useState('0');
  const [fCity, setFCity] = useState('Adama');

  // Budget
  const [budgetEntries, setBudgetEntries] = useState<HouseholdBudgetEntry[]>([]);
  const [budgetSummary, setBudgetSummary] = useState({ income: 0, essential: 0, optional: 0, saving: 0, weeklyTargetExpense: 0 });
  const [bType, setBType] = useState<HouseholdBudgetEntry['entryType']>('expense_essential');
  const [bCat, setBCat] = useState('Food');
  const [bAmt, setBAmt] = useState('');
  const [bNote, setBNote] = useState('');

  // Coop
  const [cTitle, setCTitle] = useState('');
  const [cProd, setCProd] = useState('');
  const [cTarget, setCTarget] = useState('10');
  const [cPrice, setCPrice] = useState('');
  const [cDeliv, setCDeliv] = useState('500');
  const [joinQty, setJoinQty] = useState('1');
  const [joinConsent, setJoinConsent] = useState(false);

  // Rentals
  const [rTitle, setRTitle] = useState('');
  const [rCity, setRCity] = useState('Addis Ababa');
  const [rSubcity, setRSubcity] = useState('');
  const [rType, setRType] = useState<RentalListingRecord['propertyType']>('apartment');
  const [rRent, setRRent] = useState('');
  const [rDep, setRDep] = useState('0');
  const [rSvc, setRSvc] = useState('0');
  const [cmpCity, setCmpCity] = useState('');
  const [cmpRes, setCmpRes] = useState<{ sampleCount: number; avgMonthlyRent: number | null; informationalNotice: string } | null>(null);

  // Contracts & Rent increases
  const [contracts, setContracts] = useState<RentalContractRecord[]>([]);
  const [increases, setIncreases] = useState<RentIncreaseRequestRecord[]>([]);
  const [ctTenant, setCtTenant] = useState('');
  const [ctAddr, setCtAddr] = useState('');
  const [ctCity, setCtCity] = useState('Addis Ababa');
  const [ctRent, setCtRent] = useState('');
  const [ctDur, setCtDur] = useState('24');
  const [incContractId, setIncContractId] = useState('');
  const [incNewRent, setIncNewRent] = useState('');
  const [incDate, setIncDate] = useState('');
  const [incReason, setIncReason] = useState('');

  // Complaints (v9.1 Official Gov Rental Filing)
  const [complaints, setComplaints] = useState<UnifiedComplaintCase[]>([]);
  const [cpDomain, setCpDomain] = useState<UnifiedComplaintCase['domain']>('rental_official');
  const [cpParty, setCpParty] = useState<UnifiedComplaintCase['partyRole']>('tenant');
  const [cpRegion, setCpRegion] = useState('Addis Ababa');
  const [cpSubcity, setCpSubcity] = useState('');
  const [cpWoreda, setCpWoreda] = useState('');
  const [cpSubject, setCpSubject] = useState('');
  const [cpDesc, setCpDesc] = useState('');
  const [cpEvidence, setCpEvidence] = useState('');
  const [cpConsent, setCpConsent] = useState(false);
  const [detectedAuth, setDetectedAuth] = useState<string>('');
  const [evDraft, setEvDraft] = useState<Record<string, string>>({});

  // AI Legal & Cost Advisor
  const [advLang, setAdvLang] = useState<'om' | 'am' | 'en'>('om');
  const [advCity, setAdvCity] = useState('Addis Ababa');
  const [advQ, setAdvQ] = useState('');
  const [advOut, setAdvOut] = useState<{ facts: string[]; estimates: string[]; recommendations: string[]; disclaimer: string } | null>(null);

  // Admin & Test Report
  const [adminOverview, setAdminOverview] = useState<{ anonymizedCounts: Record<string, number> } | null>(null);
  const [testReport, setTestReport] = useState<{ version: string; items: Array<{ area: string; status: string; note: string }> } | null>(null);

  const canAdmin = Boolean(
    userRole && ['national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar'].includes(userRole),
  );

  const loadDirectory = useCallback(async () => {
    try {
      const res = await fetch('/api/living-tenant/public-directory');
      if (!res.ok) throw new Error('err');
      const data = (await res.json()) as PublicDir;
      setDir(data);
      setOfflineCache(false);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota
      }
    } catch {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        setDir(JSON.parse(raw) as PublicDir);
        setOfflineCache(true);
      }
    }
  }, []);

  const loadAuthData = useCallback(async () => {
    if (!authToken) return;
    const h = { Authorization: `Bearer ${authToken}` };
    try {
      const [br, cr, cpr] = await Promise.all([
        fetch('/api/living-tenant/budget', { headers: h }),
        fetch('/api/living-tenant/contracts', { headers: h }),
        fetch('/api/living-tenant/complaints', { headers: h }),
      ]);
      if (br.ok) {
        const d = await br.json();
        setBudgetEntries(d.entries || []);
        setBudgetSummary(d.summary || { income: 0, essential: 0, optional: 0, saving: 0, weeklyTargetExpense: 0 });
      }
      if (cr.ok) {
        const d = await cr.json();
        setContracts(d.contracts || []);
        setIncreases(d.rentIncreaseRequests || []);
      }
      if (cpr.ok) {
        const d = await cpr.json();
        setComplaints(d.complaints || []);
      }
    } catch {
      // ignore offline
    }
  }, [authToken]);

  useEffect(() => {
    void loadDirectory();
    void loadAuthData();
    fetch('/api/living-tenant/test-report')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setTestReport(d))
      .catch(() => {});
  }, [loadDirectory, loadAuthData]);

  useEffect(() => {
    if (tab === 'status' && authToken && canAdmin) {
      fetch('/api/living-tenant/admin/overview', { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setAdminOverview(d))
        .catch(() => {});
    }
  }, [tab, authToken, canAdmin]);

  const requireLogin = () => {
    if (!authToken) {
      onRequireAuth();
      return true;
    }
    return false;
  };

  const handleDownloadComplaintPacket = (c: UnifiedComplaintCase) => {
    const packet = [
      `ETHIOPIA SMART NATIONS X — OFFICIAL COMPLAINT PACKET (${c.status})`,
      `Case Reference: ${c.caseRef}`,
      `Date: ${c.createdAt}`,
      `Domain: ${c.domain} | Party Role: ${c.partyRole}`,
      `Jurisdiction: ${c.countryCode} / ${c.regionOrCity} / ${c.subcityOrDistrict || '-'} / Woreda ${c.woreda || '-'}`,
      `Responsible Authority: ${c.targetAuthorityName}`,
      `Submission Method: ${c.submissionMethod}`,
      `Official Ack Number: ${c.officialAckNumber || 'NOT YET SUBMITTED TO AUTHORITY'}`,
      '',
      `Subject: ${c.subjectTitle}`,
      `Description:`,
      c.description,
      '',
      `Evidence Items (${c.evidenceItems.length}):`,
      ...c.evidenceItems.map((e, i) => `  ${i + 1}. [${e.partyLabel}] ${e.summaryNote} (SHA-256: ${e.sha256Hash.slice(0, 16)}...)`),
      '',
      `NOTE: This document is prepared for manual submission to the legally responsible office until official API integration is authorized.`,
    ].join('\n');
    downloadText(`${c.caseRef}-complaint-packet.txt`, packet);
  };

  const handleDownloadContract = (ct: RentalContractRecord) => {
    const text = [
      `DIGITAL RENTAL AGREEMENT — ${ct.contractRef} (v${ct.versionNum})`,
      `Status: ${ct.status} | Landlord Confirmed: ${ct.landlordConfirmed} | Tenant Confirmed: ${ct.tenantConfirmed}`,
      `Verification SHA-256: ${ct.verificationSha256}`,
      '',
      `Landlord: ${ct.landlordName}`,
      `Tenant: ${ct.tenantName}`,
      `Property: ${ct.propertyType} — ${ct.propertyAddress}, ${ct.city}`,
      `Monthly Rent: ${ct.monthlyRent} ${ct.currencyCode} | Deposit: ${ct.depositAmount} ${ct.currencyCode}`,
      `Start Date: ${ct.startDate} | Duration: ${ct.durationMonths} months | Notice Days: ${ct.terminationNoticeDays}`,
      `Payment Channel: ${ct.paymentChannel}`,
      `Maintenance: ${ct.maintenanceTerms}`,
      `Increase Terms: ${ct.increaseTerms}`,
      `Dispute Terms: ${ct.disputeTerms}`,
    ].join('\n');
    downloadText(`${ct.contractRef}-rental-contract.txt`, text);
  };

  const tabs: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'prices', label: 'Prices & Farm', icon: ShoppingBasket },
    { id: 'budget', label: 'Budget', icon: Calculator },
    { id: 'coop', label: 'Co-op Buy', icon: Users },
    { id: 'rent', label: 'Fair Rent', icon: Home },
    { id: 'contracts', label: 'Contracts', icon: FileSignature },
    { id: 'complaints', label: 'Gov Filing', icon: Scale },
    { id: 'advisor', label: 'AI & Laws', icon: Bot },
    { id: 'status', label: 'Admin & Status', icon: ClipboardCheck },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              ESN-X v8.0 + v9.0 + v9.1 · Fair Market & Tenant Protection
            </p>
            <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
              <Scale className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="min-w-0 break-words">ETHIO PRICE, CONSUMER & RENTAL PROTECTION</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Gatii gabaa dhugaa wal-bira qabaa, baajata maatii to’adhaa, bittaa gareen godhaa, kireeffannaa fi waliigaltee mana sirrii galmeessaa, komii mana ykn gabaa gara qaama seeraa dhiyaatu qopheessaa.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate('ethio-smart-transit')} className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              Transport Fares
            </button>
            <button type="button" onClick={() => onNavigate('ethio-job-radar')} className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              Job Radar X
            </button>
          </div>
        </div>
        {offlineCache && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            Offline mode: displaying locally cached directory.
          </p>
        )}
      </div>

      {notice && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</div>}
      {error && <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTab(t.id); setError(''); }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${
                tab === t.id ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* PRICES & FARMER TAB */}
      {tab === 'prices' && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (requireLogin()) return;
                setError('');
                const res = await fetch('/api/living-tenant/prices', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ productName: pName, unitCode: pUnit, priceAmount: Number(pAmt), city: pCity, marketName: pMarket }),
                });
                const d = await res.json();
                if (!res.ok) { setError(d.error || 'Failed'); return; }
                setPName(''); setPAmt(''); setPMarket('');
                setNotice('Market price submitted (labeled user_reported_unverified until verified).');
                await loadDirectory();
              }}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Publish Market Price Report</h2>
              <div className="grid grid-cols-2 gap-2">
                <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Product (e.g. Teff, Oil)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <select value={pUnit} onChange={(e) => setPUnit(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                  {(dir?.units || []).map((u) => <option key={u.code} value={u.code}>{u.labelEn}</option>)}
                </select>
                <input required type="number" step="0.5" value={pAmt} onChange={(e) => setPAmt(e.target.value)} placeholder="Price (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input required value={pCity} onChange={(e) => setPCity(e.target.value)} placeholder="City" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
              <input required value={pMarket} onChange={(e) => setPMarket(e.target.value)} placeholder="Market Name" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Submit Real Price</button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (requireLogin()) return;
                const res = await fetch('/api/living-tenant/prices/check-discrepancy', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ productName: dProd, advertisedAmount: dAdv, actualChargedAmount: Number(dCharged), sellerOrMarket: dSeller, receiptRef: dReceipt }),
                });
                const d = await res.json();
                if (!res.ok) { setError(d.error || 'Failed'); return; }
                setNotice(`Discrepancy logged: ${d.discrepancy.discrepancyAmount ?? 0} ETB difference.`);
                setDProd(''); setDAdv(''); setDCharged(''); setDSeller(''); setDReceipt('');
              }}
              className="space-y-2 rounded-xl border border-rose-200 bg-white p-4 dark:border-rose-900 dark:bg-slate-900"
            >
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-rose-800 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4" />
                Check Price Discrepancy
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <input required value={dProd} onChange={(e) => setDProd(e.target.value)} placeholder="Product" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input required value={dSeller} onChange={(e) => setDSeller(e.target.value)} placeholder="Seller / Market" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input type="number" step="0.5" value={dAdv} onChange={(e) => setDAdv(e.target.value)} placeholder="Advertised ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input required type="number" step="0.5" value={dCharged} onChange={(e) => setDCharged(e.target.value)} placeholder="Charged ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
              <input value={dReceipt} onChange={(e) => setDReceipt(e.target.value)} placeholder="Receipt reference (optional)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button type="submit" className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white">Log Price Check</button>
            </form>
          </div>

          {/* Anonymized Comparison */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">Verified & Reported Price Comparison</h3>
            {(!dir?.priceComparison || dir.priceComparison.length === 0) ? (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">No fake prices seeded. Submit a real market observation above to start city comparisons.</p>
            ) : (
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {dir.priceComparison.map((pc) => (
                  <div key={`${pc.productName}-${pc.city}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <p className="font-bold text-slate-950 dark:text-white">{pc.productName} · {pc.city}</p>
                    <p className="font-mono text-sm font-extrabold tabular-nums text-emerald-800 dark:text-emerald-400">
                      Avg {pc.avgPrice} ETB / {pc.unitCode}
                    </p>
                    <p className="text-slate-700 dark:text-slate-300">
                      Min {pc.minPrice} – Max {pc.maxPrice} · {pc.sampleCount} report(s) ({pc.verifiedCount} verified)
                      {pc.unusualSpread ? ' · UNUSUAL SPREAD' : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Farmer to Consumer */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (requireLogin()) return;
              const res = await fetch('/api/living-tenant/farmer-offers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ productName: fProd, quantityAvailable: Number(fQty), unitPrice: Number(fPrice), deliveryFee: Number(fDeliv), city: fCity }),
              });
              if (res.ok) {
                setFProd(''); setFPrice('');
                setNotice('Farmer/producer supply offer published.');
                await loadDirectory();
              }
            }}
            className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-sm font-extrabold text-slate-950 sm:col-span-5 dark:text-white">Farmer-to-Consumer Direct Supply</p>
            <input required value={fProd} onChange={(e) => setFProd(e.target.value)} placeholder="Produce" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required type="number" value={fQty} onChange={(e) => setFQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required type="number" value={fPrice} onChange={(e) => setFPrice(e.target.value)} placeholder="Unit ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required value={fCity} onChange={(e) => setFCity(e.target.value)} placeholder="City" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Publish Offer</button>
            <input type="number" value={fDeliv} onChange={(e) => setFDeliv(e.target.value)} placeholder="Delivery fee (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
          </form>
        </div>
      )}

      {/* BUDGET TAB */}
      {tab === 'budget' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Income</p>
              <p className="font-mono text-lg font-black tabular-nums text-emerald-700 dark:text-emerald-400">{budgetSummary.income}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Essential</p>
              <p className="font-mono text-lg font-black tabular-nums text-slate-950 dark:text-white">{budgetSummary.essential}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Optional</p>
              <p className="font-mono text-lg font-black tabular-nums text-amber-700 dark:text-amber-400">{budgetSummary.optional}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Saving</p>
              <p className="font-mono text-lg font-black tabular-nums text-sky-700 dark:text-sky-400">{budgetSummary.saving}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Weekly Est.</p>
              <p className="font-mono text-lg font-black tabular-nums text-slate-950 dark:text-white">{budgetSummary.weeklyTargetExpense}</p>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (requireLogin()) return;
              const res = await fetch('/api/living-tenant/budget', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ entryType: bType, category: bCat, amount: Number(bAmt), note: bNote }),
              });
              if (res.ok) {
                setBAmt(''); setBNote('');
                setNotice('Private budget entry saved.');
                await loadAuthData();
              }
            }}
            className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <select value={bType} onChange={(e) => setBType(e.target.value as HouseholdBudgetEntry['entryType'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
              <option value="income">Income</option>
              <option value="expense_essential">Essential Expense</option>
              <option value="expense_optional">Optional Expense</option>
              <option value="saving">Saving</option>
            </select>
            <input value={bCat} onChange={(e) => setBCat(e.target.value)} placeholder="Category" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required type="number" step="0.5" value={bAmt} onChange={(e) => setBAmt(e.target.value)} placeholder="Amount (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Add Entry</button>
          </form>

          {budgetEntries.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              {budgetEntries.slice(0, 15).map((b) => (
                <div key={b.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{b.category} ({b.entryType}) · {b.periodDate}</span>
                  <span className="font-mono font-bold tabular-nums text-slate-950 dark:text-white">{b.amount} {b.currencyCode}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CO-OP BUYING TAB */}
      {tab === 'coop' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (requireLogin()) return;
              const res = await fetch('/api/living-tenant/coops', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ title: cTitle, productName: cProd, targetQuantity: Number(cTarget), unitPrice: Number(cPrice), estimatedDeliveryTotal: Number(cDeliv) }),
              });
              if (res.ok) {
                setCTitle(''); setCProd(''); setCPrice('');
                setNotice('Cooperative buying pool created.');
                await loadDirectory();
              }
            }}
            className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <input required value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Pool Title" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required value={cProd} onChange={(e) => setCProd(e.target.value)} placeholder="Commodity" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required type="number" value={cTarget} onChange={(e) => setCTarget(e.target.value)} placeholder="Target Qty" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required type="number" value={cPrice} onChange={(e) => setCPrice(e.target.value)} placeholder="Unit ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input type="number" value={cDeliv} onChange={(e) => setCDeliv(e.target.value)} placeholder="Est. Total Delivery ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Create Group Pool</button>
          </form>

          <div className="grid gap-3 md:grid-cols-2">
            {(dir?.coopPools || []).map((p) => (
              <div key={p.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm font-extrabold text-slate-950 dark:text-white">{p.title}</p>
                <p className="text-slate-700 dark:text-slate-300">{p.productName} · {p.unitPrice} ETB/{p.unitCode} · Progress {p.pledgedQty}/{p.targetQuantity}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="number" min="1" value={joinQty} onChange={(e) => setJoinQty(e.target.value)} className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                  <label className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                    <input type="checkbox" checked={joinConsent} onChange={(e) => setJoinConsent(e.target.checked)} /> I consent
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      if (requireLogin()) return;
                      const res = await fetch(`/api/living-tenant/coops/${p.id}/join`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                        body: JSON.stringify({ quantityPledged: Number(joinQty), consentGranted: joinConsent }),
                      });
                      const d = await res.json();
                      if (!res.ok) { setError(d.error || 'Failed'); return; }
                      setNotice(`Joined pool. Estimated share: ${d.estimatedShare} ETB.`);
                      await loadDirectory();
                    }}
                    className="rounded bg-emerald-700 px-3 py-1 font-bold text-white"
                  >
                    Join Pool
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAIR RENT TAB */}
      {tab === 'rent' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <input value={cmpCity} onChange={(e) => setCmpCity(e.target.value)} placeholder="Search city / sub-city..." className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <button
              type="button"
              onClick={async () => {
                const res = await fetch(`/api/living-tenant/rentals/compare?city=${encodeURIComponent(cmpCity)}`);
                if (res.ok) setCmpRes(await res.json());
              }}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
            >
              Compare Rents
            </button>
            {cmpRes && (
              <p className="w-full text-xs font-semibold text-slate-800 dark:text-slate-200">
                Samples: {cmpRes.sampleCount} · Avg: {cmpRes.avgMonthlyRent ?? 'No data'} ETB · {cmpRes.informationalNotice}
              </p>
            )}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (requireLogin()) return;
              const res = await fetch('/api/living-tenant/rentals', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ title: rTitle, city: rCity, subcityOrDistrict: rSubcity, propertyType: rType, monthlyRent: Number(rRent), depositAmount: Number(rDep), serviceCharges: Number(rSvc) }),
              });
              const d = await res.json();
              if (res.ok) {
                setRTitle(''); setRRent('');
                setNotice(d.duplicateDetected ? 'Listing saved and flagged suspicious (duplicate detected).' : 'Rental listing published.');
                await loadDirectory();
              }
            }}
            className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <input required value={rTitle} onChange={(e) => setRTitle(e.target.value)} placeholder="Listing Title" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input required value={rCity} onChange={(e) => setRCity(e.target.value)} placeholder="City" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input value={rSubcity} onChange={(e) => setRSubcity(e.target.value)} placeholder="Sub-city / District" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <select value={rType} onChange={(e) => setRType(e.target.value as RentalListingRecord['propertyType'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
              <option value="apartment">Apartment</option>
              <option value="house">House</option>
              <option value="room">Room</option>
              <option value="condominium">Condominium</option>
              <option value="commercial">Commercial</option>
            </select>
            <input required type="number" value={rRent} onChange={(e) => setRRent(e.target.value)} placeholder="Monthly Rent (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" value={rDep} onChange={(e) => setRDep(e.target.value)} placeholder="Deposit" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input type="number" value={rSvc} onChange={(e) => setRSvc(e.target.value)} placeholder="Service Fee" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            </div>
            <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white sm:w-fit">Publish Rental</button>
          </form>

          <div className="grid gap-3 md:grid-cols-2">
            {(dir?.rentalListings || []).map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="font-bold text-slate-950 dark:text-white">{r.title}</p>
                <p className="text-slate-700 dark:text-slate-300">{r.city} · {r.subcityOrDistrict} · {r.propertyType} · {r.verificationStatus}</p>
                <p className="mt-1 font-mono text-sm font-extrabold tabular-nums text-emerald-800 dark:text-emerald-400">
                  {r.monthlyRent} ETB/mo (Deposit: {r.depositAmount}, Service: {r.serviceCharges})
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CONTRACTS & RENT INCREASES TAB */}
      {tab === 'contracts' && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (requireLogin()) return;
                const res = await fetch('/api/living-tenant/contracts', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ tenantName: ctTenant, propertyAddress: ctAddr, city: ctCity, monthlyRent: Number(ctRent), durationMonths: Number(ctDur) }),
                });
                const d = await res.json();
                if (res.ok) {
                  setCtTenant(''); setCtAddr(''); setCtRent('');
                  setNotice(`Digital contract ${d.contract.contractRef} created — awaiting tenant confirmation.`);
                  await loadAuthData();
                }
              }}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Create Digital Rental Contract</h2>
              <input required value={ctTenant} onChange={(e) => setCtTenant(e.target.value)} placeholder="Tenant Full Name" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input required value={ctAddr} onChange={(e) => setCtAddr(e.target.value)} placeholder="Property Address / Unit" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <div className="grid grid-cols-3 gap-2">
                <input value={ctCity} onChange={(e) => setCtCity(e.target.value)} placeholder="City" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input required type="number" value={ctRent} onChange={(e) => setCtRent(e.target.value)} placeholder="Rent ETB" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input type="number" value={ctDur} onChange={(e) => setCtDur(e.target.value)} placeholder="Months" className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
              <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Draft & Sign Contract</button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (requireLogin()) return;
                const res = await fetch('/api/living-tenant/rent-increases', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ contractId: incContractId, proposedRent: Number(incNewRent), effectiveDate: incDate, reason: incReason }),
                });
                const d = await res.json();
                if (!res.ok) { setError(d.error || 'Failed'); return; }
                setNotice(`Rent increase proposal logged (${d.rentIncreaseRequest.increasePct}%). ${d.fairnessNotice}`);
                await loadAuthData();
              }}
              className="space-y-2 rounded-xl border border-amber-200 bg-white p-4 dark:border-amber-900 dark:bg-slate-900"
            >
              <h2 className="text-sm font-extrabold text-amber-900 dark:text-amber-300">Propose Rent Increase (Transparent Review)</h2>
              <input required value={incContractId} onChange={(e) => setIncContractId(e.target.value)} placeholder="Contract Ref (e.g. LSE-...)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" value={incNewRent} onChange={(e) => setIncNewRent(e.target.value)} placeholder="Proposed Rent ETB" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                <input required type="date" value={incDate} onChange={(e) => setIncDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
              <input required value={incReason} onChange={(e) => setIncReason(e.target.value)} placeholder="Stated reason" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button type="submit" className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white">Record Proposal</button>
            </form>
          </div>

          {contracts.map((c) => (
            <div key={c.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono font-bold text-slate-950 dark:text-white">{c.contractRef} · {c.propertyAddress} ({c.status})</p>
                <div className="flex flex-wrap gap-2">
                  {!c.tenantConfirmed && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch(`/api/living-tenant/contracts/${c.id}/confirm`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                          body: JSON.stringify({ party: 'tenant' }),
                        });
                        if (res.ok) { setNotice(`${c.contractRef} confirmed by tenant.`); await loadAuthData(); }
                      }}
                      className="rounded bg-emerald-700 px-2.5 py-1 font-bold text-white"
                    >
                      Confirm as Tenant
                    </button>
                  )}
                  <button type="button" onClick={() => handleDownloadContract(c)} className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                    <Download className="h-3 w-3" /> Download Copy
                  </button>
                </div>
              </div>
              <p className="text-slate-700 dark:text-slate-300">Monthly: {c.monthlyRent} {c.currencyCode} · v{c.versionNum} · SHA: {c.verificationSha256.slice(0, 14)}…</p>
            </div>
          ))}

          {increases.map((r) => (
            <div key={r.id} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/30">
              <p className="font-bold text-slate-950 dark:text-white">{r.contractRef}: {r.existingRent} → {r.proposedRent} {r.currencyCode} ({r.increasePct}%) · {r.status}</p>
              <p className="text-slate-700 dark:text-slate-300">{r.jurisdictionLawNote}</p>
            </div>
          ))}
        </div>
      )}

      {/* GOV FILING & COMPLAINTS TAB (v9.1) */}
      {tab === 'complaints' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (requireLogin()) return;
              setError('');
              const res = await fetch('/api/living-tenant/complaints', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({
                  domain: cpDomain,
                  partyRole: cpParty,
                  regionOrCity: cpRegion,
                  subcityOrDistrict: cpSubcity,
                  woreda: cpWoreda,
                  subjectTitle: cpSubject,
                  description: cpDesc,
                  evidenceNote: cpEvidence,
                  sharingConsentGranted: cpConsent,
                }),
              });
              const d = await res.json();
              if (!res.ok) { setError(d.error || 'Failed'); return; }
              setNotice(`${d.complaint.caseRef} created (${d.complaint.status}). ${d.honestyNotice}`);
              setCpSubject(''); setCpDesc(''); setCpEvidence('');
              await loadAuthData();
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Official Complaint & Case Preparation (v9.1)</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              <select value={cpDomain} onChange={(e) => setCpDomain(e.target.value as UnifiedComplaintCase['domain'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <option value="rental_official">Official Rental Dispute</option>
                <option value="market_price">Market Overcharging / Price</option>
                <option value="contract">Contract Violation</option>
                <option value="marketplace">Marketplace Dispute</option>
              </select>
              <select value={cpParty} onChange={(e) => setCpParty(e.target.value as UnifiedComplaintCase['partyRole'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <option value="tenant">Tenant</option>
                <option value="landlord">Landlord</option>
                <option value="consumer">Consumer</option>
              </select>
              <input value={cpRegion} onChange={(e) => setCpRegion(e.target.value)} placeholder="Region / City (e.g. Addis Ababa)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input value={cpSubcity} onChange={(e) => setCpSubcity(e.target.value)} placeholder="Sub-city / District" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <input value={cpWoreda} onChange={(e) => setCpWoreda(e.target.value)} placeholder="Woreda" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch('/api/living-tenant/jurisdiction/detect', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ countryCode: 'ET', regionOrCity: cpRegion, subcityOrDistrict: cpSubcity, woreda: cpWoreda, domain: cpDomain }),
                  });
                  if (res.ok) {
                    const d = await res.json();
                    setDetectedAuth(`${d.authority.resolvedOfficeLabel} — Status: ${d.requiredStatus}`);
                  }
                }}
                className="rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                Detect Responsible Office
              </button>
            </div>
            {detectedAuth && <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-900 dark:bg-slate-800 dark:text-slate-100">{detectedAuth}</p>}
            <input required value={cpSubject} onChange={(e) => setCpSubject(e.target.value)} placeholder="Case Subject (e.g. Disputed Rent Increase)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <textarea required rows={3} value={cpDesc} onChange={(e) => setCpDesc(e.target.value)} placeholder="Factual description of the dispute..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <input value={cpEvidence} onChange={(e) => setCpEvidence(e.target.value)} placeholder="Evidence note / contract or receipt reference" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <label className="flex items-start gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              <input type="checkbox" checked={cpConsent} onChange={(e) => setCpConsent(e.target.checked)} className="mt-0.5" />
              I give explicit consent to prepare/share this complaint with the legally responsible authority.
            </label>
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white">Prepare Official Complaint Case</button>
          </form>

          {complaints.map((c) => (
            <div key={c.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono font-bold text-slate-950 dark:text-white">{c.caseRef} · {c.subjectTitle}</p>
                <span className="font-mono font-bold text-amber-800 dark:text-amber-300">{c.status}</span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">Authority: {c.targetAuthorityName}</p>
              <p className="text-slate-700 dark:text-slate-300">{c.nextRequiredAction}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => handleDownloadComplaintPacket(c)} className="inline-flex items-center gap-1 rounded bg-slate-900 px-3 py-1 font-bold text-white dark:bg-slate-100 dark:text-slate-950">
                  <Download className="h-3.5 w-3.5" /> Download Packet
                </button>
                <input
                  value={evDraft[c.id] || ''}
                  onChange={(e) => setEvDraft({ ...evDraft, [c.id]: e.target.value })}
                  placeholder="Add tenant/landlord statement or evidence..."
                  className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const note = evDraft[c.id];
                    if (!note) return;
                    const res = await fetch(`/api/living-tenant/complaints/${c.id}/evidence-note`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                      body: JSON.stringify({ summaryNote: note }),
                    });
                    if (res.ok) {
                      setEvDraft({ ...evDraft, [c.id]: '' });
                      setNotice(`Statement added to ${c.caseRef}.`);
                      await loadAuthData();
                    }
                  }}
                  className="rounded bg-emerald-700 px-3 py-1 font-bold text-white"
                >
                  Add Statement
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* AI COST & LEGAL GUIDE TAB */}
      {tab === 'advisor' && (
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">AI Cost-of-Living & Legal Information Guide</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              <select value={advLang} onChange={(e) => setAdvLang(e.target.value as 'om' | 'am' | 'en')} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white">
                <option value="om">Afaan Oromoo</option>
                <option value="am">አማርኛ (Amharic)</option>
                <option value="en">English</option>
              </select>
              <input value={advCity} onChange={(e) => setAdvCity(e.target.value)} placeholder="City / Region" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch('/api/living-tenant/advisor', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      lang: advLang,
                      regionOrCity: advCity,
                      question: advQ,
                      monthlyIncome: budgetSummary.income,
                      essentialExpense: budgetSummary.essential,
                      optionalExpense: budgetSummary.optional,
                    }),
                  });
                  if (res.ok) setAdvOut(await res.json());
                }}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white"
              >
                Analyze Facts & Rights
              </button>
            </div>
            <input value={advQ} onChange={(e) => setAdvQ(e.target.value)} placeholder="Question (e.g. rent increase rules in Addis Ababa)..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            {advOut && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                <p className="font-extrabold text-slate-950 dark:text-white">FACTS:</p>
                {advOut.facts.map((f) => <p key={f} className="text-slate-800 dark:text-slate-200">• {f}</p>)}
                {advOut.estimates.length > 0 && (
                  <>
                    <p className="font-extrabold text-slate-950 dark:text-white">ESTIMATES:</p>
                    {advOut.estimates.map((x) => <p key={x} className="text-slate-800 dark:text-slate-200">• {x}</p>)}
                  </>
                )}
                <p className="font-extrabold text-slate-950 dark:text-white">RECOMMENDATIONS:</p>
                {advOut.recommendations.map((r) => <p key={r} className="text-slate-800 dark:text-slate-200">• {r}</p>)}
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {(dir?.legalSources || []).map((law) => (
              <div key={law.id} className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <p className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">{law.jurisdictionLabel} · {law.instrumentNumber}</p>
                <p className="font-extrabold text-slate-950 dark:text-white">{law.title}</p>
                <p className="text-slate-800 dark:text-slate-200">{advLang === 'om' ? law.summaryOm : advLang === 'am' ? law.summaryAm : law.summaryEn}</p>
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">{law.caveat}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ADMIN & STATUS TAB */}
      {tab === 'status' && (
        <div className="space-y-4">
          {adminOverview && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {Object.entries(adminOverview.anonymizedCounts).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">{k}</p>
                  <p className="font-mono text-xl font-black tabular-nums text-slate-950 dark:text-white">{v}</p>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              {testReport?.version || 'ESN-X v8.0 / v9.0 / v9.1 Readiness'}
            </h2>
            {(testReport?.items || []).map((item) => (
              <div key={item.area} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-950 dark:text-white">{item.area}</p>
                  <p className="text-slate-700 dark:text-slate-300">{item.note}</p>
                </div>
                <span className={`font-mono text-[11px] font-bold ${item.status === 'PASS' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
