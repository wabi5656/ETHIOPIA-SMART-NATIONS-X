import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  Compass,
  FileText,
  GraduationCap,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ONE_PERSON_BUSINESS_STARTER_STEPS,
  SKILL_TO_INCOME_TRACKS,
} from '../../data/skillAcademyCatalog.ts';
import type {
  BusinessDocumentDraft,
  CooperativeGroupRecord,
  FinancialLedgerEntry,
  LifeRoadmapRecord,
  MentorListingRecord,
  SkillTrackEnrollment,
} from '../../types/lifeAndJobRadar.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface LifeTransformationViewProps {
  authToken: string | null;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

type LifeTab = 'center' | 'academy' | 'starter' | 'finance' | 'community' | 'documents' | 'readiness';

export const LifeTransformationView: React.FC<LifeTransformationViewProps> = ({
  authToken,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<LifeTab>('center');
  const [notice, setNotice] = useState('');
  const [roadmap, setRoadmap] = useState<LifeRoadmapRecord | null>(null);
  const [enrollments, setEnrollments] = useState<SkillTrackEnrollment[]>([]);
  const [ledger, setLedger] = useState<FinancialLedgerEntry[]>([]);
  const [coops, setCoops] = useState<CooperativeGroupRecord[]>([]);
  const [mentors, setMentors] = useState<MentorListingRecord[]>([]);
  const [docs, setDocs] = useState<BusinessDocumentDraft[]>([]);
  const [readiness, setReadiness] = useState<Array<{ module: string; status: string; note: string }>>([]);

  // Onboarding
  const [interests, setInterests] = useState('Technology, Agriculture, Online Business');
  const [skills, setSkills] = useState('Excel, Afaan Oromoo');
  const [goal, setGoal] = useState('Build a sustainable local or digital income source');

  // Ledger
  const [ledType, setLedType] = useState<'income' | 'expense' | 'saving'>('income');
  const [ledCat, setLedCat] = useState('Sales');
  const [ledAmt, setLedAmt] = useState('');

  // Coop & Mentor
  const [coopName, setCoopName] = useState('');
  const [coopSector, setCoopSector] = useState('Agriculture');
  const [mentorExpertise, setMentorExpertise] = useState('');

  // Document Studio
  const [docType, setDocType] = useState<BusinessDocumentDraft['docType']>('Business Plan');
  const [docTitle, setDocTitle] = useState('');
  const [docBody, setDocBody] = useState('');

  const loadState = useCallback(async () => {
    try {
      const rep = await fetch('/api/life-engine/readiness-report');
      if (rep.ok) {
        const d = await rep.json();
        setReadiness(d.items || []);
      }
    } catch {
      // ignore offline
    }
    if (!authToken) return;
    try {
      const res = await fetch('/api/life-engine/state', { headers: { Authorization: `Bearer ${authToken}` } });
      if (res.ok) {
        const d = await res.json();
        setRoadmap(d.roadmap || null);
        setEnrollments(d.enrollments || []);
        setLedger(d.ledgerEntries || []);
        setCoops(d.cooperatives || []);
        setMentors(d.mentors || []);
        setDocs(d.documentDrafts || []);
      }
    } catch {
      // ignore offline
    }
  }, [authToken]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const totalIncome = ledger.filter((l) => l.entryType === 'income').reduce((s, x) => s + x.amountEtb, 0);
  const totalExpense = ledger.filter((l) => l.entryType === 'expense').reduce((s, x) => s + x.amountEtb, 0);
  const totalSaving = ledger.filter((l) => l.entryType === 'saving').reduce((s, x) => s + x.amountEtb, 0);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
              <Compass className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="break-words">MY LIFE TRANSFORMATION CENTER (v4.0)</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Skills, 90-day roadmap, business starter, financial literacy ledger, cooperatives, mentors, document templates & real opportunity links — zero fake promises.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate('ethio-job-radar')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">
              Open Job Radar X
            </button>
            <button type="button" onClick={() => onNavigate('xbusiness')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-950 dark:border-slate-700 dark:text-slate-100">
              Open X-BUSINESS 2.0
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {([
          ['center', 'My 90-Day Roadmap', Compass],
          ['academy', 'Skill Academy (16)', GraduationCap],
          ['starter', 'One-Person Starter', BookOpen],
          ['finance', 'Financial Literacy', Calculator],
          ['community', 'Coops & Mentors', Users],
          ['documents', 'Document Studio', FileText],
          ['readiness', 'Global Test Report', ShieldCheck],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => { setTab(id); setNotice(''); }}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
              tab === id
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{notice}</span>
        </div>
      )}

      {tab === 'center' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!authToken) { onRequireAuth(); return; }
              const res = await fetch('/api/life-engine/roadmap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ interests, existingSkills: skills, goalStatement: goal }),
              });
              if (res.ok) {
                const d = await res.json();
                setRoadmap(d.roadmap);
                setNotice('Personalized 90-day development roadmap saved.');
              }
            }}
            className="grid gap-3 sm:grid-cols-2"
          >
            <input value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="Your interests" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Existing skills" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Main career or business goal" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white sm:col-span-2 sm:w-fit">Generate / Save 90-Day Roadmap</button>
          </form>
          {roadmap && (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {roadmap.plan90Days.map((p) => (
                <div key={p.dayRange} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-400">{p.dayRange}</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-950 dark:text-white">{p.title}</p>
                  <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-300">{p.focus}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'academy' && (
        <div className="grid gap-3 md:grid-cols-2">
          {SKILL_TO_INCOME_TRACKS.map((track) => {
            const enr = enrollments.find((e) => e.trackId === track.id);
            const pct = enr?.progressPct || 0;
            return (
              <div key={track.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-slate-950 dark:text-white">{track.title}</p>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">{track.titleOm} · {track.category}</p>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums text-emerald-800 dark:text-emerald-400">{pct}%</span>
                </div>
                <div className="space-y-1.5">
                  {track.lessons.map((les) => {
                    const done = enr?.completedLessons.includes(les.id) || false;
                    return (
                      <label key={les.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-800 dark:bg-slate-950">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={async () => {
                            if (!authToken) { onRequireAuth(); return; }
                            const res = await fetch('/api/life-engine/courses/toggle-lesson', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                              body: JSON.stringify({ trackId: track.id, lessonId: les.id }),
                            });
                            if (res.ok) await loadState();
                          }}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-bold text-slate-950 dark:text-slate-100">{les.title} ({les.level})</span>
                          <br />
                          <span className="text-slate-700 dark:text-slate-300">{les.exercise}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'starter' && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
            Youth & Women Safety: Educational pathways are age-appropriate. No expensive equipment required to start planning.
          </p>
          {ONE_PERSON_BUSINESS_STARTER_STEPS.map((step) => (
            <p key={step} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs font-bold text-slate-950 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100">
              {step}
            </p>
          ))}
        </div>
      )}

      {tab === 'finance' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
              <p className="text-[11px] font-bold uppercase text-emerald-900 dark:text-emerald-300">Recorded Income</p>
              <p className="font-mono text-xl font-extrabold tabular-nums text-emerald-950 dark:text-white">{totalIncome.toLocaleString()} ETB</p>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-800 dark:bg-rose-950/40">
              <p className="text-[11px] font-bold uppercase text-rose-900 dark:text-rose-300">Recorded Expenses</p>
              <p className="font-mono text-xl font-extrabold tabular-nums text-rose-950 dark:text-white">{totalExpense.toLocaleString()} ETB</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">Net / Savings</p>
              <p className="font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-white">{(totalIncome - totalExpense + totalSaving).toLocaleString()} ETB</p>
            </div>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!authToken) { onRequireAuth(); return; }
              const res = await fetch('/api/life-engine/ledger', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ entryType: ledType, category: ledCat, amountEtb: Number(ledAmt) }),
              });
              if (res.ok) { setLedAmt(''); setNotice('Ledger entry recorded from real input.'); await loadState(); }
            }}
            className="grid gap-3 sm:grid-cols-3"
          >
            <select value={ledType} onChange={(e) => setLedType(e.target.value as typeof ledType)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
              <option value="income">Income</option>
              <option value="expense">Expense</option>
              <option value="saving">Saving</option>
            </select>
            <input value={ledCat} onChange={(e) => setLedCat(e.target.value)} placeholder="Category" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input required type="number" min="0" step="0.01" value={ledAmt} onChange={(e) => setLedAmt(e.target.value)} placeholder="Amount (ETB)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white sm:col-span-3 sm:w-fit">Log Entry</button>
          </form>
        </div>
      )}

      {tab === 'community' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Cooperative & Community Business</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!authToken) { onRequireAuth(); return; }
                const res = await fetch('/api/life-engine/cooperatives', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ name: coopName, sector: coopSector }),
                });
                if (res.ok) { setCoopName(''); setNotice('Cooperative profile created.'); await loadState(); }
              }}
              className="flex flex-wrap gap-2"
            >
              <input required value={coopName} onChange={(e) => setCoopName(e.target.value)} placeholder="Group / Cooperative name" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
              <input value={coopSector} onChange={(e) => setCoopSector(e.target.value)} placeholder="Sector" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
              <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Create</button>
            </form>
            {coops.map((c) => (
              <p key={c.id} className="text-xs font-bold text-slate-900 dark:text-slate-200">{c.name} · {c.sector} ({c.region})</p>
            ))}
          </div>
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">Mentor & Expert Connect</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!authToken) { onRequireAuth(); return; }
                const res = await fetch('/api/life-engine/mentors', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ expertise: mentorExpertise }),
                });
                if (res.ok) { setMentorExpertise(''); setNotice('Self-listed mentor profile saved (unverified).'); await loadState(); }
              }}
              className="flex flex-wrap gap-2"
            >
              <input required value={mentorExpertise} onChange={(e) => setMentorExpertise(e.target.value)} placeholder="Your expertise area" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
              <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">List as Mentor</button>
            </form>
            {mentors.map((m) => (
              <p key={m.id} className="text-xs font-bold text-slate-900 dark:text-slate-200">{m.fullName} · {m.expertise} ({m.verificationStatus})</p>
            ))}
          </div>
        </div>
      )}

      {tab === 'documents' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!authToken) { onRequireAuth(); return; }
              const res = await fetch('/api/life-engine/documents', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ docType, title: docTitle, bodyText: docBody }),
              });
              if (res.ok) { setDocTitle(''); setDocBody(''); setNotice('Document template saved (clearly marked TEMPLATE_DRAFT).'); await loadState(); }
            }}
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <select value={docType} onChange={(e) => setDocType(e.target.value as BusinessDocumentDraft['docType'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
                <option>Business Plan</option>
                <option>Invoice Template</option>
                <option>Receipt Template</option>
                <option>Quotation</option>
                <option>Proposal</option>
                <option>Marketing Plan</option>
                <option>CV Draft</option>
                <option>Cover Letter</option>
                <option>Sales Report</option>
              </select>
              <input required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="Document title" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            </div>
            <textarea required rows={4} value={docBody} onChange={(e) => setDocBody(e.target.value)} placeholder="Draft content..." className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white">Save Template Draft</button>
          </form>
          {docs.map((d) => (
            <div key={d.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{d.title} ({d.docType}) — <span className="font-mono text-xs text-amber-800 dark:text-amber-400">{d.legalLabel}</span></p>
              <p className="mt-1 break-words text-xs text-slate-800 dark:text-slate-300">{d.bodyText.slice(0, 180)}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'readiness' && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {readiness.map((item) => (
            <div key={item.module} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-950 dark:text-white">{item.module}</p>
                <span className="font-mono text-xs font-bold text-emerald-800 dark:text-emerald-400">{item.status}</span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-300">{item.note}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
