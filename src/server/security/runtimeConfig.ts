const WEAK_SECRET_PATTERNS = ['replace-with', 'changeme', 'secret', 'dev-key', 'default', 'example'];

export interface RuntimeSecurityEnv {
  appEnv: string;
  secretKey: string;
  sessionCookieSecure: boolean;
  sessionCookieSameSite: 'Lax' | 'Strict' | 'None';
  isProduction: boolean;
}

/**
 * Validates critical runtime security invariants on startup.
 * In production, fails loudly if SECRET_KEY is missing/weak or if
 * SESSION_COOKIE_SECURE is explicitly disabled ('false').
 */
export function assertProductionSecurityConfig(
  env: Record<string, string | undefined> = process.env
): RuntimeSecurityEnv {
  const appEnv = (env.APP_ENV ?? env.NODE_ENV ?? 'development').trim().toLowerCase();
  const isProduction = appEnv === 'production';

  const rawSecret = (env.SECRET_KEY ?? '').trim();
  const isWeakSecret =
    rawSecret.length === 0 ||
    rawSecret.length < 32 ||
    WEAK_SECRET_PATTERNS.some((p) => rawSecret.toLowerCase().includes(p));

  const rawSecure = (env.SESSION_COOKIE_SECURE ?? '').trim().toLowerCase();
  const rawSameSite = (env.SESSION_COOKIE_SAMESITE ?? 'Lax').trim();
  const sameSite: 'Lax' | 'Strict' | 'None' =
    rawSameSite === 'None' || rawSameSite === 'Strict' ? rawSameSite : 'Lax';

  if (isProduction) {
    if (rawSecure === 'false') {
      throw new Error(
        'STARTUP BLOCKED: SESSION_COOKIE_SECURE tidak boleh false pada environment production.'
      );
    }
    if (isWeakSecret) {
      throw new Error(
        'STARTUP BLOCKED: SECRET_KEY wajib dikonfigurasi (>= 32 karakter acak, bukan placeholder) pada environment production.'
      );
    }
  }

  const sessionCookieSecure =
    sameSite === 'None' ? true : isProduction ? true : rawSecure === 'true';

  return {
    appEnv,
    secretKey: isWeakSecret ? '' : rawSecret,
    sessionCookieSecure,
    sessionCookieSameSite: sameSite,
    isProduction,
  };
}
