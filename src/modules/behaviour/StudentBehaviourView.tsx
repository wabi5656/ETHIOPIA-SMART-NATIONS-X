import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSearch,
  Lock,
  Printer,
  RotateCcw,
  Settings,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AuthState, Student } from '../../types/uems.ts';
import type {
  BehaviourAdminAuditLog,
  BehaviourCategoryRecord,
  BehaviourDisputeRecord,
  BehaviourModuleConfig,
  BehaviourRemovalRequest,
  CharacterCertificateTemplate,
  StudentBehaviourRecordV2,
  StudentCharacterCertificate,
} from '../../types/behaviourBusiness2050.ts';
import {
  AddisAbabaCrestSvg,
  AddisAbabaOfficialSealSvg,
  AddisAbabaWatermarkSvg,
  SignatureInkSvg,
} from '../../components/AddisAbabaEducationCrest.tsx';
import { exportCharacterCertificatePng } from '../../utils/characterCertificateCanvas.ts';

interface Props {
  auth: AuthState;
  authToken?: string | null;
  students: Student[];
  onRequireAuth: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  draft: 'border-slate-300 bg-slate-100 text-slate-700',
  pending: 'border-amber-300 bg-amber-50 text-amber-800',
  under_review: 'border-blue-300 bg-blue-50 text-blue-800',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  rejected: 'border-red-300 bg-red-50 text-red-800',
  returned_for_correction: 'border-orange-300 bg-orange-50 text-orange-800',
  disputed: 'border-purple-300 bg-purple-50 text-purple-800',
  removed: 'border-slate-400 bg-slate-200 text-slate-600 line-through',
};

