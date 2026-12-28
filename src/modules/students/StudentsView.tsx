import React, { useMemo, useState } from 'react';
import { AlertTriangle, Archive, Camera, CheckCircle2, Cloud, Download, Eye, Plus, RefreshCw, Search, ShieldCheck, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  EDUCATION_LEVELS,
  type AttendanceStatus,
  type Language,
  type ModuleKey,
  type Student,
  type UserRole,
  type WorkspaceData,
} from '../../types/uems.ts';
import { computeStudentMetrics, downloadCsv, formatCurrency } from '../../utils/academicMath.ts';
import {
  CLASS_QUICK_PRESETS,
  SECTION_QUICK_PRESETS,
  STREAM_CLASS_CHIPS,
} from '../../utils/academicGrading.ts';
import { StudentProfileBehaviourPanel } from '../behaviour/StudentProfileBehaviourPanel.tsx';

interface StudentsViewProps {
  workspace: WorkspaceData;
  lang: Language;
  authToken?: string | null;
  currentRole?: UserRole;
  onRefreshWorkspace?: () => Promise<void>;
  onNavigate?: (module: ModuleKey) => void;
  onCreateStudent: (payload: {
    fullName: string;
    dateOfBirth?: string;
    gender: 'Female' | 'Male';
    gradeLevel: string;
    section: string;
    guardianName: string;
    guardianPhone: string;
    email: string;
    studentCode?: string;
    nationalIdNumber?: string;
    holdForReview?: boolean;
    photoDataUrl?: string;
  }) => Promise<boolean>;
  onUploadPhoto?: (studentUuid: string, photoDataUrl: string) => Promise<boolean>;
  onUpdateStudentStatus: (studentId: string, status: Student['status']) => Promise<boolean>;
  onUpdateStudentClass?: (studentId: string, payload: { gradeLevel: string; section: string }) => Promise<boolean>;
  onDeleteStudent: (studentId: string) => Promise<boolean>;
  onMarkAttendance: (studentId: string, date: string, status: AttendanceStatus) => Promise<boolean>;
  cloudConnected?: boolean;
  cloudUserEmail?: string | null;
  cloudStudentCount?: number;
  cloudSyncing?: boolean;
  onConnectCloud?: () => Promise<void>;
  onSyncCloudNow?: () => Promise<void>;
}

