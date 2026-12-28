import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Fingerprint,
  History,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  EDUCATION_LEVELS,
  type InstitutionTier,
  type Language,
  type UserRole,
  type WorkspaceData,
} from '../../types/uems.ts';

interface NationalIdentityViewProps {
  initialTab?: 'profiles' | 'transfers' | 'institutions' | 'passport';
  workspace: WorkspaceData;
  lang: Language;
  currentRole: UserRole;
  selectedSchoolId: string;
  token?: string | null;
  onRequestAuth?: () => void;
  onCreateIdentityProfile: (payload: {
    schoolId: string;
    fullName: string;
    firstName?: string;
    middleName?: string;
    lastName?: string;
    dateOfBirth?: string;
    gender: 'Female' | 'Male';
    gradeLevel: string;
    section: string;
    guardianName: string;
    guardianPhone: string;
    email: string;
    nationalIdNumber?: string;
    consentRecorded: boolean;
  }) => Promise<boolean>;
  onUpgradeNationalId: (studentUuid: string, nationalIdNumber: string) => Promise<boolean>;
  onRequestTransfer: (payload: {
    studentUuid: string;
    toSchoolId: string;
    targetGrade: string;
    transferReason: string;
  }) => Promise<boolean>;
  onReviewTransfer: (transferId: string, decision: 'approved' | 'rejected') => Promise<boolean>;
  onCreateInstitution: (payload: {
    schoolCode: string;
    name: string;
    institutionTier: InstitutionTier;
    region: string;
    zone: string;
    woreda: string;
    city: string;
    address: string;
    contactPhone?: string;
    contactEmail?: string;
  }) => Promise<boolean>;
  onToggleInstitutionStatus?: (schoolId: string, nextStatus: 'active' | 'inactive') => Promise<boolean>;
}

const TIER_LABELS: Record<InstitutionTier, string> = {
  kindergarten: 'Kindergarten (KG)',
  primary: 'Primary School',
  secondary: 'Secondary School',
  preparatory: 'Preparatory School',
  tvet: 'TVET Institution',
  college: 'College',
  university: 'University',
  masters: "Master's Program",
  phd: 'PhD / Doctoral Program',
  continuing_education: 'Continuing Education',
};

type IdentityTab = 'profiles' | 'passport' | 'transfers' | 'institutions';

