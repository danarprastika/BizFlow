import type { NextFunction, Request, Response } from 'express';
import { appendSetCookie, parseCookies, resolveCookieConfig, serializeCookie } from './cookies';
import { createSignedCsrfToken, isAllowedOrigin, verifySignedCsrfToken } from './tokens';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function issueCsrfToken(res: Response, secret: string): string {
  const cfg = resolveCookieConfig();
  const token = createSignedCsrfToken(secret);
  const cookie = serializeCookie(cfg.csrfCookieName, token, {
    httpOnly: false,
    secure: cfg.secure,
    sameSite: cfg.sameSite,
    path: '/',
    maxAgeSeconds: cfg.sessionTtlSeconds,
  });
  res.setHeader('Set-Cookie', appendSetCookie(res.getHeader('Set-Cookie'), cookie));
  return token;
}

/**
 * Enforces strict same-origin checks (when Origin is present) and double-submit
 * HMAC-signed CSRF token matching on all state-changing requests.
 */
export function createCsrfProtectionMiddleware(secret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const originOk = isAllowedOrigin(
      req.get('origin'),
      req.get('host'),
      req.get('x-forwarded-host')
    );
    if (!originOk) {
      res.status(403).json({
        error: 'Permintaan lintas origin ditolak.',
        code: 'ORIGIN_MISMATCH',
      });
      return;
    }

    const cfg = resolveCookieConfig();
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[cfg.csrfCookieName];
    const headerToken = req.get('x-csrf-token');

    if (!verifySignedCsrfToken(cookieToken, headerToken, secret)) {
      res.status(403).json({
        error: 'Token CSRF tidak valid atau tidak ditemukan.',
        code: 'CSRF_INVALID',
      });
      return;
    }

    next();
  };
}
