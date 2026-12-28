import { useEffect, useState } from 'react';

export type ConnectivityState = 'online' | 'limited' | 'offline';

interface NetworkInformationLike {
  effectiveType?: string;
  downlink?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export function useNetworkQuality(offlineSimulated = false): {
  status: ConnectivityState;
  latencyMs: number | null;
} {
  const [status, setStatus] = useState<ConnectivityState>(() => {
    if (offlineSimulated) return 'offline';
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline';
    return 'online';
  });
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  useEffect(() => {
    if (offlineSimulated) {
      setStatus('offline');
      return undefined;
    }

    let cancelled = false;
    const nav = navigator as Navigator & { connection?: NetworkInformationLike };

    const evaluate = async () => {
      if (!navigator.onLine) {
        if (!cancelled) {
          setStatus('offline');
          setLatencyMs(null);
        }
        return;
      }
      const eff = nav.connection?.effectiveType;
      const slowHint = eff === 'slow-2g' || eff === '2g' || (nav.connection?.downlink !== undefined && nav.connection.downlink < 0.7);
      const t0 = performance.now();
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3500);
        const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
        window.clearTimeout(timer);
        const rtt = Math.round(performance.now() - t0);
        if (cancelled) return;
        setLatencyMs(rtt);
        if (!res.ok) {
          setStatus('limited');
        } else if (slowHint || rtt > 900) {
          setStatus('limited');
        } else {
          setStatus('online');
        }
      } catch {
        if (!cancelled) {
          setStatus('offline');
          setLatencyMs(null);
        }
      }
    };

    const onOnline = () => void evaluate();
    const onOffline = () => {
      if (!cancelled) {
        setStatus('offline');
        setLatencyMs(null);
      }
    };

    void evaluate();
    const interval = window.setInterval(() => void evaluate(), 30_000);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    nav.connection?.addEventListener?.('change', onOnline);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      nav.connection?.removeEventListener?.('change', onOnline);
    };
  }, [offlineSimulated]);

  return { status, latencyMs };
}
