export type SameSitePolicy = 'Lax' | 'Strict' | 'None';

export interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: SameSitePolicy;
  path?: string;
  maxAgeSeconds?: number;
  partitioned?: boolean;
}

export interface CookieRuntimeConfig {
  sessionCookieName: string;
  csrfCookieName: string;
  secure: boolean;
  sameSite: SameSitePolicy;
  sessionTtlSeconds: number;
}

export function resolveCookieConfig(): CookieRuntimeConfig {
  const isProd =
    (process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development').trim().toLowerCase() ===
    'production';
  const rawSecure = (process.env.SESSION_COOKIE_SECURE ?? '').trim().toLowerCase();
  const rawSameSite = (process.env.SESSION_COOKIE_SAMESITE ?? 'Lax').trim();
  const sameSite: SameSitePolicy =
    rawSameSite === 'None' || rawSameSite === 'Strict' ? rawSameSite : 'Lax';

  if (isProd && rawSecure === 'false') {
    throw new Error(
      'STARTUP BLOCKED: SESSION_COOKIE_SECURE tidak boleh false pada environment production.'
    );
  }

  // SameSite=None and production always enforce Secure=true.
  const secure =
    sameSite === 'None' ? true : isProd ? true : rawSecure === 'true';

  return {
    sessionCookieName: secure ? '__Host-bf_session' : 'bf_session',
    csrfCookieName: secure ? '__Host-bf_csrf' : 'bf_csrf',
    secure,
    sameSite,
    sessionTtlSeconds: 60 * 60 * 24 * 7, // 7 days
  };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function serializeCookie(name: string, value: string, opts: CookieOptions = {}): string {
  const parts: string[] = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${opts.path ?? '/'}`);
  if (typeof opts.maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`);
  }
  if (opts.httpOnly !== false) {
    parts.push('HttpOnly');
  }
  const sameSite = opts.sameSite ?? 'Lax';
  parts.push(`SameSite=${sameSite}`);
  if (opts.secure) {
    parts.push('Secure');
  }
  if (opts.partitioned || (sameSite === 'None' && opts.secure)) {
    parts.push('Partitioned');
  }
  return parts.join('; ');
}

export function appendSetCookie(
  existing: string | number | string[] | undefined,
  nextCookie: string
): string[] {
  if (!existing) return [nextCookie];
  if (Array.isArray(existing)) return [...existing, nextCookie];
  return [String(existing), nextCookie];
}
