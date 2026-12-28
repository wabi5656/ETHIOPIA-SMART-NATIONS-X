import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Printer, X } from 'lucide-react';
import type { SmartMarkRosterRow } from '../../types/smartMarks.ts';

interface ReportCardPayload {
  student?: {
    id: string;
    studentUuid: string;
    studentCode: string;
    fullName: string;
    gender: string;
    gradeLevel: string;
    section: string;
    academicYear: string;
    photoDataUrl?: string;
  };
  school?: {
    name?: string;
    region?: string;
    city?: string;
  };
  academicYear?: string;
  semester?: string;
  rank?: number | null;
  sectionPeerCount?: number;
  summary?: {
    overallTotal?: number | null;
    overallAverage?: number | null;
    overallGrade?: string;
    subjects?: Array<{
      subjectId: string;
      subjectName: string;
      semester1Score?: number | null;
      semester2Score?: number | null;
      averageScore?: number | null;
      letterGrade?: string;
    }>;
  };
  conductGrade?: string;
  teacherComment?: string;
  principalName?: string;
}

interface Props {
  open: boolean;
  student: SmartMarkRosterRow | null;
  schoolName: string;
  academicYear: string;
  semester: string;
  authToken: string | null;
  onClose: () => void;
}

export const PrintableReportCardModal: React.FC<Props> = ({
  open,
  student,
  schoolName,
  academicYear,
  semester,
  authToken,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<ReportCardPayload | null>(null);
  const [teacherComment, setTeacherComment] = useState('Consistent effort and positive classroom participation.');
  const [conductGrade, setConductGrade] = useState('A — Very Good');
  const [principalApproved, setPrincipalApproved] = useState(true);

  useEffect(() => {
    if (!open || !student) return;
    setError('');
    setData(null);
    if (student.teacherComment) setTeacherComment(student.teacherComment);
    if (student.conductGrade) setConductGrade(student.conductGrade);
    if (!authToken) return;

    let cancelled = false;
    setLoading(true);
    const url = `/api/report-cards/${encodeURIComponent(student.studentUuid || student.studentId)}?academicYear=${encodeURIComponent(academicYear)}&semester=${encodeURIComponent(semester)}`;
    fetch(url, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as ReportCardPayload & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not load official report card.');
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to fetch report card.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, student, academicYear, semester, authToken]);

  if (!open || !student) return null;

  const initials = student.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();

  const subjects = data?.summary?.subjects || [];
  const overallAvg = data?.summary?.overallAverage ?? student.average;
  const overallTotal = data?.summary?.overallTotal ?? student.total;
  const overallGrade = data?.summary?.overallGrade || student.letterGrade || '—';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-label="Student Report Card"
    >
      <div className="my-6 w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Top Action Bar (hidden when printing) */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Award className="h-4 w-4 text-emerald-600" />
            <span>Official Student Report Card (A4 / PDF)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Close report card"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="space-y-5 p-6 sm:p-8 text-slate-900 dark:text-slate-100">
          {/* Header */}
          <div className="flex flex-col gap-4 border-b-2 border-emerald-700 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                ETHIOPIA SMART NATIONS X — UEMS X
              </p>
              <h2 className="text-xl font-extrabold tracking-tight">
                {data?.school?.name || schoolName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Academic Year: {academicYear} · {semester}
                {data?.rank ? ` · Rank ${data.rank}/${data.sectionPeerCount || '—'}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {student.photoDataUrl ? (
                <img
                  src={student.photoDataUrl}
                  alt={student.fullName}
                  className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-lg font-extrabold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {initials || 'ST'}
                </div>
              )}
              <div className="text-xs">
                <p className="font-bold text-slate-900 dark:text-white">{student.fullName}</p>
                <p className="font-mono text-slate-600 dark:text-slate-300">{student.studentCode}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  {student.gradeLevel} · Sec {student.section} · {student.gender}
                </p>
              </div>
            </div>
          </div>

          {loading && (
            <p className="text-xs text-slate-500">Loading verified academic transcript…</p>
          )}
          {error && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              {error} — showing active mark list row summary below.
            </p>
          )}

          {/* Subject Results Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <th className="px-3 py-2.5">Subject</th>
                  <th className="px-3 py-2.5 text-right tabular-nums">Semester 1</th>
                  <th className="px-3 py-2.5 text-right tabular-nums">Semester 2</th>
                  <th className="px-3 py-2.5 text-right tabular-nums">Average</th>
                  <th className="px-3 py-2.5 text-center">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {subjects.length > 0 ? (
                  subjects.map((sub) => (
                    <tr key={sub.subjectId}>
                      <td className="px-3 py-2 font-medium">{sub.subjectName}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {sub.semester1Score ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {sub.semester2Score ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                        {sub.averageScore !== null && sub.averageScore !== undefined
                          ? `${sub.averageScore.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-center font-bold">{sub.letterGrade || '—'}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-3 py-3 font-medium">Current Subject Mark</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {semester === 'Semester 1' ? student.total ?? '—' : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {semester === 'Semester 2' ? student.total ?? '—' : '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                      {student.average !== null ? `${student.average.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-3 py-3 text-center font-bold">{student.letterGrade}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-700 dark:bg-slate-800/60">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Score</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums">
                {overallTotal !== null && overallTotal !== undefined ? overallTotal : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Overall Average</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                {overallAvg !== null && overallAvg !== undefined ? `${overallAvg.toFixed(1)}%` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Final Grade</p>
              <p className="mt-0.5 text-lg font-extrabold">{overallGrade}</p>
            </div>
          </div>

          {/* Teacher Comments, Conduct & Principal Approval */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Teacher Comments
              </span>
              <textarea
                rows={2}
                value={teacherComment}
                onChange={(e) => setTeacherComment(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Good Conduct</span>
                <select
                  value={conductGrade}
                  onChange={(e) => setConductGrade(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="A — Very Good">A — Very Good</option>
                  <option value="B — Good">B — Good</option>
                  <option value="C — Satisfactory">C — Satisfactory</option>
                  <option value="D — Needs Improvement">D — Needs Improvement</option>
                </select>
              </label>
              <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={principalApproved}
                  onChange={(e) => setPrincipalApproved(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Principal Approval</span>
                {principalApproved && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                  </span>
                )}
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            <span>Student UUID: <span className="font-mono">{student.studentUuid}</span></span>
            <span>ESN-X Miracle X 3.0 · Barsiisaa Mitiku Mamo Nagari</span>
          </div>
        </div>
      </div>
    </div>
  );
};