export const StudentBehaviourView: React.FC<Props> = ({ auth, authToken, students, onRequireAuth }) => {
  const [tab, setTab] = useState<'queue' | 'removal_fees' | 'certificates' | 'disputes' | 'controls' | 'audit'>('queue');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [records, setRecords] = useState<StudentBehaviourRecordV2[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [disputes, setDisputes] = useState<BehaviourDisputeRecord[]>([]);
  const [removalRequests, setRemovalRequests] = useState<BehaviourRemovalRequest[]>([]);
  const [certificates, setCertificates] = useState<StudentCharacterCertificate[]>([]);
  const [categories, setCategories] = useState<BehaviourCategoryRecord[]>([]);
  const [templates, setTemplates] = useState<CharacterCertificateTemplate[]>([]);
  const [auditLogs, setAuditLogs] = useState<BehaviourAdminAuditLog[]>([]);
  const [config, setConfig] = useState<BehaviourModuleConfig | null>(null);

  const [reviewRemarks, setReviewRemarks] = useState<Record<string, string>>({});
  const [removalNotes, setRemovalNotes] = useState<Record<string, string>>({});
  const [feeInput, setFeeInput] = useState<string>('1000');
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id || '');
  const [certRemarks, setCertRemarks] = useState('');
  const [activeCert, setActiveCert] = useState<StudentCharacterCertificate | null>(null);
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyOutcome, setVerifyOutcome] = useState<{ verified: boolean; message: string; cert?: Partial<StudentCharacterCertificate> } | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'positive' | 'improvement'>('positive');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const isAdmin = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'university_admin',
  ].includes(auth.role);

  const canRemove = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
  ].includes(auth.role);

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadQueue = useCallback(async () => {
    if (!authToken || !isAdmin) return;
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const res = await fetch(`/api/behaviour/admin/queue${qs}`, { headers: authHeaders() });
    if (res.ok) {
      const d = await res.json();
      setRecords(d.records || []);
      setCounts(d.counts || {});
      setDisputes(d.disputes || []);
      setRemovalRequests(d.removalRequests || []);
      setCertificates(d.certificates || []);
      setCategories(d.categories || []);
      setTemplates(d.templates || []);
      setAuditLogs(d.auditLogs || []);
      setConfig(d.config || null);
      if (d.config && Number.isFinite(Number(d.config.removalFeeEtb))) {
        setFeeInput(String(d.config.removalFeeEtb));
      }
      if (!activeCert && d.certificates?.length) setActiveCert(d.certificates[0]);
    }
  }, [activeCert, authToken, authHeaders, isAdmin, statusFilter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleReviewAction = async (
    recordId: string,
    action: 'under_review' | 'approved' | 'rejected' | 'returned_for_correction' | 'clarification_requested' | 'disputed',
  ) => {
    if (!authToken) return onRequireAuth();
    setBusy(true);
    setFeedback(null);
    const res = await fetch(`/api/behaviour-records/${encodeURIComponent(recordId)}/review`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        action,
        officialRemarks: reviewRemarks[recordId] || '',
      }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) setFeedback({ type: 'err', text: d.error || 'Could not update record.' });
    else {
      setFeedback({ type: 'ok', text: `Record updated to "${d.record.status.replace(/_/g, ' ')}".` });
      await loadQueue();
    }
  };

  const handleGenerateCert = async () => {
    if (!authToken) return onRequireAuth();
    setBusy(true);
    setFeedback(null);
    const res = await fetch(
      `/api/students/${encodeURIComponent(selectedStudentId)}/character-certificates/generate`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ officialAdminRemarks: certRemarks }),
      },
    );
    const d = await res.json();
    setBusy(false);
    if (!res.ok) setFeedback({ type: 'err', text: d.error || 'Could not generate certificate.' });
    else {
      setActiveCert(d.certificate);
      setVerifyInput(d.certificate.verificationCode);
      setFeedback({
        type: 'ok',
        text: `Generated ${d.certificate.certificateNumber} (QR: ${d.certificate.verificationCode}).`,
      });
      await loadQueue();
    }
  };

  const handleVerifyQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyInput.trim()) return;
    const res = await fetch(`/api/character-certificates/verify/${encodeURIComponent(verifyInput.trim())}`);
    const d = await res.json();
    if (res.ok && d.verified) {
      setVerifyOutcome({
        verified: true,
        message: `VERIFIED — Issued ${d.certificate.issuedAt} by ${d.certificate.issuedBy}`,
        cert: d.certificate,
      });
    } else {
      setVerifyOutcome({
        verified: false,
        message: d.message || 'Certificate not found or revoked.',
      });
    }
  };

  const handleResolveDispute = async (
    disputeId: string,
    resolution: 'resolved_upheld' | 'resolved_amended' | 'resolved_removed',
  ) => {
    setBusy(true);
    const res = await fetch(`/api/behaviour-disputes/${encodeURIComponent(disputeId)}/resolve`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ resolution, resolutionNote: `Resolved as ${resolution}` }),
    });
    setBusy(false);
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Dispute ${resolution.replace(/_/g, ' ')}.` });
      await loadQueue();
    }
  };

  const handleVerifyRemovalFee = async (
    requestId: string,
    decision: 'verify_and_remove' | 'reject',
  ) => {
    if (!authToken) return onRequireAuth();
    setBusy(true);
    setFeedback(null);
    const res = await fetch(
      `/api/behaviour/removal-requests/${encodeURIComponent(requestId)}/verify-and-remove`,
      {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          decision,
          adminNote: removalNotes[requestId] || undefined,
        }),
      },
    );
    const d = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: d.error || 'Could not process removal fee request.' });
    } else {
      setFeedback({
        type: 'ok',
        text:
          decision === 'verify_and_remove'
            ? `Verified ${d.removalRequest.amountEtb} ETB, recorded finance income, and removed entry from Certificate, Report Card & Transcript.`
            : 'Removal fee request marked as rejected.',
      });
      await loadQueue();
    }
  };

  const handleDirectRemoveRecord = async (recordId: string) => {
    if (!authToken) return onRequireAuth();
    setBusy(true);
    setFeedback(null);
    const res = await fetch(`/api/behaviour-records/${encodeURIComponent(recordId)}/remove`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ reason: reviewRemarks[recordId] || 'Removed by Owner/Admin' }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: d.error || 'Only Owner or Administrator can remove this record.' });
    } else {
      setFeedback({
        type: 'ok',
        text: 'Record removed from Certificate, Report Card & Transcript and logged to audit trail.',
      });
      await loadQueue();
    }
  };

  const handleToggleConfig = async (patch: Partial<BehaviourModuleConfig>) => {
    const res = await fetch('/api/behaviour/config', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setFeedback({ type: 'ok', text: 'Administrator policy updated and audit logged.' });
      await loadQueue();
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/behaviour/categories', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ name: newCatName, type: newCatType }),
    });
    const d = await res.json();
    if (res.ok) {
      setNewCatName('');
      setFeedback({ type: 'ok', text: `Added category "${d.category.name}".` });
      await loadQueue();
    } else setFeedback({ type: 'err', text: d.error || 'Failed to add category.' });
  };

  if (!auth.authenticated || !isAdmin) {
    return (
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-[#0b2d82]" />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Student Behaviour &amp; Character Certificate Admin Dashboard
        </h1>
        <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
          Authorized administrator sign-in is required to review conduct submissions, manage disputes, and generate verified Character Certificates.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-[#0b2d82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
          >
            Sign In as Administrator
          </button>
        </div>

        {/* Public QR Verification even when logged out */}
        <form onSubmit={handleVerifyQr} className="mx-auto mt-6 max-w-md rounded-xl border border-blue-200 bg-blue-50/50 p-4 text-left">
          <p className="text-xs font-bold text-[#0b2d82]">Public Character Certificate QR Verification</p>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              placeholder="Enter CHR-... or CERT-CHR-..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <button type="submit" className="rounded-lg bg-[#0b2d82] px-4 py-1.5 text-xs font-semibold text-white">
              Verify
            </button>
          </div>
          {verifyOutcome && (
            <p className={`mt-2 text-xs font-semibold ${verifyOutcome.verified ? 'text-emerald-700' : 'text-red-700'}`}>
              {verifyOutcome.message}
            </p>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Student Behaviour &amp; Character Certificate v2.0
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Direct behaviour stamping to Certificate, Report Card &amp; Transcript with automatic positive conduct narratives. Removal is restricted to Owner/Admin only ({config?.removalFeeEtb ?? 1000} ETB student removal fee).
          </p>
        </div>
        <div className="grid grid-cols-5 gap-2 text-center text-xs">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5">
            <div className="font-mono text-base font-bold text-amber-800">{counts.pending || 0}</div>
            <div className="text-[10px] text-amber-700">Pending</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5">
            <div className="font-mono text-base font-bold text-emerald-800">{counts.approved || 0}</div>
            <div className="text-[10px] text-emerald-700">Stamped</div>
          </div>
          <div className="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5">
            <div className="font-mono text-base font-bold text-orange-800">{counts.removalRequestsPending || 0}</div>
            <div className="text-[10px] text-orange-700">Fee Requests</div>
          </div>
          <div className="rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1.5">
            <div className="font-mono text-base font-bold text-purple-800">{counts.disputed || 0}</div>
            <div className="text-[10px] text-purple-700">Disputed</div>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5">
            <div className="font-mono text-base font-bold text-[#0b2d82]">{certificates.length}</div>
            <div className="text-[10px] text-blue-800">Certificates</div>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav className="flex flex-wrap gap-2">
        {[
          { key: 'queue', label: 'Records & Queue', icon: ClipboardCheck },
          {
            key: 'removal_fees',
            label: `${config?.removalFeeEtb ?? 1000} ETB Removal Requests${counts.removalRequestsPending ? ` (${counts.removalRequestsPending})` : ''}`,
            icon: Banknote,
          },
          { key: 'certificates', label: 'Character Certificates & QR', icon: Award },
          { key: 'disputes', label: 'Disputes & Appeals', icon: ShieldAlert },
          { key: 'controls', label: 'Admin Control Panel', icon: Settings },
          { key: 'audit', label: 'Audit Logs', icon: FileSearch },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key as typeof tab)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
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
          className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB: APPROVAL QUEUE */}
      {tab === 'queue' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {['', 'pending', 'under_review', 'approved', 'rejected', 'returned_for_correction', 'disputed', 'removed'].map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md border px-3 py-1 text-xs font-medium ${
                  statusFilter === st
                    ? 'border-[#0b2d82] bg-[#0b2d82] text-white'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {st ? st.replace(/_/g, ' ') : 'All Statuses'}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {records.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No behaviour records match this filter.
              </div>
            ) : (
              records.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {rec.studentName}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">
                          ({rec.studentCode} · {rec.gradeLevel}-{rec.section})
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-[#0b2d82]">
                        {rec.categoryName} · {rec.categoryType === 'positive' ? 'Positive Behaviour' : 'Area for Improvement'} · {rec.occurrenceDate}
                      </p>
                    </div>
                    <span className={`rounded border px-2.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLES[rec.status] || STATUS_STYLES.pending}`}>
                      {rec.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">{rec.description}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Context: {rec.incidentContext} · Teacher: {rec.recordingTeacherName}
                    {rec.evidenceSummary ? ` · Evidence: ${rec.evidenceSummary}` : ''}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={reviewRemarks[rec.id] || ''}
                      onChange={(e) => setReviewRemarks((p) => ({ ...p, [rec.id]: e.target.value }))}
                      placeholder="Official administrative remark / clarification..."
                      className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewAction(rec.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewAction(rec.id, 'returned_for_correction')}
                      className="inline-flex items-center gap-1 rounded-lg border border-orange-400 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Return
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReviewAction(rec.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-400 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                    {canRemove && rec.status !== 'removed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDirectRemoveRecord(rec.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-600 bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove (Owner/Admin Only)
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: 1,000 ETB REMOVAL REQUESTS */}
      {tab === 'removal_fees' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
            <strong>Student Removal Fee Verification ({config?.removalFeeEtb ?? 1000} ETB):</strong>{' '}
            Verify the bank or Telebirr receipt reference independently before approving. Clicking{' '}
            <em>Verify &amp; Remove</em> logs the payment in Finance Income and removes the entry from Certificate, Report Card, and Transcript with a full audit log.
          </div>
          {removalRequests.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              No student removal fee requests have been submitted yet.
            </div>
          ) : (
            removalRequests.map((rr) => (
              <div
                key={rr.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {rr.studentName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">
                        ({rr.studentCode})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#0b2d82]">
                      Remove: {rr.categoryName} · {rr.amountEtb.toLocaleString()} {rr.currency} via {rr.paymentMethod}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                      Ref: {rr.transactionReference} · Payer: {rr.payerName} · Submitted: {rr.submittedAt.slice(0, 16).replace('T', ' ')}
                    </p>
                    <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{rr.reason}</p>
                  </div>
                  <span
                    className={`rounded border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      rr.status === 'verified_and_removed'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : rr.status === 'rejected'
                          ? 'border-red-300 bg-red-50 text-red-800'
                          : 'border-amber-300 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {rr.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {rr.adminNote && rr.status !== 'pending_verification' && (
                  <p className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                    {rr.verifiedBy ? `${rr.verifiedBy}: ` : ''}{rr.adminNote}
                  </p>
                )}

                {rr.status === 'pending_verification' && canRemove && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={removalNotes[rr.id] || ''}
                      onChange={(e) => setRemovalNotes((p) => ({ ...p, [rr.id]: e.target.value }))}
                      placeholder="Verification note / finance confirmation..."
                      className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleVerifyRemovalFee(rr.id, 'verify_and_remove')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify {rr.amountEtb.toLocaleString()} ETB &amp; Remove
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleVerifyRemovalFee(rr.id, 'reject')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-400 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: CHARACTER CERTIFICATES & QR */}
      {tab === 'certificates' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <label className="min-w-[200px] flex-1 text-xs font-semibold">
              Select Student
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.studentCode} · {s.gradeLevel}-{s.section})
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-[240px] flex-[2] text-xs font-semibold">
              Approved Official Administrative Remarks
              <input
                type="text"
                value={certRemarks}
                onChange={(e) => setCertRemarks(e.target.value)}
                placeholder="Verified conduct remark to appear on certificate..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGenerateCert()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b2d82] px-4 py-2 text-xs font-bold text-white hover:bg-blue-900"
            >
              <Award className="h-4 w-4 text-[#fde68a]" />
              <span>GENERATE CHARACTER CERTIFICATE</span>
            </button>
          </div>

          {activeCert && (
            <div className="space-y-3">
              <div className="relative mx-auto max-w-4xl overflow-hidden rounded-xl border-4 border-[#0b2d82] bg-[#fcfbf7] p-6 text-slate-900 shadow-sm">
                <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                  <AddisAbabaWatermarkSvg className="h-80 w-80" opacity={0.085} />
                </div>
                <div className="relative z-10 border-2 border-[#d4a62a] p-5">
                  <div className="flex items-center justify-between gap-3 border-b-2 border-[#d4a62a] pb-4">
                    <AddisAbabaCrestSvg className="h-16 w-16" />
                    <div className="text-center">
                      <p className="text-xs font-bold text-[#0b2d82] uppercase">Addis Ababa City Administration · Education Bureau</p>
                      <h2 className="mt-0.5 font-serif text-xl font-bold text-[#0b2d82]">{activeCert.schoolName}</h2>
                      <p className="text-xs font-semibold text-amber-800 uppercase">Verified Student Character Certificate</p>
                    </div>
                    <AddisAbabaOfficialSealSvg schoolCode={activeCert.studentCode} className="h-16 w-16" />
                  </div>

                  <div className="mt-5 text-center">
                    <p className="text-xs text-slate-600">This certifies that based solely on administrator-approved conduct records:</p>
                    <h3 className="mt-1 font-serif text-3xl font-bold text-[#0b2d82]">{activeCert.studentName}</h3>
                    <p className="mt-1 font-mono text-xs text-slate-700">
                      ID: {activeCert.studentCode} · Grade {activeCert.gradeLevel}-{activeCert.section} · {activeCert.academicYear}
                    </p>
                    <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-800">{activeCert.verifiedAssessmentSummary}</p>
                    <p className="mx-auto mt-2 max-w-xl font-serif text-xs font-semibold italic text-[#1e3a8a]">
                      &ldquo;{activeCert.officialAdminRemarks}&rdquo;
                    </p>
                  </div>

                  <div className="mt-6 grid grid-cols-3 items-end gap-4 border-t border-blue-200 pt-4 text-xs">
                    <div className="font-mono text-[10px] text-slate-700">
                      <p><strong>No:</strong> {activeCert.certificateNumber}</p>
                      <p><strong>QR:</strong> {activeCert.verificationCode}</p>
                      <p><strong>Issued:</strong> {activeCert.issuedAt}</p>
                    </div>
                    <div className="text-center font-serif text-[11px] font-bold italic text-[#0b2d82]">
                      Education for a Prosperous Addis Ababa
                    </div>
                    <div className="flex flex-col items-end">
                      <SignatureInkSvg variant="director" className="h-7 w-24" />
                      <div className="w-36 border-b border-slate-500" />
                      <p className="mt-1 text-[10px] font-semibold">{activeCert.issuedBy}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="no-print flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => exportCharacterCertificatePng(activeCert)}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#d4a62a] bg-[#0b2d82] px-5 py-2 text-xs font-bold text-white"
                >
                  <Download className="h-4 w-4 text-[#fde68a]" /> Save Photo (PNG)
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2 text-xs font-semibold"
                >
                  <Printer className="h-4 w-4" /> Print / Save PDF
                </button>
              </div>
            </div>
          )}

          {/* QR Verifier */}
          <form onSubmit={handleVerifyQr} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Verify Character Certificate by QR Code</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder="CHR-... or CERT-CHR-..."
                className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button type="submit" className="rounded-lg bg-[#0b2d82] px-5 py-2 text-xs font-bold text-white">
                Verify QR
              </button>
            </div>
            {verifyOutcome && (
              <p className={`mt-2 text-xs font-semibold ${verifyOutcome.verified ? 'text-emerald-700' : 'text-red-700'}`}>
                {verifyOutcome.message}
              </p>
            )}
          </form>
        </div>
      )}

      {/* TAB: DISPUTES */}
      {tab === 'disputes' && (
        <div className="space-y-3">
          {disputes.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No student or guardian disputes currently logged.
            </div>
          ) : (
            disputes.map((d) => (
              <div key={d.id} className="rounded-xl border border-purple-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-purple-900">Dispute {d.id} — Status: {d.status.replace(/_/g, ' ')}</span>
                  <span className="text-[11px] text-slate-500">By {d.requestedBy} ({d.requestedByRole})</span>
                </div>
                <p className="mt-1 text-xs text-slate-800">{d.reason}</p>
                {d.status === 'open' && (
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => void handleResolveDispute(d.id, 'resolved_upheld')} className="rounded bg-blue-700 px-3 py-1 text-xs font-semibold text-white">Uphold</button>
                    <button type="button" onClick={() => void handleResolveDispute(d.id, 'resolved_amended')} className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">Amend &amp; Approve</button>
                    <button type="button" onClick={() => void handleResolveDispute(d.id, 'resolved_removed')} className="rounded bg-red-700 px-3 py-1 text-xs font-semibold text-white">Remove Record</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: ADMIN CONTROL PANEL */}
      {tab === 'controls' && config && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-[#0b2d82]">Policy &amp; Privacy Controls</h3>
            <label className="flex items-center justify-between text-xs">
              <span>Direct Publish (No Pre-Approval Required)</span>
              <input
                type="checkbox"
                checked={config.directPublishEnabled !== false}
                onChange={(e) => void handleToggleConfig({ directPublishEnabled: e.target.checked })}
              />
            </label>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="removal-fee-input">Student Removal Fee (ETB)</label>
              <div className="flex items-center gap-1.5">
                <input
                  id="removal-fee-input"
                  type="number"
                  min={0}
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleToggleConfig({ removalFeeEtb: Math.max(0, Number(feeInput) || 0) })}
                  className="rounded bg-[#0b2d82] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Save
                </button>
              </div>
            </div>
            <label className="flex items-center justify-between text-xs">
              <span>Enable Teacher Behaviour Entry</span>
              <input
                type="checkbox"
                checked={config.teacherEntryEnabled}
                onChange={(e) => void handleToggleConfig({ teacherEntryEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>Require Supporting Evidence for Improvement Records</span>
              <input
                type="checkbox"
                checked={config.requireEvidenceForImprovement}
                onChange={(e) => void handleToggleConfig({ requireEvidenceForImprovement: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between text-xs">
              <span>Allow Student / Guardian Correction Appeals</span>
              <input
                type="checkbox"
                checked={config.allowStudentGuardianDispute}
                onChange={(e) => void handleToggleConfig({ allowStudentGuardianDispute: e.target.checked })}
              />
            </label>
            <div className="text-xs text-slate-600">
              <p><strong>Auto-Notified Roles:</strong> {(config.authorizedRecipientRoles || []).join(', ')}</p>
              <p><strong>Data Retention:</strong> {config.retentionYears} years</p>
              <p><strong>Templates Configured:</strong> {templates.length}</p>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-[#0b2d82]">Behaviour Categories ({categories.length})</h3>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="New category name..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as 'positive' | 'improvement')}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              >
                <option value="positive">Positive</option>
                <option value="improvement">Improvement</option>
              </select>
              <button type="submit" className="rounded-lg bg-[#0b2d82] px-3 py-1.5 text-xs font-semibold text-white">Add</button>
            </form>
            <div className="max-h-48 overflow-y-auto text-xs">
              {categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between border-b border-slate-100 py-1.5">
                  <span>{c.name}</span>
                  <span className={c.type === 'positive' ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                    {c.type}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-2">Timestamp</th>
                <th className="px-4 py-2">Actor</th>
                <th className="px-4 py-2">Action</th>
                <th className="px-4 py-2">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">No administrative audit entries yet.</td></tr>
              ) : (
                auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2 font-mono text-[11px]">{l.timestamp.slice(0, 19).replace('T', ' ')}</td>
                    <td className="px-4 py-2 font-medium">{l.actorName} ({l.actorRole})</td>
                    <td className="px-4 py-2 font-mono text-[#0b2d82]">{l.action}</td>
                    <td className="px-4 py-2">{l.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
