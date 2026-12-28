import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Printer,
  Settings,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Language, PaymentSettings, UserRole, WorkspaceData } from '../../types/uems.ts';
import {
  CLASS_QUICK_PRESETS,
  SECTION_QUICK_PRESETS,
  STREAM_CLASS_CHIPS,
} from '../../utils/academicGrading.ts';

export interface ActivationSlip {
  personType: 'student' | 'teacher';
  schoolName: string;
  fullName: string;
  code: string;
  username: string;
  temporaryPassword: string;
  amountEtb: number;
  bankName: string;
  paymentReference: string;
  status: string;
}

interface RegistrationViewProps {
  workspace: WorkspaceData;
  lang: Language;
  currentRole: UserRole;
  selectedSchoolId: string;
  onRegisterPerson: (
    personType: 'student' | 'teacher',
    payload: Record<string, unknown>,
  ) => Promise<ActivationSlip | null>;
  onVerifyPayment: (paymentId: string, decision: 'verify' | 'reject') => Promise<boolean>;
  onApproveRegistration: (personType: 'student' | 'teacher', personId: string) => Promise<boolean>;
  onUpdatePaymentSettings: (payload: {
    bankName: string;
    accountNumber: string;
    studentFee: number;
    teacherFee: number;
  }) => Promise<boolean>;
}

type RegTab = 'intake' | 'approvals' | 'settings';

