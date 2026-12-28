import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Briefcase,
  Building2,
  CheckCircle2,
  DollarSign,
  Globe2,
  GraduationCap,
  HeartHandshake,
  MessageSquare,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Sprout,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ProsperityEnginePanel } from './ProsperityEnginePanel.tsx';
import type { AuthState } from '../../types/uems.ts';
import type {
  XBusinessAgriListing,
  XBusinessFreelanceGig,
  XBusinessFundingProgram,
  XBusinessInvestmentItem,
  XBusinessJobApplication,
  XBusinessJobVacancy,
  XBusinessMarketplaceListing,
  XBusinessOrder,
  XBusinessSkillCourse,
  XBusinessStartupPlan,
  XBusinessTradePartner,
} from '../../types/behaviourBusiness2050.ts';

interface Props {
  auth: AuthState;
  authToken?: string | null;
  onRequireAuth: () => void;
}

interface OverviewPayload {
  categories25: string[];
  activeJobs: XBusinessJobVacancy[];
  expiredOrClosedCount: number;
  savedJobIds: string[];
  applications: XBusinessJobApplication[];
  startupPlans: XBusinessStartupPlan[];
  marketplaceListings: XBusinessMarketplaceListing[];
  orders: XBusinessOrder[];
  investments: XBusinessInvestmentItem[];
  fundingPrograms: XBusinessFundingProgram[];
  freelanceGigs: XBusinessFreelanceGig[];
  skillCourses: XBusinessSkillCourse[];
  tradePartners: XBusinessTradePartner[];
  agriListings: XBusinessAgriListing[];
  womenYouthPrograms: Array<{
    id: string;
    title: string;
    focus: string;
    type: string;
    description: string;
    organizer: string;
  }>;
  intelligence: {
    reportingDate: string;
    registeredJobSeekers: number;
    verifiedActiveVacancies: number;
    totalActiveVacancies: number;
    totalApplicationsSubmitted: number;
    verifiedEmploymentPlacements: number;
    marketplaceOrdersCount: number;
    marketplaceRevenueEtb: number;
    startupPlansCount: number;
    note: string;
  };
}

