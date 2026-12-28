import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  Globe2,
  PhoneCall,
  Plus,
  Printer,
  Radar,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  StaffWarningLetter,
  SupervisorEvaluationRecord,
  WarningLevel,
  WorkPlanCadence,
  WorkPlanRecord,
  WorkReportRecord,
} from '../../types/operationsRadar.ts';
import type { ModuleKey } from '../../types/uems.ts';
import {
  AddisAbabaCrestSvg,
  AddisAbabaOfficialSealSvg,
  AddisAbabaWatermarkSvg,
  SignatureInkSvg,
} from '../../components/AddisAbabaEducationCrest.tsx';

interface WorkAnalyticsResponse {
  summary: {
    totalPlans: number;
    completedPlans: number;
    delayedPlans: number;
    avgPlanProgress: number;
    totalReports: number;
    submittedReports: number;
    approvedReports: number;
    avgReportCompletion: number;
    totalEvaluations: number;
    avgEvalScore: number;
    totalWarnings: number;
    unacknowledgedWarnings: number;
    activeRadarIncidents: number;
    liveConferences: number;
  };
  bySector: Array<{ sector: string; plans: number; reports: number; avgCompletion: number }>;
}

interface WorkReportsHubViewProps {
  token: string | null;
  userRole: string;
  userName: string;
  onNavigate?: (mod: ModuleKey) => void;
  onRequestAuth?: () => void;
}

const SECTORS = [
  'Education & UEMS X',
  'Agriculture & Food Security',
  'Business & Investment',
  'Citizen Services',
  'Digital Identity & Verification',
  'Financial Services',
  'Healthcare & Medical Services',
  'Innovation & Technology Hub',
  'Justice & Legal Information',
  'Smart City & Urban Development',
  'Transportation & Logistics',
  'Utilities & Energy Services',
  'Water & Environmental Protection',
];

const CADENCE_LABELS: Record<WorkPlanCadence, string> = {
  annual: 'Annual (Waggaa)',
  quarterly: 'Quarterly (Kurmaanaa)',
  monthly: "Monthly (Ji'aa)",
  weekly: 'Weekly (Torbee)',
  daily: 'Daily (Guyyaa)',
};

const WARNING_LABELS: Record<WarningLevel, string> = {
  verbal_notice: 'Verbal Caution Notice',
  first_written: '1st Written Warning',
  final_warning: 'Final Warning Letter',
  show_cause: 'Show-Cause Notice',
};

const SUPERVISOR_ROLES = new Set([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
  'dean',
  'department_head',
]);

