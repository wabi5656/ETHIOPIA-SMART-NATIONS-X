import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Banknote,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  History,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import type { Student } from '../../types/uems.ts';
import type {
  BehaviourCategoryRecord,
  BehaviourRemovalRequest,
  StudentBehaviourRecordV2,
  StudentCharacterCertificate,
} from '../../types/behaviourBusiness2050.ts';
import {
  buildQrMatrix,
  exportCharacterCertificatePng,
} from '../../utils/characterCertificateCanvas.ts';
import {
  AddisAbabaCrestSvg,
  AddisAbabaOfficialSealSvg,
  AddisAbabaWatermarkSvg,
  SignatureInkSvg,
} from '../../components/AddisAbabaEducationCrest.tsx';

interface Props {
  student: Student;
  authToken?: string | null;
  userRole: string;
}

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-300',
  pending: 'bg-amber-50 text-amber-800 border-amber-300',
  under_review: 'bg-blue-50 text-blue-800 border-blue-300',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  rejected: 'bg-red-50 text-red-800 border-red-300',
  returned_for_correction: 'bg-orange-50 text-orange-800 border-orange-300',
  disputed: 'bg-purple-50 text-purple-800 border-purple-300',
  removed: 'bg-slate-200 text-slate-600 border-slate-400 line-through',
};

const REMOVAL_STATUS_BADGE: Record<string, string> = {
  pending_verification: 'bg-amber-50 text-amber-900 border-amber-300',
  verified_and_removed: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  rejected: 'bg-red-50 text-red-800 border-red-300',
};

const PAYMENT_METHODS = [
  'Telebirr',
  'Commercial Bank of Ethiopia (CBE)',
  'CBE Birr',
  'Awash Bank',
  'Dashen Bank',
  'Bank of Abyssinia (BOA)',
  'Cash Receipt (School Finance)',
];

