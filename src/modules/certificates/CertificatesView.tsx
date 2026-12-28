import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AuthState, DigitalCertificateRecord, ModuleKey, Student } from '../../types/uems';
import {
  GRADING_SYSTEMS,
  isGrade12OrAbove,
  type GradingSystemId,
} from '../../utils/academicGrading.ts';
import {
  AddisAbabaWatermarkSvg,
  drawAddisAbabaWatermarkOnCanvas,
} from '../../components/AddisAbabaEducationCrest.tsx';

interface CertificatesViewProps {
  auth: AuthState;
  students: Student[];
  certificates: DigitalCertificateRecord[];
  onIssueCertificate: (payload: {
    studentId: string;
    certificateType: 'transcript' | 'graduation_certificate' | 'achievement';
    title: string;
    academicSummary?: string;
    includePhoto?: boolean;
  }) => Promise<{ ok: boolean; certificate?: DigitalCertificateRecord; error?: string }>;
  onRevokeCertificate: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onVerifyStage?: (
    id: string,
    stage: 'school_approved' | 'district_verified' | 'regional_verified' | 'central_verified',
    note?: string,
  ) => Promise<{ ok: boolean; certificate?: DigitalCertificateRecord; error?: string }>;
  onCorrectCertificate?: (
    id: string,
    payload: { reason: string; title?: string; academicSummary?: string },
  ) => Promise<{ ok: boolean; certificate?: DigitalCertificateRecord; error?: string }>;
  onOwnerEditCertificate?: (
    id: string,
    payload: {
      title?: string;
      academicSummary?: string;
      studentName?: string;
      schoolName?: string;
      gradeLevel?: string;
      academicYear?: string;
      certificateType?: DigitalCertificateRecord['certificateType'];
      status?: DigitalCertificateRecord['status'];
      reason?: string;
    },
  ) => Promise<{ ok: boolean; certificate?: DigitalCertificateRecord; error?: string }>;
  onVerifyCode: (code: string) => Promise<{
    verified: boolean;
    status: string;
    message?: string;
    certificate?: Partial<DigitalCertificateRecord>;
  }>;
  onNavigate?: (module: ModuleKey) => void;
}

function buildQrCells(code: string): boolean[][] {
  const size = 21;
  const cells: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[r0 + r][c0 + c] = border || inner;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBotLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBotLeft) continue;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      cells[r][c] = (hash & 1) === 1;
    }
  }
  return cells;
}

const QrVerificationMatrix: React.FC<{ code: string; navy?: boolean }> = ({ code, navy }) => {
  const cells = useMemo(() => buildQrCells(code), [code]);
  return (
    <svg
      viewBox="0 0 21 21"
      className="h-24 w-24 rounded border border-[#C89B3C]/60 bg-white p-1"
      aria-label={`QR verification matrix for ${code}`}
    >
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill={navy ? '#0B1F3A' : '#0f172a'} />
          ) : null,
        ),
      )}
    </svg>
  );
};

