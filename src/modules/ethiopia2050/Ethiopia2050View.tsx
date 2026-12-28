import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  FolderKanban,
  Globe,
  MessageSquarePlus,
  Sparkles,
} from 'lucide-react';
import type { AuthState } from '../../types/uems.ts';
import type {
  DevCitizenFeedbackRecord,
  DevGapRecord,
  DevIndicatorRecord,
  DevPerformanceDimension,
  DevProjectRecord,
} from '../../types/behaviourBusiness2050.ts';

interface Props {
  auth: AuthState;
  authToken?: string | null;
  onRequireAuth: () => void;
}

interface Overview2050 {
  masterModules: Array<{ code: string; name: string; summary: string }>;
  indicators: DevIndicatorRecord[];
  gaps: DevGapRecord[];
  projects: Array<DevProjectRecord & { alerts: string[] }>;
  citizenFeedback: DevCitizenFeedbackRecord[];
  performanceDimensions: DevPerformanceDimension[];
  methodologyNotice: string;
}

export const Ethiopia2050View: React.FC<Props> = ({ authToken, onRequireAuth }) => {
  const [tab, setTab] = useState<'modules' | 'indicators' | 'gaps' | 'projects' | 'index' | 'citizen' | 'ai' | 'qc'>('modules');
  const [data, setData] = useState<Overview2050 | null>(null);
  const [qc, setQc] = useState<{ checkedAt: string; checks: Array<{ id: string; name: string; status: string; value: string }> } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Citizen participation
  const [fbText, setFbText] = useState('');
  const [fbLang, setFbLang] = useState<'en' | 'om' | 'am' | 'ti' | 'so' | 'aa'>('om');
  const [fbAnon, setFbAnon] = useState(false);

  // AI Command
  const [aiQ, setAiQ] = useState('Which development sectors currently have verified data vs gaps?');
  const [aiRes, setAiRes] = useState<{ answer: string; confidence: string; humanReviewNotice: string; citations: string[] } | null>(null);

  // Gap entry
  const [gapSector, setGapSector] = useState('Education (M02)');
  const [gapEvidence, setGapEvidence] = useState('');

  const load = useCallback(async () => {
    const [ovRes, qcRes] = await Promise.all([
      fetch('/api/ethiopia2050/overview'),
      fetch('/api/ethiopia2050/quality-control'),
    ]);
    if (ovRes.ok) setData(await ovRes.json());
    if (qcRes.ok) setQc(await qcRes.json());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCitizenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/ethiopia2050/citizen-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: fbText, language: fbLang, anonymous: fbAnon, feedbackType: 'proposal' }),
    });
    if (res.ok) {
      const d = await res.json();
      setFbText('');
      setFeedback(`Submitted! Tracking Code: ${d.feedback.trackingCode}`);
      await load();
    }
  };

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/ethiopia2050/ai-command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: aiQ }),
    });
    if (res.ok) setAiRes(await res.json());
  };

  const handleLogGap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return onRequireAuth();
    const res = await fetch('/api/ethiopia2050/gaps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ sector: gapSector, evidence: gapEvidence, severity: 'high' }),
    });
    if (res.ok) {
      setGapEvidence('');
      setFeedback('Development gap logged for qualified human specialist review.');
      await load();
    }
  };

  if (!data) return <div className="p-8 text-center text-sm text-slate-500">Loading Ethiopia 2050 Ecosystem...</div>;

  return (
    <div className="space-y-6">
      <header className="rounded-xl border border-emerald-800/30 bg-gradient-to-r from-[#0b2d82] via-[#134e4a] to-[#065f46] p-6 text-white">
        <p className="text-xs font-semibold tracking-wider text-[#fde68a] uppercase">
          Ethiopia Smart Nations X · Version X-1.0
        </p>
        <h1 className="mt-1 text-2xl font-bold">National Intelligent Development Ecosystem — Vision 2050</h1>
        <p className="mt-1 max-w-3xl text-xs text-emerald-100">{data.methodologyNotice}</p>
      </header>

      <nav className="flex flex-wrap gap-2">
        {[
          { key: 'modules', label: '17 Master Modules', icon: Globe },
          { key: 'indicators', label: 'National Indicators', icon: BarChart2 },
          { key: 'gaps', label: 'Gap Detection', icon: AlertTriangle },
          { key: 'projects', label: 'Smart Projects', icon: FolderKanban },
          { key: 'index', label: '12-Dim Index', icon: BarChart2 },
          { key: 'citizen', label: 'Citizen Portal', icon: MessageSquarePlus },
          { key: 'ai', label: 'AI Command Centre', icon: Sparkles },
          { key: 'qc', label: 'Quality Control', icon: Activity },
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
        <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4" />
          <span>{feedback}</span>
        </div>
      )}

      {tab === 'modules' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.masterModules.map((m) => (
            <div key={m.code} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <span className="font-mono text-[10px] font-bold text-[#0b2d82]">{m.code}</span>
              <h3 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">{m.name}</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{m.summary}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'indicators' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Sector</th>
                <th className="px-4 py-2.5">Indicator</th>
                <th className="px-4 py-2.5">Verified Value</th>
                <th className="px-4 py-2.5">Source / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.indicators.map((ind) => (
                <tr key={ind.id}>
                  <td className="px-4 py-2.5 font-mono text-[11px]">{ind.sectorCode}</td>
                  <td className="px-4 py-2.5 font-semibold">{ind.indicatorName}</td>
                  <td className="px-4 py-2.5 font-mono font-bold">
                    {ind.verifiedValue === 'DATA NOT AVAILABLE' ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">DATA NOT AVAILABLE</span>
                    ) : (
                      <span className="text-emerald-700">{ind.verifiedValue} {ind.unit}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{ind.dataSource}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'gaps' && (
        <div className="space-y-4">
          <form onSubmit={handleLogGap} className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4">
            <input type="text" value={gapSector} onChange={(e) => setGapSector(e.target.value)} className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <input type="text" required value={gapEvidence} onChange={(e) => setGapEvidence(e.target.value)} placeholder="Verified evidence of development gap..." className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <button type="submit" className="rounded-lg bg-[#0b2d82] px-4 py-1.5 text-xs font-bold text-white">Log Gap</button>
          </form>
          {data.gaps.map((g) => (
            <div key={g.id} className="rounded-xl border border-amber-200 bg-white p-4 text-xs">
              <div className="flex justify-between font-bold">
                <span>{g.gapCode} · {g.sector}</span>
                <span className="uppercase text-amber-800">{g.severity}</span>
              </div>
              <p className="mt-1"><strong>Evidence:</strong> {g.evidence}</p>
              <p className="mt-1 text-slate-700"><strong>Recommended Intervention (Human Review):</strong> {g.recommendedIntervention}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'projects' && (
        <div className="space-y-3">
          {data.projects.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0b2d82]">{p.name}</h3>
                <span className="font-mono">{p.projectCode} · Budget: {p.approvedBudgetEtb.toLocaleString()} ETB</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>Physical Progress: <strong>{p.physicalProgressPct}%</strong></div>
                <div>Financial Progress: <strong>{p.financialProgressPct}%</strong></div>
              </div>
              {p.alerts.length > 0 && (
                <div className="mt-2 space-y-1">
                  {p.alerts.map((al, i) => (
                    <p key={i} className="rounded bg-amber-50 px-2.5 py-1 font-medium text-amber-900">{al}</p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'index' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.performanceDimensions.map((dim) => (
            <div key={dim.code} className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div className="flex justify-between font-bold">
                <span>{dim.code}. {dim.name}</span>
                <span className="font-mono text-[#0b2d82]">{dim.weightPct}%</span>
              </div>
              <p className="mt-1.5 font-mono text-[11px] font-bold text-slate-600">
                {dim.verifiedScore === null ? 'DATA NOT AVAILABLE' : `${dim.verifiedScore}/100`}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">{dim.methodologyNote}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'citizen' && (
        <form onSubmit={handleCitizenSubmit} className="mx-auto max-w-2xl space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs">
          <h3 className="text-sm font-bold text-[#0b2d82]">National Citizen Participation &amp; Feedback Portal</h3>
          <div className="flex flex-wrap items-center gap-3">
            <select value={fbLang} onChange={(e) => setFbLang(e.target.value as typeof fbLang)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <option value="om">Afaan Oromo</option>
              <option value="am">Amharic</option>
              <option value="en">English</option>
              <option value="ti">Tigrinya</option>
              <option value="so">Somali</option>
              <option value="aa">Afar</option>
            </select>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={fbAnon} onChange={(e) => setFbAnon(e.target.checked)} />
              <span>Submit anonymously</span>
            </label>
          </div>
          <textarea rows={3} required value={fbText} onChange={(e) => setFbText(e.target.value)} placeholder="Share a community proposal, public service complaint, or needs assessment..." className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="rounded-lg bg-[#0b2d82] px-5 py-2 font-bold text-white">Submit Feedback</button>
        </form>
      )}

      {tab === 'ai' && (
        <form onSubmit={handleAskAi} className="mx-auto max-w-2xl space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs">
          <h3 className="text-sm font-bold text-[#0b2d82]">Smart Nations AI Command Centre</h3>
          <input type="text" value={aiQ} onChange={(e) => setAiQ(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="rounded-lg bg-[#0b2d82] px-5 py-2 font-bold text-white">Run Evidence-Grounded Brief</button>
          {aiRes && (
            <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-4">
              <pre className="whitespace-pre-wrap font-sans text-xs text-slate-900">{aiRes.answer}</pre>
              <p className="text-[11px] font-semibold text-blue-900">Confidence: {aiRes.confidence}</p>
              <p className="text-[11px] text-slate-600">{aiRes.humanReviewNotice}</p>
            </div>
          )}
        </form>
      )}

      {tab === 'qc' && qc && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 text-xs">
          <h3 className="text-sm font-bold text-[#0b2d82]">Automated Quality Control Audit ({qc.checkedAt.slice(0, 19).replace('T', ' ')})</h3>
          {qc.checks.map((c) => (
            <div key={c.id} className="flex items-center justify-between border-b border-slate-100 py-2">
              <span className="font-medium">{c.name}</span>
              <span className={`font-mono font-bold ${c.status === 'passed' ? 'text-emerald-700' : c.status === 'warning' ? 'text-amber-700' : 'text-blue-700'}`}>
                {c.status.toUpperCase()} — {c.value}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