export const NationalIdentityView: React.FC<NationalIdentityViewProps> = ({
  initialTab = 'profiles',
  workspace,
  currentRole,
  selectedSchoolId,
  token,
  onRequestAuth,
  onCreateIdentityProfile,
  onUpgradeNationalId,
  onRequestTransfer,
  onReviewTransfer,
  onCreateInstitution,
  onToggleInstitutionStatus,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<IdentityTab>(initialTab);
  const [faydaTestRef, setFaydaTestRef] = useState('FAYDA-TEST-88442211');
  const [faydaTestResult, setFaydaTestResult] = useState<{
    status: string;
    badge: string;
    maskedReference: string;
    disclosure: string;
    simulated: boolean;
  } | null>(null);
  const [faydaTestError, setFaydaTestError] = useState('');
  const [faydaTesting, setFaydaTesting] = useState(false);
  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [search, setSearch] = useState('');
  const [selectedUuid, setSelectedUuid] = useState<string>(
    workspace.students[0]?.studentUuid || '',
  );
  const [submitting, setSubmitting] = useState(false);

  // Create profile form
  const activeSchools = useMemo(
    () => workspace.schools.filter((s) => s.status === 'active'),
    [workspace.schools],
  );
  const defaultSchoolId =
    selectedSchoolId && selectedSchoolId !== 'all'
      ? selectedSchoolId
      : activeSchools[0]?.id || 'sch-001';

  const [schoolId, setSchoolId] = useState(defaultSchoolId);
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('2009-04-12');
  const [gender, setGender] = useState<'Female' | 'Male'>('Female');
  const [gradeLevel, setGradeLevel] = useState('Grade 10');
  const [section, setSection] = useState('A');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [email, setEmail] = useState('');
  const [hasNationalId, setHasNationalId] = useState(true);
  const [nationalIdNumber, setNationalIdNumber] = useState('');
  const [consentRecorded, setConsentRecorded] = useState(true);

  // Upgrade temporary ID -> National ID
  const [upgradeUuid, setUpgradeUuid] = useState('');
  const [upgradeNid, setUpgradeNid] = useState('');

  // Transfer form
  const [transferUuid, setTransferUuid] = useState(workspace.students[0]?.studentUuid || '');
  const [toSchoolId, setToSchoolId] = useState(activeSchools[1]?.id || activeSchools[0]?.id || '');
  const [targetGrade, setTargetGrade] = useState("Bachelor's Degree");
  const [transferReason, setTransferReason] = useState('Cross-tier academic progression');

  // Register institution form
  const [instCode, setInstCode] = useState('');
  const [instName, setInstName] = useState('');
  const [instTier, setInstTier] = useState<InstitutionTier>('university');
  const [instRegion, setInstRegion] = useState('Oromia');
  const [instZone, setInstZone] = useState('Finfinne Special Zone');
  const [instWoreda, setInstWoreda] = useState('Bole');
  const [instCity, setInstCity] = useState('Finfinne');
  const [instAddress, setInstAddress] = useState('');
  const [instPhone, setInstPhone] = useState('+251 11 000 0000');
  const [instEmail, setInstEmail] = useState('');

  const schoolMap = useMemo(
    () => new Map(workspace.schools.map((s) => [s.id, s])),
    [workspace.schools],
  );
  const identityMap = useMemo(
    () => new Map(workspace.nationalIdentities.map((n) => [n.studentUuid, n])),
    [workspace.nationalIdentities],
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.students.filter((s) => {
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentUuid.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        (s.temporaryEduId || '').toLowerCase().includes(q) ||
        (s.nationalIdMasked || '').toLowerCase().includes(q)
      );
    });
  }, [workspace.students, search]);

  const inspectedStudent =
    workspace.students.find((s) => s.studentUuid === selectedUuid) ||
    filteredStudents[0] ||
    null;
  const inspectedIdentity = inspectedStudent
    ? identityMap.get(inspectedStudent.studentUuid)
    : undefined;

  const canManageInstitutions =
    currentRole === 'national_admin' ||
    currentRole === 'regional_admin' ||
    currentRole === 'zonal_admin' ||
    currentRole === 'city_admin' ||
    currentRole === 'viewer';

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const trimmedName = fullName.trim();
    const parts = trimmedName.split(/\s+/);
    const ok = await onCreateIdentityProfile({
      schoolId,
      fullName: trimmedName,
      firstName: parts[0],
      middleName: parts.length > 2 ? parts[1] : undefined,
      lastName: parts.length > 1 ? parts[parts.length - 1] : undefined,
      dateOfBirth,
      gender,
      gradeLevel: gradeLevel.trim(),
      section: section.trim() || 'A',
      guardianName: guardianName.trim(),
      guardianPhone: guardianPhone.trim(),
      email: email.trim(),
      nationalIdNumber: hasNationalId ? nationalIdNumber.trim() : undefined,
      consentRecorded,
    });
    setSubmitting(false);
    if (ok) {
      setFullName('');
      setGuardianName('');
      setGuardianPhone('');
      setEmail('');
      setNationalIdNumber('');
    }
  };

  const handleUpgradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upgradeUuid || !upgradeNid.trim()) return;
    setSubmitting(true);
    const ok = await onUpgradeNationalId(upgradeUuid, upgradeNid.trim());
    setSubmitting(false);
    if (ok) {
      setUpgradeUuid('');
      setUpgradeNid('');
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferUuid || !toSchoolId) return;
    setSubmitting(true);
    const ok = await onRequestTransfer({
      studentUuid: transferUuid,
      toSchoolId,
      targetGrade: targetGrade.trim(),
      transferReason: transferReason.trim(),
    });
    setSubmitting(false);
    if (ok) {
      setTransferReason('');
    }
  };

  const handleCreateInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await onCreateInstitution({
      schoolCode: instCode.trim(),
      name: instName.trim(),
      institutionTier: instTier,
      region: instRegion.trim(),
      zone: instZone.trim(),
      woreda: instWoreda.trim(),
      city: instCity.trim(),
      address: instAddress.trim(),
      contactPhone: instPhone.trim(),
      contactEmail: instEmail.trim(),
    });
    setSubmitting(false);
    if (ok) {
      setInstCode('');
      setInstName('');
      setInstAddress('');
      setInstEmail('');
    }
  };

  const nidCount = workspace.nationalIdentities.filter(
    (n) => n.identityType === 'national_id',
  ).length;
  const tempCount = workspace.nationalIdentities.filter(
    (n) => n.identityType === 'temporary_edu_id',
  ).length;

  return (
    <div className="space-y-6">
      {/* Header Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('uems.nidDirectory')}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {workspace.students.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('uems.studentCol')} UUID
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Fayda National ID (AES-256)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-blue-700 tabular-nums dark:text-blue-400">
            {nidCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('uems.verified') || t('common.active')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Temporary Edu ID
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums dark:text-amber-400">
            {tempCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('uems.linkNidBtn')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('uems.nidInstitutions')}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
            {workspace.schools.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('uems.educationLevel')}
          </p>
        </div>
      </div>

      {/* Explicit Fayda Gateway & NSID Demo Test Adapter */}
      <div className="rounded-xl border border-amber-200 bg-white p-5 dark:border-amber-900/40 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('faydaAdapter.title')}
              </h3>
              <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                {t('faydaAdapter.demoBadge')}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('faydaAdapter.subtitle')}
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!token) {
                onRequestAuth?.();
                return;
              }
              setFaydaTesting(true);
              setFaydaTestError('');
              try {
                const res = await fetch('/api/v1/identity/fayda/demo-verify', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({ faydaReference: faydaTestRef.trim() }),
                });
                const data = (await res.json().catch(() => ({}))) as {
                  status?: string;
                  badge?: string;
                  maskedReference?: string;
                  disclosure?: string;
                  simulated?: boolean;
                  error?: string;
                };
                if (!res.ok || !data.status) {
                  setFaydaTestError(data.error || t('common.error'));
                  return;
                }
                setFaydaTestResult({
                  status: data.status,
                  badge: data.badge || 'DEMO / TEST VERIFIED',
                  maskedReference: data.maskedReference || '***',
                  disclosure: data.disclosure || '',
                  simulated: Boolean(data.simulated),
                });
              } catch {
                setFaydaTestError(t('common.networkError'));
              } finally {
                setFaydaTesting(false);
              }
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={faydaTestRef}
              onChange={(e) => setFaydaTestRef(e.target.value)}
              placeholder="FAYDA-TEST-88442211"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={faydaTesting}
              className="h-9 rounded-lg bg-amber-600 px-3.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50"
            >
              {t('faydaAdapter.runDemoVerifyBtn')}
            </button>
          </form>
        </div>
        {faydaTestError && (
          <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">{faydaTestError}</p>
        )}
        {faydaTestResult && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
            <span className="font-mono font-semibold">{faydaTestResult.badge}:</span>{' '}
            <span className="font-mono">{faydaTestResult.maskedReference}</span> — {faydaTestResult.disclosure}
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setTab('profiles')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'profiles'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Fingerprint className="h-3.5 w-3.5" />
          <span>{t('uems.nidDirectory')}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('passport')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'passport'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t('uems.nidPassport')}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('transfers')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'transfers'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          <span>{t('uems.nidTransfers')} ({workspace.transfers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('institutions')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
            tab === 'institutions'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          <span>{t('uems.nidInstitutions')} ({workspace.schools.length})</span>
        </button>
      </div>

      {tab === 'passport' && inspectedStudent && (
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <span className="font-mono text-xs font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                UEMS X National Student Digital Passport
              </span>
              <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {inspectedStudent.fullName}
              </h2>
              <p className="font-mono text-xs text-slate-500">
                Student UUID: {inspectedStudent.studentUuid} · DOB: {inspectedStudent.dateOfBirth || 'Not recorded'} · {inspectedStudent.gender}
              </p>
            </div>
            <select
              value={inspectedStudent.studentUuid}
              onChange={(e) => setSelectedUuid(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {workspace.students.map((s) => (
                <option key={s.studentUuid} value={s.studentUuid}>
                  {s.fullName} ({s.gradeLevel})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs text-slate-500">Identity Credential</p>
              <p className="mt-1 font-mono text-sm font-semibold">
                {inspectedIdentity?.identityType === 'national_id'
                  ? `Fayda NID ${inspectedIdentity.nationalIdMasked}`
                  : `Temporary ID ${inspectedIdentity?.temporaryEduId || inspectedStudent.temporaryEduId || 'Issued'}`}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Fayda Adapter: {inspectedIdentity?.faydaAdapterStatus || 'not_configured'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs text-slate-500">Current School &amp; Level</p>
              <p className="mt-1 text-sm font-semibold">
                {schoolMap.get(inspectedStudent.schoolId)?.name || inspectedStudent.schoolId}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {inspectedStudent.gradeLevel} · Section {inspectedStudent.section} ({inspectedStudent.academicYear})
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs text-slate-500">Lifelong Records Count</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                {workspace.marks.filter((m) => m.studentId === inspectedStudent.id).length} Marks ·{' '}
                {workspace.certificates.filter((c) => c.studentUuid === inspectedStudent.studentUuid).length} Certificates
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {(inspectedStudent.educationHistory?.length || 0)} Prior School/Grade Entries
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold">School &amp; Grade Progression History</h3>
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {(inspectedStudent.educationHistory || []).length === 0 ? (
                  <p className="p-3 text-xs text-slate-500">Origin enrollment at current institution.</p>
                ) : (
                  inspectedStudent.educationHistory!.map((h, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="font-medium">{h.schoolName}</span>
                      <span className="font-mono text-slate-500">
                        {h.academicYear} · {h.gradeLevel} ({h.status})
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Issued Digital Certificates</h3>
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {workspace.certificates.filter((c) => c.studentUuid === inspectedStudent.studentUuid).length === 0 ? (
                  <p className="p-3 text-xs text-slate-500">No digital certificates issued yet.</p>
                ) : (
                  workspace.certificates
                    .filter((c) => c.studentUuid === inspectedStudent.studentUuid)
                    .map((c) => (
                      <div key={c.id} className="flex items-center justify-between px-3 py-2 text-xs">
                        <span className="font-medium">{c.title}</span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {c.verificationCode} · {c.status}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'profiles' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Registry Search & Selected Student Timeline */}
          <div className="space-y-6 lg:col-span-7">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.nidDirectory')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    AES-256-GCM
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('common.search')}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStudents.map((stu) => {
                  const idRec = identityMap.get(stu.studentUuid);
                  const school = schoolMap.get(stu.schoolId);
                  const isSelected = inspectedStudent?.studentUuid === stu.studentUuid;
                  return (
                    <div
                      key={stu.studentUuid}
                      className={`flex flex-wrap items-center justify-between gap-3 py-3 transition-colors ${
                        isSelected ? 'bg-blue-50/40 px-2 rounded-lg dark:bg-blue-950/20' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {stu.fullName}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                            {stu.gradeLevel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span
                            className={`font-medium ${
                              idRec?.identityType === 'national_id'
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {idRec?.identityType === 'national_id'
                              ? `NID ${idRec.nationalIdMasked}`
                              : `Temp ${idRec?.temporaryEduId || stu.temporaryEduId || 'Issued'}`}
                          </span>
                        </div>
                        <p className="mt-1 truncate font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          UUID: {stu.studentUuid} · {school?.name || stu.schoolId}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedUuid(stu.studentUuid)}
                          className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          History
                        </button>
                        {idRec?.identityType === 'temporary_edu_id' && (
                          <button
                            type="button"
                            onClick={() => setUpgradeUuid(stu.studentUuid)}
                            className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700"
                          >
                            Link NID
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Lifelong Education History Inspector */}
            {inspectedStudent && (
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Lifelong Education Record — {inspectedStudent.fullName}
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {inspectedIdentity?.nidVerificationStatus || 'temporary_exempt'}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <p className="text-slate-500 dark:text-slate-400">Immutable Student UUID</p>
                    <p className="mt-1 break-all font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {inspectedStudent.studentUuid}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <p className="text-slate-500 dark:text-slate-400">Current Institution &amp; Tier</p>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                      {schoolMap.get(inspectedStudent.schoolId)?.name || inspectedStudent.schoolId}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {TIER_LABELS[
                        schoolMap.get(inspectedStudent.schoolId)?.institutionTier || 'secondary'
                      ]} · {inspectedStudent.gradeLevel}
                    </p>
                  </div>
                </div>

                <div className="mt-4">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Prior Institutional History ({inspectedStudent.educationHistory?.length || 0})
                  </p>
                  {(!inspectedStudent.educationHistory ||
                    inspectedStudent.educationHistory.length === 0) ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      No prior institution transfers recorded yet; current institution is the origin enrollment.
                    </p>
                  ) : (
                    <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {inspectedStudent.educationHistory.map((h, i) => (
                        <div
                          key={`${h.schoolId}-${i}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {h.schoolName} ({TIER_LABELS[h.institutionTier]})
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                            {h.academicYear} · {h.gradeLevel} · {h.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* Right: Create Identity Profile + Link NID to Temporary ID */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.issueUuidBtn')}
                </h2>
              </div>

              <form onSubmit={handleCreateProfile} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('uems.nidInstitutions')}
                  </label>
                  <select
                    value={schoolId}
                    onChange={(e) => setSchoolId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {activeSchools.map((sch) => (
                      <option key={sch.id} value={sch.id}>
                        {sch.name} ({TIER_LABELS[sch.institutionTier]})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.fullName')}
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('uems.fullName')}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.educationLevel')}
                    </label>
                    <select
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('uems.dueDate')}
                  </label>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.guardianName')}
                    </label>
                    <input
                      type="text"
                      required
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.guardianPhone')}
                    </label>
                    <input
                      type="text"
                      value={guardianPhone}
                      onChange={(e) => setGuardianPhone(e.target.value)}
                      placeholder="+251 9..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.gender')}
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as 'Female' | 'Male')}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="Female">{t('uems.female')}</option>
                      <option value="Male">{t('uems.male')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.section')}
                    </label>
                    <input
                      type="text"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={hasNationalId}
                      onChange={(e) => setHasNationalId(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Fayda National ID</span>
                  </label>

                  {hasNationalId ? (
                    <input
                      type="text"
                      required
                      value={nationalIdNumber}
                      onChange={(e) => setNationalIdNumber(e.target.value)}
                      placeholder="National ID (min 6 chars)"
                      className="mt-2.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  ) : (
                    <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                      TMP-ET-YYYY-XXXXXX
                    </p>
                  )}
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={consentRecorded}
                    onChange={(e) => setConsentRecorded(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>{t('uems.grantConsentBtn')}</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{submitting ? t('common.loading') : t('uems.issueUuidBtn')}</span>
                </button>
              </form>
            </section>

            {/* Upgrade Temporary Education ID to National ID */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.linkNidBtn')}
                </h2>
              </div>
              <form onSubmit={handleUpgradeSubmit} className="mt-3 space-y-3">
                <select
                  value={upgradeUuid}
                  onChange={(e) => setUpgradeUuid(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">{t('uems.selectStudentReport')}</option>
                  {workspace.students
                    .filter((s) => identityMap.get(s.studentUuid)?.identityType === 'temporary_edu_id')
                    .map((s) => (
                      <option key={s.studentUuid} value={s.studentUuid}>
                        {s.fullName} ({s.temporaryEduId || s.studentCode})
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  value={upgradeNid}
                  onChange={(e) => setUpgradeNid(e.target.value)}
                  placeholder="ETN-2026-991827"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={submitting || !upgradeUuid || upgradeNid.trim().length < 6}
                  className="w-full rounded-lg border border-amber-600 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/50 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  {t('uems.linkNidBtn')}
                </button>
              </form>
            </section>
          </div>
        </div>
      )}

      {tab === 'transfers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.submitTransferBtn')}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('uems.nidTransfers')}
            </p>
            <form onSubmit={handleTransferSubmit} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('uems.studentCol')} (UUID)
                </label>
                <select
                  value={transferUuid}
                  onChange={(e) => setTransferUuid(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {workspace.students.map((s) => (
                    <option key={s.studentUuid} value={s.studentUuid}>
                      {s.fullName} — {schoolMap.get(s.schoolId)?.name || s.schoolId}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('uems.nidInstitutions')}
                </label>
                <select
                  value={toSchoolId}
                  onChange={(e) => setToSchoolId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {activeSchools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name} ({TIER_LABELS[sch.institutionTier]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('uems.educationLevel')}
                </label>
                <input
                  type="text"
                  required
                  value={targetGrade}
                  onChange={(e) => setTargetGrade(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('uems.description')}
                </label>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {t('uems.submitTransferBtn')}
              </button>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.nidTransfers')}
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {workspace.transfers.length} {t('uems.recordsCount')}
              </span>
            </div>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {workspace.transfers.map((tr) => (
                <div key={tr.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {tr.studentName}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span
                        className={`font-medium ${
                          tr.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : tr.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {tr.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {tr.fromSchoolName} ({tr.gradeCompleted}) → {tr.toSchoolName} ({tr.targetGrade})
                    </p>
                    <p className="font-mono text-xs text-slate-400 tabular-nums">
                      UUID {tr.studentUuid} · {tr.requestedAt}
                    </p>
                  </div>

                  {tr.status === 'requested' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void onReviewTransfer(tr.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t('uems.approve')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onReviewTransfer(tr.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{t('uems.reject')}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'institutions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.nidInstitutions')}
            </h2>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {workspace.schools.map((sch) => (
                <div key={sch.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                        {sch.schoolCode}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {TIER_LABELS[sch.institutionTier]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {sch.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {sch.region} · {sch.zone} · {sch.woreda}
                      {sch.city ? ` (${sch.city})` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {sch.status}
                    </span>
                    {canManageInstitutions && onToggleInstitutionStatus && (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleInstitutionStatus(
                            sch.id,
                            sch.status === 'active' ? 'inactive' : 'active',
                          )
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        {sch.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.registerInstBtn')}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('uems.rbacTitle')}
            </p>

            {!canManageInstitutions ? (
              <p className="mt-4 text-xs text-amber-700 dark:text-amber-400">
                {t('common.authRequired')}
              </p>
            ) : (
              <form onSubmit={handleCreateInstitution} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.codeCol')}
                    </label>
                    <input
                      type="text"
                      required
                      value={instCode}
                      onChange={(e) => setInstCode(e.target.value)}
                      placeholder="ETH-TVET-010"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t('uems.tiersLabel')}
                    </label>
                    <select
                      value={instTier}
                      onChange={(e) => setInstTier(e.target.value as InstitutionTier)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {(Object.keys(TIER_LABELS) as InstitutionTier[]).map((tierKey) => (
                        <option key={tierKey} value={tierKey}>
                          {TIER_LABELS[tierKey]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('uems.fullName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={instName}
                    onChange={(e) => setInstName(e.target.value)}
                    placeholder="Adama Polytechnic TVET College"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={instRegion}
                    onChange={(e) => setInstRegion(e.target.value)}
                    placeholder="Oromia"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    value={instZone}
                    onChange={(e) => setInstZone(e.target.value)}
                    placeholder="Zone"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={instWoreda}
                    onChange={(e) => setInstWoreda(e.target.value)}
                    placeholder="Woreda"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={instCity}
                    onChange={(e) => setInstCity(e.target.value)}
                    placeholder="City"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <input
                  type="text"
                  value={instAddress}
                  onChange={(e) => setInstAddress(e.target.value)}
                  placeholder="Campus / Street Address"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {t('uems.registerInstBtn')}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
