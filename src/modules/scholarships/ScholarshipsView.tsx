import React, { useState } from 'react';
import { Award, CheckCircle2, GraduationCap, PlusCircle, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AuthState,
  ScholarshipApplication,
  ScholarshipProgram,
  Student,
} from '../../types/uems';
import { EDUCATION_LEVELS } from '../../types/uems';

interface ScholarshipsViewProps {
  auth: AuthState;
  students: Student[];
  programs: ScholarshipProgram[];
  applications: ScholarshipApplication[];
  onCreateProgram: (payload: {
    title: string;
    provider: string;
    targetLevel: string;
    awardAmountEtb: number;
    deadline: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onApplyScholarship: (payload: {
    programId: string;
    studentId: string;
    statement: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onReviewApplication: (
    id: string,
    decision: 'approved' | 'rejected',
  ) => Promise<{ ok: boolean; error?: string }>;
  onRequireAuth: () => void;
}

export const ScholarshipsView: React.FC<ScholarshipsViewProps> = ({
  auth,
  students,
  programs,
  applications,
  onCreateProgram,
  onApplyScholarship,
  onReviewApplication,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('Ministry of Education');
  const [targetLevel, setTargetLevel] = useState("Bachelor's Degree");
  const [awardAmountEtb, setAwardAmountEtb] = useState(15000);
  const [deadline, setDeadline] = useState('2026-12-30');

  const [applyProgramId, setApplyProgramId] = useState(programs[0]?.id || '');
  const [applyStudentId, setApplyStudentId] = useState(students[0]?.id || '');
  const [statement, setStatement] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const canManagePrograms = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
    'director',
  ].includes(auth.role);

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onCreateProgram({
      title,
      provider,
      targetLevel,
      awardAmountEtb,
      deadline,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setTitle('');
    setFeedback({ type: 'ok', text: t('common.success') });
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onApplyScholarship({
      programId: applyProgramId,
      studentId: applyStudentId,
      statement,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setStatement('');
    setFeedback({ type: 'ok', text: t('common.success') });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          {t('nav.scholarships')}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('uems.educationBridgeSubtitle')}
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Open Programs */}
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('nav.scholarships')} ({programs.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {programs.map((prog) => (
                <div key={prog.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <GraduationCap className="h-4 w-4 text-emerald-600" />
                      {prog.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {prog.provider} · {prog.targetLevel} · {prog.deadline}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {prog.awardAmountEtb.toLocaleString()} ETB
                    </div>
                    <span className="text-[11px] uppercase text-slate-500">{prog.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Applications */}
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.recordsCount')} ({applications.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {applications.length === 0 ? (
                <div className="p-5 text-sm text-slate-500">{t('common.noData')}</div>
              ) : (
                applications.map((app) => (
                  <div key={app.id} className="space-y-2 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {app.studentName} · <span className="font-normal text-slate-500">{app.programTitle}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {t('uems.averageCol')}: <span className="font-mono tabular-nums">{app.gpaOrAverage}%</span> · {app.submittedAt}
                        </div>
                      </div>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium uppercase ${
                          app.status === 'approved'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : app.status === 'rejected'
                              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {app.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{app.statement}</p>
                    {canManagePrograms && app.status === 'pending' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onReviewApplication(app.id, 'approved')}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t('uems.approveAward')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onReviewApplication(app.id, 'rejected')}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {t('uems.declineAward')}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-5">
          {/* Apply Form */}
          <form
            onSubmit={handleApply}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.scholarshipApplyBtn')}
                </h3>
              </div>
              <select
                value={applyProgramId}
                onChange={(e) => setApplyProgramId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.awardAmountEtb.toLocaleString()} ETB)
                  </option>
                ))}
              </select>
              <select
                value={applyStudentId}
                onChange={(e) => setApplyStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.gradeLevel})
                  </option>
                ))}
              </select>
              <textarea
                rows={3}
                value={statement}
                onChange={(e) => setStatement(e.target.value)}
                placeholder={t('uems.description')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {t('uems.scholarshipApplyBtn')}
              </button>
            </form>

            {/* Create Scholarship Program */}
            {canManagePrograms && (
              <form
                onSubmit={handleCreateProgram}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <PlusCircle className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.scholarshipCreateBtn')}
                  </h3>
                </div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('uems.fullName')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <input
                  type="text"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  placeholder={t('uems.department')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={targetLevel}
                    onChange={(e) => setTargetLevel(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {EDUCATION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={500}
                    value={awardAmountEtb}
                    onChange={(e) => setAwardAmountEtb(Number(e.target.value))}
                    placeholder={t('uems.amountEtb')}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  {t('uems.scholarshipCreateBtn')}
                </button>
              </form>
            )}
        </div>
      </div>
    </div>
  );
};
