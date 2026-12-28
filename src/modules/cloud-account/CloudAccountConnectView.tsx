import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  formatReadableFirestoreError,
  type AdminRole,
} from '../../lib/firebase.ts';
import {
  authorizeCloudAdmin,
  createEmailPasswordCloud,
  listCloudAdmins,
  resendCloudEmailVerification,
  resolveCloudAdminRole,
  setCloudAdminActive,
  signInEmailPasswordCloud,
  signInGoogleWithOptions,
  signOutCloudAccount,
  type CloudAdminRecord,
} from '../../lib/studentCloudSync.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface CloudAccountConnectViewProps {
  serverStudentCount: number;
  cloudStudentCount: number;
  mirroredStudentCount: number;
  cloudSyncing: boolean;
  onSyncAllNow: () => Promise<void>;
  onNavigate?: (module: ModuleKey) => void;
}

export const CloudAccountConnectView: React.FC<CloudAccountConnectViewProps> = ({
  serverStudentCount,
  cloudStudentCount,
  mirroredStudentCount,
  cloudSyncing,
  onSyncAllNow,
  onNavigate,
}) => {
  const [fbUser, setFbUser] = useState<User | null>(auth.currentUser);
  const [role, setRole] = useState<AdminRole>('none');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  // Email / password form
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');

  // Super Admin approved emails list
  const [adminsList, setAdminsList] = useState<CloudAdminRecord[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');

  const loadRoleAndAdmins = useCallback(async (user: User | null) => {
    if (!user) {
      setRole('none');
      setAdminsList([]);
      return;
    }
    const resolved = await resolveCloudAdminRole(user.uid, user.email, user.emailVerified);
    setRole(resolved);
    if (resolved === 'superadmin') {
      setLoadingAdmins(true);
      try {
        const list = await listCloudAdmins();
        setAdminsList(list);
      } catch (err) {
        setNotice({ kind: 'err', text: formatReadableFirestoreError(err) });
      } finally {
        setLoadingAdmins(false);
      }
    } else {
      setAdminsList([]);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      void loadRoleAndAdmins(user);
    });
    return () => unsub();
  }, [loadRoleAndAdmins]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice({ kind: 'ok', text: `${label} copied.` });
    } catch {
      setNotice({ kind: 'err', text: `Could not copy ${label}.` });
    }
  };

  const handleConnectPrimaryGoogle = async () => {
    setBusy(true);
    setNotice(null);
    const res = await signInGoogleWithOptions({
      loginHint: BOOTSTRAPPED_ADMIN_EMAIL,
      selectAccount: true,
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error || 'Could not connect Google account.' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: `Connected as ${res.email || BOOTSTRAPPED_ADMIN_EMAIL}. Syncing student records online…`,
    });
    await onSyncAllNow();
  };

  const handleChooseAnyGoogleAccount = async () => {
    setBusy(true);
    setNotice(null);
    const res = await signInGoogleWithOptions({ selectAccount: true });
    setBusy(false);
    if (!res.ok) {
      setNotice({ kind: 'err', text: res.error || 'Could not switch Google account.' });
      return;
    }
    setNotice({
      kind: 'ok',
      text: `Connected with ${res.email || 'selected Google account'}.`,
    });
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || passwordInput.length < 6) {
      setNotice({ kind: 'err', text: 'Enter a valid email and password (min 6 characters).' });
      return;
    }
    setBusy(true);
    setNotice(null);
    if (emailMode === 'signin') {
      const res = await signInEmailPasswordCloud(emailInput, passwordInput);
      setBusy(false);
      if (!res.ok) {
        setNotice({ kind: 'err', text: res.error || 'Email sign-in failed.' });
        return;
      }
      setPasswordInput('');
      setNotice({
        kind: res.emailVerified ? 'ok' : 'info',
        text: res.emailVerified
          ? `Signed in as ${res.email}.`
          : `Signed in as ${res.email}. Please verify your email link to enable Cloud writes.`,
      });
    } else {
      const res = await createEmailPasswordCloud(emailInput, passwordInput);
      setBusy(false);
      if (!res.ok) {
        setNotice({ kind: 'err', text: res.error || 'Account creation failed.' });
        return;
      }
      setPasswordInput('');
      setNotice({
        kind: 'ok',
        text: res.verificationSent
          ? `Account created (${res.email}). Verification email sent — check your inbox.`
          : `Account created (${res.email}). Click Resend Verification once ready.`,
      });
    }
  };

  const handleResendVerification = async () => {
    setBusy(true);
    setNotice(null);
    const res = await resendCloudEmailVerification();
    setBusy(false);
    if (res.ok) {
      setNotice({ kind: 'ok', text: 'Verification email sent. Check your inbox and refresh.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not send verification email.' });
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await signOutCloudAccount();
      setNotice({ kind: 'info', text: 'Cloud account disconnected. You can connect any other email.' });
    } catch (err) {
      setNotice({ kind: 'err', text: formatReadableFirestoreError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleAuthorizeNewAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await authorizeCloudAdmin(newAdminUid, newAdminEmail);
      setNewAdminUid('');
      setNewAdminEmail('');
      setNotice({ kind: 'ok', text: 'New email authorized for Cloud Firestore admin access.' });
      await loadRoleAndAdmins(fbUser);
    } catch (err) {
      setNotice({ kind: 'err', text: formatReadableFirestoreError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAdmin = async (target: CloudAdminRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await setCloudAdminActive(target.uid, !target.active);
      setNotice({
        kind: 'ok',
        text: `${target.email} is now ${!target.active ? 'active' : 'disabled'}.`,
      });
      await loadRoleAndAdmins(fbUser);
    } catch (err) {
      setNotice({ kind: 'err', text: formatReadableFirestoreError(err) });
    } finally {
      setBusy(false);
    }
  };

  const isSuperAdmin = role === 'superadmin';
  const isAuthorized = role === 'superadmin' || role === 'admin';

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs dark:border-emerald-900/60 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
              <Cloud className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>Google &amp; Email Cloud Account Link</span>
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Kallattiin akkaawuntii <strong>{BOOTSTRAPPED_ADMIN_EMAIL}</strong> yookiin email biraa filatteen Google Cloud Firestore waliin walqabsiisi. Erga walqabateen booda galmeen barattootaa hundi logout fi haaromsa sarvaraa boodas 100% online irratti hafa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('online-data-storage')}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Open Cloud Storage
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  Student Records
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Notice */}
        {notice && (
          <div
            className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              notice.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : notice.kind === 'err'
                  ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                  : 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
            }`}
          >
            <span className="min-w-0 break-words">{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="shrink-0 text-[11px] font-semibold underline"
            >
              Close
            </button>
          </div>
        )}

        {/* Active Firestore DB Details */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Primary Owner Email
            </p>
            <p className="mt-1 truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {BOOTSTRAPPED_ADMIN_EMAIL}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Firestore Project ID
            </p>
            <p className="mt-1 truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {firebaseConfig.projectId}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Database Instance
            </p>
            <p className="mt-1 truncate font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
              {firebaseConfig.firestoreDatabaseId}
            </p>
          </div>
        </div>
      </div>

      {/* Main Split: Active Status & Connect Options */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Direct Google & Switch Email Panel */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <span>1. Direct Google Account Connect</span>
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectPrimaryGoogle()}
              className="flex flex-col items-start gap-1.5 rounded-xl bg-emerald-700 p-4 text-left text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Connect Owner Email</span>
              </span>
              <span className="truncate font-mono text-[11px] text-emerald-100">
                {BOOTSTRAPPED_ADMIN_EMAIL}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleChooseAnyGoogleAccount()}
              className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-300 bg-slate-50 p-4 text-left text-slate-900 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold">
                <Users className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span>Choose / Switch Another Email</span>
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Pick any Gmail / Google Workspace account
              </span>
            </button>
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Mail className="h-4 w-4 text-sky-700 dark:text-sky-400" />
                <span>2. Connect with Any Other Email &amp; Password</span>
              </h3>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px] dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setEmailMode('signin')}
                  className={`rounded-md px-2.5 py-1 font-semibold ${
                    emailMode === 'signin'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setEmailMode('signup')}
                  className={`rounded-md px-2.5 py-1 font-semibold ${
                    emailMode === 'signup'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Create Account
                </button>
              </div>
            </div>

            <form onSubmit={handleEmailAuth} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="email@example.com"
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-5"
              />
              <input
                type="password"
                required
                minLength={6}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Password (min 6 chars)"
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-800 sm:col-span-3"
              >
                {emailMode === 'signin' ? 'Connect Email' : 'Create & Verify'}
              </button>
            </form>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              Note: Email/Password sign-in requires the Email/Password provider to be enabled inside Firebase Console → Authentication → Sign-in method. Google Sign-In works immediately.
            </p>
          </div>
        </section>

        {/* Active Session & Student Sync Card */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Database className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <span>Active Cloud Connection</span>
          </h3>

          {fbUser ? (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  isAuthorized
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                    : 'border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{fbUser.email || 'Connected Account'}</p>
                    <p className="mt-0.5 text-[11px]">
                      Role:{' '}
                      <strong className="uppercase">
                        {isSuperAdmin
                          ? 'Super Admin (Full Control)'
                          : role === 'admin'
                            ? 'Authorized Admin'
                            : role === 'disabled'
                              ? 'Disabled'
                              : 'Pending Owner Approval'}
                      </strong>
                    </p>
                    <p className="mt-0.5 text-[11px]">
                      Email Verified:{' '}
                      <strong>{fbUser.emailVerified ? 'Yes (Verified)' : 'No (Pending)'}</strong>
                    </p>
                  </div>
                  {isAuthorized ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-black/10 bg-white/70 px-2.5 py-1.5 font-mono text-[10px] dark:border-white/10 dark:bg-slate-950/60">
                  <span className="truncate">UID: {fbUser.uid}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(fbUser.uid, 'Firebase UID')}
                    className="inline-flex shrink-0 items-center gap-1 font-sans text-[10px] font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </button>
                </div>

                {!fbUser.emailVerified && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleResendVerification()}
                    className="mt-2.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    Resend Verification Email
                  </button>
                )}

                {role === 'none' && fbUser.emailVerified && (
                  <p className="mt-2 text-[11px] leading-relaxed">
                    This email is verified! Copy the <strong>UID</strong> above and sign in as{' '}
                    <strong>{BOOTSTRAPPED_ADMIN_EMAIL}</strong> to approve it in the table below.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleChooseAnyGoogleAccount()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Switch Email</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisconnect()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Not connected to Google Cloud yet
              </p>
              <p className="mt-1 text-[11px] leading-relaxed">
                Click <strong>Connect Owner Email ({BOOTSTRAPPED_ADMIN_EMAIL})</strong> or{' '}
                <strong>Choose / Switch Another Email</strong> to turn on permanent online Firestore sync.
              </p>
            </div>
          )}

          {/* Student Sync Counters */}
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                <p className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                  {serverStudentCount}
                </p>
                <p className="text-[10px] text-slate-500">Server DB</p>
              </div>
              <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-950/30">
                <p className="font-mono text-base font-bold text-emerald-800 dark:text-emerald-300">
                  {cloudStudentCount}
                </p>
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400">Cloud Saved</p>
              </div>
              <div className="rounded-lg bg-sky-50 p-2 dark:bg-sky-950/30">
                <p className="font-mono text-base font-bold text-sky-800 dark:text-sky-300">
                  {mirroredStudentCount}
                </p>
                <p className="text-[10px] text-sky-700 dark:text-sky-400">Local Mirror</p>
              </div>
            </div>

            <button
              type="button"
              disabled={cloudSyncing || !fbUser || !isAuthorized}
              onClick={() => void onSyncAllNow()}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
              <span>Sync &amp; Restore All Students Online Now</span>
            </button>
          </div>
        </section>
      </div>

      {/* Super Admin: Authorize Additional Emails */}
      {isSuperAdmin && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <UserPlus className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>Approved Admin Emails (Allow Other Emails to Sync Online)</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Super Admin ({BOOTSTRAPPED_ADMIN_EMAIL}) can approve or pause any other verified email account. Only Super Admin can permanently delete records.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingAdmins}
              onClick={() => void loadRoleAndAdmins(fbUser)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingAdmins ? 'animate-spin' : ''}`} />
              <span>Refresh List</span>
            </button>
          </div>

          <form onSubmit={handleAuthorizeNewAdmin} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              required
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              placeholder="Target Firebase User UID"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-5"
            />
            <input
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="other.admin@gmail.com"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-4"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 sm:col-span-3"
            >
              Approve Email
            </button>
          </form>

          <div className="mt-4 overflow-x-auto">
            {adminsList.length === 0 ? (
              <p className="rounded-lg border border-slate-100 bg-slate-50 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                No additional emails approved yet. Only the bootstrapped owner ({BOOTSTRAPPED_ADMIN_EMAIL}) currently has full Super Admin access.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">UID</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {adminsList.map((adm) => (
                    <tr key={adm.uid}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {adm.email}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                        {adm.uid}
                      </td>
                      <td className="py-2.5 pr-3 uppercase font-mono text-[10px]">
                        {adm.role}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            adm.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {adm.active ? <UserCheck className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                          {adm.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleAdmin(adm)}
                          className="rounded-md border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {adm.active ? 'Disable' : 'Re-Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
