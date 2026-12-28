import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Download, Monitor, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { t } = useTranslation();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) {
    if (variant === 'sidebar') {
      return (
        <div className="flex items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{t('common.appInstalled')}</span>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-2.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>{t('common.installApp')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          aria-label={t('common.installApp')}
          title={t('common.installApp')}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-300" />
          <span className="hidden sm:inline">{t('common.installApp')}</span>
          <span className="sm:hidden">{t('common.installShort')}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Install Ethiopia Smart Nations X
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Bilbila ykn kompiitara kee irratti app godhii fe&apos;i.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-700 dark:text-slate-300">
              {!isIOS ? (
                <>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>Android (Chrome / Edge)</span>
                    </div>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed">
                      <li>Gubbaa mirga irratti tuqaa <strong>⋮ (Menu)</strong> bani.</li>
                      <li><strong>Install app</strong> ykn <strong>Add to Home screen</strong> filadhu.</li>
                      <li><strong>Install</strong> tuqi — appichi iskiriinii kee irratti ni dhufa.</li>
                    </ol>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      <Monitor className="h-4 w-4 shrink-0" />
                      <span>Computer (Chrome / Edge)</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed">
                      Mallattoo <strong>Install</strong> jedhu barreeffama address bar gama mirgaa irratti argitu tuqi, ykn Menu → <strong>Cast, save, and share</strong> → <strong>Install page as app</strong>.
                    </p>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
                    <Smartphone className="h-4 w-4 shrink-0" />
                    <span>iPhone / iPad (Safari)</span>
                  </div>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed">
                    <li>Tap the <strong>Share</strong> button in Safari.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> to launch ESN-X like a native app.</li>
                  </ol>
                </div>
              )}

              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
                Hubachiisa: Yoo browser preview keessatti argitu, dura link appichaa tab haaraa irratti banuun <strong>Install app</strong> salphaatti mul&apos;ata.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              OK / Cufi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