async function exportCertificatePng(cert: DigitalCertificateRecord, showPhoto: boolean, photoUrl?: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 980;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Parchment backdrop + Gold & Navy frame
  ctx.fillStyle = '#FCFBF7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Faint centered Addis Ababa City Administration Education Bureau watermark ("akka gaadiddutti")
  drawAddisAbabaWatermarkOnCanvas(ctx, canvas.width / 2, canvas.height / 2 + 35, 290, 0.08);

  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(0, 0, canvas.width, 130);

  ctx.strokeStyle = '#C89B3C';
  ctx.lineWidth = 8;
  ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  ctx.lineWidth = 2;
  ctx.strokeRect(38, 38, canvas.width - 76, canvas.height - 76);

  ctx.fillStyle = '#C89B3C';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('UNIVERSAL EDUCATION MANAGEMENT SYSTEM (UEMS X)', canvas.width / 2, 62);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(cert.schoolName.toUpperCase(), canvas.width / 2, 102);

  // Body typography
  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 40px serif';
  ctx.fillText(cert.title, canvas.width / 2, 220);

  ctx.fillStyle = '#475569';
  ctx.font = '22px sans-serif';
  ctx.fillText('This Official Digital Credential is Awarded to', canvas.width / 2, 290);

  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 46px serif';
  ctx.fillText(cert.studentName, canvas.width / 2, 360);

  ctx.fillStyle = '#C89B3C';
  ctx.fillRect(canvas.width / 2 - 220, 382, 440, 3);

  ctx.fillStyle = '#1E293B';
  ctx.font = '22px sans-serif';
  ctx.fillText(
    `${cert.gradeLevel || 'Credential'} · Academic Year ${cert.academicYear || '2025/2026'}`,
    canvas.width / 2,
    430,
  );

  // Summary wrapped
  const words = cert.academicSummary.split(/\s+/);
  let line = '';
  let y = 490;
  ctx.fillStyle = '#334155';
  ctx.font = '21px sans-serif';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 980) {
      ctx.fillText(line, canvas.width / 2, y);
      line = w;
      y += 32;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, canvas.width / 2, y);

  // Optional student photo box
  if (showPhoto && photoUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.save();
        ctx.strokeStyle = '#C89B3C';
        ctx.lineWidth = 4;
        ctx.strokeRect(92, 180, 150, 180);
        ctx.drawImage(img, 94, 182, 146, 176);
        ctx.restore();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = photoUrl;
    });
  }

  // Gold Seal
  ctx.beginPath();
  ctx.arc(canvas.width / 2, 730, 62, 0, Math.PI * 2);
  ctx.fillStyle = '#0B1F3A';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#C89B3C';
  ctx.stroke();
  ctx.fillStyle = '#C89B3C';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('VERIFIED', canvas.width / 2, 725);
  ctx.font = 'bold 11px monospace';
  ctx.fillText(cert.approvalStage?.toUpperCase() || 'VALID', canvas.width / 2, 745);

  // QR matrix bottom-right
  const qr = buildQrCells(cert.verificationCode);
  const qrX = canvas.width - 245;
  const qrY = 670;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrX - 8, qrY - 8, 168, 168);
  ctx.strokeStyle = '#C89B3C';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 8, qrY - 8, 168, 168);
  ctx.fillStyle = '#0B1F3A';
  for (let r = 0; r < qr.length; r += 1) {
    for (let c = 0; c < qr.length; c += 1) {
      if (qr[r][c]) {
        ctx.fillRect(qrX + c * 7.2, qrY + r * 7.2, 7.2, 7.2);
      }
    }
  }

  // Metadata bottom-left
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0B1F3A';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`Certificate No: ${cert.certificateNumber}`, 92, 720);
  ctx.font = '16px monospace';
  ctx.fillText(`QR Code: ${cert.verificationCode}`, 92, 750);
  ctx.fillText(`Student UUID: ${cert.studentUuid}`, 92, 778);
  ctx.fillText(`Issued By: ${cert.issuedBy} (${cert.issuedAt})`, 92, 806);

  const link = document.createElement('a');
  link.download = `${cert.certificateNumber}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({
  auth,
  students,
  certificates,
  onIssueCertificate,
  onRevokeCertificate,
  onVerifyStage,
  onCorrectCertificate,
  onOwnerEditCertificate,
  onVerifyCode,
  onNavigate,
}) => {
  const { t } = useTranslation();
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const [certType, setCertType] = useState<'transcript' | 'graduation_certificate' | 'achievement'>(
    'graduation_certificate',
  );
  const [title, setTitle] = useState('');
  const [academicSummary, setAcademicSummary] = useState('');
  const [includePhotoOnIssue, setIncludePhotoOnIssue] = useState(true);

  const [selectedCertId, setSelectedCertId] = useState<string | null>(certificates[0]?.id || null);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [showPhotoInPreview, setShowPhotoInPreview] = useState(true);
  const [gradingSystem, setGradingSystem] = useState<GradingSystemId>('ethiopian_letter');

  const [verifyInput, setVerifyInput] = useState(certificates[0]?.verificationCode || '');
  const [verifyResult, setVerifyResult] = useState<{
    verified: boolean;
    status: string;
    message?: string;
    certificate?: Partial<DigitalCertificateRecord>;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Correction modal state (Audited re-issue)
  const [correctModalCert, setCorrectModalCert] = useState<DigitalCertificateRecord | null>(null);
  const [correctReason, setCorrectReason] = useState('');
  const [correctTitle, setCorrectTitle] = useState('');
  const [correctSummary, setCorrectSummary] = useState('');

  // Owner Direct Edit modal state
  const [ownerEditCert, setOwnerEditCert] = useState<DigitalCertificateRecord | null>(null);
  const [ownerTitle, setOwnerTitle] = useState('');
  const [ownerStudentName, setOwnerStudentName] = useState('');
  const [ownerSchoolName, setOwnerSchoolName] = useState('');
  const [ownerGradeLevel, setOwnerGradeLevel] = useState('');
  const [ownerAcademicYear, setOwnerAcademicYear] = useState('');
  const [ownerSummary, setOwnerSummary] = useState('');
  const [ownerStatus, setOwnerStatus] = useState<'valid' | 'revoked'>('valid');
  const [ownerReason, setOwnerReason] = useState('');

  const isOwner = auth.role === 'national_admin';
  const canIssue = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'exam_officer',
    'university_admin',
  ].includes(auth.role);

  const activeCert =
    certificates.find((c) => c.id === selectedCertId) || certificates[0] || null;
  const activeCertStudent = activeCert
    ? students.find((s) => s.id === activeCert.studentId || s.studentUuid === activeCert.studentUuid)
    : undefined;
  const activeCertPhoto = activeCert?.photoDataUrl || activeCertStudent?.photoDataUrl;

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await onIssueCertificate({
      studentId,
      certificateType: certType,
      title: title.trim() || 'Official Gold & Navy Digital Credential',
      academicSummary: academicSummary.trim() || undefined,
      includePhoto: includePhotoOnIssue,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Could not issue certificate.' });
      return;
    }
    setTitle('');
    setAcademicSummary('');
    if (res.certificate) {
      setVerifyInput(res.certificate.verificationCode);
      setSelectedCertId(res.certificate.id);
    }
    setFeedback({
      type: 'ok',
      text: `Certificate ${res.certificate?.certificateNumber} issued with QR verification code ${res.certificate?.verificationCode}.`,
    });
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyInput.trim()) return;
    setBusy(true);
    const res = await onVerifyCode(verifyInput.trim());
    setBusy(false);
    setVerifyResult(res);
  };

  const handleAdvanceStage = async (
    certId: string,
    stage: 'school_approved' | 'district_verified' | 'regional_verified' | 'central_verified',
  ) => {
    if (!onVerifyStage) return;
    setBusy(true);
    setFeedback(null);
    const res = await onVerifyStage(certId, stage);
    setBusy(false);
    setFeedback({
      type: res.ok ? 'ok' : 'err',
      text: res.ok ? `Certificate verified at stage: ${stage}` : res.error || 'Verification failed.',
    });
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctModalCert || !onCorrectCertificate) return;
    setBusy(true);
    const res = await onCorrectCertificate(correctModalCert.id, {
      reason: correctReason.trim(),
      title: correctTitle.trim() || undefined,
      academicSummary: correctSummary.trim() || undefined,
    });
    setBusy(false);
    if (res.ok && res.certificate) {
      setSelectedCertId(res.certificate.id);
      setCorrectModalCert(null);
      setCorrectReason('');
      setFeedback({
        type: 'ok',
        text: `Original revoked and audited replacement issued: ${res.certificate.certificateNumber}.`,
      });
    } else {
      setFeedback({ type: 'err', text: res.error || 'Could not re-issue certificate.' });
    }
  };

  const openOwnerEdit = (cert: DigitalCertificateRecord) => {
    setOwnerEditCert(cert);
    setOwnerTitle(cert.title);
    setOwnerStudentName(cert.studentName);
    setOwnerSchoolName(cert.schoolName);
    setOwnerGradeLevel(cert.gradeLevel || '');
    setOwnerAcademicYear(cert.academicYear || '');
    setOwnerSummary(cert.academicSummary);
    setOwnerStatus(cert.status);
    setOwnerReason('');
  };

  const handleSubmitOwnerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerEditCert || !onOwnerEditCertificate) return;
    setBusy(true);
    const res = await onOwnerEditCertificate(ownerEditCert.id, {
      title: ownerTitle.trim(),
      studentName: ownerStudentName.trim(),
      schoolName: ownerSchoolName.trim(),
      gradeLevel: ownerGradeLevel.trim(),
      academicYear: ownerAcademicYear.trim(),
      academicSummary: ownerSummary.trim(),
      status: ownerStatus,
      reason: ownerReason.trim() || 'Edited directly by Application Owner',
    });
    setBusy(false);
    if (res.ok) {
      setOwnerEditCert(null);
      setFeedback({ type: 'ok', text: `Certificate ${ownerEditCert.certificateNumber} updated by Application Owner.` });
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed to update certificate.' });
    }
  };

  const verificationStages: Array<{
    key: 'school_approved' | 'district_verified' | 'regional_verified' | 'central_verified';
    label: string;
  }> = [
    { key: 'school_approved', label: t('identitySmart.schoolApproved') },
    { key: 'district_verified', label: t('identitySmart.districtVerified') },
    { key: 'regional_verified', label: t('identitySmart.regionalVerified') },
    { key: 'central_verified', label: t('identitySmart.centralVerified') },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Connected Modules Bar */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('uems.certificateTab')} · {t('identitySmart.goldNavyPreview')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('uems.issueSignedCert')}
          </p>
        </div>

        {onNavigate && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">{t('identitySmart.connectedModules')}:</span>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {t('identitySmart.navStudents')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('national-id')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {t('identitySmart.navNationalId')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('biometric')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {t('identitySmart.navSmartBle')}
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`no-print rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Official Gold & Navy Certificate Studio (Front & Back + PNG + Print PDF) */}
      {activeCert && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setPreviewSide('front')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    previewSide === 'front'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('identitySmart.idCardFront')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSide('back')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    previewSide === 'back'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('identitySmart.idCardBack')}
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={showPhotoInPreview}
                  onChange={(e) => setShowPhotoInPreview(e.target.checked)}
                />
                <span>{t('identitySmart.includeStudentPhoto')}</span>
              </label>
              {isGrade12OrAbove(activeCert.gradeLevel) ? (
                <select
                  aria-label="Grading system"
                  value={gradingSystem}
                  onChange={(e) => setGradingSystem(e.target.value as GradingSystemId)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {GRADING_SYSTEMS.map((gs) => (
                    <option key={gs.id} value={gs.id}>
                      {gs.label}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Below Grade 12 (No letter grade)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void exportCertificatePng(activeCert, showPhotoInPreview, activeCertPhoto)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C89B3C] bg-[#0B1F3A] px-3.5 py-2 text-xs font-medium text-white hover:opacity-95"
              >
                <Download className="h-3.5 w-3.5 text-[#C89B3C]" />
                <span>{t('identitySmart.saveCertPng')}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t('identitySmart.downloadPdfPrint')}</span>
              </button>
              {isOwner && onOwnerEditCertificate && (
                <button
                  type="button"
                  onClick={() => openOwnerEdit(activeCert)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>{t('identitySmart.ownerDirectEdit')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Official Gold & Navy Document Sheet */}
          {previewSide === 'front' ? (
            <div className="relative mx-auto max-w-4xl overflow-hidden rounded-lg border-4 border-[#C89B3C] bg-[#FCFBF7] text-[#0B1F3A] shadow-sm">
              {/* Faint Addis Ababa City Administration Education Bureau Watermark ("akka gaadiddutti") */}
              <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center pt-12">
                <AddisAbabaWatermarkSvg className="h-80 w-80 sm:h-96 sm:w-96" opacity={0.085} />
              </div>

              <div className="relative z-10 bg-[#0B1F3A] px-6 py-4 text-center text-white">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C89B3C]">
                  Universal Education Management System · Federal Digital Registry
                </p>
                <h3 className="mt-1 text-lg font-bold tracking-wide uppercase">
                  {activeCert.schoolName}
                </h3>
              </div>

              <div className="relative z-10 m-3 border-2 border-[#C89B3C]/70 p-6">
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:justify-between">
                  {showPhotoInPreview && (
                    <div className="h-28 w-24 shrink-0 overflow-hidden rounded border-2 border-[#C89B3C] bg-slate-100">
                      {activeCertPhoto ? (
                        <img src={activeCertPhoto} alt={activeCert.studentName} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-mono text-sm font-bold text-[#0B1F3A]">
                          {activeCert.studentName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex-1 text-center">
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#C89B3C]">
                      {activeCert.certificateType.replace(/_/g, ' ')}
                    </p>
                    <h4 className="mt-1 font-serif text-2xl font-bold text-[#0B1F3A]">
                      {activeCert.title}
                    </h4>
                    <p className="mt-3 text-xs text-slate-600">This official credential certifies that</p>
                    <p className="mt-1 font-serif text-3xl font-bold text-[#0B1F3A]">
                      {activeCert.studentName}
                    </p>
                    <div className="mx-auto mt-2 h-0.5 w-56 bg-[#C89B3C]" />
                    <p className="mt-2 font-mono text-xs text-slate-600">
                      {activeCert.gradeLevel || 'Academic Program'} · {activeCert.academicYear || '2025/2026'} · UUID: {activeCert.studentUuid}
                    </p>
                    <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-800">
                      {activeCert.academicSummary}
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <QrVerificationMatrix code={activeCert.verificationCode} navy />
                    <span className="font-mono text-[10px] font-semibold text-[#0B1F3A]">
                      {activeCert.verificationCode}
                    </span>
                  </div>
                </div>

                {/* Signatures & Gold Seal Row */}
                <div className="mt-8 grid grid-cols-1 items-end gap-4 border-t border-[#C89B3C]/40 pt-5 sm:grid-cols-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#0B1F3A]">{activeCert.certificateNumber}</p>
                    <p className="text-[11px] text-slate-600">Issued: {activeCert.issuedAt}</p>
                    <p className="text-[11px] font-semibold uppercase text-[#C89B3C]">
                      Stage: {(activeCert.approvalStage || 'school_approved').replace(/_/g, ' ')}
                    </p>
                  </div>

                  <div className="flex justify-center">
                    <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-4 border-[#C89B3C] bg-[#0B1F3A] text-center text-white">
                      <Award className="h-5 w-5 text-[#C89B3C]" />
                      <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-[#C89B3C]">
                        {activeCert.status}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="border-b border-[#0B1F3A]/40 pb-1 font-serif text-sm font-semibold text-[#0B1F3A]">
                      {activeCert.issuedBy}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">Authorized Institutional Signatory</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl overflow-hidden rounded-lg border-4 border-[#C89B3C] bg-[#0B1F3A] p-6 text-white">
              <div className="border border-[#C89B3C]/60 p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#C89B3C]/40 pb-3">
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-[#C89B3C]">
                      Cryptographic Audit, Multi-Tier Approvals & Verification Ledger
                    </h4>
                    <p className="font-mono text-xs text-slate-300">
                      Certificate: {activeCert.certificateNumber} · QR: {activeCert.verificationCode}
                    </p>
                  </div>
                  <QrVerificationMatrix code={activeCert.verificationCode} navy />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-white/15 bg-white/5 p-4">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-[#C89B3C]">
                      Authorized Signatory Chain
                    </h5>
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
                      {(activeCert.authorizedSignatures || []).length === 0 ? (
                        <li>Pending school-level endorsement</li>
                      ) : (
                        activeCert.authorizedSignatures!.map((sig, i) => (
                          <li key={`${sig.signerName}-${i}`} className="flex items-center justify-between gap-2">
                            <span className="capitalize">{sig.roleTitle}</span>
                            <span className="font-mono text-[#C89B3C]">{sig.signerName} ({sig.signedAt})</span>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>

                  <div className="rounded-lg border border-white/15 bg-white/5 p-4">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-[#C89B3C]">
                      Cryptographic Integrity Hash
                    </h5>
                    <p className="mt-2 break-all font-mono text-[11px] text-slate-200">
                      {activeCert.signatureHash}
                    </p>
                    <p className="mt-2 text-[11px] text-slate-300">
                      Verify authenticity anytime at `/api/certificates/verify/{activeCert.verificationCode}`.
                    </p>
                  </div>
                </div>

                {activeCert.history && activeCert.history.length > 0 && (
                  <div className="rounded-lg border border-white/15 bg-white/5 p-4">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-[#C89B3C]">
                      Credential Audit Trail
                    </h5>
                    <div className="mt-2 space-y-1.5 text-xs text-slate-200">
                      {activeCert.history.slice(0, 6).map((h) => (
                        <div key={h.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className="uppercase text-[#C89B3C]">{h.action}</strong> — {h.reason}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {h.actorName} ({h.timestamp.slice(0, 10)})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Save Photo & Print controls directly BELOW the Certificate */}
          <div className="no-print flex flex-wrap items-center justify-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <button
              type="button"
              onClick={() => void exportCertificatePng(activeCert, showPhotoInPreview, activeCertPhoto)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#d4a62a] bg-[#0b2d82] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
            >
              <Download className="h-4 w-4 text-[#fde68a]" />
              <span>Save Photo</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <Printer className="h-4 w-4" />
              <span>{t('identitySmart.downloadPdfPrint')}</span>
            </button>
          </div>

          {/* Multi-Tier Verification Stage Controls */}
          {canIssue && onVerifyStage && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('identitySmart.multiTierApproval')}:
              </span>
              <div className="flex flex-wrap gap-2">
                {verificationStages.map((st) => {
                  const active = activeCert.approvalStage === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAdvanceStage(activeCert.id, st.key)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                        active
                          ? 'border-[#C89B3C] bg-[#0B1F3A] text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Public QR Verification Portal */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <QrCode className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('uems.publicQrVerify')}
          </h3>
        </div>
        <form onSubmit={handleVerify} className="flex flex-wrap gap-3">
          <input
            type="text"
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            placeholder="VRF-FIN-2026-001"
            className="min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
          >
            <Search className="h-4 w-4" />
            {t('uems.verifyAuthenticity')}
          </button>
        </form>

        {verifyResult && (
          <div
            className={`mt-4 rounded-lg border p-4 text-sm ${
              verifyResult.verified
                ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                : 'border-rose-200 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {verifyResult.verified ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="text-emerald-800 dark:text-emerald-200">
                    Authentic Credential Verified ({verifyResult.status.toUpperCase()})
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 text-rose-600" />
                  <span className="text-rose-800 dark:text-rose-200">
                    Verification Failed ({verifyResult.status.toUpperCase()})
                  </span>
                </>
              )}
            </div>
            {verifyResult.certificate ? (
              <div className="mt-2 grid grid-cols-1 gap-2 text-xs text-slate-700 dark:text-slate-300 sm:grid-cols-2">
                <div>Student: {verifyResult.certificate.studentName}</div>
                <div>Student UUID: {verifyResult.certificate.studentUuid}</div>
                <div>Certificate No: {verifyResult.certificate.certificateNumber}</div>
                <div>Institution: {verifyResult.certificate.schoolName}</div>
                <div>
                  Issued By: {verifyResult.certificate.issuedBy} ({verifyResult.certificate.issuedAt})
                </div>
                <div>Stage: {verifyResult.certificate.approvalStage || 'school_approved'}</div>
                <div className="sm:col-span-2">Summary: {verifyResult.certificate.academicSummary}</div>
              </div>
            ) : (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">{verifyResult.message}</p>
            )}
          </div>
        )}
      </div>

      {/* Certificates List & Issue Form */}
      <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {certificates.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              {t('common.noData')}
            </div>
          ) : (
            certificates.map((cert) => {
              const matchedStu = students.find(
                (s) => s.id === cert.studentId || s.studentUuid === cert.studentUuid,
              );
              const isSelected = activeCert?.id === cert.id;
              return (
                <div
                  key={cert.id}
                  className={`flex flex-col justify-between gap-4 rounded-xl border p-5 sm:flex-row sm:items-center ${
                    isSelected
                      ? 'border-[#C89B3C] bg-[#0B1F3A]/[0.03] dark:bg-slate-900'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                      {(cert.photoDataUrl || matchedStu?.photoDataUrl) ? (
                        <img
                          src={cert.photoDataUrl || matchedStu?.photoDataUrl}
                          alt={cert.studentName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-mono text-sm font-semibold text-slate-500">
                          {cert.studentName.split(' ').slice(0, 2).map((p) => p[0]).join('')}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Award className="h-4 w-4 text-[#C89B3C]" />
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {cert.title}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium uppercase ${
                            cert.status === 'valid'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                          }`}
                        >
                          {cert.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {cert.studentName} · {cert.schoolName}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {cert.certificateNumber} · QR: {cert.verificationCode} · Stage: {cert.approvalStage || 'school_approved'}
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedCertId(cert.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#C89B3C]/60 bg-[#0B1F3A] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#C89B3C]" />
                          Preview Gold & Navy
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setVerifyInput(cert.verificationCode);
                            const res = await onVerifyCode(cert.verificationCode);
                            setVerifyResult(res);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          {t('uems.verifyQrBtn')}
                        </button>
                        {isOwner && onOwnerEditCertificate && (
                          <button
                            type="button"
                            onClick={() => openOwnerEdit(cert)}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            {t('identitySmart.ownerDirectEdit')}
                          </button>
                        )}
                        {canIssue && onCorrectCertificate && cert.status === 'valid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCorrectModalCert(cert);
                              setCorrectTitle(cert.title);
                              setCorrectSummary(cert.academicSummary);
                              setCorrectReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            {t('identitySmart.correctAndReissue')}
                          </button>
                        )}
                        {canIssue && cert.status === 'valid' && (
                          <button
                            type="button"
                            onClick={() => void onRevokeCertificate(cert.id)}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {t('uems.revokeBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <QrVerificationMatrix code={cert.verificationCode} navy />
                    <span className="font-mono text-[10px] text-slate-400">{cert.verificationCode}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Issue Form */}
        <div className="lg:col-span-4">
          {canIssue ? (
            <form
              onSubmit={handleIssue}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-[#C89B3C]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.issueCertBtn')}
                </h3>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('uems.studentCol')}
                </label>
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('uems.typeLabel')}
                </label>
                <select
                  value={certType}
                  onChange={(e) =>
                    setCertType(
                      e.target.value as 'transcript' | 'graduation_certificate' | 'achievement',
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="graduation_certificate">{t('uems.certificateTab')}</option>
                  <option value="transcript">{t('uems.transcriptTab')}</option>
                  <option value="achievement">{t('uems.studentReportTab')}</option>
                </select>
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('uems.certificateTab')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              <textarea
                rows={3}
                value={academicSummary}
                onChange={(e) => setAcademicSummary(e.target.value)}
                placeholder={t('uems.description')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={includePhotoOnIssue}
                  onChange={(e) => setIncludePhotoOnIssue(e.target.checked)}
                />
                <span>{t('identitySmart.includeStudentPhoto')}</span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#0B1F3A] px-4 py-2 text-sm font-medium text-white hover:opacity-95 disabled:opacity-50"
              >
                {t('uems.issueSignedCert')}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              {t('common.authRequired')}
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Audited Correction & Re-issue */}
      {correctModalCert && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSubmitCorrection}
            className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <h4 className="text-sm font-semibold">{t('identitySmart.correctAndReissue')}</h4>
              <button type="button" onClick={() => setCorrectModalCert(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Supersedes {correctModalCert.certificateNumber} and generates a newly signed credential.
            </p>
            <input
              type="text"
              required
              minLength={5}
              value={correctReason}
              onChange={(e) => setCorrectReason(e.target.value)}
              placeholder={t('identitySmart.auditReasonRequired')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={correctTitle}
              onChange={(e) => setCorrectTitle(e.target.value)}
              placeholder="Updated Title"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={3}
              value={correctSummary}
              onChange={(e) => setCorrectSummary(e.target.value)}
              placeholder="Updated Academic Summary"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCorrectModalCert(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white"
              >
                {t('identitySmart.correctAndReissue')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Application Owner Unrestricted Direct Edit */}
      {ownerEditCert && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSubmitOwnerEdit}
            className="w-full max-w-lg space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <h4 className="text-sm font-semibold">{t('identitySmart.ownerDirectEdit')} · {ownerEditCert.certificateNumber}</h4>
              <button type="button" onClick={() => setOwnerEditCert(null)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={ownerStudentName}
                onChange={(e) => setOwnerStudentName(e.target.value)}
                placeholder="Student Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={ownerSchoolName}
                onChange={(e) => setOwnerSchoolName(e.target.value)}
                placeholder="School Name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={ownerGradeLevel}
                onChange={(e) => setOwnerGradeLevel(e.target.value)}
                placeholder="Grade Level"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={ownerStatus}
                onChange={(e) => setOwnerStatus(e.target.value as 'valid' | 'revoked')}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="valid">valid</option>
                <option value="revoked">revoked</option>
              </select>
            </div>
            <input
              type="text"
              value={ownerTitle}
              onChange={(e) => setOwnerTitle(e.target.value)}
              placeholder="Title"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={2}
              value={ownerSummary}
              onChange={(e) => setOwnerSummary(e.target.value)}
              placeholder="Academic Summary"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={ownerReason}
              onChange={(e) => setOwnerReason(e.target.value)}
              placeholder={t('identitySmart.auditReasonRequired')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOwnerEditCert(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-medium text-white"
              >
                {t('common.save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
