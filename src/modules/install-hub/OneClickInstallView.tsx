import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  Laptop,
  Monitor,
  ShieldCheck,
  Smartphone,
  Tablet,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'Android Smartphone / Tablet';
  if (/iphone|ipad|ipod/.test(ua)) return 'iPhone / iPad (iOS / iPadOS)';
  if (/macintosh|mac os x/.test(ua)) return 'macOS Computer';
  if (/windows/.test(ua)) return 'Windows Computer';
  if (/linux/.test(ua)) return 'Linux Computer';
  return 'Modern Web Browser';
}

export const OneClickInstallView: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installNote, setInstallNote] = useState<string | null>(null);
  const platform = detectPlatformLabel();

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) setInstalled(true);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setInstallNote('ESN-X installed on your device via PWA.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    setInstallNote(
      res.outcome === 'accepted'
        ? 'Installation accepted — check your home screen or applications list.'
        : 'Installation dismissed — you can install anytime using the instructions below.',
    );
    setDeferredPrompt(null);
  };

  return (
    <div className="w-full max-w-full space-y-4 overflow-x-hidden">
      <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Download className="h-5 w-5" />
              </span>
              <h1 className="break-words text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                One-Click Install &amp; Cross-Platform Hub
              </h1>
            </div>
            <p className="text-xs text-slate-600 sm:text-sm dark:text-slate-300">
              Detected platform: <span className="font-semibold text-slate-900 dark:text-white">{platform}</span>
              {' · '}Shared offline-first PWA core across mobile, tablet, and desktop.
            </p>
          </div>

          {installed ? (
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Installed as Standalone App
            </div>
          ) : deferredPrompt ? (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Install ESN-X App
            </button>
          ) : (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Use platform steps below to install
            </span>
          )}
        </div>

        {installNote && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            {installNote}
          </p>
        )}
      </div>

      {/* Platform Guides */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: Smartphone,
            title: 'Android Phones & Tablets',
            method: 'Chrome / Edge One-Click PWA or Kotlin APK CI',
            steps: 'Tap Install ESN-X App when shown, or open browser menu → Add to Home Screen / Install app. Native Kotlin APK builds run via GitHub Actions.',
          },
          {
            icon: Tablet,
            title: 'iPhone & iPad (iOS / iPadOS)',
            method: 'Safari Manual PWA Install',
            steps: 'Open ESN-X in Safari → tap Share icon → select Add to Home Screen → confirm Add.',
          },
          {
            icon: Monitor,
            title: 'Windows Desktop',
            method: 'Chrome / Edge Standalone App',
            steps: 'Open ESN-X in Edge or Chrome → click the install icon in the address bar → pin to taskbar or Start menu.',
          },
          {
            icon: Laptop,
            title: 'macOS Computers',
            method: 'Safari Dock or Chrome PWA',
            steps: 'In Safari: File → Add to Dock. In Chrome: click Install ESN-X in the address bar.',
          },
          {
            icon: Globe,
            title: 'Linux Desktop',
            method: 'Chromium / Chrome PWA',
            steps: 'Open ESN-X in Chrome/Chromium → Menu → Save and Share → Install page as app.',
          },
          {
            icon: ShieldCheck,
            title: 'Honest Release Status',
            method: 'Verified vs External Store Status',
            steps: 'Web & PWA: VERIFIED. Android Kotlin Debug APK workflow: CONFIGURED (requires GitHub Actions run). Signed Play Store AAB & iOS App Store: NOT YET PUBLISHED (requires developer accounts & signing secrets).',
          },
        ].map(({ icon: Icon, title, method, steps }) => (
          <div
            key={title}
            className="min-w-0 space-y-1.5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Icon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="truncate">{title}</span>
            </div>
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{method}</div>
            <p className="break-words text-xs text-slate-600 dark:text-slate-300">{steps}</p>
          </div>
        ))}
      </div>

      {/* Update & Security Note */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <strong>Safe Updates &amp; Signing Security:</strong> Service worker updates run automatically without wiping locally saved offline queues. Android release signing uses protected GitHub Secrets only — keystores and passwords are never committed to source control.
      </div>
    </div>
  );
};
