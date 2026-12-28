import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  AtSign,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  LifeBuoy,
  Lock,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { AuthState, Language } from '../types/uems.ts';
import { EsnxLogoMark } from './EsnxLogoMark.tsx';

export type AuthModalMode =
  | 'password'
  | 'username'
  | 'register'
  | 'forgot-password'
  | 'forgot-username'
  | 'recover'
  | 'change'
  | 'security'
  | 'credentials'
  | 'reset';

interface AdminAuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  authState: AuthState;
  authToken?: string | null;
  lang: Language;
  onChangeLanguage?: (code: string) => void;
  onClose: () => void;
  onAuthenticated: (token: string, refreshToken?: string) => void;
  onLogout?: () => Promise<void> | void;
}

const LAST_USERNAME_KEY = 'esnx_last_username';

function normalizeMode(input?: AuthModalMode, hasSavedUsername?: boolean): AuthModalMode {
  if (!input) {
    return hasSavedUsername ? 'password' : 'username';
  }
  if (input === 'credentials') {
    return hasSavedUsername ? 'password' : 'username';
  }
  if (input === 'reset') {
    return 'forgot-password';
  }
  return input;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  initialMode,
  authState,
  authToken,
  onChangeLanguage,
  onClose,
  onAuthenticated,
  onLogout,
}) => {
  const { t, i18n } = useTranslation();
  const activeLang = (i18n.language || 'om').slice(0, 2);
  const isOromo = activeLang === 'om';
  const isAmharic = activeLang === 'am';

  const txt = (om: string, en: string, am?: string) => (isOromo ? om : isAmharic ? am || en : en);

  const [savedUsername, setSavedUsername] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return (window.localStorage.getItem(LAST_USERNAME_KEY) || '').trim();
  });
  const [accountCreatedLocally, setAccountCreatedLocally] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('esnx_account_created') === '1';
  });
  const [rememberUsername, setRememberUsername] = useState<boolean>(true);
  const [mode, setMode] = useState<AuthModalMode>(() =>
    normalizeMode(undefined, typeof window !== 'undefined' && Boolean(window.localStorage.getItem(LAST_USERNAME_KEY))),
  );
  const [claimOwner, setClaimOwner] = useState(true);
  const [passwordSubMode, setPasswordSubMode] = useState<'login' | 'create'>('login');
  const [passwordLoginTarget, setPasswordLoginTarget] = useState<'owner' | 'username'>('owner');
  const [setupToken, setSetupToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [changeUsername, setChangeUsername] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [confirmRegPassword, setConfirmRegPassword] = useState('');
  const [username, setUsername] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return (window.localStorage.getItem(LAST_USERNAME_KEY) || '').trim();
  });
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regRole, setRegRole] = useState<
    | 'citizen'
    | 'student'
    | 'parent'
    | 'teacher'
    | 'farmer'
    | 'entrepreneur'
    | 'investor'
    | 'researcher'
    | 'healthcare_pro'
    | 'organization'
  >('citizen');

  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [usernameHelpContact, setUsernameHelpContact] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [generatedCodes, setGeneratedCodes] = useState<string[]>([]);
  const [blockedAccounts, setBlockedAccounts] = useState<
    Array<{
      id: string;
      username: string;
      fullName: string;
      role: string;
      status: string;
      securityStage: number;
      blockedAt?: string;
      lockedUntil?: string;
      isOwner?: boolean;
    }>
  >([]);
  const [securityAlerts, setSecurityAlerts] = useState<
    Array<{
      id: string;
      eventType: string;
      severity: string;
      subject: string;
      body: string;
      status: string;
      createdAt: string;
    }>
  >([]);
  const [newPassword, setNewPassword] = useState('');

  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setInfo('');
    const removedSeedNames = new Set([
      'national.admin',
      'director.finfinne',
      'teacher.tola',
      'student.bontu',
      'parent.tadesse',
      'citizen.chaltu',
      'farmer.kebede',
      'entrepreneur.dawit',
      'researcher.tigist',
    ]);
    let localSaved =
      typeof window !== 'undefined' ? (window.localStorage.getItem(LAST_USERNAME_KEY) || '').trim() : '';
    const serverReportsZeroUserAccounts = authState.hasUserAccounts === false;
    if (
      !authState.hasOwnerAccount &&
      !authState.authenticated &&
      (serverReportsZeroUserAccounts || removedSeedNames.has(localSaved.toLowerCase()))
    ) {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(LAST_USERNAME_KEY);
        if (serverReportsZeroUserAccounts) {
          window.localStorage.removeItem('esnx_account_created');
        }
      }
      localSaved = '';
      setUsername('');
      setAccountCreatedLocally(false);
    }
    if (!authState.hasOwnerAccount && !authState.authenticated) {
      setSavedUsername(localSaved);
      // Avoid blocking fresh account creation when a hidden setup token is configured on the server.
      setClaimOwner(!authState.setupTokenRequired);
      setPasswordSubMode(authState.configured ? 'login' : 'create');
      setPasswordLoginTarget(initialMode === 'username' || (localSaved && !serverReportsZeroUserAccounts) ? 'username' : 'owner');
      if (!initialMode || initialMode === 'credentials') {
        setMode('password');
      } else {
        const nextMode = normalizeMode(initialMode, Boolean(localSaved));
        setMode(nextMode);
        if (nextMode === 'password') {
          setPasswordLoginTarget('owner');
        }
      }
      return;
    }
    if (authState.authenticated && !authState.hasOwnerAccount && authState.role === 'national_admin') {
      setClaimOwner(true);
      setPasswordSubMode('create');
      setPasswordLoginTarget('owner');
      setMode(initialMode && ['register', 'password', 'security'].includes(initialMode) ? initialMode : 'register');
      return;
    }
    setSavedUsername(localSaved);
    if (localSaved && !username) {
      setUsername(localSaved);
    }
    if (authState.authenticated) {
      setMode(initialMode && ['change', 'security', 'register', 'password'].includes(initialMode) ? initialMode : 'change');
    } else {
      setMode(normalizeMode(initialMode, Boolean(localSaved || authState.username)));
      setPasswordLoginTarget(localSaved ? 'username' : 'owner');
    }
    if (authState.hasOwnerAccount) {
      setClaimOwner(false);
    }
  }, [open, initialMode, authState.hasOwnerAccount, authState.hasUserAccounts, authState.hasRegisteredAccounts, authState.configured, authState.setupTokenRequired, authState.authenticated, authState.role]);

  useEffect(() => {
    if (open && authState.authenticated && authState.role === 'national_admin' && authToken && mode === 'security') {
      void loadSecurityOverview();
    }
  }, [open, authState.authenticated, authState.role, authToken, mode]);

  if (!open) return null;

  const hasOwnerAccount = Boolean(authState.hasOwnerAccount);
  const hasExistingAccount = Boolean(
    accountCreatedLocally || hasOwnerAccount || authState.hasRegisteredAccounts || authState.configured,
  );
  const activeLoginUser = (username || savedUsername || authState.username || '').trim();
  const acceptLangHeaders = {
    'Content-Type': 'application/json',
    'Accept-Language': i18n.language || 'om',
  };

  const evaluatePasswordChecks = (pw: string, user?: string) => {
    const cleanUser = (user || '').trim().toLowerCase();
    return {
      length: pw.length >= 10,
      upper: /[A-Z]/.test(pw),
      lower: /[a-z]/.test(pw),
      number: /[0-9]/.test(pw),
      symbol: /[^A-Za-z0-9]/.test(pw),
      noUser: !cleanUser || cleanUser.length < 3 || !pw.toLowerCase().includes(cleanUser),
    };
  };

  const isPasswordStrong = (pw: string, user?: string) => {
    const c = evaluatePasswordChecks(pw, user);
    return c.length && c.upper && c.lower && c.number && c.symbol && c.noUser;
  };

  const handleCapsLockCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const persistUsernamePreference = (cleanUsername: string) => {
    if (typeof window === 'undefined') return;
    if (rememberUsername && cleanUsername) {
      window.localStorage.setItem(LAST_USERNAME_KEY, cleanUsername);
      setSavedUsername(cleanUsername);
    } else if (!rememberUsername) {
      window.localStorage.removeItem(LAST_USERNAME_KEY);
      setSavedUsername('');
    }
  };

  const clearSavedUsername = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LAST_USERNAME_KEY);
    }
    setSavedUsername('');
    setUsername('');
    setPassword('');
    setPasswordLoginTarget('owner');
    setMode('password');
    setError('');
    setInfo('');
  };

  const switchMode = (nextMode: AuthModalMode) => {
    if (nextMode === 'password') {
      setPasswordLoginTarget('owner');
    }
    setMode(nextMode);
    setError('');
    setInfo('');
  };

  const handleLangPick = (code: string) => {
    if (onChangeLanguage) {
      onChangeLanguage(code);
    } else {
      void i18n.changeLanguage(code);
    }
  };

  const resetAndClose = () => {
    setPassword('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setConfirmRegPassword('');
    setChangeUsername('');
    setShowPassword(false);
    setCapsLockOn(false);
    setTotpCode('');
    setMfaChallengeToken(null);
    setError('');
    setInfo('');
    onClose();
  };

  const renderStrengthMeter = (pw: string, userHint?: string) => {
    const checks = evaluatePasswordChecks(pw, userHint);
    const items = [
      { ok: checks.length, label: '10+ chars' },
      { ok: checks.upper, label: 'A-Z' },
      { ok: checks.lower, label: 'a-z' },
      { ok: checks.number, label: '0-9' },
      { ok: checks.symbol, label: '!@#$%' },
      { ok: checks.noUser, label: txt('Username hin qabu', 'No username', 'ያለ ተጠቃሚ ስም') },
    ];
    const score = items.filter((i) => i.ok).length;
    const barWidth = `${Math.round((score / items.length) * 100)}%`;
    const barColor =
      score <= 2 ? 'bg-rose-500' : score <= 4 ? 'bg-amber-500' : score === 5 ? 'bg-emerald-500' : 'bg-emerald-600';

    return (
      <div className="space-y-1.5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div className={`h-full transition-all ${barColor}`} style={{ width: pw ? barWidth : '0%' }} />
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {items.map((item) => (
            <span
              key={item.label}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                item.ok
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Check className="h-3 w-3" />
              {item.label}
            </span>
          ))}
        </div>
      </div>
    );
  };

  const handleUsernameStepContinue = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanUser = username.trim();
    if (!cleanUser) {
      setError(txt('Username ykn email keessan galchaa.', 'Enter your username or email.', 'የተጠቃሚ ስም ወይም ኢሜይል ያስገቡ።'));
      return;
    }
    persistUsernamePreference(cleanUser);
    setPassword('');
    setPasswordLoginTarget('username');
    setMode('password');
  };

  const handleOwnerPasswordOnlySetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!confirmNewPassword || password !== confirmNewPassword) {
      setError(txt('Password lamaan wal hin simne.', 'Passwords do not match.', 'የይለፍ ቃሎቹ አይዛመዱም።'));
      return;
    }
    if (!isPasswordStrong(password)) {
      setError(
        txt(
          'Password cimaa (10+ qubee, guddaa, xiqqaa, lakkoofsa, mallattoo) fayyadamaa.',
          'Use a strong password (10+ chars with uppercase, lowercase, number, and symbol).',
          'ጠንካራ የይለፍ ቃል ይጠቀሙ (10+ ፊደላት፣ አቢይ/ንዑስ፣ ቁጥር እና ምልክት)።',
        ),
      );
      return;
    }
    setSubmitting(true);
    try {
      const reqHeaders: Record<string, string> = authToken
        ? { ...acceptLangHeaders, Authorization: `Bearer ${authToken}` }
        : { ...acceptLangHeaders };
      const res = await fetch('/api/auth/owner-password/setup', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          password,
          setupToken: setupToken.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        refreshToken?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error || t('common.error'));
        return;
      }
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('esnx_account_created', '1');
      }
      setAccountCreatedLocally(true);
      setClaimOwner(false);
      persistUsernamePreference(data.username || 'owner');
      setPassword('');
      setConfirmNewPassword('');
      onAuthenticated(data.token, data.refreshToken);
      resetAndClose();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordOnlyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!password) {
      setError(txt('Password keessan galchaa.', 'Enter your password.', 'የይለፍ ቃልዎን ያስገቡ።'));
      return;
    }
    setSubmitting(true);
    try {
      const useExplicitUser =
        passwordLoginTarget === 'username' &&
        Boolean(
          activeLoginUser &&
            activeLoginUser.toLowerCase() !== 'owner' &&
            activeLoginUser.toLowerCase() !== 'esnx_owner_01',
        );
      const endpoint = useExplicitUser ? '/api/auth/login' : '/api/auth/owner-password/login';
      const payload = useExplicitUser ? { username: activeLoginUser, password } : { password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: acceptLangHeaders,
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        token?: string;
        refreshToken?: string;
        username?: string;
        mfaRequired?: boolean;
        challengeToken?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || t('common.error'));
        return;
      }
      if (data.username) {
        persistUsernamePreference(data.username);
      } else if (activeLoginUser) {
        persistUsernamePreference(activeLoginUser);
      }
      if (data.mfaRequired && data.challengeToken) {
        setMfaChallengeToken(data.challengeToken);
        setPassword('');
        return;
      }
      if (!data.token) {
        setError(data.error || t('common.error'));
        return;
      }
      onAuthenticated(data.token, data.refreshToken);
      resetAndClose();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(totpCode.trim())) {
      setError(t('auth.mfaPromptDesc'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/mfa/verify', {
        method: 'POST',
        headers: acceptLangHeaders,
        body: JSON.stringify({ challengeToken: mfaChallengeToken, code: totpCode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || t('common.error'));
        return;
      }
      setTotpCode('');
      setMfaChallengeToken(null);
      onAuthenticated(data.token);
      resetAndClose();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!confirmRegPassword || password !== confirmRegPassword) {
      setError(txt('Password lamaan wal hin simne.', 'Passwords do not match.', 'የይለፍ ቃሎቹ አይዛመዱም።'));
      return;
    }
    if (!isPasswordStrong(password, username)) {
      setError(
        txt(
          'Password cimaa (10+ qubee, guddaa, xiqqaa, lakkoofsa, mallattoo, fi username irraa adda) fayyadamaa.',
          'Use a strong password (10+ chars with uppercase, lowercase, number, symbol, and no username).',
          'ጠንካራ የይለፍ ቃል ይጠቀሙ (10+ ፊደላት፣ አቢይ/ንዑስ ፊደል፣ ቁጥር እና ምልክት)።',
        ),
      );
      return;
    }
    setSubmitting(true);
    try {
      const shouldClaimOwner = !hasOwnerAccount && claimOwner;
      const cleanUser = username.trim();
      const reqHeaders: Record<string, string> = authToken
        ? { ...acceptLangHeaders, Authorization: `Bearer ${authToken}` }
        : { ...acceptLangHeaders };
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          username: cleanUser,
          password,
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          role: shouldClaimOwner ? 'national_admin' : regRole,
          claimOwner: shouldClaimOwner,
          setupToken: shouldClaimOwner && setupToken.trim() ? setupToken.trim() : undefined,
        }),
      });
      const data = (await res.json()) as { token?: string; refreshToken?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || t('common.error'));
        return;
      }
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('esnx_account_created', '1');
      }
      persistUsernamePreference(cleanUser);
      setAccountCreatedLocally(true);
      setClaimOwner(false);
      setPassword('');
      setConfirmRegPassword('');
      onAuthenticated(data.token, data.refreshToken);
      resetAndClose();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!authToken) {
      setError(txt('Dura sign in godhaa.', 'Please sign in first.', 'እባክዎ መጀመሪያ ይግቡ።'));
      return;
    }
    if (!currentPassword) {
      setError(txt('Password ammaa galchaa.', 'Current password is required.', 'የአሁኑ የይለፍ ቃል ያስፈልጋል።'));
      return;
    }
    if (!changeUsername.trim() && !newPassword) {
      setError(
        txt(
          'Username haaraa ykn password haaraa galchaa.',
          'Enter a new username or a new password to update.',
          'አዲስ የተጠቃሚ ስም ወይም የይለፍ ቃል ያስገቡ።',
        ),
      );
      return;
    }
    if (newPassword && newPassword !== confirmNewPassword) {
      setError(txt('Password haaraan lamaan wal hin simne.', 'New passwords do not match.', 'አዲሶቹ የይለፍ ቃሎች አይዛመዱም።'));
      return;
    }
    if (newPassword && !isPasswordStrong(newPassword, changeUsername.trim() || authState.username)) {
      setError(
        txt(
          'Password haaraan cimaa ta\'uu qaba (10+ qubee, guddaa, xiqqaa, lakkoofsa, mallattoo).',
          'New password must be 10+ chars with uppercase, lowercase, number, and symbol.',
          'አዲሱ የይለፍ ቃል ጠንካራ መሆን አለበት (10+ ፊደላት፣ አቢይ/ንዑስ፣ ቁጥር እና ምልክት)።',
        ),
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/change-credentials', {
        method: 'POST',
        headers: {
          ...acceptLangHeaders,
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword,
          newUsername: changeUsername.trim() || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        refreshToken?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error || t('common.error'));
        return;
      }
      if (data.username) {
        persistUsernamePreference(data.username);
        setUsername(data.username);
      }
      onAuthenticated(data.token, data.refreshToken);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setChangeUsername('');
      setInfo(
        txt(
          `Username fi password sirriitti jijjiiramaniiru (@${data.username}).`,
          `Credentials updated successfully (@${data.username}).`,
          `መረጃዎ በተሳካ ሁኔታ ተቀይሯል (@${data.username})።`,
        ),
      );
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const loadSecurityOverview = async () => {
    if (!authToken) return;
    try {
      const headers = { ...acceptLangHeaders, Authorization: `Bearer ${authToken}` };
      const [bRes, aRes] = await Promise.all([
        fetch('/api/auth/security/blocked-accounts', { headers }),
        fetch('/api/auth/security/alerts', { headers }),
      ]);
      if (bRes.ok) {
        const bData = (await bRes.json()) as { accounts?: typeof blockedAccounts };
        setBlockedAccounts(bData.accounts || []);
      }
      if (aRes.ok) {
        const aData = (await aRes.json()) as { alerts?: typeof securityAlerts };
        setSecurityAlerts(aData.alerts || []);
      }
    } catch {
      setError(t('common.networkError'));
    }
  };

  const handleGenerateRecoveryCodes = async () => {
    if (!authToken) return;
    setSubmitting(true);
    setError('');
    setInfo('');
    setCopiedCodes(false);
    try {
      const res = await fetch('/api/auth/owner-recovery/generate', {
        method: 'POST',
        headers: { ...acceptLangHeaders, Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { codes?: string[]; error?: string };
      if (!res.ok || !data.codes) {
        setError(data.error || t('common.error'));
        return;
      }
      setGeneratedCodes(data.codes);
      setInfo(
        txt(
          'Koodiiwwan deebi\'anii ittiin seenan 8 uumamaniiru. Koppii ykn buusii bakka nageenya qabu offline irratti kuufadhaa.',
          '8 single-use recovery codes generated. Copy or download them and store offline in a safe place.',
          '8 የመመለሻ ኮዶች ተፈጥረዋል። ኮፒ ወይም ዳውንሎድ አድርገው ደህንነቱ በተጠበቀ ቦታ ያስቀምጡ።',
        ),
      );
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!generatedCodes.length) return;
    try {
      await navigator.clipboard.writeText(generatedCodes.join('\n'));
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      setError(txt('Koppii gochuun hin danda\'amne. Download fayyadamaa.', 'Could not copy automatically. Use Download instead.'));
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!generatedCodes.length) return;
    const content = [
      'ETHIOPIA SMART NATIONS X (ESN-X)',
      'Owner Offline Recovery Codes (Single-Use)',
      `Account: @${authState.username || 'owner'}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Keep this file offline and private. Each code works once:',
      ...generatedCodes.map((c, idx) => `${idx + 1}. ${c}`),
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `esnx-owner-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const handleUnblockAccount = async (userId: string) => {
    if (!authToken) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/auth/security/unblock/${encodeURIComponent(userId)}`, {
        method: 'POST',
        headers: { ...acceptLangHeaders, Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { username?: string; error?: string };
      if (!res.ok) {
        setError(data.error || t('common.error'));
        return;
      }
      setInfo(
        txt(
          `Account @${data.username} block jalaa baafameera.`,
          `Account @${data.username} has been unblocked.`,
          `መለያ @${data.username} ከእገዳ ተፈቷል።`,
        ),
      );
      await loadSecurityOverview();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (newPassword !== confirmNewPassword) {
      setError(txt('Password haaraan lamaan wal hin simne.', 'New passwords do not match.', 'አዲሶቹ የይለፍ ቃሎች አይዛመዱም።'));
      return;
    }
    if (!isPasswordStrong(newPassword, username)) {
      setError(
        txt(
          'Password haaraan cimaa ta\'uu qaba (10+ qubee, guddaa, xiqqaa, lakkoofsa, mallattoo).',
          'Use a strong new password (10+ chars, uppercase, lowercase, number, symbol).',
          'ጠንካራ አዲስ የይለፍ ቃል ይጠቀሙ (10+ ፊደላት፣ አቢይ/ንዑስ፣ ቁጥር እና ምልክት)።',
        ),
      );
      return;
    }
    setSubmitting(true);
    try {
      const cleanUser = username.trim();
      const res = await fetch('/api/auth/owner-recovery/recover', {
        method: 'POST',
        headers: acceptLangHeaders,
        body: JSON.stringify({
          username: cleanUser,
          recoveryCode: recoveryCode.trim().toUpperCase(),
          newPassword,
        }),
      });
      const data = (await res.json()) as { token?: string; refreshToken?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || t('common.error'));
        return;
      }
      persistUsernamePreference(cleanUser);
      setRecoveryCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      onAuthenticated(data.token, data.refreshToken);
      resetAndClose();
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUsernameHelp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!usernameHelpContact.trim()) {
      setError(txt('Email ykn bilbila mirkanaa\'e galchaa.', 'Enter your verified email or phone.', 'የተረጋገጠ ኢሜይል ወይም ስልክ ያስገቡ።'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/username-help', {
        method: 'POST',
        headers: acceptLangHeaders,
        body: JSON.stringify({ emailOrPhone: usernameHelpContact.trim() }),
      });
      const data = (await res.json()) as { message?: string };
      setInfo(
        data.message ||
          txt(
            'Yoo email/bilbilli sun sirriitti galmaa\'e ta\'e, username gabaabbinaan karaa email/SMS ergama.',
            'If a verified contact matches, a masked username hint is sent via email or SMS.',
            'የተረጋገጠ አድራሻ ከተገኘ የተጠቃሚ ስም ፍንጭ ይላካል።',
          ),
      );
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async () => {
    setError('');
    setInfo('');
    if (!resetIdentifier.trim()) {
      setError(t('auth.usernameOrEmail'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: acceptLangHeaders,
        body: JSON.stringify({ usernameOrEmail: resetIdentifier.trim() }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || t('common.error'));
        return;
      }
      setInfo(
        data.message ||
          txt(
            'Yoo account sun jiraate, linkiin reset yeroo tokko qofa hojjetu karaa email/SMS mirkanaa\'e ergama.',
            'If an eligible account matches, a single-use reset token is queued for your verified email or SMS channel.',
            'መለያው ከተገኘ አንድ ጊዜ ብቻ የሚያገለግል የይለፍ ቃል መቀየሪያ ኮድ ይላካል።',
          ),
      );
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (newPassword !== confirmNewPassword) {
      setError(txt('Password haaraan lamaan wal hin simne.', 'New passwords do not match.', 'አዲሶቹ የይለፍ ቃሎች አይዛመዱም።'));
      return;
    }
    if (!isPasswordStrong(newPassword)) {
      setError(
        txt(
          'Password haaraan cimaa ta\'uu qaba (10+ qubee, guddaa, xiqqaa, lakkoofsa, mallattoo).',
          'Use a strong new password (10+ chars, uppercase, lowercase, number, symbol).',
          'ጠንካራ አዲስ የይለፍ ቃል ይጠቀሙ (10+ ፊደላት፣ አቢይ/ንዑስ፣ ቁጥር እና ምልክት)።',
        ),
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: acceptLangHeaders,
        body: JSON.stringify({ resetToken: resetToken.trim(), newPassword }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || t('common.error'));
        return;
      }
      setInfo(data.message || t('common.success'));
      setMode('password');
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setResetToken('');
    } catch {
      setError(t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogoutInsideModal = async () => {
    if (!onLogout) return;
    setSubmitting(true);
    setError('');
    try {
      await onLogout();
      setInfo(t('common.sessionRevoked'));
    } finally {
      setSubmitting(false);
    }
  };

  // Every single option presented separately (qofa qofaatti)
  const signedOutTabs: Array<{ id: AuthModalMode; label: string; icon: React.ReactNode }> = [
    { id: 'password', label: txt('Password Qofa', 'Password Only', 'የይለፍ ቃል ብቻ'), icon: <Lock className="h-3.5 w-3.5" /> },
    { id: 'username', label: txt('Username Qofa', 'Username Only', 'የተጠቃሚ ስም ብቻ'), icon: <AtSign className="h-3.5 w-3.5" /> },
    { id: 'register', label: txt('Account Uumi', 'Create Account', 'መለያ ፍጠር'), icon: <UserPlus className="h-3.5 w-3.5" /> },
    { id: 'forgot-password', label: txt('PW Dagatame', 'Forgot PW', 'PW ረሳሁ'), icon: <KeyRound className="h-3.5 w-3.5" /> },
    { id: 'forgot-username', label: txt('User Dagatame', 'Forgot User', 'ስም ረሳሁ'), icon: <HelpCircle className="h-3.5 w-3.5" /> },
    { id: 'recover', label: txt('Recovery Code', 'Recovery Code', 'መመለሻ ኮድ'), icon: <LifeBuoy className="h-3.5 w-3.5" /> },
  ];

  const signedInTabs: Array<{ id: AuthModalMode; label: string; icon: React.ReactNode }> = [
    ...(authState.role === 'national_admin' && !hasOwnerAccount
      ? [
          { id: 'register' as const, label: txt('Owner Account Uumi', 'Create Owner', 'ባለቤት ፍጠር'), icon: <UserPlus className="h-3.5 w-3.5" /> },
          { id: 'password' as const, label: txt('Password Qofaan Uumi', 'Password Only', 'የይለፍ ቃል ብቻ'), icon: <Lock className="h-3.5 w-3.5" /> },
        ]
      : [
          { id: 'change' as const, label: txt('Login Jijjiiri', 'Change Login', 'ቀይር'), icon: <KeyRound className="h-3.5 w-3.5" /> },
          { id: 'register' as const, label: txt('Account Haaraa', 'Add User', 'አዲስ'), icon: <UserPlus className="h-3.5 w-3.5" /> },
          { id: 'password' as const, label: txt('Switch User', 'Switch User', 'ተጠቃሚ ቀይር'), icon: <LogIn className="h-3.5 w-3.5" /> },
        ]),
    ...(authState.role === 'national_admin'
      ? [{ id: 'security' as const, label: txt('Nageenya', 'Security', 'ደህንነት'), icon: <ShieldAlert className="h-3.5 w-3.5" /> }]
      : []),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="uems-auth-title"
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6"
      >
        {/* Header with brand, language switcher, and close */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <EsnxLogoMark className="h-10 w-[60px] shrink-0" />
            <div>
              <h2 id="uems-auth-title" className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">
                {mfaChallengeToken ? t('auth.mfaPromptTitle') : txt('Wiirtuu Seensa Abbaa Appii', 'Owner Access Hub', 'የባለቤት መግቢያ ማዕከል')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {txt('Filannoon hundi qofa qofaatti siif qophaa\'eera', 'Every login & recovery option on its own separate screen', 'እያንዳንዱ አማራጭ በተለየ ገጽ ቀርቧል')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="hidden overflow-hidden rounded-lg border border-slate-200 text-[10px] font-semibold dark:border-slate-700 sm:flex">
              {[
                { code: 'om', label: 'OM' },
                { code: 'en', label: 'EN' },
                { code: 'am', label: 'አማ' },
              ].map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => handleLangPick(l.code)}
                  className={`px-2 py-1 transition-colors ${
                    activeLang === l.code
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetAndClose}
              aria-label={t('common.close')}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile language switcher */}
        <div className="mt-3 flex items-center justify-end gap-1 sm:hidden">
          {[
            { code: 'om', label: 'Afaan Oromoo' },
            { code: 'en', label: 'English' },
            { code: 'am', label: 'አማርኛ' },
          ].map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => handleLangPick(l.code)}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                activeLang === l.code
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        {/* Active Signed-In Session Banner */}
        {authState.authenticated && !mfaChallengeToken && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2.5 text-xs">
              <UserCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {authState.userName} {authState.username ? `(@${authState.username})` : ''}
                </p>
                <p className="font-mono text-[11px] uppercase text-emerald-700 dark:text-emerald-400">
                  {authState.role.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            {onLogout && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleLogoutInsideModal()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t('common.signOut')}</span>
              </button>
            )}
          </div>
        )}

        {/* Separate option tabs (each screen completely separate) */}
        {!mfaChallengeToken && (
          <div
            className={`mt-4 grid gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950 ${
              authState.authenticated
                ? signedInTabs.length === 3
                  ? 'grid-cols-2 sm:grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-4'
                : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {(authState.authenticated ? signedInTabs : signedOutTabs).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchMode(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-center whitespace-nowrap transition-colors ${
                  mode === item.id
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        )}

        {info && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
            {info}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {mfaChallengeToken ? (
          <form onSubmit={handleMfaSubmit} className="mt-5 space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">{t('auth.mfaPromptDesc')}</p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={t('auth.mfaCodePlaceholder')}
              autoFocus
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
              >
                {t('auth.mfaVerifyButton')}
              </button>
            </div>
          </form>
        ) : mode === 'password' ? (
          /* DEDICATED SCREEN 1: PASSWORD ONLY (PREVIOUS PASSWORD LOGIN OR CREATE NEW OWNER) */
          <div className="mt-4 space-y-4">
            {!hasOwnerAccount && (
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordSubMode('login');
                    setError('');
                    setInfo('');
                  }}
                  className={`rounded-lg px-2.5 py-2 transition-colors ${
                    passwordSubMode === 'login'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {txt('Password Duraan Seeni', 'Previous Password', 'በቀድሞ የይለፍ ቃል')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPasswordSubMode('create');
                    setError('');
                    setInfo('');
                  }}
                  className={`rounded-lg px-2.5 py-2 transition-colors ${
                    passwordSubMode === 'create'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {txt('Password Haaraa Uumi', 'Create New Owner', 'አዲስ ባለቤት ፍጠር')}
                </button>
              </div>
            )}

            {!hasOwnerAccount && passwordSubMode === 'create' ? (
              <form onSubmit={handleOwnerPasswordOnlySetup} className="space-y-4">
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-100">
                  <p className="font-bold">
                    {txt('Password Qofaan Owner Account Uumi', 'Create Owner Access with Password Only', 'በይለፍ ቃል ብቻ የባለቤት መለያ ፍጠር')}
                  </p>
                  <p className="mt-1 text-[11px] opacity-90">
                    {authState.authenticated && authState.role === 'national_admin'
                      ? txt(
                          'Amma akka Admin seenaniirtu — password cimaa haaraa uumaa (setup token hin barbaachisu).',
                          'You are signed in as Administrator — create your new Owner password now (no setup token required).',
                          'እንደ አስተዳዳሪ ገብተዋል — አዲስ የባለቤት የይለፍ ቃል አሁን ይፍጠሩ።',
                        )
                      : authState.setupTokenRequired
                        ? txt(
                            'Dura "Password Duraan Seeni" irratti password duraatiin seenaa — ykn setup token galchaa.',
                            'Sign in first under "Previous Password" to skip the setup token — or paste your setup token below.',
                            'መጀመሪያ በቀድሞ የይለፍ ቃል ይግቡ ወይም የማስጀመሪያ ኮድ ያስገቡ።',
                          )
                        : txt(
                            'Username ykn email si hin barbaachisu — password cimaa tokko qofa uumii ittiin seeni.',
                            'No username or email required — create one strong password to claim Owner access.',
                            'የተጠቃሚ ስም ወይም ኢሜይል አያስፈልግም — አንድ ጠንካራ የይለፍ ቃል ብቻ ይፍጠሩ።',
                          )}
                  </p>
                </div>

                {authState.setupTokenRequired && !authState.authenticated && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {txt('Setup Token (dirqama miti yoo dura seenitan)', 'One-Time Setup Token (or sign in first)', 'የማስጀመሪያ ኮድ (ወይም መጀመሪያ ይግቡ)')}
                    </label>
                    <input
                      type="password"
                      value={setupToken}
                      onChange={(e) => setSetupToken(e.target.value)}
                      placeholder="ESNX_OWNER_SETUP_TOKEN"
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {txt('Password Haaraa Qofa Galchi', 'Choose Your Owner Password', 'የባለቤት የይለፍ ቃል ይፍጠሩ')}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={handleCapsLockCheck}
                      onKeyDown={handleCapsLockCheck}
                      placeholder={txt('Password cimaa (10+ qubee)', 'Strong password (10+ chars)', 'ጠንካራ የይለፍ ቃል (10+)')}
                      autoComplete="new-password"
                      autoFocus
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pr-11 text-base dark:border-slate-700 dark:bg-slate-950"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {capsLockOn && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>{txt('Caps Lock banaadha.', 'Caps Lock is on.', 'Caps Lock በርቷል።')}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {txt('Password irra deebi\'ii mirkaneessi', 'Confirm Password', 'የይለፍ ቃል ያረጋግጡ')}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder={txt('Password sana irra deebi\'ii galchi', 'Re-enter password', 'የይለፍ ቃሉን እንደገና ያስገቡ')}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base dark:border-slate-700 dark:bg-slate-950"
                    required
                  />
                </div>

                {renderStrengthMeter(password)}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="text-xs font-medium text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-400"
                  >
                    {txt('Username fi Email dabalatee uumuu →', 'Use full form with username →', 'በተጠቃሚ ስም እና ኢሜይል ፍጠር →')}
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={resetAndClose}
                      className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium dark:border-slate-700"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Lock className="h-4 w-4" />
                      <span>{submitting ? '...' : txt('Password Uumi & Bani', 'Create & Unlock', 'ፍጠር እና ክፈት')}</span>
                    </button>
                  </div>
                </div>
              </form>
            ) : (
            <form onSubmit={handlePasswordOnlyLogin} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                    {passwordLoginTarget === 'username' &&
                    activeLoginUser &&
                    activeLoginUser.toLowerCase() !== 'owner' &&
                    activeLoginUser.toLowerCase() !== 'esnx_owner_01'
                      ? `@${activeLoginUser}`
                      : txt('Abbaa Application (Password Qofa)', 'Application Owner (Password Only)', 'የመተግበሪያው ባለቤት (የይለፍ ቃል ብቻ)')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('username')}
                  className="shrink-0 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {txt('Username Qofa →', 'Use Username →', 'ተጠቃሚ ስም →')}
                </button>
              </div>

              {!hasOwnerAccount && passwordLoginTarget === 'owner' && authState.configured && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/25 dark:text-emerald-100">
                  {txt(
                    'Password keessan isa duraa galchuun kallattiin seenaa; sana booda username fi password haaraa rakkoo tokko malee uumtu. Ykn "Account Uumi" irratti account haaraa uumuu dandeessu.',
                    'Enter your previous admin password to sign in directly — then create a brand-new Owner username & password with no setup token. Or switch to Create Account to make a fresh login.',
                    'የቀድሞውን የአስተዳዳሪ የይለፍ ቃል አስገብተው ይግቡ፤ ከዚያ አዲስ የተጠቃሚ ስም እና የይለፍ ቃል ይፍጠሩ።',
                  )}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {txt('Password Qofa Galchi', 'Enter Password Only', 'የይለፍ ቃል ብቻ ያስገቡ')}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={handleCapsLockCheck}
                    onKeyDown={handleCapsLockCheck}
                    placeholder={t('auth.passwordPlaceholder')}
                    autoComplete="current-password"
                    autoFocus
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pr-11 text-base dark:border-slate-700 dark:bg-slate-950"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {capsLockOn && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>{txt('Caps Lock banaadha.', 'Caps Lock is on.', 'Caps Lock በርቷል።')}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => switchMode('forgot-password')}
                  className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {txt('Password dagattee?', 'Forgot password?', 'የይለፍ ቃል ረሳሁ?')}
                </button>
                {passwordLoginTarget === 'username' &&
                  activeLoginUser &&
                  activeLoginUser.toLowerCase() !== 'owner' &&
                  activeLoginUser.toLowerCase() !== 'esnx_owner_01' && (
                  <button
                    type="button"
                    onClick={clearSavedUsername}
                    className="text-slate-500 hover:text-rose-600 hover:underline dark:text-slate-400"
                  >
                    {txt('Gara Owner deebi\'i', 'Switch back to Owner', 'ወደ ባለቤት ተመለስ')}
                  </button>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium dark:border-slate-700"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{submitting ? '...' : txt('Seeni', 'Sign In', 'ግባ')}</span>
                </button>
              </div>
            </form>
            )}
          </div>
        ) : mode === 'username' ? (
          /* DEDICATED SCREEN 2: USERNAME ONLY */
          <form onSubmit={handleUsernameStepContinue} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-200">
                {txt('Username (ykn Email) Qofa Galchi', 'Enter Username (or Email) Only', 'የተጠቃሚ ስም (ወይም ኢሜይል) ብቻ ያስገቡ')}
              </label>
              <div className="relative">
                <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('auth.usernamePlaceholder')}
                  autoComplete="username"
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-base dark:border-slate-700 dark:bg-slate-950"
                  required
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberUsername}
                  onChange={(e) => setRememberUsername(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
                <span>
                  {txt(
                    'Yaadadhu (ittti aanee Password qofa haa gaafatu)',
                    'Remember so next time it asks for Password only',
                    'በሚቀጥለው ጊዜ የይለፍ ቃል ብቻ እንዲጠይቅ አስታውስ',
                  )}
                </span>
              </label>
              <button
                type="button"
                onClick={() => switchMode('forgot-username')}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {txt('Username dagattee?', 'Forgot username?', 'ስም ረሳሁ?')}
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                <span>{txt('Itti fufi (Gara Password)', 'Continue to Password', 'ወደ የይለፍ ቃል ቀጥል')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>
        ) : mode === 'change' && authState.authenticated ? (
          /* SIGNED-IN SCREEN: CHANGE USERNAME & PASSWORD */
          <form onSubmit={handleChangeCredentials} className="mt-4 space-y-3.5">
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-[11px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
              <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {txt(
                  'Username ykn password keessan jijjiiruuf dura password ammaa galchaa. Namni biraan jijjiiruu hin danda\'u.',
                  'Enter your current password to update your username or password. Nobody else can change it.',
                  'የተጠቃሚ ስም ወይም የይለፍ ቃል ለመቀየር መጀመሪያ የአሁኑን የይለፍ ቃል ያስገቡ።',
                )}
              </span>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {txt('Password ammaa (Current Password)', 'Current Password', 'የአሁኑ የይለፍ ቃል')}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {txt('Username haaraa (dirqama miti)', 'New Username (optional)', 'አዲስ የተጠቃሚ ስም (አማራጭ)')}
              </label>
              <input
                type="text"
                value={changeUsername}
                onChange={(e) => setChangeUsername(e.target.value)}
                placeholder={authState.username || 'new.username'}
                autoComplete="username"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {txt('Password haaraa (dirqama miti)', 'New Password (optional)', 'አዲስ የይለፍ ቃል')}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {txt('Irra deebi\'ii galchi', 'Confirm New Password', 'የይለፍ ቃል ያረጋግጡ')}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required={Boolean(newPassword)}
                />
              </div>
            </div>
            {newPassword && renderStrengthMeter(newPassword, changeUsername.trim() || authState.username)}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showPassword ? txt('Dhoksi', 'Hide', 'ደብቅ') : txt('Agarsiisi', 'Show', 'አሳይ')}</span>
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {txt('Jijjiiri', 'Update Login', 'አዘምን')}
                </button>
              </div>
            </div>
          </form>
        ) : mode === 'register' ? (
          /* DEDICATED SCREEN 3: CREATE ACCOUNT */
          <form onSubmit={handleRegister} className="mt-4 space-y-3">
            {!hasOwnerAccount && (
              <div className="space-y-2.5">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/75 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100">
                  <input
                    type="checkbox"
                    checked={claimOwner}
                    onChange={(e) => setClaimOwner(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                  />
                  <span>
                    <strong className="block">
                      {txt('Account Abbaa Application (Yeroo tokko qofa)', 'Application Owner Account (One-time setup)', 'የመተግበሪያው ባለቤት መለያ (አንድ ጊዜ)')}
                    </strong>
                    <span className="text-[11px] opacity-85">
                      {txt(
                        'Erga uumtaniin booda Password qofaan ykn Username + Password tiin deebitanii seentu.',
                        'Once created, you can sign back in with Password alone or Username + Password.',
                        'አንዴ ከፈጠሩ በኋላ በይለፍ ቃል ብቻ ወይም በተጠቃሚ ስም መግባት ይችላሉ።',
                      )}
                    </span>
                  </span>
                </label>
                {claimOwner && authState.setupTokenRequired && !authState.authenticated && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/25">
                    <p className="text-[11px] text-amber-950 dark:text-amber-200">
                      {txt(
                        'Owner account uumuuf Setup Token galchaa — ykn dura password duraatiin seenaa.',
                        'Enter your setup token to create the Owner account — or sign in first using your previous password.',
                        'የማስጀመሪያ ኮድ ያስገቡ ወይም መጀመሪያ በቀድሞ የይለፍ ቃል ይግቡ።',
                      )}
                    </p>
                    <input
                      type="password"
                      value={setupToken}
                      onChange={(e) => setSetupToken(e.target.value)}
                      placeholder="ESNX_OWNER_SETUP_TOKEN"
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 font-mono text-xs dark:border-amber-800 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordSubMode('login');
                        switchMode('password');
                      }}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {txt('Password Duraan Seeni →', 'Sign in with Previous Password instead →', 'በቀድሞ የይለፍ ቃል ይግቡ →')}
                    </button>
                  </div>
                )}
              </div>
            )}
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t('auth.fullNamePlaceholder')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <div className={!hasOwnerAccount && claimOwner ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'}>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('auth.usernameNewPlaceholder')}
                autoComplete="username"
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              {(hasOwnerAccount || !claimOwner) && (
                <select
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value as typeof regRole)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="citizen">{t('auth.roleCitizen')}</option>
                  <option value="student">{t('auth.roleStudent')}</option>
                  <option value="parent">{t('auth.roleParent')}</option>
                  <option value="teacher">{t('auth.roleTeacher')}</option>
                  <option value="farmer">{t('auth.roleFarmer')}</option>
                  <option value="entrepreneur">{t('auth.roleEntrepreneur')}</option>
                  <option value="investor">{t('auth.roleInvestor')}</option>
                  <option value="researcher">{t('auth.roleResearcher')}</option>
                  <option value="healthcare_pro">{t('auth.roleHealthcare')}</option>
                  <option value="organization">{t('auth.roleOrganization')}</option>
                </select>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.emailPlaceholder')}
                autoComplete="email"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={txt('Bilbila (dirqama miti — recoveryf)', 'Phone (optional — for recovery)', 'ስልክ (አማራጭ — ለመመለሻ)')}
                autoComplete="tel"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={handleCapsLockCheck}
                  onKeyDown={handleCapsLockCheck}
                  placeholder={txt('Password cimaa (10+ qubee)', 'Strong password (10+ chars)', 'ጠንካራ የይለፍ ቃል (10+)')}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmRegPassword}
                onChange={(e) => setConfirmRegPassword(e.target.value)}
                placeholder={txt('Password irra deebi\'ii galchi', 'Confirm password', 'የይለፍ ቃል ያረጋግጡ')}
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
            </div>
            {renderStrengthMeter(password, username)}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                <span>{submitting ? '...' : t('auth.createAccount')}</span>
              </button>
            </div>
          </form>
        ) : mode === 'forgot-password' ? (
          /* DEDICATED SCREEN 4: FORGOT PASSWORD ONLY */
          <form onSubmit={handleConfirmReset} className="mt-4 space-y-3.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <strong className="block text-xs text-slate-900 dark:text-slate-100">
                {txt('Password Dagatame Qofa Deebisi', 'Reset Forgotten Password Only', 'የተረሳ የይለፍ ቃል ብቻ መልስ')}
              </strong>
              {txt(
                'Tokeniin reset daqiiqaa 15f karaa email/SMS mirkanaa\'e ergama; screen irratti hin mul\'atu.',
                'A single-use reset token (15 min expiry) is queued to your verified email/SMS channel and never shown on screen.',
                'የመቀየሪያ ኮዱ (15 ደቂቃ) በተረጋገጠ ኢሜይል/SMS ብቻ ይላካል።',
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                placeholder={t('auth.usernameOrEmail')}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleRequestReset()}
                className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                {txt('Reset Ergi', 'Send Reset', 'ኮድ ላክ')}
              </button>
            </div>
            <input
              type="text"
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder={t('auth.pasteToken')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={txt('Password haaraa', 'New strong password', 'አዲስ የይለፍ ቃል')}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-9 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder={txt('Irra deebi\'ii galchi', 'Confirm password', 'የይለፍ ቃል ያረጋግጡ')}
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
            </div>
            {newPassword && renderStrengthMeter(newPassword)}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {t('auth.resetPassword')}
              </button>
            </div>
          </form>
        ) : mode === 'forgot-username' ? (
          /* DEDICATED SCREEN 5: FORGOT USERNAME ONLY */
          <form onSubmit={handleUsernameHelp} className="mt-5 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <strong className="block text-slate-900 dark:text-slate-100">
                {txt('Username Dagatame Qofa Argadhu', 'Find Forgotten Username Only', 'የተረሳ የተጠቃሚ ስም ብቻ ፈልግ')}
              </strong>
              <p className="mt-1 text-[11px]">
                {txt(
                  'Email ykn lakkoofsa bilbila mirkanaa\'e galchaa — username gabaabbinaan karaa nageenya qabuun ergama.',
                  'Enter your verified email or phone number — a masked username hint will be queued privately.',
                  'የተረጋገጠ ኢሜይል ወይም ስልክ ያስገቡ — የተጠቃሚ ስም ፍንጭ ይላካል።',
                )}
              </p>
            </div>
            <input
              type="text"
              value={usernameHelpContact}
              onChange={(e) => setUsernameHelpContact(e.target.value)}
              placeholder={txt('Email ykn bilbila mirkanaa\'e', 'Verified email or phone', 'የተረጋገጠ ኢሜይል ወይም ስልክ')}
              autoFocus
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {txt('Hint Ergi', 'Send Username Hint', 'ፍንጭ ላክ')}
              </button>
            </div>
          </form>
        ) : mode === 'recover' ? (
          /* DEDICATED SCREEN 6: OWNER OFFLINE RECOVERY CODE ONLY */
          <form onSubmit={handleOwnerRecoverSubmit} className="mt-4 space-y-3.5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/25 dark:text-emerald-100">
              <p className="font-semibold">
                {txt('Owner Recovery Code Qofa', 'Owner Offline Recovery Code Only', 'የባለቤት መመለሻ ኮድ ብቻ')}
              </p>
              <p className="mt-1 text-[11px] opacity-90">
                {hasOwnerAccount
                  ? txt(
                      'Koodii recovery offline yeroo tokko qofa hojjetuun account keessan banii password haaraa kaa\'aa.',
                      'Use one of your saved single-use recovery codes to unlock owner access and set a new strong password.',
                      'ከተቀመጡት ኮዶች አንዱን በመጠቀም አዲስ የይለፍ ቃል ያዘጋጁ።',
                    )
                  : txt(
                      'Dura "Account Uumi" irraa account Abbaa Appii uumaa, sana booda koodii recovery 8 buufadhaa.',
                      'Create your Owner account first under Create Account, then generate 8 recovery codes.',
                      'መጀመሪያ የባለቤት መለያ ይፍጠሩ፣ ከዚያ 8 የመመለሻ ኮዶች ይፍጠሩ።',
                    )}
              </p>
            </div>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t('auth.usernamePlaceholder')}
              autoComplete="username"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <input
              type="text"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
              placeholder="ESNX-XXXXXX-XXXXXX"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={txt('Password haaraa', 'New strong password', 'አዲስ የይለፍ ቃል')}
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm dark:border-slate-700 dark:bg-slate-950"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder={txt('Irra deebi\'ii galchi', 'Confirm new password', 'የይለፍ ቃል ያረጋግጡ')}
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                required
              />
            </div>
            {newPassword && renderStrengthMeter(newPassword, username)}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting || !hasOwnerAccount}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {txt('Deebisi & Seeni', 'Recover & Sign In', 'መልስ እና ግባ')}
              </button>
            </div>
          </form>
        ) : (
          /* SIGNED-IN SCREEN: SECURITY & RECOVERY CODES */
          <div className="mt-4 max-h-[58vh] space-y-4 overflow-y-auto pr-1 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/55 p-3.5 dark:border-emerald-900 dark:bg-emerald-950/20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {txt('Koodii Deebi\'anii Seenuu (Offline Recovery)', 'Offline Owner Recovery Codes', 'የባለቤት ከመስመር ውጭ መመለሻ ኮዶች')}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {txt(
                      'Abbaan application yoomiyyuu dhuma akka hin block taaneef koodiiwwan 8 kana offline kuufadhaa.',
                      'Store these 8 single-use codes offline so you can always regain owner access.',
                      'እነዚህን 8 ኮዶች ከመስመር ውጭ ያስቀምጡ።',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGenerateRecoveryCodes()}
                  className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {txt('Uumi (8)', 'Generate 8', '8 ፍጠር')}
                </button>
              </div>
              {generatedCodes.length > 0 && (
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-emerald-300 bg-white p-2.5 font-mono text-[11px] dark:border-emerald-800 dark:bg-slate-950">
                    {generatedCodes.map((c) => (
                      <span key={c} className="select-all rounded bg-slate-50 py-1 text-center text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        {c}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyRecoveryCodes()}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                    >
                      {copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedCodes ? txt('Koppii ta\'eera', 'Copied', 'ተቀድቷል') : txt('Hunda Koppii Godhi', 'Copy All', 'ሁሉንም ቅዳ')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadRecoveryCodes}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{txt('Akka .txt Buusi', 'Download .txt', 'እንደ .txt አውርድ')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <p className="mb-2 font-semibold text-slate-900 dark:text-slate-100">
                {txt('Accountota Locked / Blocked Ta\'an', 'Locked / Blocked Accounts', 'የታገዱ መለያዎች')}
              </p>
              {blockedAccounts.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  {txt('Accountiin block ta\'e hin jiru.', 'No accounts are currently locked or blocked.', 'ምንም የታገደ መለያ የለም።')}
                </p>
              ) : (
                <div className="space-y-2">
                  {blockedAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
                    >
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          @{acc.username} <span className="text-[10px] uppercase text-slate-500">({acc.status})</span>
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Stage {acc.securityStage}
                          {acc.blockedAt ? ` • Blocked ${acc.blockedAt.slice(0, 10)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleUnblockAccount(acc.id)}
                        className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-700 dark:bg-emerald-600"
                      >
                        {txt('Bani (Unblock)', 'Unblock', 'ክፈት')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
              <p className="mb-2 font-semibold text-slate-900 dark:text-slate-100">
                {txt('Ergaa Akeekkachiisa Nageenyaa', 'Recent Security Alerts (Outbox)', 'የደህንነት ማንቂያዎች')}
              </p>
              {securityAlerts.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  {txt('Akeekkachiisni haaraan hin jiru.', 'No security alerts recorded yet.', 'ምንም የደህንነት ማንቂያ የለም።')}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {securityAlerts.slice(0, 6).map((alert) => (
                    <div key={alert.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        [{alert.severity.toUpperCase()}] {alert.subject}
                      </p>
                      <p className="text-[10px] text-slate-500">{alert.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
