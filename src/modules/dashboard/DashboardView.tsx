import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, AtSign, HelpCircle, KeyRound, LifeBuoy, Lock, Plus, ShieldCheck, UserPlus, X } from 'lucide-react';
import type { AuthState, Language, ModuleKey, WorkspaceData } from '../../types/uems.ts';
import type { AuthModalMode } from '../../components/AdminAuthModal.tsx';
import { computeStudentMetrics, formatCurrency } from '../../utils/academicMath.ts';
import { EsnxLogoBanner } from '../../components/EsnxLogoMark.tsx';

interface DashboardViewProps {
  workspace: WorkspaceData;
  lang: Language;
  auth?: AuthState;
  onNavigate: (module: ModuleKey) => void;
  onOpenAuth?: (mode: AuthModalMode) => void;
  onCreateNotice: (payload: {
    title: string;
    category: 'Academic' | 'Finance' | 'Examination' | 'Administration';
    summary: string;
  }) => Promise<boolean>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  lang,
  auth,
  onNavigate,
  onOpenAuth,
  onCreateNotice,
}) => {
  const { t } = useTranslation();
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeCategory, setNoticeCategory] =
    useState<'Academic' | 'Finance' | 'Examination' | 'Administration'>('Administration');
  const [noticeSummary, setNoticeSummary] = useState('');
  const [saving, setSaving] = useState(false);

  const activeStudents = workspace.students.filter(
    (s) => s.status === 'Active' || s.status === 'Probation',
  ).length;
  const activeTeachers = workspace.teachers.filter((t) => t.status === 'Active').length;

  const totalDue = workspace.invoices.reduce((acc, inv) => acc + inv.amountDue, 0);
  const totalPaid = workspace.invoices.reduce((acc, inv) => acc + inv.amountPaid, 0);
  const collectionRate = totalDue > 0 ? Math.round((totalPaid / totalDue) * 100) : 100;

  const latestDate = workspace.attendance.reduce(
    (latest, rec) => (rec.date > latest ? rec.date : latest),
    workspace.attendance[0]?.date || new Date().toISOString().slice(0, 10),
  );
  const todayRecords = workspace.attendance.filter((a) => a.date === latestDate);
  const todayPresent = todayRecords.filter((a) => a.status === 'Present' || a.status === 'Late').length;
  const todayAttendancePct =
    todayRecords.length > 0 ? Math.round((todayPresent / todayRecords.length) * 100) : 100;

  const openJobsCount = workspace.employmentOpportunities.filter((o) => o.status === 'open').length;
  const totalSlots = workspace.employmentOpportunities.reduce((sum, o) => sum + o.slots, 0);
  const pendingServiceReqs = workspace.esnxServiceRequests.filter(
    (r) => r.status === 'submitted' || r.status === 'in_review',
  ).length;

  const regionalCoverage = Array.from(
    new Set([
      ...workspace.schools.map((s) => s.region),
      ...workspace.agriPrices.map((p) => p.region),
    ]),
  ).map((region) => {
    const schoolsInRegion = workspace.schools.filter((s) => s.region === region).length;
    const marketQuotes = workspace.agriPrices.filter((p) => p.region === region).length;
    const openRoles = workspace.employmentOpportunities.filter((o) =>
      o.region.toLowerCase().includes(region.toLowerCase()),
    ).length;
    return { region, schoolsInRegion, marketQuotes, openRoles };
  });

  const overdueInvoices = workspace.invoices.filter((i) => i.status === 'Overdue');
  const lowPerformingStudents = workspace.students.filter((s) => {
    const m = computeStudentMetrics(s.id, workspace.marks, workspace.attendance, workspace.invoices);
    return m.markCount > 0 && m.averagePercent < 65;
  });
  const pendingApprovals = workspace.documentApprovals.filter((a) => a.status === 'pending');

  const priorityItems: {
    id: string;
    title: string;
    detail: string;
    module: ModuleKey;
    tone: 'crimson' | 'amber';
  }[] = [];

  if (pendingServiceReqs > 0) {
    priorityItems.push({
      id: 'alert-esnx-req',
      title: `${pendingServiceReqs} ${t('dashboard.serviceReqAlert')}`,
      detail: t('dashboard.humanOversightNote'),
      module: 'national-services',
      tone: 'amber',
    });
  }
  if (workspace.agriAdvisories.some((a) => a.severity === 'urgent')) {
    const urgent = workspace.agriAdvisories.find((a) => a.severity === 'urgent')!;
    priorityItems.push({
      id: 'alert-agri-urgent',
      title: `${t('common.warning')} (${t('common.demoData')}): ${urgent.title}`,
      detail: `${urgent.region} · ${urgent.cropFocus}`,
      module: 'agriculture',
      tone: 'crimson',
    });
  }
  if (overdueInvoices.length > 0) {
    const overdueSum = overdueInvoices.reduce((s, i) => s + (i.amountDue - i.amountPaid), 0);
    priorityItems.push({
      id: 'alert-overdue',
      title: `${overdueInvoices.length} ${t('dashboard.overdueAccounts')}`,
      detail: `${formatCurrency(overdueSum)} ${t('dashboard.pendingSettlement')}`,
      module: 'finance',
      tone: 'crimson',
    });
  }
  if (lowPerformingStudents.length > 0) {
    priorityItems.push({
      id: 'alert-academic',
      title:
        lang === 'om'
          ? `Barattoota ${lowPerformingStudents.length} qabxiin gadi aanaa (<65%)`
          : lang === 'am'
            ? `${lowPerformingStudents.length} ተማሪዎች ከ65% በታች ውጤት አስመዝግበዋል`
            : `${lowPerformingStudents.length} student(s) below 65% mark average`,
      detail: lowPerformingStudents.map((s) => s.fullName).join(', '),
      module: 'academic-records',
      tone: 'amber',
    });
  }
  if (pendingApprovals.length > 0) {
    priorityItems.push({
      id: 'alert-approvals',
      title:
        lang === 'om'
          ? `Mirkaneessi sanadootaa UEMS X ${pendingApprovals.length} eeggachaa jira`
          : lang === 'am'
            ? `${pendingApprovals.length} የUEMS X ሰነድ ማረጋገጫዎች በመጠባበቅ ላይ`
            : `${pendingApprovals.length} official UEMS X document approval(s) pending`,
      detail: t('common.humanReviewRequired'),
      module: 'security',
      tone: 'amber',
    });
  }

  const handleSubmitNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeSummary.trim()) return;
    setSaving(true);
    const ok = await onCreateNotice({
      title: noticeTitle.trim(),
      category: noticeCategory,
      summary: noticeSummary.trim(),
    });
    setSaving(false);
    if (ok) {
      setNoticeTitle('');
      setNoticeSummary('');
      setShowNoticeForm(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <EsnxLogoBanner className="w-full" fullBleed />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {t('dashboard.phaseTag')}
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {t('dashboard.heroHeading')}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t('dashboard.subtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('global-passport')}
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              {t('nav.global-passport')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai-assistant')}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {t('dashboard.aiDeskBtn')}
            </button>
          </div>
        </div>
      </div>

      {/* Unified Owner Access & Entry Options Card */}
      <section className="rounded-2xl border border-emerald-200/80 bg-white p-4 dark:border-emerald-900/60 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 text-xs border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {auth?.authenticated
                ? lang === 'om'
                  ? 'Wiirtuu Abbaa Appii (Seentaniirtu)'
                  : lang === 'am'
                    ? 'የባለቤት መለያ ማዕከል (ገብተዋል)'
                    : 'Owner Account Hub (Signed In)'
                : lang === 'om'
                  ? 'Filannoo Seensaa Abbaa Appii'
                  : lang === 'am'
                    ? 'የባለቤት መግቢያ አማራጮች'
                    : 'Owner Access & Entry Options'}
            </span>
            <span className="font-mono text-emerald-700 dark:text-emerald-400">
              {auth?.authenticated ? `· ${auth.userName} (${auth.role.replace(/_/g, ' ')})` : `· ${t('dashboard.previewSession')}`}
            </span>
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            {t('common.founderLabel')}:{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">{t('common.founderName')}</span>
          </div>
        </div>

        {onOpenAuth && !auth?.authenticated && (
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              onClick={() => onOpenAuth('password')}
              className="flex items-start gap-3 rounded-xl border border-emerald-600 bg-emerald-600 px-3.5 py-3 text-left text-white transition-colors hover:bg-emerald-500"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {lang === 'om' ? 'Password Qofa' : lang === 'am' ? 'የይለፍ ቃል ብቻ' : 'Password Only'}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-50">
                  {lang === 'om' ? 'Password qofa galchii seeni' : lang === 'am' ? 'በይለፍ ቃል ብቻ ግባ' : 'Quick sign in with password alone'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('username')}
              className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-slate-900 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <AtSign className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {lang === 'om' ? 'Username Qofa' : lang === 'am' ? 'የተጠቃሚ ስም ብቻ' : 'Username Only'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  {lang === 'om' ? 'Username/Email qofa dura galchi' : lang === 'am' ? 'መጀመሪያ የተጠቃሚ ስም አስገባ' : 'Enter username or email separately'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                !auth?.hasOwnerAccount
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-950 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100'
                  : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
              }`}
            >
              <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {!auth?.hasOwnerAccount
                    ? lang === 'om'
                      ? 'Owner Account Uumi'
                      : lang === 'am'
                        ? 'የባለቤት መለያ ፍጠር'
                        : 'Create Owner Account'
                    : lang === 'om'
                      ? 'Account Uumi'
                      : lang === 'am'
                        ? 'መለያ ፍጠር'
                        : 'Create Account'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  {lang === 'om' ? 'Maqaa, email, bilbila & password' : lang === 'am' ? 'ስም፣ ኢሜይል፣ ስልክ እና የይለፍ ቃል' : 'Set up your account & password'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('forgot-password')}
              className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-slate-900 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {lang === 'om' ? 'Password Dagatame' : lang === 'am' ? 'የይለፍ ቃል ረሳሁ' : 'Forgot Password'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  {lang === 'om' ? 'Password qofa haaraatti jijjiiri' : lang === 'am' ? 'የይለፍ ቃል ብቻ ቀይር' : 'Reset password separately'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('forgot-username')}
              className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-slate-900 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {lang === 'om' ? 'Username Dagatame' : lang === 'am' ? 'የተጠቃሚ ስም ረሳሁ' : 'Forgot Username'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  {lang === 'om' ? 'Email/Bilbilaan hint argadhu' : lang === 'am' ? 'በኢሜይል/ስልክ ፍንጭ አግኝ' : 'Find username hint privately'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('recover')}
              className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-slate-900 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {lang === 'om' ? 'Owner Recovery Code' : lang === 'am' ? 'የባለቤት መመለሻ ኮድ' : 'Owner Recovery Code'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  {lang === 'om' ? 'Koodii offline tiin deebi\'ii seeni' : lang === 'am' ? 'በoffline ኮድ ተመልሰው ይግቡ' : 'Offline backup door for owner'}
                </p>
              </div>
            </button>
          </div>
        )}

        {onOpenAuth && auth?.authenticated && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenAuth('change')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
              <span>{lang === 'om' ? 'Username & Password Jijjiiri' : lang === 'am' ? 'መግቢያ ቀይር' : 'Change Login'}</span>
            </button>
            {auth.role === 'national_admin' && (
              <button
                type="button"
                onClick={() => onOpenAuth('security')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <LifeBuoy className="h-3.5 w-3.5" />
                <span>{lang === 'om' ? 'Koodii Recovery & Nageenya' : lang === 'am' ? 'የመመለሻ ኮዶች እና ደህንነት' : 'Recovery Codes & Security'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <UserPlus className="h-3.5 w-3.5 text-emerald-600" />
              <span>{lang === 'om' ? 'Account Haaraa Dabali' : lang === 'am' ? 'አዲስ ተጠቃሚ' : 'Add User'}</span>
            </button>
          </div>
        )}
      </section>

      {/* 4 Main Connected Ecosystem Service Cards */}
      <section aria-label={t('dashboard.fourPillarsTitle')} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('national-id')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.pillar1Title')}</span>
            <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
              {t('faydaAdapter.demoBadge')}
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.nationalIdentities.length}
            <span className="text-sm font-normal text-slate-400"> {t('dashboard.pillar1Unit')}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {t('dashboard.pillar1Desc')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('education-bridge')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.pillar2Title')}</span>
            <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {t('common.liveBridge')}
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.students.length}
            <span className="text-sm font-normal text-slate-400"> {t('dashboard.cardUuidsUnit')}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {workspace.schools.length} {t('uems.nidInstitutions')} · {activeTeachers} {t('nav.teachers')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('global-passport')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.pillar3Title')}</span>
            <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              W3C · QR
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.certificates.length + (workspace.passportPortfolios?.length || 0)}
            <span className="text-sm font-normal text-slate-400"> {t('dashboard.pillar3Unit')}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {(workspace.internationalUniversities || []).length} {t('passport.partnerUniversities')} · {workspace.scholarshipPrograms.length} {t('nav.scholarships')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('smart-call-x')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{t('dashboard.pillar4Title')}</span>
            <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              WebRTC · WS
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {(workspace.callxMessages || []).length}
            <span className="text-sm font-normal text-slate-400"> {t('dashboard.pillar4Unit')}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {(workspace.callxCalls || []).length} {t('callX.callsTab')} · {openJobsCount} {t('nav.employment')} ({totalSlots})
          </p>
        </button>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('dashboard.regionalCoverage')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('dashboard.regionalCoverageSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
            >
              <span>{t('dashboard.detailedAnalytics')}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-4">{t('dashboard.colRegion')}</th>
                  <th className="py-2 pr-4 text-right">{t('dashboard.colInstitutions')}</th>
                  <th className="py-2 pr-4 text-right">{t('dashboard.colAgriMarkets')}</th>
                  <th className="py-2 text-right">{t('dashboard.colJobPrograms')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {regionalCoverage.map((row) => (
                  <tr key={row.region}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{row.region}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {row.schoolsInRegion}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {row.marketQuotes}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {row.openRoles}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs dark:border-slate-800 sm:grid-cols-4">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t('dashboard.activeStudents')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {activeStudents}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t('dashboard.feeCollection')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {collectionRate}%
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t('dashboard.qrCertificates')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {workspace.certificates.length}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t('dashboard.openNotices')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {workspace.notices.length}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t('dashboard.smartAlerts')}</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t('dashboard.smartAlertsSub')}
            </p>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {priorityItems.length === 0 ? (
              <p className="py-6 text-sm text-slate-500 dark:text-slate-400">{t('dashboard.noAlerts')}</p>
            ) : (
              priorityItems.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-4 py-3.5 first:pt-1 last:pb-1">
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        item.tone === 'crimson'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400">{item.detail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.module)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <span>{t('common.open')}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('dashboard.recentNotices')} ({workspace.notices.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t('dashboard.noticesSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNoticeForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {showNoticeForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showNoticeForm ? t('common.cancel') : t('dashboard.postNotice')}</span>
          </button>
        </div>

        {showNoticeForm && (
          <form
            onSubmit={handleSubmitNotice}
            className="mt-4 grid grid-cols-1 gap-3 border-b border-slate-100 pb-5 dark:border-slate-800 md:grid-cols-12"
          >
            <input
              type="text"
              required
              value={noticeTitle}
              onChange={(e) => setNoticeTitle(e.target.value)}
              placeholder={t('dashboard.headlinePlaceholder')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-5"
            />
            <select
              value={noticeCategory}
              onChange={(e) => setNoticeCategory(e.target.value as typeof noticeCategory)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-3"
            >
              <option value="Administration">Administration</option>
              <option value="Academic">Academic</option>
              <option value="Examination">Examination</option>
              <option value="Finance">Finance</option>
            </select>
            <input
              type="text"
              required
              value={noticeSummary}
              onChange={(e) => setNoticeSummary(e.target.value)}
              placeholder={t('dashboard.summaryPlaceholder')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-3"
            />
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 md:col-span-1 whitespace-nowrap shrink-0"
            >
              {t('common.save')}
            </button>
          </form>
        )}

        <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {workspace.notices.map((notice) => (
            <article key={notice.id} className="py-4 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-blue-700 dark:text-blue-400">{notice.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{notice.date}</span>
                <span aria-hidden="true">·</span>
                <span>{notice.author}</span>
              </div>
              <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{notice.title}</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{notice.summary}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
