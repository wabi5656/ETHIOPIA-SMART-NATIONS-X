import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Crown, Edit3, GraduationCap, Lock, MapPin, ShieldCheck, Unlock, UserCheck, Users } from 'lucide-react';
import type {
  AuthState,
  PublicUserAccount,
  SkillsPassportRecord,
  UserProfileRecord,
  UserRole,
} from '../../types/uems.ts';

interface UserProfilesViewProps {
  auth: AuthState;
  profiles: UserProfileRecord[];
  userAccounts: PublicUserAccount[];
  skillsPassports: SkillsPassportRecord[];
  onSaveMyProfile: (payload: {
    fullName?: string;
    region: string;
    sectorFocus: string;
    bio: string;
    skillsSummary: string;
    organizationName?: string;
    consentProfileSharing: boolean;
    consentSkillsPassport: boolean;
    dataMinimizationEnabled: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateSkillsPassportConsent: (payload: {
    consentGranted: boolean;
    educationLevel: string;
    verifiedCredentialsSummary: string;
    skills: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToggleAccountStatus: (id: string, status: 'active' | 'locked') => Promise<{ ok: boolean; error?: string }>;
  onUpdateAnyAccount?: (
    accountId: string,
    payload: {
      fullName?: string;
      role?: Exclude<UserRole, 'viewer'>;
      status?: 'active' | 'locked';
      email?: string;
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateAnyProfile?: (
    profileId: string,
    payload: {
      fullName?: string;
      region?: string;
      sectorFocus?: string;
      bio?: string;
      skillsSummary?: string;
      verificationStatus?: 'verified_account' | 'pending_verification' | 'unverified';
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onRequireAuth: () => void;
}

const ALL_MANAGEABLE_ROLES: Array<Exclude<UserRole, 'viewer'>> = [
  'national_admin',
  'regional_admin',
  'city_admin',
  'zonal_admin',
  'university_admin',
  'school_admin',
  'director',
  'registrar',
  'exam_officer',
  'teacher',
  'finance',
  'student',
  'parent',
  'citizen',
  'farmer',
  'entrepreneur',
  'investor',
  'researcher',
  'healthcare_pro',
  'public_servant',
  'organization',
];

const ROLE_CATEGORIES = [
  { role: 'citizen', label: 'Citizens', scope: 'Service requests, feedback, water alerts, AI guidance' },
  { role: 'student', label: 'Students', scope: 'UEMS X Digital Passport, e-learning, Skills Passport' },
  { role: 'teacher', label: 'Teachers', scope: 'Marks, attendance, e-learning courses, AI review' },
  { role: 'farmer', label: 'Farmers', scope: 'Market prices, climate advisories, cooperative marketplace' },
  { role: 'entrepreneur', label: 'Entrepreneurs', scope: 'Innovation Marketplace, local product listings, funding' },
  { role: 'investor', label: 'Investors', scope: 'Co-investment deals, project tracker, analytics' },
  { role: 'researcher', label: 'Researchers', scope: 'National Research Hub, hydrology & policy datasets' },
  { role: 'healthcare_pro', label: 'Healthcare Professionals', scope: 'Health coordination & clinic referrals' },
  { role: 'public_servant', label: 'Public-Service Employees', scope: 'Citizen feedback resolution & project tracking' },
  { role: 'organization', label: 'Organizations', scope: 'Cooperatives, NGOs, marketplace & jobs' },
  { role: 'national_admin', label: 'Platform Administrators', scope: 'RBAC, security audit, app link & configuration' },
];

export const UserProfilesView: React.FC<UserProfilesViewProps> = ({
  auth,
  profiles,
  userAccounts,
  skillsPassports,
  onSaveMyProfile,
  onUpdateSkillsPassportConsent,
  onToggleAccountStatus,
  onUpdateAnyAccount,
  onUpdateAnyProfile,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const myProfile = profiles.find(
    (p) => auth.authenticated && (p.username === auth.username || p.fullName === auth.userName),
  );
  const myPassport = skillsPassports.find(
    (s) => auth.authenticated && s.fullName === auth.userName,
  );

  const [fullName, setFullName] = useState(myProfile?.fullName || auth.userName || '');
  const [region, setRegion] = useState(myProfile?.region || 'Addis Ababa / Finfinne');
  const [sectorFocus, setSectorFocus] = useState(myProfile?.sectorFocus || 'National Digital Services');
  const [organizationName, setOrganizationName] = useState(myProfile?.organizationName || '');
  const [bio, setBio] = useState(myProfile?.bio || '');
  const [skillsSummary, setSkillsSummary] = useState(myProfile?.skillsSummary || '');
  const [consentProfileSharing, setConsentProfileSharing] = useState(
    myProfile?.consentProfileSharing ?? false,
  );
  const [consentSkillsPassport, setConsentSkillsPassport] = useState(
    myProfile?.consentSkillsPassport ?? false,
  );
  const [dataMinimizationEnabled, setDataMinimizationEnabled] = useState(
    myProfile?.dataMinimizationEnabled ?? true,
  );

  const [eduLevel, setEduLevel] = useState(myPassport?.educationLevel || 'Verified Lifelong Learner');
  const [credSummary, setCredSummary] = useState(
    myPassport?.verifiedCredentialsSummary || 'Bridged UEMS X Academic & Skills Record',
  );
  const [skillsCsv, setSkillsCsv] = useState(myPassport?.skills.join(', ') || 'Digital Literacy, Collaboration');
  const [notice, setNotice] = useState<string | null>(null);

  const [editingAccount, setEditingAccount] = useState<PublicUserAccount | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<Exclude<UserRole, 'viewer'>>('citizen');
  const [editRegion, setEditRegion] = useState('');
  const [editSector, setEditSector] = useState('');
  const [editVerification, setEditVerification] = useState<
    'verified_account' | 'pending_verification' | 'unverified'
  >('verified_account');

  const isOwner = auth.role === 'national_admin';
  const isAdmin = ['national_admin', 'regional_admin'].includes(auth.role);

  const openAccountEditor = (acc: PublicUserAccount) => {
    const linkedProfile = profiles.find((p) => p.accountId === acc.id || p.username === acc.username);
    setEditingAccount(acc);
    setEditFullName(acc.fullName);
    setEditEmail(acc.email);
    setEditRole(acc.role);
    setEditRegion(linkedProfile?.region || 'Addis Ababa / Finfinne');
    setEditSector(linkedProfile?.sectorFocus || 'National Digital Services');
    setEditVerification(linkedProfile?.verificationStatus || 'verified_account');
  };

  const handleSaveEditedAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    const accRes = onUpdateAnyAccount
      ? await onUpdateAnyAccount(editingAccount.id, {
          fullName: editFullName,
          email: editEmail,
          role: editRole,
        })
      : { ok: true };

    const linkedProfile = profiles.find(
      (p) => p.accountId === editingAccount.id || p.username === editingAccount.username,
    );
    if (linkedProfile && onUpdateAnyProfile) {
      await onUpdateAnyProfile(linkedProfile.id, {
        fullName: editFullName,
        region: editRegion,
        sectorFocus: editSector,
        verificationStatus: editVerification,
      });
    }

    if (accRes.ok) {
      setNotice(`${editingAccount.username} updated.`);
      setEditingAccount(null);
    } else if (accRes.error) {
      setNotice(accRes.error);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('profiles.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('profiles.subtitle')}
          </p>
        </div>
        {!auth.authenticated ? (
          <button
            type="button"
            onClick={onRequireAuth}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            {t('common.login')} / {t('common.register')}
          </button>
        ) : isOwner ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
            <Crown className="h-3.5 w-3.5" />
            {t('profiles.ownerAuthorityBadge')}
          </span>
        ) : null}
      </div>

      <section aria-label="Profile sections" className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-5">
        {[
          { id: 'esnx-profile-details', label: 'Profile Koo · My Profile', hint: 'Odeeffannoo dhuunfaa', Icon: UserCheck, tone: 'from-emerald-500 to-teal-700' },
          { id: 'esnx-profile-location', label: 'Teessuma · Location', hint: 'Naannoo fi dhaabbata', Icon: MapPin, tone: 'from-blue-500 to-indigo-700' },
          { id: 'esnx-profile-education', label: 'Barnoota · Education', hint: 'Skills Passport', Icon: GraduationCap, tone: 'from-violet-500 to-purple-700' },
          { id: 'esnx-profile-privacy', label: 'Iccitii · Privacy', hint: 'Hayyama fi nageenya', Icon: ShieldCheck, tone: 'from-amber-500 to-orange-700' },
          { id: 'esnx-profile-directory', label: 'Profilewwan · Directory', hint: 'Tarree account', Icon: Users, tone: 'from-cyan-500 to-sky-700' },
        ].map(({ id, label, hint, Icon, tone }) => (
          <a key={id} href={`#${id}`} className="group flex min-h-[96px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 dark:border-slate-700 dark:bg-slate-900">
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${tone} text-white shadow-lg ring-1 ring-white/30 sm:h-12 sm:w-12`}>
              <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </span>
            <span className="w-full break-words text-[10px] font-extrabold leading-tight text-slate-950 dark:text-white sm:text-xs">{label}</span>
            <span className="w-full break-words text-[9px] font-medium leading-tight text-slate-600 dark:text-slate-300 sm:text-[11px]">{hint}</span>
          </a>
        ))}
      </section>

      {isOwner && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          {t('profiles.fullAuthorityNotice')}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Supported Role Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('profiles.supportedRoles')} ({ROLE_CATEGORIES.length})
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_CATEGORIES.map((item) => (
            <div
              key={item.role}
              className={`rounded-lg border px-3 py-2.5 text-xs ${
                auth.role === item.role
                  ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{item.scope}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Self Profile & Consent Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!auth.authenticated) {
              onRequireAuth();
              return;
            }
            const res = await onSaveMyProfile({
              fullName: fullName.trim() || undefined,
              region,
              sectorFocus,
              bio,
              skillsSummary,
              organizationName: organizationName || undefined,
              consentProfileSharing,
              consentSkillsPassport,
              dataMinimizationEnabled,
            });
            setNotice(res.ok ? t('toasts.profileSaved') : res.error || t('common.error'));
          }}
          id="esnx-profile-details"
          className="scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('profiles.myProfile')}
              </h3>
            </div>
            {auth.authenticated && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {auth.role}
              </span>
            )}
          </div>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={t('auth.fullNamePlaceholder')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div id="esnx-profile-location" className="scroll-mt-24 grid grid-cols-2 gap-2">
            <input
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder={t('profiles.region')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder={t('auth.roleOrganization')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <input
            type="text"
            value={sectorFocus}
            onChange={(e) => setSectorFocus(e.target.value)}
            placeholder={t('profiles.sectorFocus')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={skillsSummary}
            onChange={(e) => setSkillsSummary(e.target.value)}
            placeholder={t('profiles.skillsSummary')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder={t('profiles.bio')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <div id="esnx-profile-privacy" className="scroll-mt-24 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={consentProfileSharing}
                onChange={(e) => setConsentProfileSharing(e.target.checked)}
              />
              <span>{t('profiles.consentProfile')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={consentSkillsPassport}
                onChange={(e) => setConsentSkillsPassport(e.target.checked)}
              />
              <span>{t('profiles.consentSkills')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={dataMinimizationEnabled}
                onChange={(e) => setDataMinimizationEnabled(e.target.checked)}
              />
              <span>{t('profiles.dataMinimization')}</span>
            </label>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            {t('profiles.saveProfileBtn')}
          </button>
        </form>

        {/* National Skills Passport Consent Issuer */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!auth.authenticated) {
              onRequireAuth();
              return;
            }
            const res = await onUpdateSkillsPassportConsent({
              consentGranted: consentSkillsPassport,
              educationLevel: eduLevel,
              verifiedCredentialsSummary: credSummary,
              skills: skillsCsv,
            });
            setNotice(res.ok ? t('common.success') : res.error || t('common.error'));
          }}
          id="esnx-profile-education"
          className="scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('profiles.skillsPassportTitle')}
            </h3>
          </div>
          <input
            type="text"
            value={eduLevel}
            onChange={(e) => setEduLevel(e.target.value)}
            placeholder={t('profiles.skillsPassportTitle')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={credSummary}
            onChange={(e) => setCredSummary(e.target.value)}
            placeholder={t('profiles.skillsSummary')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={skillsCsv}
            onChange={(e) => setSkillsCsv(e.target.value)}
            placeholder={t('profiles.skillsSummary')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600"
          >
            {t('profiles.issuePassportBtn')}
          </button>

          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('profiles.accountDirectory')} ({profiles.length})
            </div>
            {profiles.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
              >
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{p.fullName}</span>
                  <span className="ml-2 font-mono text-[11px] text-slate-500">
                    {p.role} · {p.region}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {p.verificationStatus}
                </span>
              </div>
            ))}
          </div>
        </form>
      </div>

      {/* Owner Unrestricted Account & Profile Editor Modal / Inline Drawer */}
      {isOwner && editingAccount && (
        <form
          onSubmit={handleSaveEditedAccount}
          className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/50 p-5 dark:border-amber-700 dark:bg-amber-950/20"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('profiles.editAccountBtn')}: {editingAccount.username}
            </h3>
            <button
              type="button"
              onClick={() => setEditingAccount(null)}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700"
            >
              {t('common.cancel')}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              placeholder={t('auth.fullNamePlaceholder')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={editRole}
              onChange={(e) => setEditRole(e.target.value as Exclude<UserRole, 'viewer'>)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {ALL_MANAGEABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={editRegion}
              onChange={(e) => setEditRegion(e.target.value)}
              placeholder={t('profiles.region')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={editSector}
              onChange={(e) => setEditSector(e.target.value)}
              placeholder={t('profiles.sectorFocus')}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={editVerification}
              onChange={(e) =>
                setEditVerification(
                  e.target.value as 'verified_account' | 'pending_verification' | 'unverified',
                )
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="verified_account">verified_account</option>
              <option value="pending_verification">pending_verification</option>
              <option value="unverified">unverified</option>
            </select>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            {t('profiles.saveAccountChanges')}
          </button>
        </form>
      )}

      {/* Admin Account Governance Directory */}
      {isAdmin && (
        <div id="esnx-profile-directory" className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('profiles.accountDirectory')} ({userAccounts.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">{t('auth.fullNamePlaceholder')}</th>
                  <th className="py-2 pr-3">{t('auth.usernameOrEmail')}</th>
                  <th className="py-2 pr-3">{t('profiles.roleColumn')}</th>
                  <th className="py-2 pr-3">{t('common.allStatuses')}</th>
                  <th className="py-2 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {userAccounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">{acc.fullName}</td>
                    <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-400">{acc.username}</td>
                    <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-400">{acc.role}</td>
                    <td className="py-2 pr-3 font-mono uppercase">{acc.status}</td>
                    <td className="py-2 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {isOwner && onUpdateAnyAccount && (
                          <button
                            type="button"
                            onClick={() => openAccountEditor(acc)}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
                          >
                            <Edit3 className="h-3 w-3" /> {t('profiles.editAccountBtn')}
                          </button>
                        )}
                        {acc.username !== 'national.admin' && (
                          <button
                            type="button"
                            onClick={() =>
                              void onToggleAccountStatus(acc.id, acc.status === 'active' ? 'locked' : 'active')
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700"
                          >
                            {acc.status === 'active' ? (
                              <>
                                <Lock className="h-3 w-3" /> {t('profiles.lockAccount')}
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3 w-3" /> {t('profiles.unlockAccount')}
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