export const StudentProfileBehaviourPanel: React.FC<Props> = ({
  student,
  authToken,
  userRole,
}) => {
  const [records, setRecords] = useState<StudentBehaviourRecordV2[]>([]);
  const [categories, setCategories] = useState<BehaviourCategoryRecord[]>([]);
  const [certificates, setCertificates] = useState<StudentCharacterCertificate[]>([]);
  const [removalRequests, setRemovalRequests] = useState<BehaviourRemovalRequest[]>([]);
  const [autoPositiveNarrative, setAutoPositiveNarrative] = useState<string | undefined>(undefined);
  const [directPublishEnabled, setDirectPublishEnabled] = useState<boolean>(true);
  const [removalFeeEtb, setRemovalFeeEtb] = useState<number>(1000);
  const [viewMode, setViewMode] = useState<'summary' | 'add' | 'history' | 'status'>('summary');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Entry form state
  const [catType, setCatType] = useState<'positive' | 'improvement'>('positive');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [occurrenceDate, setOccurrenceDate] = useState(new Date().toISOString().slice(0, 10));
  const [incidentContext, setIncidentContext] = useState('');
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [teacherRecommendation, setTeacherRecommendation] = useState('');
  const [visibility, setVisibility] = useState<
    'public_verified' | 'guardian_and_admin' | 'confidential_admin_only' | 'custom_recipient'
  >('guardian_and_admin');
  const [personDraft, setPersonDraft] = useState('');
  const [authorizedPersons, setAuthorizedPersons] = useState<string[]>([]);
  const [institutionDraft, setInstitutionDraft] = useState('');
  const [authorizedInstitutions, setAuthorizedInstitutions] = useState<string[]>([]);
  const [printModalCert, setPrintModalCert] = useState<StudentCharacterCertificate | null>(null);

  // 1,000 ETB Removal Fee form state
  const [payingRecordId, setPayingRecordId] = useState<string | null>(null);
  const [payerName, setPayerName] = useState(student.fullName);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [amountEtb, setAmountEtb] = useState<string>('1000');
  const [transactionReference, setTransactionReference] = useState('');
  const [removalReason, setRemovalReason] = useState('');

  // Owner/Admin direct removal inline state
  const [removingRecordId, setRemovingRecordId] = useState<string | null>(null);
  const [adminRemoveReason, setAdminRemoveReason] = useState('');

  const isAdmin = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ].includes(userRole);

  const canDirectRemove = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
  ].includes(userRole);

  const authHeaders = useCallback((): HeadersInit => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    return headers;
  }, [authToken]);

  const loadData = useCallback(async () => {
    if (!authToken) return;
    try {
      const [recRes, cfgRes] = await Promise.all([
        fetch(`/api/students/${encodeURIComponent(student.id)}/behaviour-records`, {
          headers: authHeaders(),
        }),
        fetch('/api/behaviour/categories', { headers: authHeaders() }),
      ]);
      if (recRes.ok) {
        const d = await recRes.json();
        setRecords(d.records || []);
        setCertificates(d.certificates || []);
        setRemovalRequests(d.removalRequests || []);
        setAutoPositiveNarrative(d.autoPositiveNarrative || undefined);
        if (d.config) {
          setDirectPublishEnabled(d.config.directPublishEnabled !== false);
          const fee = Number(d.config.removalFeeEtb);
          if (Number.isFinite(fee) && fee >= 0) {
            setRemovalFeeEtb(fee);
            setAmountEtb(String(fee));
          }
        }
      }
      if (cfgRes.ok) {
        const c = await cfgRes.json();
        setCategories(c.categories || []);
      }
    } catch {
      // Quiet fallback when offline or unauthenticated
    }
  }, [authHeaders, authToken, student.id]);

  useEffect(() => {
    setPayerName(student.fullName);
  }, [student.fullName]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredCategories = categories.filter((c) => c.type === catType && c.active);
  useEffect(() => {
    if (filteredCategories.length > 0 && !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [filteredCategories, categoryId]);

  const mergeUniqueItems = (existing: string[], draft: string): string[] => {
    const combined = [
      ...existing,
      ...draft
        .split(/[,;\n]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of combined) {
      const key = item.toLowerCase();
      if (!seen.has(key) && out.length < 20) {
        seen.add(key);
        out.push(item.slice(0, 140));
      }
    }
    return out;
  };

  const handleAddPerson = () => {
    if (!personDraft.trim()) return;
    setAuthorizedPersons((prev) => mergeUniqueItems(prev, personDraft));
    setPersonDraft('');
  };

  const handleAddInstitution = () => {
    if (!institutionDraft.trim()) return;
    setAuthorizedInstitutions((prev) => mergeUniqueItems(prev, institutionDraft));
    setInstitutionDraft('');
  };

  const handleSaveRecord = async (submitImmediately: boolean) => {
    if (!authToken) {
      setFeedback({ type: 'err', text: 'Sign in as a teacher or administrator to record behaviour.' });
      return;
    }
    const finalPersons = mergeUniqueItems(authorizedPersons, personDraft);
    const finalInstitutions = mergeUniqueItems(authorizedInstitutions, institutionDraft);
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(student.id)}/behaviour-records`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          categoryId,
          description,
          occurrenceDate,
          incidentContext: incidentContext || 'School classroom environment',
          observationType: catType,
          evidenceSummary: evidenceSummary || undefined,
          teacherRecommendation: teacherRecommendation || undefined,
          visibility,
          authorizedPersons: finalPersons,
          authorizedInstitutions: finalInstitutions,
          submitImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not save behaviour record.' });
      } else {
        const stampedDirectly = Boolean(data.record?.directPublished);
        setFeedback({
          type: 'ok',
          text: stampedDirectly
            ? `Stamped directly to Certificate, Report Card & Transcript and authorized recipients notified.${data.record?.autoPositiveNarrative ? ' Positive conduct statement auto-generated.' : ''}`
            : submitImmediately
              ? 'Behaviour record saved & submitted for administrator review.'
              : 'Behaviour record saved as draft.',
        });
        setDescription('');
        setIncidentContext('');
        setEvidenceSummary('');
        setTeacherRecommendation('');
        setPersonDraft('');
        setAuthorizedPersons([]);
        setInstitutionDraft('');
        setAuthorizedInstitutions([]);
        setViewMode('history');
        await loadData();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error saving record.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForReview = async (recordId: string) => {
    if (!authToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/behaviour-records/${encodeURIComponent(recordId)}/submit`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) setFeedback({ type: 'err', text: data.error || 'Submit failed.' });
      else {
        setFeedback({ type: 'ok', text: 'Submitted to Admin Behaviour Approval Dashboard.' });
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCertificate = async () => {
    if (!authToken) {
      setFeedback({ type: 'err', text: 'Sign in as an authorized administrator first.' });
      return;
    }
    const finalPersons = mergeUniqueItems(authorizedPersons, personDraft);
    const finalInstitutions = mergeUniqueItems(authorizedInstitutions, institutionDraft);
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/students/${encodeURIComponent(student.id)}/character-certificates/generate`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            authorizedPersons: finalPersons,
            authorizedInstitutions: finalInstitutions,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not generate certificate.' });
      } else {
        setFeedback({
          type: 'ok',
          text: `Character Certificate ${data.certificate.certificateNumber} generated from approved records!`,
        });
        await loadData();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error generating certificate.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadLatest = async (certOverride?: StudentCharacterCertificate) => {
    const target = certOverride || certificates[0];
    if (!target) {
      setFeedback({
        type: 'err',
        text: 'No generated Character Certificate yet. Approve a record and click GENERATE CHARACTER CERTIFICATE first.',
      });
      return;
    }
    await exportCharacterCertificatePng(target, student.photoDataUrl);
    setFeedback({ type: 'ok', text: `Downloaded ${target.certificateNumber}.png (with photo & full layout)` });
  };

  const handleOpenPrintPreview = () => {
    const latest = certificates[0];
    if (!latest) {
      setFeedback({
        type: 'err',
        text: 'No generated Character Certificate yet. Approve a record and click GENERATE CHARACTER CERTIFICATE first.',
      });
      return;
    }
    setPrintModalCert(latest);
  };

  useEffect(() => {
    const cleanupPrintClass = () => {
      document.body.classList.remove('printing-certificate-modal');
    };
    window.addEventListener('afterprint', cleanupPrintClass);
    return () => {
      window.removeEventListener('afterprint', cleanupPrintClass);
      cleanupPrintClass();
    };
  }, []);

  const handleTriggerPrint = () => {
    document.body.classList.add('printing-certificate-modal');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-certificate-modal');
      }, 600);
    }, 80);
  };

  const qrCells = useMemo(
    () => (printModalCert ? buildQrMatrix(printModalCert.verificationCode) : []),
    [printModalCert],
  );

  const handleSubmitRemovalFee = async (recordId: string) => {
    if (!authToken) {
      setFeedback({ type: 'err', text: 'Sign in first to submit a removal fee reference.' });
      return;
    }
    const parsedAmount = Number(amountEtb);
    if (!Number.isFinite(parsedAmount) || parsedAmount < removalFeeEtb) {
      setFeedback({ type: 'err', text: `Minimum removal fee is ${removalFeeEtb} ETB.` });
      return;
    }
    if (transactionReference.trim().length < 4) {
      setFeedback({ type: 'err', text: 'Enter the payment transaction reference / receipt number (at least 4 characters).' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/behaviour-records/${encodeURIComponent(recordId)}/removal-request`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          amountEtb: parsedAmount,
          payerName: payerName.trim() || student.fullName,
          paymentMethod,
          transactionReference: transactionReference.trim(),
          reason: removalReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Could not submit removal fee request.' });
      } else {
        setFeedback({
          type: 'ok',
          text: `${parsedAmount} ETB payment reference (${transactionReference.trim()}) logged as pending verification. Owner/Admin must verify before removal.`,
        });
        setPayingRecordId(null);
        setTransactionReference('');
        setRemovalReason('');
        await loadData();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error submitting removal fee request.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDirectRemove = async (recordId: string) => {
    if (!authToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/behaviour-records/${encodeURIComponent(recordId)}/remove`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ reason: adminRemoveReason.trim() || 'Removed by Owner/Admin' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Only Owner or Administrator can remove this record.' });
      } else {
        setFeedback({ type: 'ok', text: 'Record removed from Certificate, Report Card & Transcript and audit logged.' });
        setRemovingRecordId(null);
        setAdminRemoveReason('');
        await loadData();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error removing record.' });
    } finally {
      setBusy(false);
    }
  };

  const approvedCount = records.filter((r) => r.status === 'approved').length;
  const pendingCount = records.filter((r) => r.status === 'pending' || r.status === 'under_review').length;
  const draftRecord = records.find((r) => r.status === 'draft' || r.status === 'returned_for_correction');
  const positiveCount = records.filter((r) => r.categoryType === 'positive' && r.status !== 'removed').length;
  const improvementCount = records.filter((r) => r.categoryType === 'improvement' && r.status !== 'removed').length;
  const pendingRemovalCount = removalRequests.filter((r) => r.status === 'pending_verification').length;

  return (
    <section className="mt-4 rounded-xl border border-[#0b2d82]/25 bg-blue-50/35 p-3.5 dark:border-blue-900/50 dark:bg-slate-950/60">
      <div className="flex items-start justify-between gap-2 border-b border-blue-200/70 pb-2.5 dark:border-slate-800">
        <div>
          <h4 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-[#0b2d82] uppercase dark:text-blue-300">
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Student Behaviour Record</span>
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
            {student.fullName} · {student.studentCode} · {student.gradeLevel}-{student.section} · {student.academicYear}
          </p>
        </div>
        <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
          {approvedCount} Approved
        </span>
      </div>

      {/* Direct Publish & Fee Policy Notice */}
      <div className="mt-2.5 rounded-lg border border-blue-200 bg-white/85 px-2.5 py-2 text-[10px] leading-snug text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
        <strong className="text-[#0b2d82] dark:text-blue-300">
          {directPublishEnabled ? 'Direct Stamp Active:' : 'Approval Queue Mode:'}
        </strong>{' '}
        {directPublishEnabled
          ? `Behaviour entries publish immediately to Certificate, Report Card & Transcript and notify admin-authorized recipients. Only the Application Owner or authorized Admin can remove a stamped record (student removal fee: ${removalFeeEtb.toLocaleString()} ETB).`
          : 'Entries require administrator review before publication.'}
      </div>

      {/* Automatic Positive Conduct Narrative */}
      {autoPositiveNarrative && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/90 px-2.5 py-2 text-[11px] text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <div>
            <span className="font-bold">Auto Positive Conduct Statement: </span>
            <span>{autoPositiveNarrative}</span>
          </div>
        </div>
      )}

      {/* Live metrics */}
      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center text-[11px]">
        <div className="rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="font-mono text-sm font-bold text-emerald-700">{positiveCount}</div>
          <div className="text-[10px] text-slate-500">Positive</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="font-mono text-sm font-bold text-amber-700">{improvementCount}</div>
          <div className="text-[10px] text-slate-500">Improvement</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="font-mono text-sm font-bold text-[#0b2d82]">
            {pendingRemovalCount > 0 ? pendingRemovalCount : pendingCount}
          </div>
          <div className="text-[10px] text-slate-500">
            {pendingRemovalCount > 0 ? 'Fee Pending' : 'Pending Review'}
          </div>
        </div>
      </div>

      {/* Exact 6 required action buttons */}
      <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setViewMode(viewMode === 'add' ? 'summary' : 'add')}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0b2d82] px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-white hover:bg-blue-900"
        >
          <Plus className="h-3 w-3" />
          <span>+ ADD BEHAVIOUR RECORD</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode(viewMode === 'history' ? 'summary' : 'history')}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <History className="h-3 w-3" />
          <span>VIEW BEHAVIOUR HISTORY</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (draftRecord) void handleSubmitForReview(draftRecord.id);
            else setViewMode('add');
          }}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-amber-900 hover:bg-amber-100 disabled:opacity-50"
        >
          <Send className="h-3 w-3" />
          <span>SUBMIT FOR ADMIN REVIEW</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode(viewMode === 'status' ? 'summary' : 'status')}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-[#0b2d82] hover:bg-blue-100"
        >
          <ShieldAlert className="h-3 w-3" />
          <span>VIEW APPROVAL STATUS</span>
        </button>
        <button
          type="button"
          disabled={busy || !isAdmin}
          onClick={() => void handleGenerateCertificate()}
          title={isAdmin ? 'Generate verified certificate from approved records' : 'Administrator approval required'}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#d4a62a] bg-emerald-700 px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          <Award className="h-3 w-3 text-[#fde68a]" />
          <span>GENERATE CHARACTER CERTIFICATE</span>
        </button>
        <div className="grid grid-cols-2 gap-1.5 sm:col-span-2">
          <button
            type="button"
            onClick={() => void handleDownloadLatest()}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#0b2d82] bg-white px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-[#0b2d82] hover:bg-blue-50"
          >
            <Download className="h-3 w-3" />
            <span>DOWNLOAD CERTIFICATE</span>
          </button>
          <button
            type="button"
            onClick={handleOpenPrintPreview}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#d4a62a] bg-[#0b2d82] px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-white hover:bg-blue-900"
          >
            <Printer className="h-3 w-3 text-[#fde68a]" />
            <span>PRINT CERTIFICATE</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-2.5 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
            feedback.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <XCircle className="h-3.5 w-3.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Teacher Entry Form */}
      {viewMode === 'add' && (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setCatType('positive')}
              className={`rounded-md py-1 text-[11px] font-semibold ${
                catType === 'positive'
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-300 text-slate-600'
              }`}
            >
              Positive Behaviour (10)
            </button>
            <button
              type="button"
              onClick={() => setCatType('improvement')}
              className={`rounded-md py-1 text-[11px] font-semibold ${
                catType === 'improvement'
                  ? 'bg-amber-600 text-white'
                  : 'border border-slate-300 text-slate-600'
              }`}
            >
              Areas for Improvement (7)
            </button>
          </div>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            {filteredCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Factual, respectful, non-discriminatory behaviour description..."
            className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={occurrenceDate}
              onChange={(e) => setOccurrenceDate(e.target.value)}
              className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={visibility}
              onChange={(e) =>
                setVisibility(
                  e.target.value as
                    | 'public_verified'
                    | 'guardian_and_admin'
                    | 'confidential_admin_only'
                    | 'custom_recipient',
                )
              }
              className="rounded-md border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="guardian_and_admin">Guardian &amp; Admin</option>
              <option value="public_verified">Eligible if Approved</option>
              <option value="confidential_admin_only">Confidential Admin Only</option>
              <option value="custom_recipient">Custom Person / Institution</option>
            </select>
          </div>

          {/* Admin Custom Recipients: Any Person & Any Institution */}
          <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-2.5 dark:border-blue-900/60 dark:bg-slate-950/70">
            <p className="text-[10px] font-bold tracking-wide text-[#0b2d82] uppercase dark:text-blue-300">
              Authorized Person(s) &amp; Institution(s) (Type to Add Any)
            </p>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <UserPlus className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={personDraft}
                  onChange={(e) => setPersonDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddPerson();
                    }
                  }}
                  placeholder="Type person / recipient name..."
                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-2 pl-7 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={handleAddPerson}
                className="shrink-0 rounded-md bg-[#0b2d82] px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-blue-900"
              >
                + Add
              </button>
            </div>
            {authorizedPersons.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {authorizedPersons.map((person) => (
                  <span
                    key={person}
                    className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0b2d82] dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
                  >
                    <span>{person}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAuthorizedPersons((prev) => prev.filter((item) => item !== person))
                      }
                      aria-label={`Remove ${person}`}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Building2 className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={institutionDraft}
                  onChange={(e) => setInstitutionDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddInstitution();
                    }
                  }}
                  placeholder="Type institution / organization name..."
                  className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-2 pl-7 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={handleAddInstitution}
                className="shrink-0 rounded-md bg-emerald-700 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-800"
              >
                + Add
              </button>
            </div>
            {authorizedInstitutions.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {authorizedInstitutions.map((inst) => (
                  <span
                    key={inst}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                  >
                    <span>{inst}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAuthorizedInstitutions((prev) => prev.filter((item) => item !== inst))
                      }
                      aria-label={`Remove ${inst}`}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <input
            type="text"
            value={incidentContext}
            onChange={(e) => setIncidentContext(e.target.value)}
            placeholder="Context of the incident / setting"
            className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={evidenceSummary}
            onChange={(e) => setEvidenceSummary(e.target.value)}
            placeholder="Supporting evidence (optional)"
            className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={teacherRecommendation}
            onChange={(e) => setTeacherRecommendation(e.target.value)}
            placeholder="Teacher recommendation (optional)"
            className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveRecord(false)}
              className="flex-1 rounded-md border border-slate-300 py-1.5 text-[11px] font-semibold hover:bg-slate-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveRecord(true)}
              className="flex-1 rounded-md bg-[#0b2d82] py-1.5 text-[11px] font-semibold text-white hover:bg-blue-900"
            >
              {directPublishEnabled ? 'Save & Stamp Directly' : 'Save & Submit for Review'}
            </button>
          </div>
        </div>
      )}

      {/* History / Approval Status / 1,000 ETB Removal Fee view */}
      {(viewMode === 'history' || viewMode === 'status') && (
        <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
          {records.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-slate-500">
              {authToken
                ? 'No behaviour records logged for this student yet.'
                : 'Sign in to load student behaviour records.'}
            </p>
          ) : (
            records.map((rec) => {
              const recRequests = removalRequests.filter((rr) => rr.behaviourRecordId === rec.id);
              const feeAmt = rec.removalFeeEtb ?? removalFeeEtb;
              return (
                <div
                  key={rec.id}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {rec.categoryName}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        STATUS_BADGE[rec.status] || STATUS_BADGE.pending
                      }`}
                    >
                      {rec.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{rec.description}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {rec.occurrenceDate} · By {rec.recordingTeacherName}
                    {rec.directPublished && rec.status !== 'removed' ? ' · Stamped on Certificate, Report Card & Transcript' : ''}
                  </p>
                  {rec.autoPositiveNarrative && rec.status !== 'removed' && (
                    <p className="mt-1 rounded bg-emerald-50 px-1.5 py-1 text-[10px] text-emerald-900">
                      Auto-Praise: {rec.autoPositiveNarrative}
                    </p>
                  )}
                  {rec.officialAdminRemarks && (
                    <p className="mt-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-[#0b2d82]">
                      {rec.officialAdminRemarks}
                    </p>
                  )}
                  {((rec.authorizedPersons && rec.authorizedPersons.length > 0) ||
                    (rec.authorizedInstitutions && rec.authorizedInstitutions.length > 0)) && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(rec.authorizedPersons || []).map((person) => (
                        <span
                          key={`p-${rec.id}-${person}`}
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-[#0b2d82]"
                        >
                          <UserPlus className="h-2.5 w-2.5" />
                          <span>{person}</span>
                        </span>
                      ))}
                      {(rec.authorizedInstitutions || []).map((inst) => (
                        <span
                          key={`i-${rec.id}-${inst}`}
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-800"
                        >
                          <Building2 className="h-2.5 w-2.5" />
                          <span>{inst}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {rec.status === 'removed' && rec.removedBy && (
                    <p className="mt-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                      Removed by {rec.removedBy} ({rec.removedAt}) — {rec.removalReason}
                    </p>
                  )}

                  {/* Existing removal fee requests for this record */}
                  {recRequests.map((rr) => (
                    <div
                      key={rr.id}
                      className={`mt-1.5 rounded border px-2 py-1 text-[10px] ${
                        REMOVAL_STATUS_BADGE[rr.status] || REMOVAL_STATUS_BADGE.pending_verification
                      }`}
                    >
                      <span className="font-bold">
                        {rr.amountEtb.toLocaleString()} ETB Removal Request ({rr.status.replace(/_/g, ' ')})
                      </span>{' '}
                      · {rr.paymentMethod} Ref: <span className="font-mono">{rr.transactionReference}</span>
                      {rr.adminNote ? ` · ${rr.adminNote}` : ''}
                    </div>
                  ))}

                  {/* Action Buttons for active records */}
                  {rec.status !== 'removed' && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setPayingRecordId(payingRecordId === rec.id ? null : rec.id);
                          setAmountEtb(String(feeAmt));
                          setRemovingRecordId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                      >
                        <Banknote className="h-3 w-3" />
                        <span>Pay {feeAmt.toLocaleString()} ETB Removal Fee</span>
                      </button>
                      {canDirectRemove && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRemovingRecordId(removingRecordId === rec.id ? null : rec.id);
                            setPayingRecordId(null);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-red-400 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-800 hover:bg-red-100"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Remove (Owner/Admin Only)</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Inline Student 1,000 ETB Removal Fee Form */}
                  {payingRecordId === rec.id && (
                    <div className="mt-2 space-y-1.5 rounded-lg border border-amber-300 bg-amber-50/60 p-2.5 text-[10px]">
                      <p className="font-bold text-amber-950">
                        Submit {feeAmt.toLocaleString()} ETB Removal Fee Payment Reference
                      </p>
                      <p className="text-amber-900/90">
                        Logs your payment receipt for Owner/Admin verification. No automatic bank charge is processed in this form.
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={payerName}
                          onChange={(e) => setPayerName(e.target.value)}
                          placeholder="Student / Payer name"
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                        />
                        <input
                          type="number"
                          min={feeAmt}
                          value={amountEtb}
                          onChange={(e) => setAmountEtb(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                        />
                      </div>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                      >
                        {PAYMENT_METHODS.map((pm) => (
                          <option key={pm} value={pm}>
                            {pm}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={transactionReference}
                        onChange={(e) => setTransactionReference(e.target.value)}
                        placeholder="Bank / Telebirr transaction reference / receipt ID"
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                      />
                      <input
                        type="text"
                        value={removalReason}
                        onChange={(e) => setRemovalReason(e.target.value)}
                        placeholder="Optional note / reason for removal request"
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSubmitRemovalFee(rec.id)}
                          className="flex-1 rounded bg-[#0b2d82] py-1 text-[10px] font-bold text-white hover:bg-blue-900 disabled:opacity-50"
                        >
                          Submit Payment Reference
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayingRecordId(null)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Owner/Admin Removal Reason Form */}
                  {removingRecordId === rec.id && canDirectRemove && (
                    <div className="mt-2 space-y-1.5 rounded-lg border border-red-300 bg-red-50/70 p-2.5 text-[10px]">
                      <p className="font-bold text-red-900">Owner / Admin Removal Override</p>
                      <input
                        type="text"
                        value={adminRemoveReason}
                        onChange={(e) => setAdminRemoveReason(e.target.value)}
                        placeholder="Removal reason / verified receipt reference..."
                        className="w-full rounded border border-red-300 bg-white px-2 py-1 text-[11px]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDirectRemove(rec.id)}
                          className="flex-1 rounded bg-red-700 py-1 text-[10px] font-bold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          Confirm Remove from All Docs
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemovingRecordId(null)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {certificates.length > 0 && (
        <p className="mt-2 text-[10px] font-medium text-emerald-800 dark:text-emerald-400">
          Latest Certificate: <span className="font-mono">{certificates[0].certificateNumber}</span> (QR: <span className="font-mono">{certificates[0].verificationCode}</span>)
        </p>
      )}

      {/* Exact-Shape Printable Character Certificate Modal (preserves photo, colors, crest, watermark, borders & custom recipients) */}
      {printModalCert &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto p-3">
            <div
              className="no-print fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
              onClick={() => setPrintModalCert(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-full max-w-4xl flex-col gap-3">
              {/* Top Modal Controls (hidden when printing) */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-white shadow-xl">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-[#fde68a]" />
                  <span className="text-xs font-bold tracking-wide uppercase">
                    Character Certificate Preview &amp; Print
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadLatest(printModalCert)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-400 bg-blue-950 px-3 py-1.5 text-[11px] font-bold text-blue-100 hover:bg-blue-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTriggerPrint}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#eab308] px-3 py-1.5 text-[11px] font-extrabold text-[#0b2d82] hover:bg-amber-400"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModalCert(null)}
                    aria-label="Close certificate preview"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Exact Certificate Sheet */}
              <div className="print-certificate-sheet print-preserve-shape relative overflow-hidden rounded-xl border-[6px] border-[#0b2d82] bg-[#fcfbf7] p-1.5 text-slate-900 shadow-2xl">
                <div className="relative flex flex-col justify-between overflow-hidden border-[3px] border-[#d4a62a] bg-[#fcfbf7] px-4 py-4 sm:px-7 sm:py-6">
                  {/* Faint Background Watermark */}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <AddisAbabaWatermarkSvg className="h-72 w-72 sm:h-80 sm:w-80" opacity={0.085} />
                  </div>

                  {/* Header Band */}
                  <div className="relative z-10 -mx-4 -mt-4 mb-4 border-b-4 border-[#eab308] bg-[#0b2d82] px-4 py-3 text-white sm:-mx-7 sm:-mt-6 sm:px-7 sm:py-4">
                    <div className="flex items-center justify-between gap-3">
                      <AddisAbabaCrestSvg className="h-14 w-14 shrink-0 sm:h-16 sm:w-16" />
                      <div className="min-w-0 flex-1 text-center">
                        <p className="text-[9px] font-bold tracking-[0.16em] text-[#fde68a] uppercase sm:text-[11px]">
                          Addis Ababa City Administration · Education Bureau
                        </p>
                        <h2 className="mt-0.5 truncate font-serif text-base font-extrabold tracking-wide uppercase sm:text-2xl">
                          {printModalCert.schoolName}
                        </h2>
                        <p className="mt-0.5 text-[9px] font-semibold tracking-[0.14em] text-blue-100 uppercase sm:text-[11px]">
                          Digital Student Conduct &amp; Character Certificate
                        </p>
                      </div>
                      <div className="hidden h-14 w-14 shrink-0 sm:block" />
                    </div>
                  </div>

                  {/* Identity + Student Portrait Photo */}
                  <div className="relative z-10 flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 text-center sm:pr-4">
                      <h3 className="font-serif text-xl font-extrabold text-[#0b2d82] sm:text-3xl">
                        Certificate of Verified Character
                      </h3>
                      <p className="mt-1.5 text-[11px] text-slate-600 sm:text-xs">
                        This certifies that based solely on verified, administrator-approved conduct records:
                      </p>
                      <p className="mt-2 font-serif text-2xl font-extrabold text-[#0b2d82] sm:text-4xl">
                        {printModalCert.studentName}
                      </p>
                      <div className="mx-auto mt-1.5 h-1 w-48 bg-[#d4a62a] sm:w-72" />
                      <p className="mt-2 font-mono text-[10px] font-bold text-slate-800 sm:text-xs">
                        Student ID: {printModalCert.studentCode} · Grade: {printModalCert.gradeLevel}-
                        {printModalCert.section} · Academic Year: {printModalCert.academicYear}
                      </p>
                    </div>

                    {/* Exact Student Photo Frame */}
                    <div className="shrink-0 text-center">
                      <div className="border-[3px] border-[#0b2d82] bg-white p-1 shadow-sm">
                        <div className="h-28 w-24 overflow-hidden border border-[#d4a62a] bg-blue-50 sm:h-32 sm:w-28">
                          {printModalCert.studentPhotoDataUrl || student.photoDataUrl ? (
                            <img
                              src={printModalCert.studentPhotoDataUrl || student.photoDataUrl}
                              alt={printModalCert.studentName}
                              className="h-full w-full object-cover object-top"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center bg-blue-50 text-[#0b2d82]">
                              <span className="font-serif text-2xl font-extrabold">
                                {printModalCert.studentName
                                  .trim()
                                  .split(/\s+/)
                                  .slice(0, 2)
                                  .map((p) => p[0] || '')
                                  .join('')
                                  .toUpperCase()}
                              </span>
                              <span className="mt-1 text-[8px] font-bold tracking-wider text-slate-500 uppercase">
                                No Photo
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-[8px] font-extrabold tracking-widest text-[#0b2d82] uppercase">
                        Student Portrait
                      </p>
                    </div>
                  </div>

                  {/* Verified Summary & Highlights */}
                  <div className="relative z-10 mt-4 space-y-2 text-center">
                    <p className="mx-auto max-w-3xl text-xs leading-relaxed text-slate-900 sm:text-sm">
                      {printModalCert.verifiedAssessmentSummary}
                    </p>
                    {printModalCert.positiveHighlights.length > 0 && (
                      <p className="mx-auto max-w-3xl font-serif text-[11px] font-semibold text-emerald-800 italic sm:text-xs">
                        Approved Positive Highlights: {printModalCert.positiveHighlights.slice(0, 3).join(' | ')}
                      </p>
                    )}
                    <p className="mx-auto max-w-3xl text-[11px] font-bold text-[#1e3a8a] sm:text-xs">
                      Official Administrative Remarks: &ldquo;{printModalCert.officialAdminRemarks}&rdquo;
                    </p>

                    {((printModalCert.authorizedPersons && printModalCert.authorizedPersons.length > 0) ||
                      (printModalCert.authorizedInstitutions &&
                        printModalCert.authorizedInstitutions.length > 0)) && (
                      <div className="mx-auto mt-2 max-w-3xl rounded-md border border-[#0b2d82]/60 bg-blue-50/90 px-3 py-2 text-[10px] font-bold text-[#0b2d82] sm:text-[11px]">
                        {printModalCert.authorizedPersons && printModalCert.authorizedPersons.length > 0 && (
                          <p>Authorized Persons: {printModalCert.authorizedPersons.join(', ')}</p>
                        )}
                        {printModalCert.authorizedInstitutions &&
                          printModalCert.authorizedInstitutions.length > 0 && (
                            <p className="mt-0.5 text-emerald-900">
                              Authorized Institutions: {printModalCert.authorizedInstitutions.join(', ')}
                            </p>
                          )}
                      </div>
                    )}
                  </div>

                  {/* Footer: Metadata, Official Seal, Signature & QR Code */}
                  <div className="relative z-10 mt-6 grid grid-cols-1 items-end gap-4 border-t border-[#d4a62a]/60 pt-4 sm:grid-cols-4">
                    <div className="space-y-0.5 text-center font-mono text-[9px] text-slate-800 sm:text-left sm:text-[10px]">
                      <p className="font-bold text-[#0b2d82]">No: {printModalCert.certificateNumber}</p>
                      <p>Verify: {printModalCert.verificationCode}</p>
                      <p>Issued: {printModalCert.issuedAt}</p>
                      <p className="truncate">SHA-256: {printModalCert.signatureHash.slice(0, 20)}...</p>
                    </div>

                    <div className="flex justify-center">
                      <AddisAbabaOfficialSealSvg
                        schoolCode={printModalCert.studentCode}
                        className="h-20 w-20 sm:h-24 sm:w-24"
                      />
                    </div>

                    <div className="flex flex-col items-center text-center">
                      <span className="text-[10px] font-bold text-[#0b2d82] uppercase">
                        Authorized Signatory
                      </span>
                      <SignatureInkSvg variant="director" className="my-0.5 h-8 w-28" />
                      <div className="w-36 border-t border-slate-700 pt-1 text-[9px] font-semibold text-slate-800">
                        {printModalCert.issuedBy} ({printModalCert.issuedByRole})
                      </div>
                    </div>

                    <div className="flex flex-col items-center sm:items-end">
                      <div className="border-2 border-[#0b2d82] bg-white p-1">
                        <svg
                          viewBox="0 0 21 21"
                          className="h-16 w-16 sm:h-20 sm:w-20"
                          shapeRendering="crispEdges"
                          aria-label="Certificate verification QR code"
                        >
                          {qrCells.map((row, r) =>
                            row.map((on, c) =>
                              on ? (
                                <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0b2d82" />
                              ) : null,
                            ),
                          )}
                        </svg>
                      </div>
                    </div>
                  </div>

                  <p className="relative z-10 mt-3 text-center font-serif text-[10px] font-bold text-[#0b2d82] italic sm:text-xs">
                    Education for a Prosperous Addis Ababa · Verify Digitally via QR Code
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
};
