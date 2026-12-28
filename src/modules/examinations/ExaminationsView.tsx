import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FilePlus2,
  History,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AuthState,
  ExaminationAttemptRecord,
  ExaminationRecord,
  InstitutionScopeLevel,
  MarkEntry,
  School,
  Student,
  SubjectItem,
  Teacher,
} from '../../types/uems';
import { EDUCATION_LEVELS } from '../../types/uems';

interface ExaminationsViewProps {
  auth: AuthState;
  schools: School[];
  students: Student[];
  teachers: Teacher[];
  subjects: SubjectItem[];
  examinations: ExaminationRecord[];
  examinationAttempts: ExaminationAttemptRecord[];
  marks: MarkEntry[];
  onCreateExamination: (payload: {
    title: string;
    subjectId: string;
    gradeLevel: string;
    semester: string;
    examDate: string;
    maxScore: number;
    schoolId?: string;
    institutionLevel?: InstitutionScopeLevel;
    targetRole?: 'student' | 'teacher' | 'all';
    participantId?: string;
    participantType?: 'student' | 'teacher';
    score?: number;
    reason?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateExamination: (
    examId: string,
    payload: {
      title?: string;
      subjectId?: string;
      gradeLevel?: string;
      semester?: string;
      examDate?: string;
      maxScore?: number;
      schoolId?: string;
      institutionLevel?: InstitutionScopeLevel;
      targetRole?: 'student' | 'teacher' | 'all';
      status?: ExaminationRecord['status'];
      reason?: string;
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onRecordExamMark: (
    examId: string,
    payload: { studentId: string; score: number },
  ) => Promise<{ ok: boolean; error?: string }>;
  onApproveExamination: (examId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onPublishExamination: (
    examId: string,
    payload?: { overrideApproval?: boolean; forcePublish?: boolean },
  ) => Promise<{ ok: boolean; error?: string }>;
  onReopenExamination: (examId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onCancelExamination: (examId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onArchiveExamination: (examId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onRestoreExamination: (examId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteExamination: (
    examId: string,
    payload?: { permanent?: boolean; confirmPermanentDelete?: boolean; reason?: string },
  ) => Promise<{ ok: boolean; error?: string }>;
  onCreateAttempt: (
    examId: string,
    payload: {
      participantId: string;
      participantType: 'student' | 'teacher';
      score?: number;
      status?: ExaminationAttemptRecord['status'];
      gradeLevel?: string;
      section?: string;
      notes?: string;
      reason?: string;
      schoolId?: string;
      institutionLevel?: InstitutionScopeLevel;
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onEditAttempt: (
    attemptId: string,
    payload: {
      score?: number;
      status?: ExaminationAttemptRecord['status'];
      gradeLevel?: string;
      section?: string;
      notes?: string;
      reason?: string;
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onApproveAttempt: (attemptId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onRejectAttempt: (attemptId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onReopenAttempt: (attemptId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteAttempt: (
    attemptId: string,
    payload?: { permanent?: boolean; confirmPermanentDelete?: boolean; reason?: string },
  ) => Promise<{ ok: boolean; error?: string }>;
  onRestoreAttempt: (attemptId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onRequireAuth: () => void;
}

const INSTITUTION_LEVEL_OPTIONS: Array<{ value: InstitutionScopeLevel; label: string }> = [
  { value: 'government_school', label: 'Government School' },
  { value: 'private_school', label: 'Private School' },
  { value: 'woreda', label: 'Woreda Bureau' },
  { value: 'zonal', label: 'Zonal Bureau' },
  { value: 'city', label: 'City Administration' },
  { value: 'regional', label: 'Regional Bureau' },
  { value: 'federal', label: 'Federal / Ministry' },
];

export const ExaminationsView: React.FC<ExaminationsViewProps> = ({
  auth,
  schools,
  students,
  teachers,
  subjects,
  examinations,
  examinationAttempts,
  marks,
  onCreateExamination,
  onUpdateExamination,
  onRecordExamMark,
  onApproveExamination,
  onPublishExamination,
  onReopenExamination,
  onCancelExamination,
  onArchiveExamination,
  onRestoreExamination,
  onDeleteExamination,
  onCreateAttempt,
  onEditAttempt,
  onApproveAttempt,
  onRejectAttempt,
  onReopenAttempt,
  onDeleteAttempt,
  onRestoreAttempt,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [selectedExamId, setSelectedExamId] = useState(examinations[0]?.id || '');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'archived' | 'cancelled' | 'deleted'>('active');

  // Create examination form state
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [gradeLevel, setGradeLevel] = useState('Grade 11');
  const [semester, setSemester] = useState('Semester 1');
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [maxScore, setMaxScore] = useState(100);
  const [examSchoolId, setExamSchoolId] = useState(schools[0]?.id || 'sch-001');
  const [institutionLevel, setInstitutionLevel] = useState<InstitutionScopeLevel>('government_school');
  const [targetRole, setTargetRole] = useState<'student' | 'teacher' | 'all'>('student');

  // Edit examination inline panel state
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editGradeLevel, setEditGradeLevel] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editMaxScore, setEditMaxScore] = useState(100);
  const [editSchoolId, setEditSchoolId] = useState('');
  const [editInstLevel, setEditInstLevel] = useState<InstitutionScopeLevel>('government_school');
  const [editReason, setEditReason] = useState('');

  // Permanent purge confirmation state
  const [confirmPurgeExamId, setConfirmPurgeExamId] = useState<string | null>(null);
  const [purgeExamChecked, setPurgeExamChecked] = useState(false);

  // Record Mark state
  const [markStudentId, setMarkStudentId] = useState(students[0]?.id || '');
  const [markScore, setMarkScore] = useState('88');

  // Register Attempt state
  const [attemptParticipantType, setAttemptParticipantType] = useState<'student' | 'teacher'>('student');
  const [attemptParticipantId, setAttemptParticipantId] = useState(students[0]?.id || '');
  const [attemptScore, setAttemptScore] = useState('85');
  const [attemptStatus, setAttemptStatus] = useState<ExaminationAttemptRecord['status']>('submitted');
  const [attemptReason, setAttemptReason] = useState('');
  const [showAllExamAttempts, setShowAllExamAttempts] = useState(false);

  // Edit Attempt & History inspection state
  const [editingAttemptId, setEditingAttemptId] = useState<string | null>(null);
  const [editAttemptScore, setEditAttemptScore] = useState('0');
  const [editAttemptStatus, setEditAttemptStatus] = useState<ExaminationAttemptRecord['status']>('reopened');
  const [editAttemptReason, setEditAttemptReason] = useState('');
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [confirmPurgeAttemptId, setConfirmPurgeAttemptId] = useState<string | null>(null);
  const [purgeAttemptChecked, setPurgeAttemptChecked] = useState(false);

  const [adminActionReason, setAdminActionReason] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const isSuperOrGeneralAdmin = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'university_admin',
  ].includes(auth.role);

  const canCreateOrMark = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'exam_officer',
    'teacher',
    'university_admin',
  ].includes(auth.role);

  const canApproveOrPublish = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'exam_officer',
    'university_admin',
  ].includes(auth.role);

  const filteredExams = useMemo(() => {
    return examinations.filter((exam) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'active') {
        return ['draft', 'approved', 'published', 'reopened'].includes(exam.status);
      }
      return exam.status === statusFilter;
    });
  }, [examinations, statusFilter]);

  const activeExam = useMemo(
    () =>
      filteredExams.find((e) => e.id === selectedExamId) ||
      examinations.find((e) => e.id === selectedExamId) ||
      filteredExams[0] ||
      examinations[0],
    [filteredExams, examinations, selectedExamId],
  );

  const activeExamMarks = useMemo(() => {
    if (!activeExam) return [];
    return marks.filter(
      (m) =>
        m.examinationId === activeExam.id ||
        (m.subjectId === activeExam.subjectId &&
          m.assessment.toLowerCase() === activeExam.title.toLowerCase()),
    );
  }, [marks, activeExam]);

  const displayedAttempts = useMemo(() => {
    if (showAllExamAttempts || !activeExam) {
      return examinationAttempts;
    }
    return examinationAttempts.filter((a) => a.examinationId === activeExam.id);
  }, [examinationAttempts, activeExam, showAllExamAttempts]);

  const startEditExam = (exam: ExaminationRecord) => {
    setEditingExamId(exam.id);
    setEditTitle(exam.title);
    setEditSubjectId(exam.subjectId);
    setEditGradeLevel(exam.gradeLevel);
    setEditSemester(exam.semester);
    setEditDate(exam.examDate);
    setEditMaxScore(exam.maxScore);
    setEditSchoolId(exam.schoolId);
    setEditInstLevel(exam.institutionLevel || 'government_school');
    setEditReason('');
  };

  const handleSaveExamEdit = async (e: React.FormEvent, examId: string) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onUpdateExamination(examId, {
      title: editTitle.trim(),
      subjectId: editSubjectId,
      gradeLevel: editGradeLevel,
      semester: editSemester,
      examDate: editDate,
      maxScore: Number(editMaxScore),
      schoolId: editSchoolId,
      institutionLevel: editInstLevel,
      reason: editReason.trim() || 'Administrative update',
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setEditingExamId(null);
    setFeedback({ type: 'ok', text: `${t('uems.editExam')}: ${editTitle.trim()}` });
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onCreateExamination({
      title: title.trim(),
      subjectId,
      gradeLevel,
      semester,
      examDate,
      maxScore,
      schoolId: isSuperOrGeneralAdmin ? examSchoolId : undefined,
      institutionLevel,
      targetRole,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setTitle('');
    setFeedback({ type: 'ok', text: `${t('uems.scheduleExam')}: ${t('common.success')}` });
  };

  const handleSaveMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam) return;
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onRecordExamMark(activeExam.id, {
      studentId: markStudentId,
      score: Number(markScore),
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setFeedback({ type: 'ok', text: `${activeExam.title} · ${t('toasts.markSaved')}` });
  };

  const runExamLifecycleAction = async (
    action: () => Promise<{ ok: boolean; error?: string }>,
    successMsg: string,
  ) => {
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await action();
    setBusy(false);
    setFeedback(res.ok ? { type: 'ok', text: successMsg } : { type: 'err', text: res.error || t('common.error') });
  };

  const handleCreateAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam) return;
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    if (!attemptParticipantId) {
      setFeedback({ type: 'err', text: t('uems.participantLabel') });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onCreateAttempt(activeExam.id, {
      participantId: attemptParticipantId,
      participantType: attemptParticipantType,
      score: Number(attemptScore),
      status: attemptStatus,
      reason: attemptReason.trim() || undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setAttemptReason('');
    setFeedback({ type: 'ok', text: `${t('uems.registerAttempt')} · ${t('common.success')}` });
  };

  const startEditAttempt = (attempt: ExaminationAttemptRecord) => {
    setEditingAttemptId(attempt.id);
    setEditAttemptScore(String(attempt.score));
    setEditAttemptStatus(attempt.status === 'deleted' ? 'reopened' : attempt.status);
    setEditAttemptReason('');
  };

  const handleSaveAttemptEdit = async (e: React.FormEvent, attemptId: string) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onEditAttempt(attemptId, {
      score: Number(editAttemptScore),
      status: editAttemptStatus,
      reason: editAttemptReason.trim() || 'Administrative attempt update',
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || t('common.error') });
      return;
    }
    setEditingAttemptId(null);
    setFeedback({ type: 'ok', text: `${t('uems.editAttempt')} · ${t('common.success')}` });
  };

  const examBadgeStyle = (status: ExaminationRecord['status']) => {
    switch (status) {
      case 'published':
        return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';
      case 'approved':
        return 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300';
      case 'reopened':
        return 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300';
      case 'cancelled':
      case 'deleted':
        return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300';
      case 'archived':
        return 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
      default:
        return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
    }
  };

  const attemptBadgeStyle = (status: ExaminationAttemptRecord['status']) => {
    switch (status) {
      case 'approved':
        return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';
      case 'submitted':
        return 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300';
      case 'reopened':
        return 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300';
      case 'rejected':
      case 'deleted':
        return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300';
      default:
        return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('uems.examSessions')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('uems.saveMarkGrade')} · {t('uems.approveResults')} · {t('uems.attemptsTitle')}
          </p>
        </div>
        {!auth.authenticated && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Lock className="h-3.5 w-3.5" />
            {t('common.signIn')}
          </button>
        )}
      </div>

      {isSuperOrGeneralAdmin && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <div className="space-y-1">
            <p className="font-semibold uppercase tracking-wide text-[11px]">
              {auth.role.replace('_', ' ')} · ESN-X / UEMS X
            </p>
            <p>{t('uems.examAdminBanner')}</p>
          </div>
        </div>
      )}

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
        {/* Left: Examination Schedule & Full Lifecycle Controls */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.examSessions')} ({filteredExams.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {(['active', 'all', 'archived', 'cancelled', 'deleted'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                      statusFilter === tab
                        ? 'bg-slate-900 text-white dark:bg-emerald-600'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {canApproveOrPublish && (
              <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
                <input
                  type="text"
                  value={adminActionReason}
                  onChange={(e) => setAdminActionReason(e.target.value)}
                  placeholder={t('uems.reasonLabel')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredExams.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">{t('common.noData')}</div>
              ) : (
                filteredExams.map((exam) => {
                  const selected = activeExam?.id === exam.id;
                  const isEditingThis = editingExamId === exam.id;
                  const isPurgingThis = confirmPurgeExamId === exam.id;

                  return (
                    <div
                      key={exam.id}
                      onClick={() => setSelectedExamId(exam.id)}
                      className={`cursor-pointer px-5 py-4 transition-colors ${
                        selected
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {exam.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {exam.subjectName} · {exam.gradeLevel} · {exam.semester} · {exam.examDate} · Max{' '}
                            <span className="font-mono tabular-nums">{exam.maxScore}</span>
                            {exam.schoolName ? ` · ${exam.schoolName}` : ''}
                            {exam.institutionLevel ? ` (${exam.institutionLevel.replace('_', ' ')})` : ''}
                          </div>
                        </div>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase ${examBadgeStyle(exam.status)}`}
                        >
                          {exam.status}
                        </span>
                      </div>

                      {canApproveOrPublish && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => (isEditingThis ? setEditingExamId(null) : startEditExam(exam))}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Edit3 className="h-3 w-3" />
                            {t('uems.editExam')}
                          </button>

                          {(exam.status === 'draft' || exam.status === 'reopened') && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () => onApproveExamination(exam.id, adminActionReason.trim() || undefined),
                                  `${exam.title}: ${t('uems.approveResults')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                            >
                              <ClipboardCheck className="h-3 w-3" />
                              {t('uems.approveResults')}
                            </button>
                          )}

                          {(exam.status === 'approved' ||
                            exam.status === 'reopened' ||
                            (isSuperOrGeneralAdmin && exam.status === 'draft')) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () =>
                                    onPublishExamination(
                                      exam.id,
                                      isSuperOrGeneralAdmin && exam.status !== 'approved'
                                        ? { overrideApproval: true }
                                        : undefined,
                                    ),
                                  `${exam.title}: ${t('uems.publishResults')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
                            >
                              <Send className="h-3 w-3" />
                              {t('uems.publishResults')}
                            </button>
                          )}

                          {['approved', 'published', 'archived', 'cancelled'].includes(exam.status) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () => onReopenExamination(exam.id, adminActionReason.trim() || undefined),
                                  `${exam.title}: ${t('uems.reopenExam')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                            >
                              <RotateCcw className="h-3 w-3" />
                              {t('uems.reopenExam')}
                            </button>
                          )}

                          {exam.status !== 'cancelled' && exam.status !== 'deleted' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () => onCancelExamination(exam.id, adminActionReason.trim() || undefined),
                                  `${exam.title}: ${t('uems.cancelExam')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                            >
                              <XCircle className="h-3 w-3" />
                              {t('uems.cancelExam')}
                            </button>
                          )}

                          {exam.status !== 'archived' && exam.status !== 'deleted' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () => onArchiveExamination(exam.id, adminActionReason.trim() || undefined),
                                  `${exam.title}: ${t('uems.archiveExam')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              <Archive className="h-3 w-3" />
                              {t('uems.archiveExam')}
                            </button>
                          )}

                          {['deleted', 'archived', 'cancelled'].includes(exam.status) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () => onRestoreExamination(exam.id, adminActionReason.trim() || undefined),
                                  `${exam.title}: ${t('uems.restoreExam')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                            >
                              <RotateCcw className="h-3 w-3" />
                              {t('uems.restoreExam')}
                            </button>
                          )}

                          {exam.status !== 'deleted' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runExamLifecycleAction(
                                  () =>
                                    onDeleteExamination(exam.id, {
                                      permanent: false,
                                      reason: adminActionReason.trim() || undefined,
                                    }),
                                  `${exam.title}: ${t('uems.softDeleteExam')}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                              {t('uems.softDeleteExam')}
                            </button>
                          )}

                          {isSuperOrGeneralAdmin && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setPurgeExamChecked(false);
                                setConfirmPurgeExamId(isPurgingThis ? null : exam.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-300"
                            >
                              {t('uems.permanentDeleteExam')}
                            </button>
                          )}

                          {exam.status === 'published' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {exam.publishedAt} ({exam.approvedBy})
                            </span>
                          )}
                        </div>
                      )}

                      {isPurgingThis && isSuperOrGeneralAdmin && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                        >
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={purgeExamChecked}
                              onChange={(e) => setPurgeExamChecked(e.target.checked)}
                            />
                            <span>{t('uems.confirmPermanentLabel')}</span>
                          </label>
                          <button
                            type="button"
                            disabled={busy || !purgeExamChecked}
                            onClick={() => {
                              setConfirmPurgeExamId(null);
                              void runExamLifecycleAction(
                                () =>
                                  onDeleteExamination(exam.id, {
                                    permanent: true,
                                    confirmPermanentDelete: true,
                                    reason: adminActionReason.trim() || 'Confirmed permanent purge',
                                  }),
                                `${exam.title}: ${t('uems.permanentDeleteExam')}`,
                              );
                            }}
                            className="rounded-md bg-rose-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
                          >
                            {t('common.confirm')}
                          </button>
                        </div>
                      )}

                      {isEditingThis && (
                        <form
                          onClick={(e) => e.stopPropagation()}
                          onSubmit={(e) => void handleSaveExamEdit(e, exam.id)}
                          className="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950"
                        >
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              required
                            />
                            <select
                              value={editSubjectId}
                              onChange={(e) => setEditSubjectId(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              {subjects.map((sub) => (
                                <option key={sub.id} value={sub.id}>
                                  {sub.name}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editGradeLevel}
                              onChange={(e) => setEditGradeLevel(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              {EDUCATION_LEVELS.map((lvl) => (
                                <option key={lvl} value={lvl}>
                                  {lvl}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={editSemester}
                              onChange={(e) => setEditSemester(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                            <input
                              type="number"
                              min={10}
                              max={500}
                              value={editMaxScore}
                              onChange={(e) => setEditMaxScore(Number(e.target.value))}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                            />
                            {isSuperOrGeneralAdmin && (
                              <select
                                value={editSchoolId}
                                onChange={(e) => setEditSchoolId(e.target.value)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                              >
                                {schools.map((sch) => (
                                  <option key={sch.id} value={sch.id}>
                                    {sch.name}
                                  </option>
                                ))}
                              </select>
                            )}
                            <select
                              value={editInstLevel}
                              onChange={(e) => setEditInstLevel(e.target.value as InstitutionScopeLevel)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                            >
                              {INSTITUTION_LEVEL_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            type="text"
                            value={editReason}
                            onChange={(e) => setEditReason(e.target.value)}
                            placeholder={t('uems.reasonLabel')}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingExamId(null)}
                              className="rounded-md border border-slate-300 px-3 py-1 text-xs dark:border-slate-700"
                            >
                              {t('common.cancel')}
                            </button>
                            <button
                              type="submit"
                              disabled={busy}
                              className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                            >
                              {t('common.save')}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Recorded Marks for Selected Exam */}
          {activeExam && (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.markListTab')} · {activeExam.title}
                </h3>
                <span className="text-xs text-slate-500">
                  {activeExamMarks.length} {t('uems.recordsCount')}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                    <tr>
                      <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                      <th className="px-4 py-2.5 text-right">{t('uems.averageCol')}</th>
                      <th className="px-4 py-2.5">{t('uems.gradeCol')}</th>
                      <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {activeExamMarks.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-4 text-xs text-slate-500">
                          {t('common.noData')}
                        </td>
                      </tr>
                    ) : (
                      activeExamMarks.map((m) => {
                        const stu = students.find((s) => s.id === m.studentId);
                        return (
                          <tr key={m.id}>
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {stu?.fullName || m.studentId}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {m.score}/{m.maxScore}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-emerald-700 dark:text-emerald-400">
                              {m.letterGrade || '—'}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-500">
                              {m.published ? 'Published' : 'Internal'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right: Enter Exam Marks & Schedule Examination */}
        <div className="space-y-6 lg:col-span-5">
          {canCreateOrMark && (
            <>
              <form
                onSubmit={handleSaveMark}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.recordScore')} {activeExam ? `(${activeExam.title})` : ''}
                </h3>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('uems.studentCol')}
                  </label>
                  <select
                    value={markStudentId}
                    onChange={(e) => setMarkStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.gradeLevel})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('uems.averageCol')} (Max {activeExam?.maxScore || 100})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={activeExam?.maxScore || 100}
                    value={markScore}
                    onChange={(e) => setMarkScore(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !activeExam}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {t('uems.saveMarkGrade')}
                </button>
              </form>

              <form
                onSubmit={handleCreateExam}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <FilePlus2 className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.scheduleExam')}
                  </h3>
                </div>
                <input
                  type="text"
                  placeholder={t('uems.scheduleExam')}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                {isSuperOrGeneralAdmin && schools.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={examSchoolId}
                      onChange={(e) => setExamSchoolId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {schools.map((sch) => (
                        <option key={sch.id} value={sch.id}>
                          {sch.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={institutionLevel}
                      onChange={(e) => setInstitutionLevel(e.target.value as InstitutionScopeLevel)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {INSTITUTION_LEVEL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {EDUCATION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    placeholder="Semester"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={maxScore}
                    onChange={(e) => setMaxScore(Number(e.target.value))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value as 'student' | 'teacher' | 'all')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="student">{t('auth.roleStudent')}</option>
                  <option value="teacher">{t('auth.roleTeacher')}</option>
                  <option value="all">{t('common.all')}</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  {t('uems.scheduleExam')}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Full Examination Attempts & Authorization Control */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.attemptsTitle')} ({displayedAttempts.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {showAllExamAttempts || !activeExam
                ? t('common.all')
                : `${activeExam.title} · ${activeExam.schoolName || activeExam.schoolId}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAllExamAttempts((prev) => !prev)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {showAllExamAttempts ? activeExam?.title || t('common.filter') : t('common.all')}
            </button>
          </div>
        </div>

        {/* Register / Create New Attempt (Allows repeated attempts even after prior submissions/approvals) */}
        {canCreateOrMark && activeExam && (
          <form
            onSubmit={handleCreateAttempt}
            className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50/60 p-5 md:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/30"
          >
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {t('uems.typeLabel')}
              </label>
              <select
                value={attemptParticipantType}
                onChange={(e) => {
                  const nextType = e.target.value as 'student' | 'teacher';
                  setAttemptParticipantType(nextType);
                  setAttemptParticipantId(
                    nextType === 'teacher' ? teachers[0]?.id || '' : students[0]?.id || '',
                  );
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="student">{t('auth.roleStudent')}</option>
                <option value="teacher">{t('auth.roleTeacher')}</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {t('uems.participantLabel')}
              </label>
              <select
                value={attemptParticipantId}
                onChange={(e) => setAttemptParticipantId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {(attemptParticipantType === 'teacher' ? teachers : students).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.schoolId})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {t('uems.averageCol')} (0–{activeExam.maxScore})
              </label>
              <input
                type="number"
                min={0}
                max={activeExam.maxScore}
                value={attemptScore}
                onChange={(e) => setAttemptScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {t('uems.statusCol')}
              </label>
              <select
                value={attemptStatus}
                onChange={(e) => setAttemptStatus(e.target.value as ExaminationAttemptRecord['status'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="registered">Registered</option>
                <option value="in_progress">In Progress</option>
                <option value="submitted">Submitted</option>
                <option value="approved">Approved</option>
                <option value="reopened">Reopened</option>
              </select>
            </div>
            <div className="md:col-span-3 flex items-end gap-2">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {t('uems.reasonLabel')}
                </label>
                <input
                  type="text"
                  value={attemptReason}
                  onChange={(e) => setAttemptReason(e.target.value)}
                  placeholder={t('uems.reasonLabel')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {t('uems.registerAttempt')}
              </button>
            </div>
          </form>
        )}

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {displayedAttempts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">{t('common.noData')}</div>
          ) : (
            displayedAttempts.map((att) => {
              const isEditingThis = editingAttemptId === att.id;
              const isHistoryOpen = expandedHistoryId === att.id;
              const isPurgingThis = confirmPurgeAttemptId === att.id;
              return (
                <div key={att.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {att.attemptCode}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {att.participantName}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {att.participantType} · {t('uems.attemptNumberLabel')} #{att.attemptNumber}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase ${attemptBadgeStyle(att.status)}`}
                        >
                          {att.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {att.examinationTitle} · {att.schoolName || att.schoolId} · {att.gradeLevel || '—'}{' '}
                        {att.section ? `(${att.section})` : ''} · Score{' '}
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {att.score}/{att.maxScore}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {canApproveOrPublish && att.status !== 'approved' && att.status !== 'deleted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runExamLifecycleAction(
                              () => onApproveAttempt(att.id, adminActionReason.trim() || undefined),
                              `${att.attemptCode}: ${t('uems.approveAttempt')}`,
                            )
                          }
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          {t('uems.approveAttempt')}
                        </button>
                      )}
                      {canApproveOrPublish && att.status !== 'rejected' && att.status !== 'deleted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runExamLifecycleAction(
                              () => onRejectAttempt(att.id, adminActionReason.trim() || 'Reviewed and rejected'),
                              `${att.attemptCode}: ${t('uems.rejectAttempt')}`,
                            )
                          }
                          className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                        >
                          {t('uems.rejectAttempt')}
                        </button>
                      )}
                      {canApproveOrPublish && att.status !== 'deleted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runExamLifecycleAction(
                              () => onReopenAttempt(att.id, adminActionReason.trim() || 'Reopened by administrator'),
                              `${att.attemptCode}: ${t('uems.reopenAttempt')}`,
                            )
                          }
                          className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                        >
                          {t('uems.reopenAttempt')}
                        </button>
                      )}
                      {canCreateOrMark && att.status !== 'deleted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => (isEditingThis ? setEditingAttemptId(null) : startEditAttempt(att))}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          {t('uems.editAttempt')}
                        </button>
                      )}
                      {canApproveOrPublish && att.status !== 'deleted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runExamLifecycleAction(
                              () =>
                                onDeleteAttempt(att.id, {
                                  permanent: false,
                                  reason: adminActionReason.trim() || undefined,
                                }),
                              `${att.attemptCode}: ${t('uems.deleteAttempt')}`,
                            )
                          }
                          className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          {t('uems.deleteAttempt')}
                        </button>
                      )}
                      {canApproveOrPublish && att.status === 'deleted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runExamLifecycleAction(
                              () => onRestoreAttempt(att.id, adminActionReason.trim() || undefined),
                              `${att.attemptCode}: ${t('uems.restoreAttempt')}`,
                            )
                          }
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          {t('uems.restoreAttempt')}
                        </button>
                      )}
                      {isSuperOrGeneralAdmin && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setPurgeAttemptChecked(false);
                            setConfirmPurgeAttemptId(isPurgingThis ? null : att.id);
                          }}
                          className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-300"
                        >
                          {t('uems.permanentDeleteExam')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedHistoryId(isHistoryOpen ? null : att.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <History className="h-3 w-3" />
                        {t('uems.attemptHistory')} ({att.history?.length || 0})
                      </button>
                    </div>
                  </div>

                  {isPurgingThis && isSuperOrGeneralAdmin && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={purgeAttemptChecked}
                          onChange={(e) => setPurgeAttemptChecked(e.target.checked)}
                        />
                        <span>{t('uems.confirmPermanentLabel')}</span>
                      </label>
                      <button
                        type="button"
                        disabled={busy || !purgeAttemptChecked}
                        onClick={() => {
                          setConfirmPurgeAttemptId(null);
                          void runExamLifecycleAction(
                            () =>
                              onDeleteAttempt(att.id, {
                                permanent: true,
                                confirmPermanentDelete: true,
                                reason: adminActionReason.trim() || 'Confirmed permanent attempt purge',
                              }),
                            `${att.attemptCode}: ${t('uems.permanentDeleteExam')}`,
                          );
                        }}
                        className="rounded-md bg-rose-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
                      >
                        {t('common.confirm')}
                      </button>
                    </div>
                  )}

                  {isEditingThis && (
                    <form
                      onSubmit={(e) => void handleSaveAttemptEdit(e, att.id)}
                      className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <input
                        type="number"
                        min={0}
                        max={att.maxScore}
                        value={editAttemptScore}
                        onChange={(e) => setEditAttemptScore(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                      />
                      <select
                        value={editAttemptStatus}
                        onChange={(e) => setEditAttemptStatus(e.target.value as ExaminationAttemptRecord['status'])}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="registered">Registered</option>
                        <option value="in_progress">In Progress</option>
                        <option value="submitted">Submitted</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Rejected</option>
                        <option value="reopened">Reopened</option>
                      </select>
                      <input
                        type="text"
                        value={editAttemptReason}
                        onChange={(e) => setEditAttemptReason(e.target.value)}
                        placeholder={t('uems.reasonLabel')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingAttemptId(null)}
                          className="rounded-md border border-slate-300 px-3 py-1 text-xs dark:border-slate-700"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                        >
                          {t('common.save')}
                        </button>
                      </div>
                    </form>
                  )}

                  {isHistoryOpen && (
                    <div className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                      {(att.history || []).length === 0 ? (
                        <p className="text-slate-500">{t('common.noData')}</p>
                      ) : (
                        att.history.map((h) => (
                          <div
                            key={h.id}
                            className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5 last:border-b-0 last:pb-0 dark:border-slate-800"
                          >
                            <div>
                              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                {h.action}
                              </span>{' '}
                              · <span className="font-medium text-slate-800 dark:text-slate-200">{h.actorName}</span>{' '}
                              <span className="text-slate-500">({h.actorRole})</span>
                              {h.reason ? <span className="text-slate-600 dark:text-slate-300"> — {h.reason}</span> : null}
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">{h.timestamp}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
