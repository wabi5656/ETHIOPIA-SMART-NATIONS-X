/**
 * Fayda National Identity Verification Adapter
 *
 * Security & Honesty Rules:
 * 1. Never fabricate verification status when FAYDA_API_URL / FAYDA_CLIENT_ID are unconfigured.
 * 2. Never log or return raw National ID numbers.
 * 3. Enforce local AES-256-GCM encryption + keyed SHA-256 HMAC duplicate checks regardless of gateway status.
 */
export interface FaydaAdapterStatus {
  configured: boolean;
  provider: string;
  mode: 'not_configured' | 'authorized_gateway';
  detail: string;
}

export interface FaydaVerificationResult {
  verified: boolean;
  adapterStatus: 'not_configured' | 'pending_gateway_verification';
  nidVerificationStatus: 'pending_authorized_gateway' | 'unverified';
  message: string;
}

export function getFaydaAdapterStatus(): FaydaAdapterStatus {
  const apiUrl = (process.env.FAYDA_API_URL || '').trim();
  const clientId = (process.env.FAYDA_CLIENT_ID || '').trim();
  if (!apiUrl || !clientId) {
    return {
      configured: false,
      provider: 'Fayda National ID System',
      mode: 'not_configured',
      detail:
        'Fayda API credentials (FAYDA_API_URL, FAYDA_CLIENT_ID) are not configured. Profiles remain marked pending authorized verification; local HMAC duplicate blocking and AES-256-GCM encryption remain active.',
    };
  }
  return {
    configured: true,
    provider: 'Fayda National ID System',
    mode: 'authorized_gateway',
    detail: `Fayda verification gateway configured at ${apiUrl}.`,
  };
}

export async function verifyFaydaReference(
  _nationalIdNumber: string,
): Promise<FaydaVerificationResult> {
  const status = getFaydaAdapterStatus();
  if (!status.configured) {
    return {
      verified: false,
      adapterStatus: 'not_configured',
      nidVerificationStatus: 'pending_authorized_gateway',
      message:
        'Fayda official verification service is not configured; identity stored encrypted and marked pending official verification.',
    };
  }

  // Authorized external gateway call would execute here when credentials & mTLS/OAuth are provisioned.
  return {
    verified: false,
    adapterStatus: 'pending_gateway_verification',
    nidVerificationStatus: 'pending_authorized_gateway',
    message: 'Queued for authorized Fayda verification handshake.',
  };
}