export const RegistrationView: React.FC<RegistrationViewProps> = ({
  workspace,
  currentRole,
  selectedSchoolId,
  onRegisterPerson,
  onVerifyPayment,
  onApproveRegistration,
  onUpdatePaymentSettings,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<RegTab>('intake');
  const [personType, setPersonType] = useState<'student' | 'teacher'>('student');
  const [submitting, setSubmitting] = useState(false);
  const [activationSlip, setActivationSlip] = useState<ActivationSlip | null>(null);

  // Registration Form State
  const activeSchools = useMemo(
    () => workspace.schools.filter((s) => s.status === 'active'),
    [workspace.schools],
  );
  const defaultSchool =
    selectedSchoolId && selectedSchoolId !== 'all'
      ? selectedSchoolId
      : activeSchools[0]?.id || 'sch-001';

  const [schoolId, setSchoolId] = useState(defaultSchool);
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'Female' | 'Male'>('Female');
  const [gradeLevel, setGradeLevel] = useState('Grade 10');
  const [section, setSection] = useState('A');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Mathematics & CS');
  const [qualification, setQualification] = useState('B.Sc. / M.Ed.');
  const [subjects, setSubjects] = useState('Mathematics, Physics');
  const [bankName, setBankName] = useState(
    workspace.paymentSettings.bankName || workspace.banks[0] || 'Commercial Bank of Ethiopia',
  );
  const [paymentReference, setPaymentReference] = useState('');

  // National Payment Settings State
  const [settingsForm, setSettingsForm] = useState<PaymentSettings>(workspace.paymentSettings);

  useEffect(() => {
    if (selectedSchoolId && selectedSchoolId !== 'all') {
      setSchoolId(selectedSchoolId);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    setSettingsForm(workspace.paymentSettings);
  }, [workspace.paymentSettings]);

  const schoolNameMap = useMemo(
    () => new Map(workspace.schools.map((s) => [s.id, s.name])),
    [workspace.schools],
  );

  const feeAmount =
    personType === 'student'
      ? workspace.paymentSettings.studentFee
      : workspace.paymentSettings.teacherFee;

  const pendingPayments = workspace.registrationPayments.filter((p) => p.status === 'pending');

  const pendingApprovals = useMemo(() => {
    const stu = workspace.students
      .filter((s) => s.status === 'pending_school_approval' || s.status === 'pending_payment')
      .map((s) => ({
        id: s.id,
        personType: 'student' as const,
        schoolId: s.schoolId,
        fullName: s.fullName,
        code: s.studentCode,
        username: s.username || '—',
        subtitle: `${s.gradeLevel}-${s.section} · ${s.guardianName}`,
        status: s.status,
      }));
    const tch = workspace.teachers
      .filter((t) => t.status === 'pending_school_approval' || t.status === 'pending_payment')
      .map((t) => ({
        id: t.id,
        personType: 'teacher' as const,
        schoolId: t.schoolId,
        fullName: t.fullName,
        code: t.staffCode,
        username: t.username || '—',
        subtitle: `${t.department} · ${t.email}`,
        status: t.status,
      }));
    return [...stu, ...tch];
  }, [workspace.students, workspace.teachers]);

  const canVerifyPayment =
    currentRole === 'national_admin' ||
    currentRole === 'regional_admin' ||
    currentRole === 'zonal_admin' ||
    currentRole === 'city_admin' ||
    currentRole === 'school_admin' ||
    currentRole === 'director' ||
    currentRole === 'finance' ||
    currentRole === 'viewer';

  const canApproveSchool =
    currentRole === 'national_admin' ||
    currentRole === 'regional_admin' ||
    currentRole === 'zonal_admin' ||
    currentRole === 'city_admin' ||
    currentRole === 'school_admin' ||
    currentRole === 'director' ||
    currentRole === 'registrar' ||
    currentRole === 'university_admin' ||
    currentRole === 'viewer';

  const isNationalAdmin = currentRole === 'national_admin';

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const payload =
      personType === 'student'
        ? {
            schoolId,
            fullName,
            gender,
            gradeLevel,
            section,
            guardianName,
            guardianPhone,
            email,
            bankName,
            paymentReference,
          }
        : {
            schoolId,
            fullName,
            department,
            qualification,
            email,
            phone: guardianPhone,
            subjects,
            bankName,
            paymentReference,
          };

    const slip = await onRegisterPerson(personType, payload);
    setSubmitting(false);
    if (slip) {
      setActivationSlip(slip);
      setFullName('');
      setGuardianName('');
      setGuardianPhone('');
      setEmail('');
      setPaymentReference('');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await onUpdatePaymentSettings({
      bankName: settingsForm.bankName,
      accountNumber: settingsForm.accountNumber,
      studentFee: Number(settingsForm.studentFee),
      teacherFee: Number(settingsForm.teacherFee),
    });
    setSubmitting(false);
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Summary Metrics */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setTab('intake')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'intake'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {t('uems.regIntakeTab')}
          </button>
          <button
            type="button"
            onClick={() => setTab('approvals')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'approvals'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {t('uems.regApprovalsTab')}
            {(pendingPayments.length > 0 || pendingApprovals.length > 0) && (
              <span className="ml-2 font-mono tabular-nums text-blue-700 dark:text-blue-400">
                ({pendingPayments.length + pendingApprovals.length})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'settings'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {t('uems.regSettingsTab')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span>
            {t('uems.studentCol')}:{' '}
            <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
              {workspace.paymentSettings.studentFee} ETB
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('uems.educatorCol')}:{' '}
            <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
              {workspace.paymentSettings.teacherFee} ETB
            </strong>
          </span>
        </div>
      </div>

      {/* TAB 1: REGISTRATION & BANK REFERENCE INTAKE */}
      {tab === 'intake' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Bank Instructions + One-Time Activation Slip */}
          <div className="space-y-6 lg:col-span-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
                <CreditCard className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.regIntakeTab')}
                </h2>
              </div>

              <dl className="mt-4 space-y-3 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {t('uems.category')}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {workspace.paymentSettings.bankName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    #
                  </dt>
                  <dd className="mt-0.5 font-mono text-base font-bold tracking-wide text-blue-700 tabular-nums dark:text-blue-400">
                    {workspace.paymentSettings.accountNumber}
                  </dd>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">
                      {t('uems.studentCol')}
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {workspace.paymentSettings.studentFee} ETB
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">
                      {t('uems.educatorCol')}
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {workspace.paymentSettings.teacherFee} ETB
                    </dd>
                  </div>
                </div>
              </dl>

              <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {t('uems.regApprovalsTab')}
              </p>
            </section>

            {/* One-Time Activation Slip */}
            {activationSlip && (
              <section className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-5 dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="flex items-start justify-between gap-2 border-b border-emerald-200 pb-3 dark:border-emerald-900/70">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t('common.success')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                  >
                    <Printer className="h-3 w-3" />
                    <span>{t('uems.printReport')}</span>
                  </button>
                </div>

                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">School</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">{activationSlip.schoolName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Name</dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">{activationSlip.fullName}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Username</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {activationSlip.username}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Temp Password (Shown Once)</dt>
                    <dd className="font-mono font-bold text-blue-700 dark:text-blue-400">
                      {activationSlip.temporaryPassword}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Reference</dt>
                    <dd className="font-mono text-slate-700 dark:text-slate-300">
                      {activationSlip.paymentReference} · {activationSlip.amountEtb} ETB
                    </dd>
                  </div>
                </dl>

                <p className="mt-3 text-xs text-emerald-800 dark:text-emerald-300">
                  Save this temporary password now. Only a secure cryptographic hash is stored on the server.
                </p>
              </section>
            )}
          </div>

          {/* Right: Multi-School Intake Form */}
          <form
            onSubmit={handleRegisterSubmit}
            className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <UserPlus className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.regIntakeTab')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('uems.regApprovalsTab')}
                  </p>
                </div>
              </div>

              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setPersonType('student')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    personType === 'student'
                      ? 'bg-blue-700 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('uems.studentCol')} ({workspace.paymentSettings.studentFee} ETB)
                </button>
                <button
                  type="button"
                  onClick={() => setPersonType('teacher')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    personType === 'teacher'
                      ? 'bg-blue-700 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t('uems.educatorCol')} ({workspace.paymentSettings.teacherFee} ETB)
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.nidInstitutions')}
                </label>
                <select
                  value={schoolId}
                  onChange={(e) => setSchoolId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {activeSchools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.zone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.fullName')}
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={personType === 'student' ? 'e.g. Tolosa Bekele' : 'e.g. Dr. Hawi Gemechu'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {personType === 'student' ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                        {t('uems.gender')}
                      </label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value as 'Female' | 'Male')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="Female">{t('uems.female')}</option>
                        <option value="Male">{t('uems.male')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                        {t('uems.gradeCol')} / Class
                      </label>
                      <input
                        type="text"
                        list="reg-class-presets"
                        maxLength={40}
                        required
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        placeholder="e.g. 12S1, 12N2, Grade 10"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <datalist id="reg-class-presets">
                        {CLASS_QUICK_PRESETS.map((cls) => (
                          <option key={cls} value={cls} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                        {t('uems.section')}
                      </label>
                      <input
                        type="text"
                        list="reg-section-presets"
                        maxLength={24}
                        value={section}
                        onChange={(e) => setSection(e.target.value)}
                        placeholder="S1, N1, A..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <datalist id="reg-section-presets">
                        {SECTION_QUICK_PRESETS.map((sec) => (
                          <option key={sec} value={sec} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Quick class:</span>
                    {STREAM_CLASS_CHIPS.map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => {
                          setGradeLevel(cls);
                          setSection(cls.slice(2));
                        }}
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          gradeLevel === cls
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('uems.guardianName')}
                    </label>
                    <input
                      type="text"
                      required
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder={t('uems.guardianName')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('uems.department')}
                    </label>
                    <input
                      type="text"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('uems.qualification')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={qualification}
                        onChange={(e) => setQualification(e.target.value)}
                        placeholder="M.Sc."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={subjects}
                        onChange={(e) => setSubjects(e.target.value)}
                        placeholder="Physics, Math"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.email')}
                </label>
                <input
                  type="email"
                  required={personType === 'teacher'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@school.edu.et"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.guardianPhone')}
                </label>
                <input
                  type="tel"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="+251 911 000 000"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.category')} (26)
                </label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {workspace.banks.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.codeCol')}
                </label>
                <input
                  type="text"
                  required
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. FT26350CBE4412"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('uems.amountEtb')}:{' '}
                <strong className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                  {feeAmount} ETB
                </strong>
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4" />
                <span>
                  {submitting
                    ? t('common.loading')
                    : t('common.submit')}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: TWO-STEP FINANCE VERIFICATION & DIRECTOR SCHOOL APPROVAL */}
      {tab === 'approvals' && (
        <div className="space-y-6">
          {/* Step 1: Finance Officer Payment Verification */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.regApprovalsTab')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('uems.recordsCount')}: {pendingPayments.length}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {pendingPayments.length} {t('common.pending')}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                    <th className="px-4 py-2.5">{t('uems.fullName')}</th>
                    <th className="px-4 py-2.5">{t('uems.nidInstitutions')}</th>
                    <th className="px-4 py-2.5">{t('uems.codeCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.amountEtb')}</th>
                    <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {workspace.registrationPayments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">
                        {t('common.noData')}
                      </td>
                    </tr>
                  ) : (
                    workspace.registrationPayments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{pay.personName}</div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {pay.personType.toUpperCase()} · {pay.username}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {schoolNameMap.get(pay.schoolId) || pay.schoolId}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs text-slate-800 dark:text-slate-200">{pay.bankName}</div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {pay.paymentReference}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {pay.amount} {pay.currency}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">
                          <span
                            className={
                              pay.status === 'verified'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : pay.status === 'rejected'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {pay.status}
                          </span>
                          {pay.verifiedBy && (
                            <span className="block text-[11px] font-normal text-slate-500">
                              {pay.verifiedBy}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {pay.status === 'pending' && canVerifyPayment ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void onVerifyPayment(pay.id, 'verify')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>{t('uems.approve')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void onVerifyPayment(pay.id, 'reject')}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 whitespace-nowrap"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>{t('uems.reject')}</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Step 2: Director / School Admin Activation */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('uems.regApprovalsTab')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('uems.docApprovalDesc')}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {pendingApprovals.length} {t('common.pending')}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pendingApprovals.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t('common.noData')}
                </p>
              ) : (
                pendingApprovals.map((item) => {
                  const ready = item.status === 'pending_school_approval';
                  return (
                    <div
                      key={`${item.personType}-${item.id}`}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold uppercase text-slate-800 dark:text-slate-200">
                            {item.personType}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{item.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{schoolNameMap.get(item.schoolId) || item.schoolId}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              ready
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.fullName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{item.subtitle}</p>
                      </div>

                      {ready && canApproveSchool ? (
                        <button
                          type="button"
                          onClick={() => void onApproveRegistration(item.personType, item.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{t('uems.approve')}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {t('common.pending')}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: NATIONAL PAYMENT SETTINGS (EDITABLE BY NATIONAL_ADMIN) */}
      {tab === 'settings' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <Settings className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.regSettingsTab')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">{workspace.paymentSettings.updatedAt}</span>
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.category')}
              </label>
              <select
                value={settingsForm.bankName}
                disabled={!isNationalAdmin}
                onChange={(e) => setSettingsForm({ ...settingsForm, bankName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {workspace.banks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.codeCol')}
              </label>
              <input
                type="text"
                required
                disabled={!isNationalAdmin}
                value={settingsForm.accountNumber}
                onChange={(e) => setSettingsForm({ ...settingsForm, accountNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.studentCol')} (ETB)
              </label>
              <input
                type="number"
                min={1}
                required
                disabled={!isNationalAdmin}
                value={settingsForm.studentFee}
                onChange={(e) => setSettingsForm({ ...settingsForm, studentFee: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('uems.educatorCol')} (ETB)
              </label>
              <input
                type="number"
                min={1}
                required
                disabled={!isNationalAdmin}
                value={settingsForm.teacherFee}
                onChange={(e) => setSettingsForm({ ...settingsForm, teacherFee: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 sm:col-span-2 lg:col-span-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('uems.regSettingsTab')}
              </p>
              {isNationalAdmin && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 whitespace-nowrap"
                >
                  {submitting ? t('common.loading') : t('common.save')}
                </button>
              )}
            </div>
          </form>
        </section>
      )}
    </div>
  );
};
