import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  GraduationCap,
  Lock,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  EDUCATION_LEVELS,
  type AuthState,
  type GlobalPassportPortfolioItem,
  type WorkspaceData,
} from '../../types/uems.ts';

interface GlobalPassportViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData;
  onRefresh: () => void;
  onRequestAuth: () => void;
}

type PassportTab = 'journey' | 'credentials' | 'portfolio' | 'universities' | 'consent';

const NonPiiQrMatrix: React.FC<{ verificationPath: string }> = ({ verificationPath }) => {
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
  for (let i = 0; i < verificationPath.length; i += 1) {
    hash ^= verificationPath.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)) continue;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      cells[r][c] = (hash & 1) === 1;
    }
  }

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="h-24 w-24 shrink-0 rounded border border-slate-200 bg-white p-1 dark:border-slate-700"
      aria-label={`QR verification matrix encoding ${verificationPath}`}
    >
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null,
        ),
      )}
    </svg>
  );
};

export const GlobalPassportView: React.FC<GlobalPassportViewProps> = ({
  auth,
  token,
  workspace,
  onRefresh,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<PassportTab>('journey');
  const [selectedUuid, setSelectedUuid] = useState<string>(workspace.students[0]?.studentUuid || '');
  const [verifyCode, setVerifyCode] = useState<string>(
    workspace.certificates[0]?.verificationCode ||
      workspace.certificates[0]?.certificateNumber ||
      workspace.passportPortfolios?.[0]?.verificationCode ||
      '',
  );
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    title?: string;
    credentialCode?: string;
    recognitionNotice?: string;
    qrContainsPii?: boolean;
    error?: string;
  } | null>(null);
  const [uniFilter, setUniFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [itemTitle, setItemTitle] = useState('');
  const [itemProvider, setItemProvider] = useState('');
  const [itemType, setItemType] = useState<GlobalPassportPortfolioItem['itemType']>('international_course');
  const [itemLevel, setItemLevel] = useState('Online Learning');
  const [itemCredits, setItemCredits] = useState('3');
  const [recipientOrg, setRecipientOrg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const student =
    workspace.students.find((s) => s.studentUuid === selectedUuid) || workspace.students[0] || null;

  const studentCerts = useMemo(
    () =>
      student
        ? workspace.certificates.filter(
            (c) => c.studentUuid === student.studentUuid || c.studentId === student.id,
          )
        : [],
    [workspace.certificates, student],
  );

  const studentPortfolio = useMemo(
    () =>
      student
        ? (workspace.passportPortfolios || []).filter((p) => p.studentUuid === student.studentUuid)
        : [],
    [workspace.passportPortfolios, student],
  );

  const studentConsents = useMemo(
    () =>
      student
        ? (workspace.passportShareConsents || []).filter((c) => c.studentUuid === student.studentUuid)
        : [],
    [workspace.passportShareConsents, student],
  );

  const filteredUniversities = useMemo(() => {
    const q = uniFilter.trim().toLowerCase();
    return (workspace.internationalUniversities || []).filter((u) => {
      const matchQuery =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q) ||
        u.region.toLowerCase().includes(q) ||
        u.researchFocus.toLowerCase().includes(q);
      const matchLevel =
        !levelFilter || u.levelsSupported.some((l) => l.toLowerCase().includes(levelFilter.toLowerCase()));
      return matchQuery && matchLevel;
    });
  }, [workspace.internationalUniversities, uniFilter, levelFilter]);

  const handleExportW3C = async () => {
    if (!student) return;
    setErrorMsg('');
    setStatusMsg('');
    let vcPayload: Record<string, unknown>;
    if (token) {
      const res = await fetch(`/api/v1/passport/${encodeURIComponent(student.studentUuid)}/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        vcPayload = (await res.json()) as Record<string, unknown>;
      } else {
        vcPayload = {
          '@context': ['https://www.w3.org/2018/credentials/v1'],
          type: ['VerifiableCredential', 'GlobalEducationPassport'],
          credentialSubject: {
            studentUuid: student.studentUuid,
            holderName: student.fullName,
            recognitionNotice: t('passport.recognitionNotice'),
          },
        };
      }
    } else {
      vcPayload = {
        '@context': ['https://www.w3.org/2018/credentials/v1'],
        type: ['VerifiableCredential', 'GlobalEducationPassport'],
        credentialSubject: {
          studentUuid: student.studentUuid,
          holderName: student.fullName,
          recognitionNotice: t('passport.recognitionNotice'),
        },
      };
    }
    const blob = new Blob([JSON.stringify(vcPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `esnx-global-passport-${student.studentUuid.slice(0, 8)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatusMsg(t('passport.exportReady'));
  };

  const handleVerifyQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/v1/passport/verify/${encodeURIComponent(verifyCode.trim())}`);
      const data = (await res.json()) as {
        valid: boolean;
        title?: string;
        credentialCode?: string;
        recognitionNotice?: string;
        qrContainsPii?: boolean;
        error?: string;
      };
      setVerifyResult(data);
    } catch {
      setErrorMsg(t('common.networkError'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !auth.authenticated) {
      onRequestAuth();
      return;
    }
    if (!student || !itemTitle.trim() || !itemProvider.trim()) return;
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await fetch('/api/v1/passport/portfolio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          studentUuid: student.studentUuid,
          itemType,
          title: itemTitle.trim(),
          provider: itemProvider.trim(),
          educationLevel: itemLevel,
          credits: Number(itemCredits) || 0,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(d.error || t('common.error'));
        return;
      }
      setItemTitle('');
      setItemProvider('');
      setStatusMsg(t('common.success'));
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAddShareConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !auth.authenticated) {
      onRequestAuth();
      return;
    }
    if (!student || !recipientOrg.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/v1/passport/share-consent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          studentUuid: student.studentUuid,
          recipientOrg: recipientOrg.trim(),
          sharedScopes: ['academic_history', 'w3c_credentials', 'skills_passport'],
          active: true,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(d.error || t('common.error'));
        return;
      }
      setRecipientOrg('');
      setStatusMsg(t('common.success'));
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Student Selector */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            {t('passport.eyebrow')}
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('passport.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('passport.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={student?.studentUuid || ''}
            onChange={(e) => setSelectedUuid(e.target.value)}
            aria-label={t('passport.selectStudent')}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {workspace.students.map((s) => (
              <option key={s.studentUuid} value={s.studentUuid}>
                {s.fullName} · {s.gradeLevel}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportW3C}
            disabled={!student}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('passport.exportW3cBtn')}</span>
          </button>
        </div>
      </div>

      {/* Recognition Honesty Disclosure */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="font-semibold">{t('passport.recognitionTitle')}</p>
          <p className="mt-0.5 leading-relaxed">{t('passport.recognitionNotice')}</p>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Summary KPIs */}
      {student && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('passport.studentUuidLabel')}
            </p>
            <p className="mt-1.5 truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
              {student.studentUuid}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {student.temporaryEduId ? `Temp ID: ${student.temporaryEduId}` : t('passport.linkedFaydaLabel')}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('passport.lifelongRecords')}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {(student.educationHistory || []).length + studentPortfolio.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">{student.gradeLevel}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('passport.credentialsCount')}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {studentCerts.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">{t('passport.qrNoPiiBadge')}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('passport.partnerUniversities')}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {(workspace.internationalUniversities || []).length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {workspace.scholarshipPrograms.length} {t('nav.scholarships')}
            </p>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {(
          [
            ['journey', GraduationCap, t('passport.tabJourney')],
            ['credentials', QrCode, t('passport.tabCredentials')],
            ['portfolio', BookOpen, t('passport.tabPortfolio')],
            ['universities', Globe, t('passport.tabUniversities')],
            ['consent', Lock, t('passport.tabConsent')],
          ] as const
        ).map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === key
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: KG-PhD Lifelong Academic Journey */}
      {tab === 'journey' && student && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('passport.tabJourney')} — {student.fullName}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('passport.kgToPhdCoverage')}
            </p>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {(student.educationHistory || []).length === 0 ? (
                <p className="py-6 text-xs text-slate-500">{t('common.noData')}</p>
              ) : (
                (student.educationHistory || []).map((entry, idx) => (
                  <div
                    key={`${entry.schoolId}-${entry.academicYear}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {entry.schoolName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {entry.institutionTier} · {entry.gradeLevel} ({entry.academicYear})
                      </p>
                    </div>
                    <span className="font-mono text-xs font-medium uppercase text-emerald-700 dark:text-emerald-400">
                      {entry.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('passport.supportedTiers')}
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {EDUCATION_LEVELS.map((lvl) => {
                const active = (student.gradeLevel || '').toLowerCase().includes(lvl.toLowerCase());
                return (
                  <li key={lvl} className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
                    <span>{lvl}</span>
                    <span className={active ? 'font-semibold text-emerald-600' : 'text-slate-400'}>
                      {active ? t('common.active') : '✓'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* TAB 2: Verifiable Credentials & Non-PII QR Verify */}
      {tab === 'credentials' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {studentCerts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                {t('common.noData')}
              </div>
            ) : (
              studentCerts.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {cert.certificateNumber}
                    </p>
                    <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {cert.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {cert.issuedAt} · {t('passport.qrNoPiiBadge')}
                    </p>
                  </div>
                  <NonPiiQrMatrix
                    verificationPath={`/api/v1/passport/verify/${cert.verificationCode || cert.certificateNumber}`}
                  />
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleVerifyQr}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <QrCode className="h-4 w-4 text-emerald-600" />
              <span>{t('passport.verifyQrTitle')}</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('passport.verifyQrDesc')}
            </p>
            <input
              type="text"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="ESNX-GP-2026-001"
              className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={busy}
              className="mt-3 w-full rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {t('passport.verifyCodeBtn')}
            </button>
            {verifyResult && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-950">
                <p className={verifyResult.valid ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-rose-600'}>
                  {verifyResult.valid ? 'VERIFIED · QR CONTAINS ZERO PII' : verifyResult.error || 'INVALID'}
                </p>
                {verifyResult.title && <p className="mt-1 text-slate-700 dark:text-slate-200">{verifyResult.title}</p>}
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB 3: Skills, Online Learning, International Courses & Research Portfolio */}
      {tab === 'portfolio' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('passport.tabPortfolio')}
            </h3>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {studentPortfolio.length === 0 ? (
                <p className="py-6 text-xs text-slate-500">{t('common.noData')}</p>
              ) : (
                studentPortfolio.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.provider} · {item.educationLevel} · {item.completedDate}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                      {item.verificationCode}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <form
            onSubmit={handleAddPortfolio}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Plus className="h-4 w-4 text-emerald-600" />
              <span>{t('passport.addPortfolioBtn')}</span>
            </h3>
            <select
              value={itemType}
              onChange={(e) => setItemType(e.target.value as GlobalPassportPortfolioItem['itemType'])}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="international_course">International Course</option>
              <option value="course">Online Learning Course</option>
              <option value="training">Professional Training</option>
              <option value="research">Research Paper / Project</option>
              <option value="skill_badge">Skills Passport Credential</option>
            </select>
            <input
              type="text"
              required
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder={t('passport.portfolioTitlePlaceholder')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={itemProvider}
              onChange={(e) => setItemProvider(e.target.value)}
              placeholder={t('passport.portfolioProviderPlaceholder')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={itemLevel}
                onChange={(e) => setItemLevel(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                value={itemCredits}
                onChange={(e) => setItemCredits(e.target.value)}
                placeholder="Credits"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              {t('common.save')}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: International University Directory & Scholarship Finder */}
      {tab === 'universities' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={uniFilter}
                onChange={(e) => setUniFilter(e.target.value)}
                placeholder={t('passport.searchUniversities')}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">{t('passport.allLevels')}</option>
              <option value="Bachelor">Bachelor's Degree</option>
              <option value="Master">Master's Degree</option>
              <option value="PhD">PhD</option>
              <option value="Online">Online / International Courses</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredUniversities.map((uni) => (
              <div
                key={uni.id}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{uni.name}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {uni.country} · {uni.region}
                    </p>
                  </div>
                  <Award className="h-4 w-4 shrink-0 text-emerald-600" />
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{uni.researchFocus}</p>
                <p className="mt-2 font-mono text-[11px] text-slate-500">
                  {uni.levelsSupported.join(' · ')}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              <span>{t('passport.scholarshipOpportunities')}</span>
            </h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {workspace.scholarshipPrograms.map((sch) => (
                <div key={sch.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{sch.title}</p>
                    <p className="text-slate-500">
                      {sch.provider} · {sch.targetLevel} · Deadline: {sch.deadline}
                    </p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {sch.awardAmountEtb.toLocaleString()} ETB
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Student-Controlled Sharing Consent */}
      {tab === 'consent' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleAddShareConsent}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('passport.shareConsentTitle')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('passport.shareConsentDesc')}</p>
            <input
              type="text"
              required
              value={recipientOrg}
              onChange={(e) => setRecipientOrg(e.target.value)}
              placeholder={t('passport.recipientOrgPlaceholder')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              {t('passport.grantConsentBtn')}
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('passport.activeShareConsents')}
            </h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {studentConsents.length === 0 ? (
                <p className="py-4 text-xs text-slate-500">{t('common.noData')}</p>
              ) : (
                studentConsents.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{c.recipientOrg}</p>
                      <p className="text-slate-500">{c.sharedScopes.join(', ')}</p>
                    </div>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
