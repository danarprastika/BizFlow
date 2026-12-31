import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app';
import { createDbConnection } from '../src/db/client';
import {
  emailVerificationTokens,
  passwordResetTokens,
  userSessions,
  users,
} from '../src/db/schema';
import { assertSafeTestDatabaseName, validateOracleMysql84 } from '../src/core/mysqlGatePolicy';
import { hashTokenSha256 } from '../src/server/security/tokens';
import type { RowDataPacket } from 'mysql2/promise';

/**
 * BizFlow Stage 2 — Milestone 1 Real Oracle MySQL 8.4.x LTS Integration Test
 *
 * Tests Identity, Argon2id Authentication, Session Rotation/Revocation, CSRF,
 * Origin Enforcement, Email Verification, Password Recovery, and Rate Limiting
 * end-to-end through the real Express HTTP stack + Drizzle ORM + MySQL 8.4.x.
 *
 * Usage:
 *   MYSQL_TEST_URL="mysql://root:<pass>@127.0.0.1:3306/bizflow_gate_test" bun run test:stage2-m1-mysql
 */

class CookieJar {
  private readonly cookies = new Map<string, string>();

  absorb(setCookieHeaders: string[]): void {
    for (const raw of setCookieHeaders) {
      const [pair, ...attrs] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      const maxAgeAttr = attrs.find((a) => a.trim().toLowerCase().startsWith('max-age='));
      const maxAge = maxAgeAttr ? Number(maxAgeAttr.split('=')[1]) : undefined;
      if (!val || maxAge === 0) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  header(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  set(name: string, value: string): void {
    this.cookies.set(name, value);
  }
}

async function httpJson(
  baseUrl: string,
  method: string,
  route: string,
  options: {
    jar?: CookieJar;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; json: Record<string, unknown>; setCookies: string[]; headers: Headers }> {
  const hdrs: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.jar) {
    const cookieStr = options.jar.header();
    if (cookieStr) hdrs['Cookie'] = cookieStr;
  }
  if (options.body !== undefined) {
    hdrs['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: hdrs,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (options.jar && setCookies.length > 0) {
    options.jar.absorb(setCookies);
  }
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json, setCookies, headers: res.headers };
}

async function fetchCsrf(baseUrl: string, jar: CookieJar): Promise<string> {
  const res = await httpJson(baseUrl, 'GET', '/api/auth/csrf', { jar });
  assert.equal(res.status, 200);
  return String(res.json.csrfToken ?? '');
}

async function main() {
  const rawUrl = process.env.MYSQL_TEST_URL ?? '';
  assert.ok(rawUrl, 'MYSQL_TEST_URL wajib diatur untuk test integrasi Stage 2 Milestone 1.');
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  const dbSafety = assertSafeTestDatabaseName(dbName);
  assert.ok(dbSafety.ok, dbSafety.reason);

  const bundle = createDbConnection(rawUrl);
  const capturedVerifyTokens = new Map<string, string>();
  const capturedResetTokens = new Map<string, string>();

  const app = createApp({
    db: bundle.db,
    loginMaxPerWindow: 8,
    authMaxPerWindow: 20,
    rateWindowMs: 60_000,
    authMailSink: {
      sendVerificationToken: ({ email, token }) => {
        capturedVerifyTokens.set(email, token);
      },
      sendPasswordResetToken: ({ email, token }) => {
        capturedResetTokens.set(email, token);
      },
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const testEmails = ['m1-alice@bizflow.test', 'm1-bob@bizflow.test', 'm1-ratelimit@bizflow.test'];

  try {
    // 1. Confirm Oracle MySQL 8.4.x LTS
    const [verRows] = await bundle.pool.query<RowDataPacket[]>(
      'SELECT VERSION() AS ver, @@version_comment AS comment'
    );
    const verCheck = validateOracleMysql84(String(verRows[0].ver), String(verRows[0].comment));
    assert.ok(verCheck.ok, verCheck.reason);
    console.log(`[PASS M1-1] Connected to ${verCheck.reason}`);

    // Clean any leftover fixture users from prior runs
    for (const email of testEmails) {
      await bundle.db.delete(users).where(eq(users.email, email));
    }

    // 2. Unauthenticated /api/auth/me denied (401)
    const unauth = await httpJson(baseUrl, 'GET', '/api/auth/me');
    assert.equal(unauth.status, 401);
    console.log('[PASS M1-2] Deny-by-default: unauthenticated /api/auth/me returns 401.');

    // 3. CSRF & Origin enforcement on mutating auth routes
    const jarA = new CookieJar();
    const noCsrf = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarA,
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1', fullName: 'Alice' },
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.json.code, 'CSRF_INVALID');

    const csrfA = await fetchCsrf(baseUrl, jarA);
    const tamperedCsrf = csrfA.slice(0, -1) + (csrfA.endsWith('a') ? 'b' : 'a');
    const badCsrf = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarA,
      headers: { 'X-CSRF-Token': tamperedCsrf },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1', fullName: 'Alice' },
    });
    assert.equal(badCsrf.status, 403);
    assert.equal(badCsrf.json.code, 'CSRF_INVALID');

    const badOrigin = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA, Origin: 'https://evil.example' },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1', fullName: 'Alice' },
    });
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.json.code, 'ORIGIN_MISMATCH');
    console.log('[PASS M1-3] CSRF missing/tampered HMAC (403) dan cross-origin (403) ditolak.');