export const WorkReportsHubView: React.FC<WorkReportsHubViewProps> = ({
  token,
  userRole,
  userName,
  onNavigate,
  onRequestAuth,
}) => {
  const [tab, setTab] = useState<'analytics' | 'plans' | 'reports' | 'evaluations' | 'warnings'>('analytics');
  const [analytics, setAnalytics] = useState<WorkAnalyticsResponse | null>(null);
  const [plans, setPlans] = useState<WorkPlanRecord[]>([]);
  const [reports, setReports] = useState<WorkReportRecord[]>([]);
  const [evaluations, setEvaluations] = useState<SupervisorEvaluationRecord[]>([]);
  const [warnings, setWarnings] = useState<StaffWarningLetter[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [printWarning, setPrintWarning] = useState<StaffWarningLetter | null>(null);

  // Plan form
  const [planCadence, setPlanCadence] = useState<WorkPlanCadence>('weekly');
  const [planSector, setPlanSector] = useState(SECTORS[0]);
  const [planDept, setPlanDept] = useState('Operations');
  const [planPeriod, setPlanPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [planTitle, setPlanTitle] = useState('');
  const [planObjectives, setPlanObjectives] = useState('');
  const [planTarget, setPlanTarget] = useState('');
  const [planDueDate, setPlanDueDate] = useState(new Date().toISOString().slice(0, 10));

  // Report form
  const [repCadence, setRepCadence] = useState<WorkPlanCadence>('daily');
  const [repSector, setRepSector] = useState(SECTORS[0]);
  const [repDept, setRepDept] = useState('Operations');
  const [repLinkedPlan, setRepLinkedPlan] = useState('');
  const [repTitle, setRepTitle] = useState('');
  const [repSummary, setRepSummary] = useState('');
  const [repOutcomes, setRepOutcomes] = useState('');
  const [repChallenges, setRepChallenges] = useState('');
  const [repNextStep, setRepNextStep] = useState('');
  const [repPct, setRepPct] = useState(100);
  const [repPersons, setRepPersons] = useState('');
  const [repInstitutions, setRepInstitutions] = useState('');

  // Evaluation form
  const [evName, setEvName] = useState('');
  const [evIdCode, setEvIdCode] = useState('');
  const [evSector, setEvSector] = useState(SECTORS[0]);
  const [evQuality, setEvQuality] = useState(85);
  const [evSpeed, setEvSpeed] = useState(85);
  const [evAttendance, setEvAttendance] = useState(90);
  const [evAccountability, setEvAccountability] = useState(85);
  const [evStrengths, setEvStrengths] = useState('');
  const [evGaps, setEvGaps] = useState('');
  const [evRecommendation, setEvRecommendation] = useState('');

  // Warning Letter form
  const [wrName, setWrName] = useState('');
  const [wrIdCode, setWrIdCode] = useState('');
  const [wrSector, setWrSector] = useState(SECTORS[0]);
  const [wrLevel, setWrLevel] = useState<WarningLevel>('first_written');
  const [wrSubject, setWrSubject] = useState('');
  const [wrReason, setWrReason] = useState('');
  const [wrEvidence, setWrEvidence] = useState('');
  const [wrAction, setWrAction] = useState('');
  const [wrDeadline, setWrDeadline] = useState(new Date().toISOString().slice(0, 10));

  const isSupervisor = SUPERVISOR_ROLES.has(userRole);

  const headers = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const loadAll = useCallback(async () => {
    if (!token) return;
    try {
      const [aRes, pRes, rRes, eRes, wRes] = await Promise.all([
        fetch('/api/work-analytics', { headers: headers() }),
        fetch('/api/work-plans', { headers: headers() }),
        fetch('/api/work-reports', { headers: headers() }),
        fetch('/api/supervisor-evaluations', { headers: headers() }),
        fetch('/api/staff-warnings', { headers: headers() }),
      ]);
      if (aRes.ok) setAnalytics((await aRes.json()) as WorkAnalyticsResponse);
      if (pRes.ok) setPlans(((await pRes.json()).plans || []) as WorkPlanRecord[]);
      if (rRes.ok) setReports(((await rRes.json()).reports || []) as WorkReportRecord[]);
      if (eRes.ok) setEvaluations(((await eRes.json()).evaluations || []) as SupervisorEvaluationRecord[]);
      if (wRes.ok) setWarnings(((await wRes.json()).warnings || []) as StaffWarningLetter[]);
    } catch {
      // ignore transient network errors
    }
  }, [headers, token]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const clean = () => document.body.classList.remove('printing-certificate-modal');
    window.addEventListener('afterprint', clean);
    return () => {
      window.removeEventListener('afterprint', clean);
      clean();
    };
  }, []);

  const triggerPrintWarning = () => {
    document.body.classList.add('printing-certificate-modal');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => document.body.classList.remove('printing-certificate-modal'), 600);
    }, 80);
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/work-plans', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          cadence: planCadence,
          sector: planSector,
          department: planDept,
          periodLabel: planPeriod,
          title: planTitle,
          objectives: planObjectives,
          targetMetric: planTarget,
          dueDate: planDueDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) setNotice({ ok: false, text: data.error || 'Could not save work plan.' });
      else {
        setNotice({ ok: true, text: `${CADENCE_LABELS[planCadence]} saved and routed to Admin.` });
        setPlanTitle('');
        setPlanObjectives('');
        setPlanTarget('');
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePlanProgress = async (planId: string, progressPct: number) => {
    if (!token) return;
    const res = await fetch(`/api/work-plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({ progressPct }),
    });
    if (res.ok) await loadAll();
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/work-reports', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          cadence: repCadence,
          sector: repSector,
          department: repDept,
          linkedPlanId: repLinkedPlan || undefined,
          title: repTitle,
          completedWorkSummary: repSummary,
          outcomesAndEvidence: repOutcomes,
          challenges: repChallenges,
          nextStepPlan: repNextStep,
          completionPct: repPct,
          authorizedPersons: repPersons,
          authorizedInstitutions: repInstitutions,
        }),
      });
      const data = await res.json();
      if (!res.ok) setNotice({ ok: false, text: data.error || 'Could not submit report.' });
      else {
        setNotice({
          ok: true,
          text: `Report ${data.report.reportNumber} delivered directly to Admin and all authorized recipients.`,
        });
        setRepTitle('');
        setRepSummary('');
        setRepOutcomes('');
        setRepChallenges('');
        setRepNextStep('');
        setRepPersons('');
        setRepInstitutions('');
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReviewReport = async (id: string, status: 'approved' | 'needs_improvement') => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/work-reports/${encodeURIComponent(id)}/review`, {
        method: 'PATCH',
        headers: headers(),
        body: JSON.stringify({
          status,
          supervisorScore: status === 'approved' ? 92 : 55,
          supervisorFeedback:
            status === 'approved'
              ? `Verified and approved remotely by ${userName}.`
              : `Please address missing deliverables and resubmit.`,
        }),
      });
      if (res.ok) {
        setNotice({ ok: true, text: `Report marked as ${status.replace(/_/g, ' ')}.` });
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/supervisor-evaluations', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          employeeName: evName,
          employeeIdCode: evIdCode,
          sector: evSector,
          qualityScore: evQuality,
          speedScore: evSpeed,
          attendanceScore: evAttendance,
          accountabilityScore: evAccountability,
          strengths: evStrengths,
          gaps: evGaps,
          recommendation: evRecommendation,
        }),
      });
      const data = await res.json();
      if (!res.ok) setNotice({ ok: false, text: data.error || 'Could not save evaluation.' });
      else {
        setNotice({
          ok: true,
          text: `Saved remote evaluation for ${evName}: ${data.evaluation.overallScore}/100.`,
        });
        setEvName('');
        setEvIdCode('');
        setEvStrengths('');
        setEvGaps('');
        setEvRecommendation('');
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleIssueWarning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/staff-warnings', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          employeeName: wrName,
          employeeIdCode: wrIdCode,
          sector: wrSector,
          level: wrLevel,
          subject: wrSubject,
          reason: wrReason,
          negligenceEvidence: wrEvidence,
          correctiveActionRequired: wrAction,
          deadlineDate: wrDeadline,
        }),
      });
      const data = await res.json();
      if (!res.ok) setNotice({ ok: false, text: data.error || 'Could not issue warning letter.' });
      else {
        setNotice({
          ok: true,
          text: `Official warning ${data.warning.referenceNumber} issued and logged.`,
        });
        setPrintWarning(data.warning as StaffWarningLetter);
        setWrName('');
        setWrIdCode('');
        setWrSubject('');
        setWrReason('');
        setWrEvidence('');
        setWrAction('');
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAckWarning = async (id: string) => {
    if (!token) return;
    const res = await fetch(`/api/staff-warnings/${encodeURIComponent(id)}/acknowledge`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ employeeResponse: 'Received and acknowledged.' }),
    });
    if (res.ok) await loadAll();
  };

  const s = analytics?.summary;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="overflow-hidden rounded-2xl border border-[#0b2d82]/30 bg-gradient-to-br from-[#0b2d82] via-[#103766] to-[#065f46] p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-amber-200 uppercase">
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Cross-Sector Work Plans · Direct Reports · Remote Supervision</span>
            </div>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight">
              Work Reports, Supervision &amp; Warning Letters
            </h2>
            <p className="mt-1 text-xs text-blue-100/90 sm:text-sm">
              Annual, quarterly, monthly, weekly, and daily plans routed directly to Admin and
              authorized supervisors — with remote competency evaluation, cross-sector analytics,
              and printable official warning letters.
            </p>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('smart-call-x')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-300 px-3.5 py-2 text-xs font-extrabold text-[#0b2d82] hover:bg-amber-200"
              >
                <Globe2 className="h-3.5 w-3.5" />
                <span>Conferences &amp; Calls</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('radar-security')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
              >
                <Radar className="h-3.5 w-3.5" />
                <span>Open Radar</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {!token && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <span>Sign in to save work plans, submit reports directly to Admin, evaluate staff, or issue warning letters.</span>
          {onRequestAuth && (
            <button
              type="button"
              onClick={onRequestAuth}
              className="rounded-lg bg-[#0b2d82] px-3 py-1.5 font-bold text-white"
            >
              Sign In
            </button>
          )}
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            notice.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        {[
          { id: 'analytics', label: 'Analytics', icon: BarChart3 },
          { id: 'plans', label: 'Work Plans (Annual → Daily)', icon: ClipboardCheck },
          { id: 'reports', label: 'Direct Work Reports', icon: Send },
          { id: 'evaluations', label: 'Supervisor Evaluation', icon: UserCheck },
          { id: 'warnings', label: 'Warning Letters', icon: FileWarning },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#0b2d82] text-white'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Work Plans', value: s?.totalPlans ?? 0, sub: `${s?.avgPlanProgress ?? 0}% avg` },
              { label: 'Reports Sent', value: s?.totalReports ?? 0, sub: `${s?.approvedReports ?? 0} approved` },
              { label: 'Avg Completion', value: `${s?.avgReportCompletion ?? 0}%`, sub: 'all sectors' },
              { label: 'Evaluations', value: s?.totalEvaluations ?? 0, sub: `${s?.avgEvalScore ?? 0}/100 avg` },
              { label: 'Warnings Issued', value: s?.totalWarnings ?? 0, sub: `${s?.unacknowledgedWarnings ?? 0} pending` },
              { label: 'Active Radar', value: s?.activeRadarIncidents ?? 0, sub: `${s?.liveConferences ?? 0} live conf` },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="text-[11px] font-semibold text-slate-500">{card.label}</div>
                <div className="mt-1 font-mono text-2xl font-extrabold text-[#0b2d82] tabular-nums dark:text-blue-300">
                  {card.value}
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400">{card.sub}</div>
              </div>
            ))}
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Cross-Sector Productivity Breakdown
            </h3>
            {analytics && analytics.bySector.length > 0 ? (
              <div className="mt-3 space-y-2.5">
                {analytics.bySector.map((sec) => (
                  <div key={sec.sector} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{sec.sector}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {sec.plans} plans · {sec.reports} reports · {sec.avgCompletion}%
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0b2d82] to-emerald-500"
                        style={{ width: `${Math.min(100, sec.avgCompletion)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                Create a work plan or submit a work report to populate live cross-sector performance bars.
              </p>
            )}
          </section>
        </div>
      )}

      {/* WORK PLANS */}
      {tab === 'plans' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleCreatePlan}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0b2d82] dark:text-blue-300">
              <Plus className="h-4 w-4" />
              <span>Create Employee Work Plan</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={planCadence}
                onChange={(e) => setPlanCadence(e.target.value as WorkPlanCadence)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(CADENCE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={planSector}
                onChange={(e) => setPlanSector(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {SECTORS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                value={planDept}
                onChange={(e) => setPlanDept(e.target.value)}
                placeholder="Department"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={planPeriod}
                onChange={(e) => setPlanPeriod(e.target.value)}
                placeholder="Period"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="date"
                value={planDueDate}
                onChange={(e) => setPlanDueDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <input
              required
              value={planTitle}
              onChange={(e) => setPlanTitle(e.target.value)}
              placeholder="Work plan title..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              required
              rows={3}
              value={planObjectives}
              onChange={(e) => setPlanObjectives(e.target.value)}
              placeholder="Key objectives & deliverables..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={planTarget}
              onChange={(e) => setPlanTarget(e.target.value)}
              placeholder="Measurable target (e.g. 100% reports on time)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#0b2d82] py-2.5 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
            >
              Save Work Plan
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {plans.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No work plans saved yet. Add annual, quarterly, monthly, weekly, or daily plans.
              </div>
            ) : (
              plans.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{p.title}</span>
                    <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0b2d82] uppercase">
                      {p.cadence} · {p.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{p.objectives}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {p.employeeName} · {p.sector} · Due {p.dueDate}
                  </p>
                  <div className="mt-2.5 flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={p.progressPct}
                      onChange={(e) => void handleUpdatePlanProgress(p.id, Number(e.target.value))}
                      className="flex-1 accent-[#0b2d82]"
                    />
                    <span className="w-10 text-right font-mono font-bold text-emerald-700">
                      {p.progressPct}%
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* DIRECT WORK REPORTS */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleSubmitReport}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0b2d82] dark:text-blue-300">
              <Send className="h-4 w-4" />
              <span>Save &amp; Route Work Report to Admin</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={repCadence}
                onChange={(e) => setRepCadence(e.target.value as WorkPlanCadence)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(CADENCE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={repSector}
                onChange={(e) => setRepSector(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {SECTORS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={repDept}
                onChange={(e) => setRepDept(e.target.value)}
                placeholder="Department / Office"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={repLinkedPlan}
                onChange={(e) => setRepLinkedPlan(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">Link plan (optional)</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.cadence}] {p.title}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={repTitle}
              onChange={(e) => setRepTitle(e.target.value)}
              placeholder="Report title..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              required
              rows={3}
              value={repSummary}
              onChange={(e) => setRepSummary(e.target.value)}
              placeholder="Describe all completed work..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={repOutcomes}
              onChange={(e) => setRepOutcomes(e.target.value)}
              placeholder="Results / evidence link / receipt"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={repChallenges}
                onChange={(e) => setRepChallenges(e.target.value)}
                placeholder="Challenges (optional)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={repNextStep}
                onChange={(e) => setRepNextStep(e.target.value)}
                placeholder="Next step (optional)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={repPersons}
                onChange={(e) => setRepPersons(e.target.value)}
                placeholder="Authorized persons (comma-separated)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={repInstitutions}
                onChange={(e) => setRepInstitutions(e.target.value)}
                placeholder="Institutions / offices (comma-separated)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <label className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Completion:</span>
              <input
                type="range"
                min={0}
                max={100}
                value={repPct}
                onChange={(e) => setRepPct(Number(e.target.value))}
                className="flex-1 accent-emerald-600"
              />
              <span className="font-mono font-bold text-emerald-700">{repPct}%</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Save &amp; Send Directly to Admin &amp; Recipients
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {reports.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No work reports submitted yet.
              </div>
            ) : (
              reports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {r.title}{' '}
                      <span className="font-mono text-[10px] text-slate-500">({r.reportNumber})</span>
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        r.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-800'
                          : r.status === 'needs_improvement'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-blue-50 text-[#0b2d82]'
                      }`}
                    >
                      {r.status.replace(/_/g, ' ')} · {r.completionPct}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-slate-700 dark:text-slate-300">{r.completedWorkSummary}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    By {r.employeeName} · {r.sector} ({r.cadence}) · Routed to:{' '}
                    {r.forwardedTo.join(', ')}
                  </p>
                  {r.supervisorFeedback && (
                    <p className="mt-1.5 rounded bg-blue-50 px-2 py-1 text-[10px] text-[#0b2d82]">
                      Supervisor: {r.supervisorFeedback} ({r.supervisorScore ?? '—'}/100)
                    </p>
                  )}
                  {isSupervisor && r.status === 'submitted' && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleReviewReport(r.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Approve &amp; Verify</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewReport(r.id, 'needs_improvement')}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        <span>Request Improvement</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUPERVISOR EVALUATION */}
      {tab === 'evaluations' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleCreateEvaluation}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0b2d82] dark:text-blue-300">
              <UserCheck className="h-4 w-4" />
              <span>Remote Supervisor Competency Evaluation</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={evName}
                onChange={(e) => setEvName(e.target.value)}
                placeholder="Employee full name"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={evIdCode}
                onChange={(e) => setEvIdCode(e.target.value)}
                placeholder="Employee ID code"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <select
              value={evSector}
              onChange={(e) => setEvSector(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {SECTORS.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
            {[
              { label: 'Work Quality', val: evQuality, set: setEvQuality },
              { label: 'Speed & Delivery', val: evSpeed, set: setEvSpeed },
              { label: 'Attendance & Punctuality', val: evAttendance, set: setEvAttendance },
              { label: 'Accountability', val: evAccountability, set: setEvAccountability },
            ].map((m) => (
              <label key={m.label} className="flex items-center gap-2 text-xs">
                <span className="w-36 text-slate-600 dark:text-slate-300">{m.label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={m.val}
                  onChange={(e) => m.set(Number(e.target.value))}
                  className="flex-1 accent-[#0b2d82]"
                />
                <span className="w-8 text-right font-mono font-bold">{m.val}</span>
              </label>
            ))}
            <textarea
              rows={2}
              value={evStrengths}
              onChange={(e) => setEvStrengths(e.target.value)}
              placeholder="Strengths observed..."
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={2}
              value={evGaps}
              onChange={(e) => setEvGaps(e.target.value)}
              placeholder="Performance gaps / delays..."
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={evRecommendation}
              onChange={(e) => setEvRecommendation(e.target.value)}
              placeholder="Supervisor recommendation..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy || !isSupervisor}
              className="w-full rounded-lg bg-[#0b2d82] py-2.5 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
            >
              {isSupervisor ? 'Submit Evaluation' : 'Supervisor / Admin Role Required'}
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {evaluations.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No supervisor evaluations logged yet.
              </div>
            ) : (
              evaluations.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {ev.employeeName} {ev.employeeIdCode ? `(${ev.employeeIdCode})` : ''}
                    </span>
                    <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-800">
                      {ev.overallScore}/100 · {ev.rating.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {ev.sector} · Evaluated by {ev.evaluatorName} · Quality {ev.qualityScore} · Speed{' '}
                    {ev.speedScore} · Attendance {ev.attendanceScore} · Accountability {ev.accountabilityScore}
                  </p>
                  <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                    <strong>Strengths:</strong> {ev.strengths} | <strong>Gaps:</strong> {ev.gaps}
                  </p>
                  <p className="mt-1 text-[#0b2d82] dark:text-blue-300">
                    <strong>Recommendation:</strong> {ev.recommendation}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* OFFICIAL WARNING LETTERS */}
      {tab === 'warnings' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleIssueWarning}
            className="space-y-3 rounded-xl border border-red-200 bg-white p-4 lg:col-span-5 dark:border-red-900/60 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-800 dark:text-red-300">
              <FileWarning className="h-4 w-4" />
              <span>Issue Official Warning / Caution Letter</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={wrName}
                onChange={(e) => setWrName(e.target.value)}
                placeholder="Employee full name"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={wrIdCode}
                onChange={(e) => setWrIdCode(e.target.value)}
                placeholder="Employee ID code"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={wrLevel}
                onChange={(e) => setWrLevel(e.target.value as WarningLevel)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(WARNING_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={wrSector}
                onChange={(e) => setWrSector(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {SECTORS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>
            <input
              value={wrSubject}
              onChange={(e) => setWrSubject(e.target.value)}
              placeholder="Subject line..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              required
              rows={3}
              value={wrReason}
              onChange={(e) => setWrReason(e.target.value)}
              placeholder="Reason for negligence / missed duty caution..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={wrEvidence}
              onChange={(e) => setWrEvidence(e.target.value)}
              placeholder="Observed evidence / missed dates"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={wrAction}
              onChange={(e) => setWrAction(e.target.value)}
              placeholder="Required corrective action"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <label className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Corrective Deadline</span>
              <input
                type="date"
                value={wrDeadline}
                onChange={(e) => setWrDeadline(e.target.value)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <button
              type="submit"
              disabled={busy || !isSupervisor}
              className="w-full rounded-lg bg-red-700 py-2.5 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {isSupervisor ? 'Issue & Open Printable Letter' : 'Supervisor / Admin Role Required'}
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {warnings.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No warning or caution letters issued yet.
              </div>
            ) : (
              warnings.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-red-200 bg-white p-4 text-xs dark:border-red-900/50 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-red-900 dark:text-red-300">
                      {w.employeeName} — {WARNING_LABELS[w.level]}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500">
                      {w.referenceNumber}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-slate-800 dark:text-slate-200">{w.subject}</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{w.reason}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Issued by {w.issuedByName} · Deadline {w.deadlineDate} ·{' '}
                    {w.acknowledgedByEmployee ? 'Acknowledged' : 'Awaiting acknowledgement'}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintWarning(w)}
                      className="inline-flex items-center gap-1 rounded-md bg-[#0b2d82] px-2.5 py-1 text-[10px] font-bold text-white"
                    >
                      <Printer className="h-3 w-3" />
                      <span>Preview &amp; Print Letter</span>
                    </button>
                    {!w.acknowledgedByEmployee && (
                      <button
                        type="button"
                        onClick={() => void handleAckWarning(w.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-900"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        <span>Acknowledge Receipt</span>
                      </button>
                    )}
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('smart-call-x')}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-[10px] font-semibold"
                      >
                        <PhoneCall className="h-3 w-3" />
                        <span>Discuss on Call X</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Exact-Shape Printable Warning Letter Modal */}
      {printWarning &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto p-3">
            <div
              className="no-print fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
              onClick={() => setPrintWarning(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-full max-w-3xl flex-col gap-3">
              <div className="no-print flex items-center justify-between rounded-xl bg-slate-900 px-4 py-2.5 text-white">
                <span className="flex items-center gap-2 text-xs font-bold uppercase">
                  <Award className="h-4 w-4 text-amber-300" />
                  Official Warning Letter Preview
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={triggerPrintWarning}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-[#0b2d82]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintWarning(null)}
                    className="rounded-lg border border-slate-600 p-1.5 text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="print-certificate-sheet print-preserve-shape overflow-hidden rounded-xl border-[6px] border-[#0b2d82] bg-[#fcfbf7] p-1.5 text-slate-900">
                <div className="relative border-[3px] border-[#d4a62a] bg-[#fcfbf7] p-6">
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <AddisAbabaWatermarkSvg className="h-72 w-72" opacity={0.075} />
                  </div>
                  <div className="relative z-10 -mx-6 -mt-6 mb-5 flex items-center justify-between border-b-4 border-[#eab308] bg-[#0b2d82] px-6 py-4 text-white">
                    <AddisAbabaCrestSvg className="h-14 w-14 shrink-0" />
                    <div className="flex-1 text-center">
                      <p className="text-[10px] font-bold tracking-widest text-amber-200 uppercase">
                        ETHIOPIA SMART NATIONS X · OFFICIAL GOVERNANCE NOTICE
                      </p>
                      <h2 className="mt-1 font-serif text-xl font-extrabold uppercase">
                        {WARNING_LABELS[printWarning.level]}
                      </h2>
                    </div>
                    <div className="w-14 shrink-0" />
                  </div>

                  <div className="relative z-10 space-y-3 text-xs leading-relaxed">
                    <div className="flex flex-wrap justify-between font-mono text-[11px] font-bold text-[#0b2d82]">
                      <span>Ref: {printWarning.referenceNumber}</span>
                      <span>Date: {printWarning.issuedAt.slice(0, 10)}</span>
                    </div>
                    <p>
                      <strong>To:</strong> {printWarning.employeeName}{' '}
                      {printWarning.employeeIdCode ? `(ID: ${printWarning.employeeIdCode})` : ''}
                      <br />
                      <strong>Sector / Department:</strong> {printWarning.sector} · {printWarning.department}
                    </p>
                    <p className="rounded border border-red-200 bg-red-50/80 px-3 py-2 font-bold text-red-900">
                      Subject: {printWarning.subject}
                    </p>
                    <p>
                      <strong>Reason / Deficiency Observed:</strong> {printWarning.reason}
                    </p>
                    <p>
                      <strong>Evidence:</strong> {printWarning.negligenceEvidence}
                    </p>
                    <p>
                      <strong>Required Corrective Action:</strong> {printWarning.correctiveActionRequired}
                    </p>
                    <p>
                      <strong>Compliance Deadline:</strong>{' '}
                      <span className="font-mono font-bold text-red-800">{printWarning.deadlineDate}</span>
                    </p>

                    <div className="mt-6 flex items-end justify-between border-t border-[#d4a62a] pt-4">
                      <div>
                        <p className="font-mono text-[9px] text-slate-600">
                          SHA-256: {printWarning.verificationHash.slice(0, 28)}...
                        </p>
                        <SignatureInkSvg variant="director" className="mt-2 h-8 w-28" />
                        <p className="text-[10px] font-bold">
                          {printWarning.issuedByName} ({printWarning.issuedByRole})
                        </p>
                      </div>
                      <AddisAbabaOfficialSealSvg
                        schoolCode={printWarning.referenceNumber}
                        className="h-20 w-20"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