export const XBusinessView: React.FC<Props> = ({ auth, authToken, onRequireAuth }) => {
  const [tab, setTab] = useState<'jobs' | 'startup' | 'marketplace' | 'finance' | 'global' | 'consultant' | 'intelligence' | 'safety' | 'prosperity' | 'owner' | 'ai-ops'>('jobs');
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [jobSearch, setJobSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // AI Job Matching input
  const [matchSkills, setMatchSkills] = useState('TypeScript, React, SQL');
  const [matchExp, setMatchExp] = useState('1');
  const [matchLoc, setMatchLoc] = useState('Addis Ababa');
  const [matchResults, setMatchResults] = useState<Array<{ job: XBusinessJobVacancy; score: number; explanation: string[] }>>([]);

  // Startup Plan form
  const [bizName, setBizName] = useState('');
  const [bizCat, setBizCat] = useState('Agriculture');
  const [startupCost, setStartupCost] = useState('120000');
  const [fixedExp, setFixedExp] = useState('18000');
  const [unitPrice, setUnitPrice] = useState('450');
  const [unitCost, setUnitCost] = useState('270');
  const [monthlyUnits, setMonthlyUnits] = useState('200');

  // Marketplace new listing
  const [mktTitle, setMktTitle] = useState('');
  const [mktPrice, setMktPrice] = useState('1500');
  const [mktScope, setMktScope] = useState<'local' | 'national' | 'international'>('national');

  // X BUSINESS 2.0 Jobs & Commerce AI Planner
  const [consultLang, setConsultLang] = useState<'en' | 'om' | 'am'>('en');
  const [planGoal, setPlanGoal] = useState('Find customers & grow sales safely');
  const [planMarket, setPlanMarket] = useState('Ethiopia (Local & Online)');
  const [planPlatform, setPlanPlatform] = useState('Telegram');
  const [consultQ, setConsultQ] = useState('');
  const [consultReply, setConsultReply] = useState('');
  const [consultMode, setConsultMode] = useState<string>('');
  const [consultNotice, setConsultNotice] = useState<string>('');
  const [copiedPlan, setCopiedPlan] = useState(false);

  // Scam report
  const [scamRef, setScamRef] = useState('');
  const [scamReason, setScamReason] = useState('');

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const load = useCallback(async () => {
    const res = await fetch('/api/xbusiness/overview');
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRunMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/xbusiness/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skills: matchSkills,
        experienceYears: Number(matchExp) || 0,
        preferredLocations: matchLoc,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setMatchResults(d.recommendations || []);
    }
  };

  const handleApplyJob = async (jobId: string) => {
    if (!authToken) return onRequireAuth();
    const res = await fetch(`/api/xbusiness/jobs/${encodeURIComponent(jobId)}/apply`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ coverNote: 'Submitted directly via X-BUSINESS 2.0 National Job Center.' }),
    });
    const d = await res.json();
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Application submitted for ${d.application.jobTitle}.` });
      await load();
    } else setFeedback({ type: 'err', text: d.error || 'Could not apply.' });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return onRequireAuth();
    const res = await fetch('/api/xbusiness/plans', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        businessName: bizName,
        category: bizCat,
        startupCostEtb: Number(startupCost),
        monthlyFixedExpenseEtb: Number(fixedExp),
        unitPriceEtb: Number(unitPrice),
        unitVariableCostEtb: Number(unitCost),
        expectedMonthlyUnits: Number(monthlyUnits),
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setBizName('');
      setFeedback({
        type: 'ok',
        text: `Plan "${d.plan.businessName}" saved. Break-even: ${d.plan.breakEvenUnits} units/mo.`,
      });
      await load();
    } else setFeedback({ type: 'err', text: d.error || 'Could not save plan.' });
  };

  const handleAddListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return onRequireAuth();
    const res = await fetch('/api/xbusiness/marketplace', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ title: mktTitle, priceEtb: Number(mktPrice), scope: mktScope }),
    });
    if (res.ok) {
      setMktTitle('');
      setFeedback({ type: 'ok', text: 'Marketplace listing published.' });
      await load();
    }
  };

  const handleOrder = async (listingId: string) => {
    if (!authToken) return onRequireAuth();
    const res = await fetch('/api/xbusiness/orders', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ listingId, quantity: 1 }),
    });
    const d = await res.json();
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Order ${d.order.orderNumber} placed (${d.order.totalEtb.toLocaleString()} ETB).` });
      await load();
    } else setFeedback({ type: 'err', text: d.error || 'Order failed.' });
  };

  const handleConsult = async (e: React.FormEvent) => {
    e.preventDefault();
    setConsultNotice('');
    setCopiedPlan(false);
    const langLabel =
      consultLang === 'om' ? 'Afaan Oromoo' : consultLang === 'am' ? 'Amharic' : 'English';
    const res = await fetch('/api/ai/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goal: planGoal,
        market: planMarket,
        platform: planPlatform,
        language: langLabel,
        offer: consultQ,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setConsultReply(d.plan || '');
      setConsultMode(d.mode || 'starter-template');
      setConsultNotice(d.safetyNotice || '');
    } else {
      setFeedback({ type: 'err', text: d.error || 'Could not generate business plan.' });
    }
  };

  const handleScamReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/xbusiness/scam-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetRef: scamRef, reason: scamReason }),
    });
    if (res.ok) {
      setScamRef('');
      setScamReason('');
      setFeedback({ type: 'ok', text: 'Scam/fraud report logged for human safety review.' });
      await load();
    }
  };

  if (!data) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading X-BUSINESS 2.0 Ecosystem...</div>;
  }

  const filteredJobs = data.activeJobs.filter((j) =>
    `${j.title} ${j.companyName} ${j.sector} ${j.workLocation}`.toLowerCase().includes(jobSearch.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <header className="rounded-xl border border-[#0b2d82]/20 bg-gradient-to-r from-[#0b2d82] to-[#1e3a8a] p-6 text-white">
        <p className="text-xs font-semibold tracking-wider text-[#fde68a] uppercase">
          Ethiopia Smart Nations X · X-BUSINESS 2.0
        </p>
        <h1 className="mt-1 text-2xl font-bold">Global Employment &amp; Business Development Engine</h1>
        <p className="mt-1 text-xs text-blue-100">
          UNEMPLOYED → SKILLED → EMPLOYED → ENTREPRENEUR → BUSINESS OWNER → GLOBAL MARKET
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-white/10 p-3">
            <div className="font-mono text-xl font-bold">{data.intelligence.verifiedActiveVacancies}</div>
            <div className="text-[11px] text-blue-100">Verified Active Vacancies</div>
          </div>
          <div className="rounded-lg bg-white/10 p-3">
            <div className="font-mono text-xl font-bold">{data.intelligence.verifiedEmploymentPlacements}</div>
            <div className="text-[11px] text-blue-100">Verified Placements</div>
          </div>
          <div className="rounded-lg bg-white/10 p-3">
            <div className="font-mono text-xl font-bold">{data.marketplaceListings.length}</div>
            <div className="text-[11px] text-blue-100">Marketplace Listings</div>
          </div>
          <div className="rounded-lg bg-white/10 p-3">
            <div className="font-mono text-xl font-bold">{data.categories25.length}</div>
            <div className="text-[11px] text-blue-100">Startup Categories</div>
          </div>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2">
        {[
          { key: 'jobs', label: 'Jobs & AI Matching', icon: Briefcase },
          { key: 'startup', label: 'Business Creation (25)', icon: Building2 },
          { key: 'marketplace', label: 'Smart Marketplace', icon: ShoppingBag },
          { key: 'finance', label: 'Investment & Funding', icon: TrendingUp },
          { key: 'global', label: 'Global Trade, Skills & Agri', icon: Globe2 },
          { key: 'consultant', label: 'AI Business Consultant', icon: Sparkles },
          { key: 'intelligence', label: 'Employment Intelligence', icon: BarChart3 },
          { key: 'safety', label: 'Trust & Scam Report', icon: ShieldAlert },
          { key: 'prosperity', label: 'Prosperity & Billing', icon: Wallet },
          { key: 'owner', label: 'Owner Revenue', icon: DollarSign },
          { key: 'ai-ops', label: 'AI Ops 24/7', icon: Bot },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key as typeof tab)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
              tab === key
                ? 'bg-[#0b2d82] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === 'jobs' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <input
              type="text"
              value={jobSearch}
              onChange={(e) => setJobSearch(e.target.value)}
              placeholder="Search active verified vacancies by title, sector, or location..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            {filteredJobs.map((job) => (
              <article key={job.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{job.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {job.companyName} · {job.workLocation} · {job.employmentType}
                    </p>
                  </div>
                  <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    {job.employerVerified ? 'Verified Employer' : 'Pending Verification'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">{job.description}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>Deadline: <strong>{job.applicationDeadline}</strong> · {job.salaryRangeEtb || 'Salary undisclosed'}</span>
                  <button
                    type="button"
                    onClick={() => void handleApplyJob(job.id)}
                    className="rounded-lg bg-[#0b2d82] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900"
                  >
                    Apply Now
                  </button>
                </div>
              </article>
            ))}
          </div>

          <form onSubmit={handleRunMatch} className="h-fit space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0b2d82]">
              <Sparkles className="h-4 w-4" /> AI Job Matching (Non-Discriminatory)
            </h3>
            <p className="text-[11px] text-slate-600">
              Matches strictly on job-related skills, experience, and location preferences — never personal demographics.
            </p>
            <input type="text" value={matchSkills} onChange={(e) => setMatchSkills(e.target.value)} placeholder="Your skills (comma-separated)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" value={matchExp} onChange={(e) => setMatchExp(e.target.value)} placeholder="Years experience" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
              <input type="text" value={matchLoc} onChange={(e) => setMatchLoc(e.target.value)} placeholder="Preferred location" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs" />
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#0b2d82] py-2 text-xs font-bold text-white">
              Recommend Matching Jobs
            </button>
            {matchResults.map((r) => (
              <div key={r.job.id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                <div className="flex justify-between font-bold">
                  <span>{r.job.title}</span>
                  <span className="font-mono text-emerald-700">{r.score}%</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">{r.explanation.join(' ')}</p>
              </div>
            ))}
          </form>
        </div>
      )}

      {tab === 'startup' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleSavePlan} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-[#0b2d82]">Business Creation &amp; Break-Even Planner</h3>
            <input type="text" required value={bizName} onChange={(e) => setBizName(e.target.value)} placeholder="Business / Startup Name" className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <select value={bizCat} onChange={(e) => setBizCat(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">
              {data.categories25.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label>Startup Cost (ETB)<input type="number" value={startupCost} onChange={(e) => setStartupCost(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label>Monthly Fixed Exp<input type="number" value={fixedExp} onChange={(e) => setFixedExp(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label>Unit Price (ETB)<input type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" /></label>
              <label>Unit Var Cost (ETB)<input type="number" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" /></label>
            </div>
            <label className="block text-xs">Expected Monthly Units<input type="number" value={monthlyUnits} onChange={(e) => setMonthlyUnits(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" /></label>
            <button type="submit" className="w-full rounded-lg bg-[#0b2d82] py-2 text-xs font-bold text-white">Save Business Plan</button>
          </form>
          <div className="space-y-3 lg:col-span-7">
            {data.startupPlans.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex justify-between">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{p.businessName}</h4>
                  <span className="font-mono text-[#0b2d82]">{p.category}</span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-slate-50 p-2"><strong>{p.expectedMonthlyRevenueEtb.toLocaleString()}</strong><div className="text-[10px] text-slate-500">Est. Revenue/mo</div></div>
                  <div className="rounded bg-emerald-50 p-2 text-emerald-800"><strong>{p.expectedMonthlyProfitEtb.toLocaleString()}</strong><div className="text-[10px]">Est. Profit/mo</div></div>
                  <div className="rounded bg-blue-50 p-2 text-[#0b2d82]"><strong>{p.breakEvenUnits} units</strong><div className="text-[10px]">Break-even</div></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'marketplace' && (
        <div className="space-y-4">
          <form onSubmit={handleAddListing} className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <input type="text" required value={mktTitle} onChange={(e) => setMktTitle(e.target.value)} placeholder="New product or service title..." className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <input type="number" required value={mktPrice} onChange={(e) => setMktPrice(e.target.value)} placeholder="Price (ETB)" className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <select value={mktScope} onChange={(e) => setMktScope(e.target.value as 'local' | 'national' | 'international')} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs">
              <option value="local">Local</option>
              <option value="national">National</option>
              <option value="international">International</option>
            </select>
            <button type="submit" className="rounded-lg bg-[#0b2d82] px-4 py-1.5 text-xs font-bold text-white">List Item</button>
          </form>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.marketplaceListings.map((item) => (
              <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex justify-between gap-2">
                  <h4 className="text-sm font-bold">{item.title}</h4>
                  <span className="font-mono text-sm font-bold text-[#0b2d82]">{item.priceEtb.toLocaleString()} ETB</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{item.description}</p>
                <div className="mt-3 flex items-center justify-between text-[11px]">
                  <span>{item.sellerName} · Stock: <strong>{item.stockQty}</strong> · {item.scope}</span>
                  <button type="button" onClick={() => void handleOrder(item.id)} className="rounded-lg bg-emerald-700 px-3 py-1 font-semibold text-white">Order 1</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'finance' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#0b2d82]">Investment Opportunity Center</h3>
            {data.investments.map((inv) => (
              <div key={inv.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h4 className="font-bold text-slate-900 dark:text-slate-100">{inv.projectTitle}</h4>
                <p className="mt-1 text-slate-600">Required Capital: <strong>{inv.requiredCapitalEtb.toLocaleString()} ETB</strong> · {inv.sector}</p>
                <p className="mt-1 text-slate-700"><strong>Risks:</strong> {inv.riskNotes}</p>
                <p className="mt-1.5 rounded bg-amber-50 p-2 text-[10px] font-medium text-amber-900">{inv.disclaimer}</p>
              </div>
            ))}
          </div>
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#0b2d82]">Financing &amp; Funding Directory</h3>
            {data.fundingPrograms.map((fp) => (
              <div key={fp.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h4 className="font-bold text-slate-900 dark:text-slate-100">{fp.programTitle}</h4>
                <p className="mt-1 text-slate-600">{fp.institutionName} · {fp.programType}</p>
                <p className="mt-1">{fp.eligibility}</p>
                <p className="mt-1 font-semibold text-emerald-700">{fp.feesDisclosure}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'global' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
            <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]"><Globe2 className="h-4 w-4" /> Export/Import &amp; Diaspora</h3>
            {data.tradePartners.map((tp) => (
              <div key={tp.id} className="rounded border border-slate-100 p-2.5"><strong>{tp.companyName}</strong> ({tp.country})<p className="text-slate-600">{tp.contactNote}</p></div>
            ))}
          </div>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
            <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]"><GraduationCap className="h-4 w-4" /> Skills &amp; Freelance</h3>
            {data.skillCourses.map((c) => (
              <div key={c.id} className="rounded border border-slate-100 p-2.5"><strong>{c.title}</strong> ({c.durationHours}h · Free)<p className="text-slate-500">{c.provider}</p></div>
            ))}
          </div>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
            <h3 className="flex items-center gap-1.5 font-bold text-[#0b2d82]"><Sprout className="h-4 w-4" /> Agri Business &amp; Women/Youth</h3>
            {data.agriListings.map((a) => (
              <div key={a.id} className="rounded border border-slate-100 p-2.5"><strong>{a.itemName}</strong> — {a.priceEtb.toLocaleString()} ETB<p className="text-slate-500">{a.producerName} · {a.priceSource}</p></div>
            ))}
            {data.womenYouthPrograms.map((wy) => (
              <div key={wy.id} className="flex items-start gap-1.5 rounded border border-blue-100 bg-blue-50/50 p-2"><HeartHandshake className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0b2d82]" /><div><strong>{wy.title}</strong><p className="text-slate-600">{wy.description}</p></div></div>
            ))}
          </div>
        </div>
      )}

      {tab === 'consultant' && (
        <form onSubmit={handleConsult} className="mx-auto max-w-2xl space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0b2d82] dark:text-blue-300">
                X BUSINESS 2.0 — Jobs &amp; Commerce AI Planner
              </h3>
              <p className="text-[11px] text-slate-500">
                Generates practical income pathways, weekly actions, and social post drafts. Drafts only — never accesses or posts to social accounts.
              </p>
            </div>
            {consultMode && (
              <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0b2d82]">
                mode: {consultMode}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            {([{ id: 'en', l: 'English' }, { id: 'om', l: 'Afaan Oromo' }, { id: 'am', l: 'አማርኛ' }] as const).map((ln) => (
              <button key={ln.id} type="button" onClick={() => setConsultLang(ln.id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${consultLang === ln.id ? 'bg-[#0b2d82] text-white' : 'border border-slate-300 dark:border-slate-700'}`}>{ln.l}</button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input type="text" value={planGoal} onChange={(e) => setPlanGoal(e.target.value)} placeholder="Goal (e.g. sell online)" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="text" value={planMarket} onChange={(e) => setPlanMarket(e.target.value)} placeholder="Target market" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <select value={planPlatform} onChange={(e) => setPlanPlatform(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="Telegram">Telegram</option>
              <option value="TikTok">TikTok</option>
              <option value="Facebook">Facebook</option>
              <option value="Instagram">Instagram</option>
              <option value="YouTube">YouTube</option>
              <option value="LinkedIn">LinkedIn</option>
              <option value="WhatsApp">WhatsApp</option>
            </select>
          </div>
          <textarea rows={3} required value={consultQ} onChange={(e) => setConsultQ(e.target.value)} placeholder="Describe your skills, product, or service (e.g. graphic design, roasted coffee, tutoring, software)..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="rounded-lg bg-[#0b2d82] px-5 py-2 text-xs font-bold text-white hover:bg-[#092469]">
              Generate Jobs &amp; Commerce Plan
            </button>
            {consultReply && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(consultReply).catch(() => undefined);
                  setCopiedPlan(true);
                  setTimeout(() => setCopiedPlan(false), 1600);
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                {copiedPlan ? 'Copied Draft' : 'Copy Plan & Post Draft'}
              </button>
            )}
          </div>
          {consultNotice && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {consultNotice}
            </p>
          )}
          {consultReply && <pre className="whitespace-pre-wrap rounded-lg border border-blue-200 bg-blue-50 p-4 font-sans text-xs text-slate-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-slate-100">{consultReply}</pre>}
        </form>
      )}

      {tab === 'intelligence' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-[#0b2d82]">National Employment Intelligence (Reporting Date: {data.intelligence.reportingDate})</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3"><div className="font-mono text-lg font-bold">{data.intelligence.registeredJobSeekers}</div><div>Registered Job Seekers</div></div>
            <div className="rounded-lg border border-slate-200 p-3"><div className="font-mono text-lg font-bold">{data.intelligence.totalApplicationsSubmitted}</div><div>Applications Submitted</div></div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900"><div className="font-mono text-lg font-bold">{data.intelligence.verifiedEmploymentPlacements}</div><div>Verified Placements</div></div>
          </div>
          <p className="rounded-lg bg-amber-50 p-2.5 text-amber-900">{data.intelligence.note}</p>
        </div>
      )}

      {tab === 'safety' && (
        <form onSubmit={handleScamReport} className="mx-auto max-w-xl space-y-3 rounded-xl border border-red-200 bg-white p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-800"><MessageSquare className="h-4 w-4" /> Report Fake Vacancy or Marketplace Scam</h3>
          <input type="text" required value={scamRef} onChange={(e) => setScamRef(e.target.value)} placeholder="Vacancy code / Seller / Listing reference" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <textarea rows={3} required value={scamReason} onChange={(e) => setScamReason(e.target.value)} placeholder="Describe suspected fraud or misleading fee..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <button type="submit" className="rounded-lg bg-red-700 px-5 py-2 text-xs font-bold text-white">Submit Safety Report</button>
        </form>
      )}
      {(tab === 'prosperity' || tab === 'owner' || tab === 'ai-ops') && (
        <ProsperityEnginePanel
          mode={tab}
          auth={auth}
          authToken={authToken}
          listings={data.marketplaceListings}
          onRequireAuth={onRequireAuth}
        />
      )}
    </div>
  );
};