    // 4. Register Alice -> Argon2id hash stored + HttpOnly cookie + no plaintext token leaked
    const regA = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        email: '  M1-Alice@BizFlow.Test ',
        password: 'StrongPassword1',
        fullName: 'Alice Owner',
      },
    });
    assert.equal(regA.status, 201);
    assert.equal('passwordHash' in regA.json, false);
    assert.equal('token' in regA.json, false);
    const sessionSetCookie = regA.setCookies.find((c) => c.includes('bf_session='));
    assert.ok(sessionSetCookie && /HttpOnly/i.test(sessionSetCookie), 'Session cookie wajib HttpOnly');

    const [aliceRow] = await bundle.db
      .select()
      .from(users)
      .where(eq(users.email, 'm1-alice@bizflow.test'));
    assert.ok(aliceRow);
    assert.match(aliceRow.passwordHash, /^\$argon2id\$/);
    assert.notEqual(aliceRow.passwordHash, 'StrongPassword1');
    assert.equal(aliceRow.status, 'pending');

    // Duplicate email rejected with 409
    const dupReg = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        email: 'm1-alice@bizflow.test',
        password: 'AnotherPassword1',
        fullName: 'Duplicate Alice',
      },
    });
    assert.equal(dupReg.status, 409);

    // /api/auth/me works with session cookie
    const meA = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA });
    assert.equal(meA.status, 200);
    assert.equal((meA.json.user as { email: string }).email, 'm1-alice@bizflow.test');
    const aliceInitialSessionId = Number(meA.json.sessionId);
    console.log('[PASS M1-4] Register Argon2id, HttpOnly cookie, duplicate 409 & /api/auth/me lulus.');

    // 5. Email verification: hash-only in DB, single-use, replay rejected
    const aliceVerifyToken = capturedVerifyTokens.get('m1-alice@bizflow.test');
    assert.ok(aliceVerifyToken, 'Mail sink wajib menerima token verifikasi.');
    const [evtRow] = await bundle.db
      .select()
      .from(emailVerificationTokens)
      .where(eq(emailVerificationTokens.userId, aliceRow.id));
    assert.equal(evtRow.tokenHash, hashTokenSha256(aliceVerifyToken));
    assert.notEqual(evtRow.tokenHash, aliceVerifyToken);

    const verifyOk = await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { token: aliceVerifyToken },
    });
    assert.equal(verifyOk.status, 200);

    const [aliceVerified] = await bundle.db
      .select()
      .from(users)
      .where(eq(users.id, aliceRow.id));
    assert.equal(aliceVerified.status, 'active');
    assert.ok(aliceVerified.emailVerifiedAt);

    const verifyReplay = await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { token: aliceVerifyToken },
    });
    assert.equal(verifyReplay.status, 400);
    console.log('[PASS M1-5] Email verification SHA-256 hash, aktivasi user & tolak replay (400) lulus.');

    // 6. Login session rotation (old session token MUST become 401!)
    const oldSessionCookieVal = jarA.get('bf_session') ?? jarA.get('__Host-bf_session');
    const sessionCookieName = jarA.get('__Host-bf_session') ? '__Host-bf_session' : 'bf_session';
    assert.ok(oldSessionCookieVal);

    const loginA = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1' },
    });
    assert.equal(loginA.status, 200);
    const rotatedCsrfA = String(loginA.json.csrfToken);
    const newSessionCookieVal = jarA.get(sessionCookieName);
    assert.ok(newSessionCookieVal && newSessionCookieVal !== oldSessionCookieVal);

    const staleJar = new CookieJar();
    staleJar.set(sessionCookieName, oldSessionCookieVal);
    const staleMe = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: staleJar });
    assert.equal(staleMe.status, 401);

    const freshMe = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA });
    assert.equal(freshMe.status, 200);
    assert.notEqual(Number(freshMe.json.sessionId), aliceInitialSessionId);
    console.log('[PASS M1-6] Rotasi sesi saat login terverifikasi (cookie lama 401, baru 200).');

    // 7. Bob registration, expired verification token, resend, anti-IDOR revoke & disabled user
    const jarB = new CookieJar();
    const csrfB = await fetchCsrf(baseUrl, jarB);
    const regB = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { email: 'm1-bob@bizflow.test', password: 'BobPassword1', fullName: 'Bob User' },
    });
    assert.equal(regB.status, 201);
    const [bobRow] = await bundle.db
      .select()
      .from(users)
      .where(eq(users.email, 'm1-bob@bizflow.test'));
    assert.ok(bobRow);

    // Expire Bob's initial email verification token in real MySQL
    const expiredBobVerifyToken = capturedVerifyTokens.get('m1-bob@bizflow.test');
    assert.ok(expiredBobVerifyToken);
    await bundle.db
      .update(emailVerificationTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(emailVerificationTokens.userId, bobRow.id));
    const verifyExpired = await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { token: expiredBobVerifyToken },
    });
    assert.equal(verifyExpired.status, 400);

    // Anti-email enumeration on resend-verification (unknown vs existing identical 200)
    const resendUnknown = await httpJson(baseUrl, 'POST', '/api/auth/resend-verification', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { email: 'nobody@bizflow.test' },
    });
    const resendBob = await httpJson(baseUrl, 'POST', '/api/auth/resend-verification', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { email: 'm1-bob@bizflow.test' },
    });
    assert.equal(resendUnknown.status, 200);
    assert.equal(resendBob.status, 200);
    assert.equal(resendUnknown.json.message, resendBob.json.message);

    const freshBobVerifyToken = capturedVerifyTokens.get('m1-bob@bizflow.test');
    assert.ok(freshBobVerifyToken && freshBobVerifyToken !== expiredBobVerifyToken);
    const verifyBobOk = await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { token: freshBobVerifyToken },
    });
    assert.equal(verifyBobOk.status, 200);

    // Cross-user session revocation blocked (anti-IDOR)
    const aliceCurrentSessionId = Number(freshMe.json.sessionId);
    const bobRevokeAlice = await httpJson(
      baseUrl,
      'POST',
      `/api/auth/sessions/${aliceCurrentSessionId}/revoke`,
      { jar: jarB, headers: { 'X-CSRF-Token': csrfB } }
    );
    assert.equal(bobRevokeAlice.status, 404);

    // Disabled user cannot access active session (401) or login (403)
    await bundle.db.update(users).set({ status: 'disabled' }).where(eq(users.id, bobRow.id));
    const bobDisabledMe = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarB });
    assert.equal(bobDisabledMe.status, 401);
    const bobDisabledLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { email: 'm1-bob@bizflow.test', password: 'BobPassword1' },
    });
    assert.equal(bobDisabledLogin.status, 403);
    console.log('[PASS M1-7] Token email kedaluwarsa (400), resend uniform (200), anti-IDOR revoke (404) & disabled user lulus.');

    // 8. Own session list, revoke single own session & expired session rejection
    const jarA2 = new CookieJar();
    const csrfA2 = await fetchCsrf(baseUrl, jarA2);
    const loginA2 = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarA2,
      headers: { 'X-CSRF-Token': csrfA2 },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1' },
    });
    assert.equal(loginA2.status, 200);
    const aliceSecondSessionId = Number(loginA2.json.sessionId);

    const sessionsList = await httpJson(baseUrl, 'GET', '/api/auth/sessions', { jar: jarA });
    assert.equal(sessionsList.status, 200);
    const listed = sessionsList.json.sessions as Array<{ id: number; isCurrent: boolean }>;
    assert.ok(listed.length >= 2);
    assert.equal(listed.filter((s) => s.isCurrent).length, 1);

    // Revoke Alice's own secondary session -> jarA2 becomes 401 while jarA remains 200
    const revokeOwn = await httpJson(
      baseUrl,
      'POST',
      `/api/auth/sessions/${aliceSecondSessionId}/revoke`,
      { jar: jarA, headers: { 'X-CSRF-Token': rotatedCsrfA } }
    );
    assert.equal(revokeOwn.status, 200);
    assert.equal((await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA2 })).status, 401);
    assert.equal((await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA })).status, 200);

    // Expired session rejected (401)
    const jarExp = new CookieJar();
    const csrfExp = await fetchCsrf(baseUrl, jarExp);
    const loginExp = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarExp,
      headers: { 'X-CSRF-Token': csrfExp },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1' },
    });
    assert.equal(loginExp.status, 200);
    await bundle.db
      .update(userSessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(userSessions.id, Number(loginExp.json.sessionId)));
    assert.equal((await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarExp })).status, 401);
    console.log('[PASS M1-8] List/revoke sesi milik sendiri (401/200) & sesi kedaluwarsa (401) lulus.');

    // 9. Password reset: expired token, uniform anti-enumeration, revokes ALL active sessions & rejects replay
    // Create a fresh second active session for Alice
    const jarA3 = new CookieJar();
    const csrfA3 = await fetchCsrf(baseUrl, jarA3);
    const loginA3 = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarA3,
      headers: { 'X-CSRF-Token': csrfA3 },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1' },
    });
    assert.equal(loginA3.status, 200);

    // Unknown email vs existing email forgot-password returns identical 200 message
    const forgotUnknown = await httpJson(baseUrl, 'POST', '/api/auth/forgot-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { email: 'nobody@bizflow.test' },
    });
    const forgotAliceExp = await httpJson(baseUrl, 'POST', '/api/auth/forgot-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { email: 'm1-alice@bizflow.test' },
    });
    assert.equal(forgotUnknown.status, 200);
    assert.equal(forgotAliceExp.status, 200);
    assert.equal(forgotUnknown.json.message, forgotAliceExp.json.message);

    // Expire the first reset token and confirm rejection does NOT revoke active sessions
    const expiredResetToken = capturedResetTokens.get('m1-alice@bizflow.test');
    assert.ok(expiredResetToken);
    await bundle.db
      .update(passwordResetTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(passwordResetTokens.tokenHash, hashTokenSha256(expiredResetToken)));
    const resetExpiredRes = await httpJson(baseUrl, 'POST', '/api/auth/reset-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { token: expiredResetToken, newPassword: 'ShouldNotApply1' },
    });
    assert.equal(resetExpiredRes.status, 400);
    assert.equal((await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA })).status, 200);

    // Request a fresh reset token and execute valid reset
    const forgotAlice = await httpJson(baseUrl, 'POST', '/api/auth/forgot-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { email: 'm1-alice@bizflow.test' },
    });
    assert.equal(forgotAlice.status, 200);
    const resetToken = capturedResetTokens.get('m1-alice@bizflow.test');
    assert.ok(resetToken && resetToken !== expiredResetToken);

    const [prtRow] = await bundle.db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, hashTokenSha256(resetToken)));
    assert.ok(prtRow && prtRow.usedAt === null);

    const resetRes = await httpJson(baseUrl, 'POST', '/api/auth/reset-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { token: resetToken, newPassword: 'NewStrongPassword2' },
    });
    assert.equal(resetRes.status, 200);

    // Both Alice active sessions MUST be revoked immediately!
    const afterResetA1 = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA });
    const afterResetA3 = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA3 });
    assert.equal(afterResetA1.status, 401);
    assert.equal(afterResetA3.status, 401);

    // Replay reset token rejected (400)
    const replayReset = await httpJson(baseUrl, 'POST', '/api/auth/reset-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { token: resetToken, newPassword: 'ThirdPassword3' },
    });
    assert.equal(replayReset.status, 400);

    // Anti-email enumeration on login (unknown email vs wrong password return identical 401 message)
    const unknownLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { email: 'no-such-user@bizflow.test', password: 'WrongPassword1' },
    });
    const oldPwdLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { email: 'm1-alice@bizflow.test', password: 'StrongPassword1' },
    });
    assert.equal(unknownLogin.status, 401);
    assert.equal(oldPwdLogin.status, 401);
    assert.equal(unknownLogin.json.error, oldPwdLogin.json.error);

    const newPwdLogin = await httpJson(baseUrl, 'POST', '/api/auth/login', {
      jar: jarA,
      headers: { 'X-CSRF-Token': rotatedCsrfA },
      body: { email: 'm1-alice@bizflow.test', password: 'NewStrongPassword2' },
    });
    assert.equal(newPwdLogin.status, 200);
    console.log('[PASS M1-9] Reset token kedaluwarsa (400), cabut semua sesi aktif, tolak replay & anti-enumerasi login lulus.');

    // 10. Logout revokes session immediately
    const csrfLogout = String(newPwdLogin.json.csrfToken);
    const logoutRes = await httpJson(baseUrl, 'POST', '/api/auth/logout', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfLogout },
    });
    assert.equal(logoutRes.status, 200);
    const meAfterLogout = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA });
    assert.equal(meAfterLogout.status, 401);
    console.log('[PASS M1-10] Logout mencabut sesi di database (401).');

    // 11. Rate limiting on login endpoint returns 429 + Retry-After
    const jarRl = new CookieJar();
    const csrfRl = await fetchCsrf(baseUrl, jarRl);
    let saw429 = false;
    for (let i = 0; i < 10; i += 1) {
      const attempt = await httpJson(baseUrl, 'POST', '/api/auth/login', {
        jar: jarRl,
        headers: { 'X-CSRF-Token': csrfRl },
        body: { email: 'm1-ratelimit@bizflow.test', password: 'WrongPassword1' },
      });
      if (attempt.status === 429) {
        assert.ok(attempt.headers.get('retry-after'), 'Header Retry-After wajib ada pada HTTP 429.');
        saw429 = true;
        break;
      }
    }
    assert.ok(saw429, 'Rate limiter login wajib mengembalikan HTTP 429.');
    console.log('[PASS M1-11] Rate limiter login mengembalikan HTTP 429 + Retry-After.');

    // Clean up test fixture users (ON DELETE CASCADE cleans sessions/tokens)
    for (const email of testEmails) {
      await bundle.db.delete(users).where(eq(users.email, email));
    }

    const remainingSessions = await bundle.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.userId, aliceRow.id));
    assert.equal(remainingSessions.length, 0);

    console.log('\nSTAGE 2 MILESTONE 1 MYSQL INTEGRATION PASSED (11/11) — Oracle MySQL 8.4 LTS.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await bundle.close();
  }
}

main().catch((err) => {
  console.error('STAGE 2 M1 ERROR:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
