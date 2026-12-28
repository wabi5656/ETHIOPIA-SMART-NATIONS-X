import React, { useEffect } from 'react';
import { Globe, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import type { Language } from '../types/uems.ts';

export interface SplashProfileInfo {
  userName?: string;
  username?: string;
  role?: string;
  authenticated?: boolean;
}

interface Props {
  visible: boolean;
  lang: Language;
  profile?: SplashProfileInfo;
  onFinish: () => void;
}

function formatRoleLabel(role?: string): string {
  if (!role) return 'Standard User';
  return role
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const LaunchSplashOverlay: React.FC<Props> = ({
  visible,
  lang,
  profile,
  onFinish,
}) => {
  useEffect(() => {
    if (!visible) return undefined;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = prefersReduced ? 180 : 2600;
    const timer = window.setTimeout(onFinish, delay);
    return () => window.clearTimeout(timer);
  }, [visible, onFinish]);

  if (!visible) return null;

  const isAuthenticated = Boolean(profile?.authenticated);
  const displayName = (profile?.userName || '').trim() || (
    lang === 'om'
      ? 'Fayyadamaa ETHIOPIA SMART NATIONS X'
      : lang === 'am'
        ? 'የኢትዮጵያ ስማርት ኔሽንስ ኤክስ ተጠቃሚ'
        : 'ETHIOPIA SMART NATIONS X User'
  );
  const roleLabel = isAuthenticated
    ? formatRoleLabel(profile?.role)
    : lang === 'om'
      ? 'Seensa Waltajjii (Guest Preview)'
      : lang === 'am'
        ? 'የእንግዳ ቅድመ እይታ'
        : 'Platform Preview (Guest)';
  const identityHandle = (profile?.username || '').trim();

  return (
    <div
      role="dialog"
      aria-label="ESN-X opening animation"
      onClick={onFinish}
      className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-y-auto esnx-gold-sweep bg-gradient-to-br from-[#050816] via-[#17130a] to-[#071b19] px-5 py-8 text-center text-white"
    >
      {/* Radiant animated emblem */}
      <div className="relative flex h-24 w-24 shrink-0 items-center justify-center sm:h-28 sm:w-28">
        <span
          className="esnx-splash-ring absolute inset-0 rounded-[30px] border-2 border-emerald-400/50"
          aria-hidden="true"
        />
        <span
          className="esnx-splash-ring absolute inset-2 rounded-[24px] border border-amber-300/40"
          style={{ animationDelay: '220ms' }}
          aria-hidden="true"
        />
        <div className="esnx-splash-emblem relative flex h-18 w-18 items-center justify-center rounded-[22px] bg-gradient-to-br from-emerald-500 via-teal-600 to-sky-700 shadow-2xl shadow-emerald-900/60 sm:h-20 sm:w-20">
          <Globe className="h-9 w-9 text-white sm:h-10 sm:w-10" />
          <Sparkles className="absolute -right-1 -top-1 h-5 w-5 text-amber-300" />
        </div>
      </div>

      {/* Full title reveal without clipping */}
      <div
        className="esnx-splash-emblem mt-5 max-w-xl space-y-1.5"
        style={{ animationDelay: '100ms' }}
      >
        <h1 className="whitespace-normal break-words esnx-gold-title text-xl font-black tracking-wide text-white sm:text-3xl">
          ETHIOPIA SMART NATIONS X
        </h1>
        <p className="whitespace-normal break-words text-xs font-medium tracking-wide text-emerald-200/90 sm:text-sm">
          {lang === 'om'
            ? 'Sirna Dijitaalaa Saffisaa & Offline-First — Tajaajila Guutuu'
            : lang === 'am'
              ? 'ፈጣንና ያለ ኢንተርኔት የሚሰራ ዲጂታል ሥርዓት — ሙሉ አገልግሎት'
              : 'Universal Offline-First Smart Ecosystem — Full Platform'}
        </p>
      </div>

      <div className="mt-3 rounded-full border border-amber-300/40 bg-amber-300/10 px-4 py-1.5 text-xs font-bold tracking-wide text-amber-200 shadow-lg">Set.By Teacher M.M</div>

      {/* Complete profile card — zero truncation so every character displays clearly */}
      <div
        className="esnx-splash-emblem mt-5 w-full max-w-md rounded-2xl esnx-gold-frame border border-amber-300/30 bg-white/10 px-4 py-3.5 text-left shadow-xl backdrop-blur-md sm:px-5"
        style={{ animationDelay: '200ms' }}
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-300/30">
            {isAuthenticated ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <UserCheck className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-200">
              {lang === 'om'
                ? 'Profaayila Guutuu'
                : lang === 'am'
                  ? 'ሙሉ መገለጫ'
                  : 'Complete Profile'}
            </p>
            <p className="whitespace-normal break-words text-sm font-bold leading-snug text-white sm:text-base">
              {displayName}
            </p>
            <p className="whitespace-normal break-words text-xs font-medium leading-snug text-amber-100/90">
              {roleLabel}
              {identityHandle ? ` · @${identityHandle}` : ''}
            </p>
            <p className="whitespace-normal break-words text-[11px] leading-snug text-white/75">
              {isAuthenticated
                ? lang === 'om'
                  ? 'Seensi keessan eegamee jira — ofumaan logout hin ta\'u.'
                  : lang === 'am'
                    ? 'መግቢያዎ ተጠብቋል — በራሱ አይወጣም።'
                    : 'Session active and protected — will not auto-logout.'
                : lang === 'om'
                  ? 'Menuwwan hunda fayyadamuuf seenuu dandeessu.'
                  : lang === 'am'
                    ? 'ሁሉንም አገልግሎቶች ለመጠቀም መግባት ይችላሉ።'
                    : 'Sign in anytime to unlock your authorized menus.'}
            </p>
          </div>
        </div>
      </div>

      {/* Lightweight loading bar */}
      <div className="mt-6 h-1.5 w-52 overflow-hidden rounded-full bg-white/15">
        <div
          className="esnx-splash-bar h-full w-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-300 to-sky-400"
          style={{ animationDuration: '2.5s' }}
        />
      </div>

      <p className="mt-4 whitespace-normal break-words text-[11px] font-medium text-white/70">
        {lang === 'om'
          ? 'Tuquudhaan hatattamaan bani'
          : lang === 'am'
            ? 'ወዲያውኑ ለመግባት ይንኩ'
            : 'Tap anywhere to enter'}
      </p>
    </div>
  );
};