async function readAndResizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.length <= 160_000) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl.slice(0, 340_000));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        canvas.width = Math.max(64, Math.round((img.width || 240) * scale));
        canvas.height = Math.max(64, Math.round((img.height || 240) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  workspace,
  authToken,
  currentRole = 'viewer',
  onRefreshWorkspace,
  onNavigate,
  onCreateStudent,
  onUploadPhoto,
  onUpdateStudentStatus,
  onUpdateStudentClass,
  onDeleteStudent,
  onMarkAttendance,
  cloudConnected = false,
  cloudUserEmail = null,
  cloudStudentCount = 0,
  cloudSyncing = false,
  onConnectCloud,
  onSyncCloudNow,
}) => {
  const { t } = useTranslation();
  const [editGradeDraft, setEditGradeDraft] = useState('');
  const [editSectionDraft, setEditSectionDraft] = useState('');
  const [classSaveMsg, setClassSaveMsg] = useState('');
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [showAppealsPanel, setShowAppealsPanel] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [archivePromptStudent, setArchivePromptStudent] = useState<Student | null>(null);

  // Enroll form fields
  const [fullName, setFullName] = useState('');
  const [studentCodeInput, setStudentCodeInput] = useState('');
  const [nationalIdNumber, setNationalIdNumber] = useState('');
  const [holdForReview, setHoldForReview] = useState(true);
  const [gender, setGender] = useState<'Female' | 'Male'>('Female');
  const [gradeLevel, setGradeLevel] = useState('Grade 10');
  const [section, setSection] = useState('S1');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [email, setEmail] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [dupCheckResult, setDupCheckResult] = useState<{
    duplicate: boolean;
    suspiciousDuplicate: boolean;
    conflictStudentName?: string | null;
    conflictStudentCode?: string | null;
    suspiciousMatches?: Array<{ studentId: string; studentCode: string; fullName: string }>;
  } | null>(null);

  // Identity Appeal state
  const [appealStudentId, setAppealStudentId] = useState(workspace.students[0]?.id || '');
  const [appealType, setAppealType] = useState<
    'duplicate_id_conflict' | 'photo_mismatch' | 'paused_registration' | 'certificate_correction'
  >('paused_registration');
  const [requestedChange, setRequestedChange] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [appealMsg, setAppealMsg] = useState<string>('');
  const [reviewDecisionNotes, setReviewDecisionNotes] = useState<Record<string, string>>({});

  const canReviewAppeals = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ].includes(currentRole);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.students.filter((stu) => {
      if (gradeFilter !== 'ALL' && stu.gradeLevel !== gradeFilter) return false;
      if (statusFilter !== 'ALL' && stu.status !== statusFilter) return false;
      if (!q) return true;
      return (
        stu.fullName.toLowerCase().includes(q) ||
        stu.studentCode.toLowerCase().includes(q) ||
        stu.studentUuid.toLowerCase().includes(q) ||
        stu.guardianName.toLowerCase().includes(q) ||
        stu.gradeLevel.toLowerCase().includes(q)
      );
    });
  }, [workspace.students, search, gradeFilter, statusFilter]);

  const inspectedStudent = workspace.students.find((s) => s.id === inspectedId) || null;
  const inspectedMetrics = inspectedStudent
    ? computeStudentMetrics(inspectedStudent.id, workspace.marks, workspace.attendance, workspace.invoices)
    : null;

  const getAttendanceForDate = (studentId: string): AttendanceStatus | '' => {
    const rec = workspace.attendance.find((a) => a.studentId === studentId && a.date === selectedDate);
    return rec ? rec.status : '';
  };

  const handleCheckDuplicate = async () => {
    if (!authToken) return;
    setSaving(true);
    try {
      const res = await fetch('/api/students/check-duplicate-id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          studentCode: studentCodeInput.trim() || undefined,
          fullName: fullName.trim() || undefined,
          email: email.trim() || undefined,
          guardianName: guardianName.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDupCheckResult(data);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !guardianName.trim()) return;
    setSaving(true);
    const ok = await onCreateStudent({
      fullName: fullName.trim(),
      gender,
      gradeLevel,
      section,
      guardianName: guardianName.trim(),
      guardianPhone: guardianPhone.trim(),
      email: email.trim(),
      studentCode: studentCodeInput.trim() || undefined,
      nationalIdNumber: nationalIdNumber.trim() || undefined,
      holdForReview,
      photoDataUrl: photoDataUrl.trim() || undefined,
    });
    setSaving(false);
    if (ok) {
      setFullName('');
      setStudentCodeInput('');
      setNationalIdNumber('');
      setGuardianName('');
      setGuardianPhone('');
      setEmail('');
      setPhotoDataUrl('');
      setDupCheckResult(null);
      setShowEnrollForm(false);
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setSaving(true);
    setAppealMsg('');
    try {
      const res = await fetch('/api/identity/appeals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          studentId: appealStudentId,
          appealType,
          requestedChange: requestedChange.trim(),
          evidenceNote: evidenceNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setAppealMsg(data.error || 'Could not submit identity appeal.');
      } else {
        setRequestedChange('');
        setEvidenceNote('');
        setAppealMsg('Identity correction appeal submitted and school administrators notified.');
        await onRefreshWorkspace?.();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReviewAppeal = async (appealId: string, status: 'approved' | 'rejected') => {
    if (!authToken) return;
    const note = (reviewDecisionNotes[appealId] || '').trim() || `Administrator marked ${status}`;
    setSaving(true);
    try {
      const res = await fetch(`/api/identity/appeals/${encodeURIComponent(appealId)}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status, decisionNote: note }),
      });
      if (res.ok) {
        setAppealMsg(`Appeal ${status} and student identity state updated.`);
        await onRefreshWorkspace?.();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    downloadCsv(
      `uems-students-${selectedDate}.csv`,
      ['Code', 'Full Name', 'Gender', 'Grade', 'Section', 'Guardian', 'Phone', 'Status', 'GPA', 'Balance ETB'],
      filteredStudents.map((stu) => {
        const m = computeStudentMetrics(stu.id, workspace.marks, workspace.attendance, workspace.invoices);
        return [
          stu.studentCode,
          stu.fullName,
          stu.gender,
          stu.gradeLevel,
          stu.section,
          stu.guardianName,
          stu.guardianPhone,
          stu.status,
          m.gpa.toFixed(2),
          m.outstandingBalance,
        ];
      }),
    );
  };

  return (
    <div className="space-y-6">
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
          cloudConnected
            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-200'
            : 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200'
        }`}
      >
        <div className="flex min-w-0 items-start gap-2.5 font-medium">
          {cloudConnected ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          )}
          <div className="min-w-0">
            {cloudConnected ? (
              <span>
                <strong>{t('common.cloudSynced')}</strong>
                {cloudUserEmail ? ` · ${cloudUserEmail}` : ''} · {cloudStudentCount}{' '}
                {t('uems.recordsCount')} permanently saved online (survives logout &amp; server resets). Only Owner / Global Super Admin can remove records.
              </span>
            ) : (
              <span>
                Galmeen barattootaa local backup keessatti qabameera. <strong>Logout fi server reset boodas 100% online irratti akka hin badneef</strong> Google Cloud Firestore walqabsiisi (1-Tuqaa).
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {cloudConnected ? (
            <>
              {onSyncCloudNow && (
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => void onSyncCloudNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
                  <span>{t('common.syncCloudNow')}</span>
                </button>
              )}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('cloud-account-link')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-100/70 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-200/70 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                >
                  <span>Switch Email</span>
                </button>
              )}
            </>
          ) : (
            <>
              {onConnectCloud && (
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => void onConnectCloud()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  <span>{t('common.connectCloud')}</span>
                </button>
              )}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('cloud-account-link')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
                >
                  <span>Choose / Manage Email</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('uems.studentSearchPlaceholder')}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            aria-label={t('common.allGrades')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="ALL">{t('common.allGrades')}</option>
            {EDUCATION_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t('common.allStatuses')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="ALL">{t('common.allStatuses')}</option>
            <option value="Active">{t('common.active')}</option>
            <option value="pending_payment">{t('common.pending')}</option>
            <option value="pending_school_approval">{t('common.pending')}</option>
            <option value="Probation">Probation</option>
            <option value="Graduated">Graduated</option>
            <option value="Suspended">Suspended</option>
            <option value="Archived">Archived (Protected)</option>
          </select>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label={t('uems.attendanceDate')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('certificates')}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {t('identitySmart.navCertificates')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('student-protection')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Protection Vault</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('biometric')}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {t('identitySmart.navSmartBle')}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowAppealsPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {t('identitySmart.identityAppealsTitle')} ({(workspace.identityAppeals || []).length})
            </span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('common.exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowEnrollForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            {showEnrollForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showEnrollForm ? t('common.cancel') : t('uems.enrollStudent')}</span>
          </button>
        </div>
      </div>

      {/* Identity Correction & Appeal Process Panel */}
      {showAppealsPanel && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('identitySmart.identityAppealsTitle')}
            </h3>
            <button type="button" onClick={() => setShowAppealsPanel(false)} className="text-xs text-slate-500">
              {t('common.close')}
            </button>
          </div>
          {appealMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {appealMsg}
            </div>
          )}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form onSubmit={handleSubmitAppeal} className="space-y-3 lg:col-span-5">
              <select
                value={appealStudentId}
                onChange={(e) => setAppealStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {workspace.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.studentCode} · {s.status})
                  </option>
                ))}
              </select>
              <select
                value={appealType}
                onChange={(e) =>
                  setAppealType(
                    e.target.value as
                      | 'duplicate_id_conflict'
                      | 'photo_mismatch'
                      | 'paused_registration'
                      | 'certificate_correction',
                  )
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="paused_registration">Paused Suspicious Registration</option>
                <option value="duplicate_id_conflict">Duplicate ID Conflict</option>
                <option value="photo_mismatch">Photo Mismatch</option>
                <option value="certificate_correction">Certificate Correction</option>
              </select>
              <input
                type="text"
                required
                minLength={4}
                value={requestedChange}
                onChange={(e) => setRequestedChange(e.target.value)}
                placeholder={t('identitySmart.requestedCorrection')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={2}
                required
                minLength={4}
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder={t('identitySmart.evidenceNote')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={saving || !authToken}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {t('identitySmart.submitAppealBtn')}
              </button>
            </form>

            <div className="space-y-2.5 lg:col-span-7">
              {(workspace.identityAppeals || []).length === 0 ? (
                <p className="text-xs text-slate-500">{t('common.noData')}</p>
              ) : (
                (workspace.identityAppeals || []).map((apl) => (
                  <div
                    key={apl.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {apl.studentName} ({apl.studentCode}) · {apl.appealType}
                      </span>
                      <span className="font-mono uppercase text-amber-700 dark:text-amber-300">{apl.status}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">{apl.requestedChange}</p>
                    <p className="text-slate-500">{apl.evidenceNote}</p>
                    {apl.status === 'pending' && canReviewAppeals && authToken && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reviewDecisionNotes[apl.id] || ''}
                          onChange={(e) =>
                            setReviewDecisionNotes((prev) => ({ ...prev, [apl.id]: e.target.value }))
                          }
                          placeholder="Review decision note..."
                          className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => void handleReviewAppeal(apl.id, 'approved')}
                          className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReviewAppeal(apl.id, 'rejected')}
                          className="rounded bg-rose-700 px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Enroll Form */}
      {showEnrollForm && (
        <form
          onSubmit={handleEnroll}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t('uems.enrollStudent')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.fullName')}</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ayantu Kebede"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.gender')}</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'Female' | 'Male')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="Female">{t('uems.female')}</option>
                <option value="Male">{t('uems.male')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.educationLevel')} / Class
              </label>
              <input
                type="text"
                list="stu-class-presets"
                maxLength={40}
                required
                value={gradeLevel}
                onChange={(e) => setGradeLevel(e.target.value)}
                placeholder="e.g. 12S1, 12N2, Grade 10"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <datalist id="stu-class-presets">
                {CLASS_QUICK_PRESETS.map((lvl) => (
                  <option key={lvl} value={lvl} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.section')}</label>
              <input
                type="text"
                list="stu-section-presets"
                maxLength={24}
                required
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="S1, S2, N1, N2..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <datalist id="stu-section-presets">
                {SECTION_QUICK_PRESETS.map((sec) => (
                  <option key={sec} value={sec} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {STREAM_CLASS_CHIPS.map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => {
                      setGradeLevel(cls);
                      setSection(cls.slice(2));
                    }}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                      gradeLevel === cls
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cls}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.guardianName')}</label>
              <input
                type="text"
                required
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="Kebede Feyisa"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.guardianPhone')}</label>
              <input
                type="text"
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                placeholder="+251 911 ..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.email')}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@uems.edu"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.studentPhoto')}</label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                <Upload className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{photoDataUrl ? t('uems.photoReady') : t('uems.uploadPhoto')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const resized = await readAndResizePhoto(file);
                    setPhotoDataUrl(resized);
                  }}
                />
              </label>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Student ID Code (Optional)
              </label>
              <input
                type="text"
                value={studentCodeInput}
                onChange={(e) => setStudentCodeInput(e.target.value)}
                placeholder="UEMS-2026-0001"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                National ID / Fayda (Optional)
              </label>
              <input
                type="text"
                value={nationalIdNumber}
                onChange={(e) => setNationalIdNumber(e.target.value)}
                placeholder="FIN-..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-2 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={holdForReview}
                  onChange={(e) => setHoldForReview(e.target.checked)}
                />
                <span>{t('identitySmart.holdForReviewLabel')}</span>
              </label>
              {authToken && (
                <button
                  type="button"
                  onClick={() => void handleCheckDuplicate()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  <span>{t('identitySmart.duplicateCheckBtn')}</span>
                </button>
              )}
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <div className="flex w-full flex-wrap items-center justify-between gap-3">
                {dupCheckResult && (
                  <div
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                      dupCheckResult.duplicate || dupCheckResult.suspiciousDuplicate
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {dupCheckResult.duplicate || dupCheckResult.suspiciousDuplicate ? (
                      <>
                        <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                        <span>
                          {dupCheckResult.duplicate
                            ? `Duplicate ID conflict: ${dupCheckResult.conflictStudentCode} (${dupCheckResult.conflictStudentName})`
                            : `Suspicious match found (${dupCheckResult.suspiciousMatches?.length || 1} existing record). Registration will pause for review.`}
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                        <span>No duplicate ID or suspicious registration match detected.</span>
                      </>
                    )}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="ml-auto rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 whitespace-nowrap"
                >
                  {saving ? '...' : t('common.save')}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Split Workspace: Table + Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div
          className={`overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            inspectedStudent ? 'xl:col-span-8' : 'xl:col-span-12'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('uems.studentDirectory')}</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {filteredStudents.length} {t('uems.recordsCount')}
            </span>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-300">{t('uems.noStudentsMatch')}</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setGradeFilter('ALL');
                  setStatusFilter('ALL');
                }}
                className="mt-3 rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {t('uems.clearFilters')}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                    <th className="px-4 py-2.5">{t('uems.codeCol')}</th>
                    <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                    <th className="px-4 py-2.5">{t('uems.classCol')}</th>
                    <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.gpaCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.balanceCol')}</th>
                    <th className="px-4 py-2.5">{t('uems.attendanceCol')} ({selectedDate})</th>
                    <th className="px-4 py-2.5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStudents.map((stu) => {
                    const metrics = computeStudentMetrics(
                      stu.id,
                      workspace.marks,
                      workspace.attendance,
                      workspace.invoices,
                    );
                    const att = getAttendanceForDate(stu.id);
                    const statusTone =
                      stu.status === 'Active'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : stu.status === 'Probation' ||
                            stu.status === 'pending_payment' ||
                            stu.status === 'pending_school_approval'
                          ? 'text-amber-700 dark:text-amber-400'
                          : stu.status === 'Suspended'
                            ? 'text-red-700 dark:text-red-400'
                            : stu.status === 'Archived'
                              ? 'text-amber-700 font-semibold dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400';

                    return (
                      <tr
                        key={stu.id}
                        className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                          inspectedId === stu.id ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap">
                          {stu.studentCode}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                              {stu.photoDataUrl ? (
                                <img src={stu.photoDataUrl} alt={stu.fullName} className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center font-mono text-[11px] font-semibold text-slate-500">
                                  {stu.fullName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="font-medium text-slate-900 dark:text-slate-100">{stu.fullName}</div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">{stu.guardianName}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {stu.gradeLevel}-{stu.section}
                        </td>
                        <td className={`px-4 py-2.5 text-xs font-medium ${statusTone} whitespace-nowrap`}>
                          {stu.status}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
                          {metrics.markCount > 0 ? metrics.gpa.toFixed(2) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span
                            className={
                              metrics.outstandingBalance > 0
                                ? 'font-medium text-red-700 dark:text-red-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {formatCurrency(metrics.outstandingBalance)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            value={att}
                            aria-label={`Attendance for ${stu.fullName}`}
                            onChange={(e) => {
                              const next = e.target.value as AttendanceStatus;
                              if (next) void onMarkAttendance(stu.id, selectedDate, next);
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          >
                            <option value="">{t('uems.unmarked')}</option>
                            <option value="Present">{t('uems.present')}</option>
                            <option value="Late">{t('uems.late')}</option>
                            <option value="Excused">{t('uems.excused')}</option>
                            <option value="Absent">{t('uems.absent')}</option>
                          </select>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectedId(stu.id === inspectedId ? null : stu.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>{t('uems.viewProfile')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setArchivePromptStudent(stu)}
                              aria-label={`Archive / Protect ${stu.fullName}`}
                              title="Permanent deletion protected — Soft archive or request Global Super Admin review"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40 dark:hover:text-amber-400"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Student Detail Inspector — Upper-Left Identity Photo Reuse */}
        {inspectedStudent && inspectedMetrics && (
          <aside className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 xl:col-span-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-start gap-3.5">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                  {inspectedStudent.photoDataUrl ? (
                    <img
                      src={inspectedStudent.photoDataUrl}
                      alt={inspectedStudent.fullName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-mono text-base font-semibold text-slate-500">
                      {inspectedStudent.fullName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                    </div>
                  )}
                  {onUploadPhoto && (
                    <label
                      title={t('uems.uploadPhoto')}
                      className="absolute right-0.5 bottom-0.5 cursor-pointer rounded bg-slate-900/75 p-1 text-white hover:bg-slate-900"
                    >
                      <Camera className="h-3 w-3" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const resized = await readAndResizePhoto(file);
                          await onUploadPhoto(inspectedStudent.studentUuid, resized);
                        }}
                      />
                    </label>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {inspectedStudent.studentCode} · {inspectedStudent.gradeLevel}-{inspectedStudent.section}
                  </p>
                  <h3 className="mt-0.5 truncate text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {inspectedStudent.fullName}
                  </h3>
                  <div className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <ShieldCheck className="h-3 w-3" />
                    <span>Protected ID · {inspectedStudent.integrityHash ? `SHA256:${inspectedStudent.integrityHash.slice(0, 8)}` : 'Locked'}</span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    UUID: {inspectedStudent.studentUuid}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">{inspectedStudent.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedId(null)}
                aria-label={t('common.close')}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('uems.gpaLabel')}</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {inspectedMetrics.markCount > 0 ? inspectedMetrics.gpa.toFixed(2) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('uems.attendanceLabel')}</p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {inspectedMetrics.attendancePercent}%
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('uems.balanceLabel')}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatCurrency(inspectedMetrics.outstandingBalance)}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t('uems.guardianName')}</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">{inspectedStudent.guardianName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t('uems.guardianPhone')}</span>
                <span className="font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                  {inspectedStudent.guardianPhone}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">{t('uems.enrolled')}</span>
                <span className="font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                  {inspectedStudent.enrollmentDate}
                </span>
              </div>
              {onUpdateStudentClass && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-950/60">
                  <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Edit Registered Class &amp; Section (e.g. 12S1, 12N2)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      list="stu-class-presets"
                      value={editGradeDraft || inspectedStudent.gradeLevel}
                      onChange={(e) => setEditGradeDraft(e.target.value)}
                      placeholder="Class / Grade"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      list="stu-section-presets"
                      value={editSectionDraft || inspectedStudent.section}
                      onChange={(e) => setEditSectionDraft(e.target.value)}
                      placeholder="Section"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {['12S1', '12S2', '12S3', '12N1', '12N2'].map((cls) => (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => {
                            setEditGradeDraft(cls);
                            setEditSectionDraft(cls.slice(2));
                          }}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                        >
                          {cls}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextGrade = (editGradeDraft || inspectedStudent.gradeLevel).trim();
                        const nextSection = (editSectionDraft || inspectedStudent.section).trim();
                        if (!nextGrade) return;
                        const ok = await onUpdateStudentClass(inspectedStudent.id, {
                          gradeLevel: nextGrade,
                          section: nextSection,
                        });
                        if (ok) {
                          setClassSaveMsg(`Saved: ${nextGrade}-${nextSection}`);
                          setEditGradeDraft('');
                          setEditSectionDraft('');
                          window.setTimeout(() => setClassSaveMsg(''), 3000);
                        }
                      }}
                      className="shrink-0 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                    >
                      Save Class
                    </button>
                  </div>
                  {classSaveMsg && (
                    <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      {classSaveMsg}
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-500 dark:text-slate-400">{t('uems.academicStatus')}</span>
                <select
                  value={inspectedStudent.status}
                  onChange={(e) =>
                    void onUpdateStudentStatus(inspectedStudent.id, e.target.value as Student['status'])
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Active">{t('common.active')}</option>
                  <option value="Probation">Probation</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </div>
            </div>

            {inspectedStudent.educationHistory && inspectedStudent.educationHistory.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('uems.academicHistory')}
                </p>
                <div className="mt-2 space-y-1.5">
                  {inspectedStudent.educationHistory.map((hist, idx) => (
                    <div
                      key={`${hist.schoolId}-${idx}`}
                      className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400"
                    >
                      <span>{hist.gradeLevel} · {hist.schoolName}</span>
                      <span className="font-mono">{hist.academicYear} ({hist.status})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <StudentProfileBehaviourPanel
              student={inspectedStudent}
              authToken={authToken}
              userRole={currentRole || 'viewer'}
            />
          </aside>
        )}
      </div>

      {archivePromptStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-xl dark:border-amber-900 dark:bg-slate-900">
            <div className="flex items-start gap-2.5 text-amber-700 dark:text-amber-400">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="text-base font-bold">Permanent Student Protection Active</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Student records (<strong>{archivePromptStudent.fullName}</strong> ·{' '}
                  <span className="font-mono">{archivePromptStudent.studentCode}</span>) cannot be permanently deleted from this directory.
                  Unauthorized attempts are blocked, logged, and reported to the Global Super Admin.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchivePromptStudent(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    setArchivePromptStudent(null);
                    onNavigate('student-protection');
                  }}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  Open Protection Vault
                </button>
              )}
              {currentRole === 'national_admin' ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = archivePromptStudent;
                    setArchivePromptStudent(null);
                    if (inspectedId === target.id) setInspectedId(null);
                    void onDeleteStudent(target.id);
                  }}
                  className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Soft-Archive (Super Admin)
                </button>
              ) : (
                <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  Locked: Owner / Admin Only
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
