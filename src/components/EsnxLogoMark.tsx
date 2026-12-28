import React, { useEffect, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';

export const ESNX_LOGO_SRC = '/assets/aistudio/file_000000000b5c82118434dcb06f6d34f0_404c6862.png';

interface EsnxLogoFullscreenModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Full-screen viewport viewer for the official ETHIOPIA SMART NATIONS X (ESN-X) logo artwork.
 */
export const EsnxLogoFullscreenModal: React.FC<EsnxLogoFullscreenModalProps> = ({ open, onClose }) => {
  const [fillScreen, setFillScreen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ETHIOPIA SMART NATIONS X full-screen logo"
      className="fixed inset-0 z-[100] flex h-screen w-screen items-center justify-center bg-[#02122e]/98 backdrop-blur-sm"
      onClick={onClose}
    >
      <img
        src={ESNX_LOGO_SRC}
        alt="ETHIOPIA SMART NATIONS X — Finfinnee Addis Ababa"
        onClick={(e) => e.stopPropagation()}
        className={`h-full w-full transition-all duration-200 select-none ${
          fillScreen ? 'object-cover object-center' : 'object-contain object-center p-2 sm:p-4'
        }`}
      />
      <div
        className="fixed top-4 right-4 z-[101] flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setFillScreen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-slate-950/75 px-3 py-2 text-xs font-medium text-white backdrop-blur-md transition hover:bg-slate-900"
          aria-label={fillScreen ? 'Fit full image' : 'Fill entire screen'}
        >
          {fillScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          <span>{fillScreen ? 'Fit' : 'Fill Screen'}</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-slate-950/75 px-3 py-2 text-xs font-medium text-white backdrop-blur-md transition hover:bg-red-600/90"
          aria-label="Close full-screen logo"
        >
          <X className="h-4 w-4" />
          <span>Close</span>
        </button>
      </div>
    </div>
  );
};

interface EsnxLogoMarkProps {
  className?: string;
  expandable?: boolean;
}

/**
 * Official ETHIOPIA SMART NATIONS X (ESN-X) brand logo mark.
 * Uses a 3:2 frame by default to preserve the natural proportions of the emblem artwork.
 */
export const EsnxLogoMark: React.FC<EsnxLogoMarkProps> = ({
  className = 'h-8 w-12',
  expandable = true,
}) => {
  const [fullscreen, setFullscreen] = useState(false);

  if (!expandable) {
    return (
      <img
        src={ESNX_LOGO_SRC}
        alt="ETHIOPIA SMART NATIONS X logo"
        className={`${className} rounded-lg border border-slate-200/80 bg-[#02122e] object-cover object-center shadow-xs dark:border-slate-700/80`}
        loading="eager"
        decoding="async"
      />
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setFullscreen(true)}
        title="View logo full screen"
        aria-label="View ETHIOPIA SMART NATIONS X logo full screen"
        className={`${className} group relative block overflow-hidden rounded-lg border border-slate-200/80 bg-[#02122e] p-0 shadow-xs transition hover:ring-2 hover:ring-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700/80`}
      >
        <img
          src={ESNX_LOGO_SRC}
          alt="ETHIOPIA SMART NATIONS X logo"
          className="h-full w-full object-cover object-center"
          loading="eager"
          decoding="async"
        />
      </button>
      <EsnxLogoFullscreenModal open={fullscreen} onClose={() => setFullscreen(false)} />
    </>
  );
};

interface EsnxLogoBannerProps {
  className?: string;
  fullBleed?: boolean;
}

/**
 * Full-width landscape ETHIOPIA SMART NATIONS X (ESN-X) hero banner.
 * Displays the complete artwork prominently and expands to full-screen on click.
 */
export const EsnxLogoBanner: React.FC<EsnxLogoBannerProps> = ({
  className = 'w-full',
  fullBleed = true,
}) => {
  const [fullscreen, setFullscreen] = useState(false);

  return (
    <>
      <div
        className={`${className} group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-[#02122e] shadow-md dark:border-slate-700/80`}
      >
        <button
          type="button"
          onClick={() => setFullscreen(true)}
          aria-label="Open ETHIOPIA SMART NATIONS X logo full screen"
          className="block w-full cursor-zoom-in p-0 text-left focus:outline-none focus:ring-2 focus:ring-sky-500"
        >
          <img
            src={ESNX_LOGO_SRC}
            alt="ETHIOPIA SMART NATIONS X — One Nation, Smart Nation, Global Impact — Finfinnee Addis Ababa"
            className={`block w-full object-cover object-center ${
              fullBleed ? 'aspect-[3/2] max-h-[68vh] sm:aspect-[16/9] lg:max-h-[72vh]' : 'aspect-[3/2]'
            }`}
            loading="eager"
            decoding="async"
          />
        </button>
        <button
          type="button"
          onClick={() => setFullscreen(true)}
          className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white opacity-95 backdrop-blur-md transition hover:bg-slate-900"
          aria-label="View logo full screen"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>Full Screen</span>
        </button>
      </div>
      <EsnxLogoFullscreenModal open={fullscreen} onClose={() => setFullscreen(false)} />
    </>
  );
};
