export interface ConnectionSnapshot {
  online: boolean;
  effectiveType: '4g' | '3g' | '2g' | 'slow-2g' | 'unknown';
  downlinkMbps: number | null;
  rttMs: number | null;
  saveData: boolean;
  qualityLabel: 'Good' | 'Moderate' | 'Low Bandwidth' | 'Offline';
}

const LOW_BW_KEY = 'esnx_low_bandwidth_mode_v1';

export function getConnectionSnapshot(): ConnectionSnapshot {
  if (typeof navigator === 'undefined') {
    return {
      online: true,
      effectiveType: 'unknown',
      downlinkMbps: null,
      rttMs: null,
      saveData: false,
      qualityLabel: 'Good',
    };
  }
  const online = navigator.onLine;
  const conn = (navigator as unknown as {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
  }).connection;
  const effectiveType =
    conn?.effectiveType === '4g' ||
    conn?.effectiveType === '3g' ||
    conn?.effectiveType === '2g' ||
    conn?.effectiveType === 'slow-2g'
      ? conn.effectiveType
      : 'unknown';
  const downlinkMbps = typeof conn?.downlink === 'number' ? conn.downlink : null;
  const rttMs = typeof conn?.rtt === 'number' ? conn.rtt : null;
  const saveData = Boolean(conn?.saveData);

  let qualityLabel: ConnectionSnapshot['qualityLabel'] = 'Good';
  if (!online) qualityLabel = 'Offline';
  else if (effectiveType === 'slow-2g' || effectiveType === '2g' || saveData) qualityLabel = 'Low Bandwidth';
  else if (effectiveType === '3g' || (rttMs !== null && rttMs > 300)) qualityLabel = 'Moderate';

  return { online, effectiveType, downlinkMbps, rttMs, saveData, qualityLabel };
}

export function isLowBandwidthModeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(LOW_BW_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLowBandwidthModeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOW_BW_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}
