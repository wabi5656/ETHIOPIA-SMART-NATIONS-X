import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Download,
  Eye,
  FileText,
  Printer,
  ScanText,
  ShieldCheck,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  DigitalDocumentRecord,
  DocumentVerificationStatus,
  TranscriptExtractionDraft,
  WorkspaceData,
} from '../../types/uems.ts';

interface SmartDocumentsViewProps {
  workspace: WorkspaceData;
  authToken: string | null;
  onRefreshWorkspace: () => Promise<void>;
}

interface EmployeeLookupResult {
  found: boolean;
  source?: string;
  securityNotice?: string;
  error?: string;
  profilePreview?: {
    employeeId: string;
    employeeCode: string;
    fullName: string;
    position: string;
    department: string;
    institutionName: string;
    employmentStatus: string;
    workLocation: string;
    maskedEmail: string;
    maskedPhone: string;
  };
}

export const SmartDocumentsView: React.FC<SmartDocumentsViewProps> = ({
  workspace,
  authToken,
}) => {
  const { t } = useTranslation();
  const [employeeIdInput, setEmployeeIdInput] = useState('');
  const [lookupResult, setLookupResult] = useState<EmployeeLookupResult | null>(null);

  const [docs, setDocs] = useState<Array<DigitalDocumentRecord & { hasInlinePreview?: boolean }>>(
    workspace.enterprise?.documents || [],
  );
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DigitalDocumentRecord['category']>('transcript');
  const [ownerType, setOwnerType] = useState<DigitalDocumentRecord['ownerType']>('student');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceServer, setSourceServer] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [previewDoc, setPreviewDoc] = useState<DigitalDocumentRecord | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [transcriptText, setTranscriptText] = useState('');
  const [draft, setDraft] = useState<TranscriptExtractionDraft | null>(null);

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadDocs = useCallback(async () => {
    if (!authToken) return;
    const res = await fetch('/api/enterprise/documents', { headers: headers() });
    if (res.ok) {
      const data = (await res.json()) as { documents: DigitalDocumentRecord[] };
      setDocs(data.documents || []);
    }
  }, [authToken, headers]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const handleEmployeeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupResult(null);
    const res = await fetch('/api/enterprise/employee-id/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeId: employeeIdInput }),
    });
    const data = (await res.json().catch(() => ({}))) as EmployeeLookupResult;
    setLookupResult(data);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!authToken) {
      setFeedback({ kind: 'err', text: 'Please sign in before uploading documents.' });
      return;
    }
    const fileName = selectedFile?.name || `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'document'}.txt`;
    let contentBase64 = '';
    let mimeType = selectedFile?.type || 'text/plain';
    if (selectedFile) {
      contentBase64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(selectedFile);
      });
    } else if (transcriptText.trim()) {
      contentBase64 = btoa(unescape(encodeURIComponent(transcriptText)));
      mimeType = 'text/plain';
    }

    const res = await fetch('/api/enterprise/documents', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        title,
        fileName,
        mimeType,
        category,
        ownerType,
        sourceServer: sourceServer || undefined,
        contentBase64,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      duplicateDetected?: boolean;
    };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Upload rejected.' });
      return;
    }
    setTitle('');
    setSelectedFile(null);
    setSourceServer('');
    setFeedback({
      kind: 'ok',
      text: data.duplicateDetected
        ? 'Uploaded (versioned) — duplicate file checksum detected for review.'
        : 'Document uploaded securely and queued for verification.',
    });
    await loadDocs();
  };

  const openPreview = async (docId: string) => {
    const res = await fetch(`/api/enterprise/documents/${encodeURIComponent(docId)}/preview`, {
      headers: headers(),
    });
    if (res.ok) {
      const data = (await res.json()) as { document: DigitalDocumentRecord };
      setPreviewDoc(data.document);
      setDraft(data.document.transcriptDraft || null);
      setZoomPct(100);
    }
  };

  const handleVerifyStatus = async (docId: string, status: DocumentVerificationStatus) => {
    const res = await fetch(`/api/enterprise/documents/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({ verificationStatus: status }),
    });
    if (res.ok) {
      setFeedback({ kind: 'ok', text: `Document status updated to ${status.replace(/_/g, ' ')}.` });
      await loadDocs();
      if (previewDoc?.id === docId) setPreviewDoc({ ...previewDoc, verificationStatus: status });
    }
  };

  const handleExtractTranscript = async (docId: string) => {
    const res = await fetch(`/api/enterprise/documents/${encodeURIComponent(docId)}/extract-transcript`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ transcriptText }),
    });
    const data = (await res.json().catch(() => ({}))) as { draft?: TranscriptExtractionDraft; error?: string };
    if (!res.ok || !data.draft) {
      setFeedback({ kind: 'err', text: data.error || 'Could not extract transcript draft.' });
      return;
    }
    setDraft(data.draft);
    setFeedback({
      kind: 'ok',
      text: 'Draft fields extracted for human review. Never auto-approved without school verification.',
    });
    await loadDocs();
  };

  const handleDownload = async (doc: DigitalDocumentRecord) => {
    const res = await fetch(`/api/enterprise/documents/${encodeURIComponent(doc.id)}/download`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t('smartDocs.title')}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('smartDocs.subtitle')}</p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Official Employee ID Verification */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('smartDocs.employeeVerifyHeading')}
        </h3>
        <form onSubmit={(e) => void handleEmployeeVerify(e)} className="mt-3 flex flex-wrap gap-3">
          <input
            type="text"
            required
            value={employeeIdInput}
            onChange={(e) => setEmployeeIdInput(e.target.value)}
            placeholder="EMP-ETH-1001 or FAC-101"
            aria-label={t('smartDocs.employeeVerifyHeading')}
            className="flex-1 min-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            Verify Employee ID
          </button>
        </form>

        {lookupResult && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
            {lookupResult.found && lookupResult.profilePreview ? (
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {lookupResult.profilePreview.fullName} · {lookupResult.profilePreview.position}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  {lookupResult.profilePreview.institutionName} · {lookupResult.profilePreview.department} · {lookupResult.profilePreview.workLocation}
                </p>
                <p className="font-mono text-slate-500">
                  {lookupResult.profilePreview.maskedEmail} · {lookupResult.profilePreview.maskedPhone}
                </p>
                <p className="pt-1 text-amber-700 dark:text-amber-400">{lookupResult.securityNotice}</p>
              </div>
            ) : (
              <p className="text-amber-700 dark:text-amber-400">{lookupResult.error}</p>
            )}
          </div>
        )}
      </section>

      {/* Student & Employee Document Upload Center */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Student Document Upload Center
        </h3>
        <form onSubmit={(e) => void handleUpload(e)} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <input
            type="text"
            required
            placeholder="Document title (e.g. Grade 11 Transcript)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as DigitalDocumentRecord['category'])}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="transcript">Previous School Transcript</option>
            <option value="academic_record">Academic Record</option>
            <option value="leaving_certificate">School Leaving Certificate</option>
            <option value="transfer_certificate">Transfer Certificate</option>
            <option value="birth_certificate">Birth Certificate</option>
            <option value="identity_doc">Student / Employee ID Document</option>
            <option value="passport_photo">Passport-size Photo</option>
            <option value="qualification">Qualification / Diploma</option>
            <option value="certification">Professional Certificate</option>
          </select>
          <select
            value={ownerType}
            onChange={(e) => setOwnerType(e.target.value as DigitalDocumentRecord['ownerType'])}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="student">Student File</option>
            <option value="teacher">Teacher Profile</option>
            <option value="employee">Government Employee File</option>
            <option value="institution">Institutional Repository</option>
          </select>
          <input
            type="file"
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xls,.xlsx,.txt"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Source server / repository (optional)"
            value={sourceServer}
            onChange={(e) => setSourceServer(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={!authToken}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Document</span>
          </button>
        </form>

        <textarea
          rows={3}
          value={transcriptText}
          onChange={(e) => setTranscriptText(e.target.value)}
          placeholder="Optional transcript text for review-before-save extraction (e.g. Name: Bontu Tadesse / Grade: 11 / Mathematics: 91 / Physics: 87)"
          className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        />
      </section>

      {/* Documents Ledger */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-4 py-2.5 font-medium">Document</th>
              <th className="px-4 py-2.5 font-medium">Category / Ver.</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {docs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                  No digital documents uploaded yet.
                </td>
              </tr>
            ) : (
              docs.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                      <FileText className="h-3.5 w-3.5 text-slate-400" />
                      <span>{doc.title}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {doc.fileName} · {(doc.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                    {doc.category.replace(/_/g, ' ')} · v{doc.version}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                    {doc.verificationStatus.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => void openPreview(doc.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700"
                    >
                      <Eye className="h-3 w-3" /> Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExtractTranscript(doc.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700"
                    >
                      <ScanText className="h-3 w-3" /> Extract
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownload(doc)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 hover:bg-slate-100 dark:border-slate-700"
                    >
                      <Download className="h-3 w-3" /> Download
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* In-App Preview & Verification Controls */}
      {previewDoc && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{previewDoc.title}</h4>
              <p className="font-mono text-[11px] text-slate-500">
                SHA-256: {previewDoc.sha256Hash.slice(0, 24)}...
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(60, z - 20))}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono text-xs tabular-nums">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(180, z + 20))}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>

          <div className="mt-4 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950 max-h-96">
            {previewDoc.storedDataUrl && previewDoc.mimeType.startsWith('image/') ? (
              <img
                src={previewDoc.storedDataUrl}
                alt={previewDoc.title}
                style={{ width: `${zoomPct}%` }}
                className="max-w-none rounded"
              />
            ) : previewDoc.storedDataUrl && previewDoc.mimeType === 'application/pdf' ? (
              <iframe
                src={previewDoc.storedDataUrl}
                title={previewDoc.title}
                className="h-80 w-full rounded border-0"
              />
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Document stored securely ({previewDoc.fileName}). Download or extract transcript fields for review.
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {(['verified', 'requires_correction', 'rejected'] as DocumentVerificationStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => void handleVerifyStatus(previewDoc.id, st)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Mark {st.replace(/_/g, ' ')}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {draft && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            Transcript Extraction Draft (Human Verification Required)
          </p>
          <p className="mt-1 text-amber-800 dark:text-amber-300">{draft.confidenceNote}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><span className="text-slate-500">Student:</span> <strong>{draft.studentName || '—'}</strong></div>
            <div><span className="text-slate-500">School:</span> <strong>{draft.previousSchool || '—'}</strong></div>
            <div><span className="text-slate-500">Grade:</span> <strong>{draft.gradeLevel || '—'}</strong></div>
            <div><span className="text-slate-500">Year:</span> <strong>{draft.academicYear || '—'}</strong></div>
          </div>
          {draft.subjects.length > 0 && (
            <ul className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-4 font-mono">
              {draft.subjects.map((s) => (
                <li key={s.subject}>{s.subject}: {s.score}</li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};
