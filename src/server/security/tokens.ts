import crypto from 'node:crypto';

/**
 * Generates a 256-bit CSPRNG opaque token encoded as URL-safe base64.
 */
export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Computes lowercase SHA-256 hex digest (64 chars) matching CHAR(64) DB columns.
 */
export function hashTokenSha256(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Constant-time string comparison guarding against timing side-channels.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Produces an HMAC-SHA256 signed double-submit CSRF token (<nonce>.<sig>).
 */
export function createSignedCsrfToken(secret: string): string {
  const nonce = generateOpaqueToken(24);
  const sig = crypto.createHmac('sha256', secret).update(nonce, 'utf8').digest('base64url');
  return `${nonce}.${sig}`;
}

/**
 * Verifies both signature integrity and cookie/header equality for CSRF protection.
 */
export function verifySignedCsrfToken(
  cookieToken: string | undefined,
  headerToken: string | undefined,
  secret: string
): boolean {
  if (!cookieToken || !headerToken) return false;
  if (!timingSafeEqualStr(cookieToken, headerToken)) return false;

  const dotIdx = cookieToken.indexOf('.');
  if (dotIdx <= 0 || dotIdx === cookieToken.length - 1) return false;
  const nonce = cookieToken.slice(0, dotIdx);
  const providedSig = cookieToken.slice(dotIdx + 1);
  if (providedSig.includes('.')) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(nonce, 'utf8')
    .digest('base64url');
  return timingSafeEqualStr(providedSig, expectedSig);
}

/**
 * Checks whether an HTTP Origin header matches the server's expected Host / X-Forwarded-Host.
 * Allows requests with no Origin header (non-browser API clients / server-to-server)
 * because CSRF token verification still applies independently.
 */
export function isAllowedOrigin(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  forwardedHostHeader?: string | undefined
): boolean {
  if (!originHeader) return true;
  if (originHeader === 'null') return false;
  let originHost: string;
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }
  const candidates = [hostHeader, forwardedHostHeader?.split(',')[0]?.trim()]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.toLowerCase());
  if (candidates.length === 0) return false;
  return candidates.includes(originHost);
}
