import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from './password';
import {
  createSignedCsrfToken,
  generateOpaqueToken,
  hashTokenSha256,
  isAllowedOrigin,
  timingSafeEqualStr,
  verifySignedCsrfToken,
} from './tokens';
import { parseCookies, serializeCookie } from './cookies';
import { MemoryRateLimiter } from './rateLimiter';

test('Argon2id hashes passwords uniquely and verifies securely', async () => {
  const hash1 = await hashPassword('BizFlow#Secure2026');
  const hash2 = await hashPassword('BizFlow#Secure2026');

  assert.match(hash1, /^\$argon2id\$/);
  assert.notEqual(hash1, hash2); // unique salt per hash
  assert.equal(await verifyPassword(hash1, 'BizFlow#Secure2026'), true);
  assert.equal(await verifyPassword(hash1, 'WrongPassword1'), false);
  assert.equal(await verifyPassword('not-a-hash', 'BizFlow#Secure2026'), false);
});

test('Opaque token and SHA-256 digest produce 64-char hex hashes', () => {
  const t1 = generateOpaqueToken(32);
  const t2 = generateOpaqueToken(32);
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 40);

  const h1 = hashTokenSha256(t1);
  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.equal(timingSafeEqualStr(h1, hashTokenSha256(t1)), true);
  assert.equal(timingSafeEqualStr(h1, hashTokenSha256(t2)), false);
});

test('Signed CSRF token rejects tampering, missing header, and wrong secret', () => {
  const secret = 'unit-test-hmac-secret-key-0123456789';
  const token = createSignedCsrfToken(secret);

  assert.equal(verifySignedCsrfToken(token, token, secret), true);
  assert.equal(verifySignedCsrfToken(token, undefined, secret), false);
  assert.equal(verifySignedCsrfToken(token, `${token}x`, secret), false);
  assert.equal(verifySignedCsrfToken(token, token, 'different-secret'), false);
  assert.equal(verifySignedCsrfToken('fake.sig', 'fake.sig', secret), false);
});

test('isAllowedOrigin enforces strict host match and rejects null/cross-origin', () => {
  assert.equal(isAllowedOrigin(undefined, 'localhost:3000'), true);
  assert.equal(isAllowedOrigin('http://localhost:3000', 'localhost:3000'), true);
  assert.equal(
    isAllowedOrigin('https://app.bizflow.test', 'internal:3000', 'app.bizflow.test'),
    true
  );
  assert.equal(isAllowedOrigin('https://evil.example', 'localhost:3000'), false);
  assert.equal(isAllowedOrigin('null', 'localhost:3000'), false);
});

test('Cookie parser and serializer enforce HttpOnly, Secure, SameSite=None Partitioned', () => {
  const serialized = serializeCookie('__Host-bf_session', 'abc+123', {
    httpOnly: true,
    secure: true,
    sameSite: 'None',
    path: '/',
    maxAgeSeconds: 3600,
  });
  assert.match(serialized, /HttpOnly/);
  assert.match(serialized, /Secure/);
  assert.match(serialized, /SameSite=None/);
  assert.match(serialized, /Partitioned/);
  assert.match(serialized, /Max-Age=3600/);

  const parsed = parseCookies('__Host-bf_session=abc%2B123; bf_csrf=tok.sig');
  assert.equal(parsed['__Host-bf_session'], 'abc+123');
  assert.equal(parsed['bf_csrf'], 'tok.sig');
});

test('MemoryRateLimiter blocks requests exceeding threshold and returns Retry-After', () => {
  const limiter = new MemoryRateLimiter();
  const baseTime = 1_000_000;
  assert.equal(limiter.check('login:1.2.3.4', 2, 10_000, baseTime).allowed, true);
  assert.equal(limiter.check('login:1.2.3.4', 2, 10_000, baseTime + 100).allowed, true);

  const blocked = limiter.check('login:1.2.3.4', 2, 10_000, baseTime + 200);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // After window expires, counter resets
  assert.equal(limiter.check('login:1.2.3.4', 2, 10_000, baseTime + 10_500).allowed, true);
});
