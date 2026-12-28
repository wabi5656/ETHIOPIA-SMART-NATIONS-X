export interface SecretValidationResult {
  strictMode: boolean;
  missing: string[];
  warnings: string[];
}

const REQUIRED_PERSISTENT_SECRETS = [
  'SESSION_SECRET',
  'UEMS_FIELD_ENCRYPTION_KEY',
  'UEMS_NID_HMAC_PEPPER',
] as const;

const RECOMMENDED_SECRETS = ['JWT_SECRET', 'REFRESH_SECRET'] as const;

/**
 * Validates that persistent cryptographic secrets are configured before running
 * in strict production mode (STRICT_PRODUCTION_SECRETS=true).
 *
 * When STRICT_PRODUCTION_SECRETS is not enabled (local dev / automated tests /
 * preview sandboxes), logs a clear warning instead of aborting startup.
 */
export function validateProductionSecrets(env: NodeJS.ProcessEnv = process.env): SecretValidationResult {
  const strictMode = (env.STRICT_PRODUCTION_SECRETS || '').toLowerCase() === 'true';
  const missing = REQUIRED_PERSISTENT_SECRETS.filter((key) => !(env[key] || '').trim());
  const warnings: string[] = [];

  for (const key of RECOMMENDED_SECRETS) {
    if (!(env[key] || '').trim()) {
      warnings.push(`${key} is not set; using ephemeral runtime signing key.`);
    }
  }

  if (missing.length > 0) {
    const msg =
      `Missing required persistent secret(s): ${missing.join(', ')}. ` +
      'Configure them in .env or your secret manager so sessions, encrypted student records, ' +
      'and identity lookup hashes remain valid across restarts.';
    if (strictMode) {
      throw new Error(`PRODUCTION_SECRET_ERROR: ${msg}`);
    }
    warnings.unshift(msg);
  }

  return { strictMode, missing, warnings };
}

export function assertProductionSecretsConfigured(): void {
  const result = validateProductionSecrets();
  if (result.warnings.length > 0 && process.env.NODE_ENV === 'production') {
    for (const warning of result.warnings) {
      console.warn(`[SECURITY WARNING] ${warning}`);
    }
  }
}
