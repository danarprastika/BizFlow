import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAuditMetadata } from '../../core/accessControl';
import * as auditService from '../modules/audit/auditService';
import { resolveCookieConfig } from './cookies';
import {
  createDisabledMailAdapter,
  createHttpsTransactionalMailAdapter,
  createInMemoryMailSink,
  resolveEmailAdapterFromEnv,
  resolveSmtpConfigFromEnv,
} from './emailAdapter';
import { assertProductionSecurityConfig } from './runtimeConfig';

const STRONG_SECRET = 'a'.repeat(48);

test('assertProductionSecurityConfig blocks SESSION_COOKIE_SECURE=false in production', () => {
  assert.throws(
    () =>
      assertProductionSecurityConfig({
        NODE_ENV: 'production',
        SECRET_KEY: STRONG_SECRET,
        SESSION_COOKIE_SECURE: 'false',
      }),
    /SESSION_COOKIE_SECURE/
  );
});

test('assertProductionSecurityConfig blocks missing or weak SECRET_KEY in production', () => {
  assert.throws(
    () =>
      assertProductionSecurityConfig({
        NODE_ENV: 'production',
        SECRET_KEY: '',
        SESSION_COOKIE_SECURE: 'true',
      }),
    /SECRET_KEY/
  );
  assert.throws(
    () =>
      assertProductionSecurityConfig({
        APP_ENV: 'production',
        SECRET_KEY: 'short-key',
      }),
    /SECRET_KEY/
  );
  assert.throws(
    () =>
      assertProductionSecurityConfig({
        APP_ENV: 'production',
        SECRET_KEY: 'replace-with-a-very-long-random-placeholder-string',
      }),
    /SECRET_KEY/
  );
});

test('assertProductionSecurityConfig enforces secure cookies in valid production config', () => {
  const cfg = assertProductionSecurityConfig({
    NODE_ENV: 'production',
    SECRET_KEY: STRONG_SECRET,
  });
  assert.equal(cfg.isProduction, true);
  assert.equal(cfg.sessionCookieSecure, true);
  assert.equal(cfg.secretKey, STRONG_SECRET);
});

test('resolveCookieConfig throws when NODE_ENV=production and SESSION_COOKIE_SECURE=false', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAppEnv = process.env.APP_ENV;
  const prevSecure = process.env.SESSION_COOKIE_SECURE;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    process.env.SESSION_COOKIE_SECURE = 'false';
    assert.throws(() => resolveCookieConfig(), /SESSION_COOKIE_SECURE/);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = prevAppEnv;
    if (prevSecure === undefined) delete process.env.SESSION_COOKIE_SECURE;
    else process.env.SESSION_COOKIE_SECURE = prevSecure;
  }
});

test('email adapter supports test mail sink, disabled fallback, SMTP validation, and HTTPS-only webhook', async () => {
  const sink = createInMemoryMailSink();
  assert.equal(sink.mode, 'memory-test-sink');
  await sink.sendVerificationToken({
    userId: 1,
    email: 'Alice@BizFlow.Test',
    token: 'verify-tok-123',
    expiresAt: new Date(Date.now() + 60_000),
  });
  assert.equal(sink.verificationTokens.get('alice@bizflow.test')?.token, 'verify-tok-123');
  sink.clear();
  assert.equal(sink.verificationTokens.size, 0);

  const disabled = createDisabledMailAdapter();
  assert.equal(disabled.mode, 'disabled');
  assert.equal(resolveEmailAdapterFromEnv({}).mode, 'disabled');

  assert.throws(
    () => resolveSmtpConfigFromEnv({ MAIL_SERVER: 'smtp.example.com', MAIL_PORT: '99999' }),
    /MAIL_PORT/
  );
  assert.throws(
    () => resolveSmtpConfigFromEnv({ MAIL_SERVER: 'smtp.example.com', MAIL_PORT: '587' }),
    /MAIL_DEFAULT_SENDER/
  );
  const smtp = resolveSmtpConfigFromEnv({
    MAIL_SERVER: 'smtp.example.com',
    MAIL_PORT: '587',
    MAIL_DEFAULT_SENDER: 'noreply@bizflow.id',
  });
  assert.ok(smtp && smtp.useTls === true);

  assert.throws(
    () =>
      createHttpsTransactionalMailAdapter({
        webhookUrl: 'http://insecure.example.com/mail',
        apiKey: 'k',
        sender: 'noreply@bizflow.id',
        appBaseUrl: 'https://app.bizflow.id',
      }),
    /HTTPS/
  );

  const calls: Array<{ url: string; body: string }> = [];
  const webhook = createHttpsTransactionalMailAdapter({
    webhookUrl: 'https://mail.example.com/send',
    apiKey: 'test-provider-key',
    sender: 'noreply@bizflow.id',
    appBaseUrl: 'https://app.bizflow.id',
    fetchImpl: (async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') });
      return new Response('{}', { status: 200 });
    }) as typeof fetch,
  });
  await webhook.sendPasswordResetToken({
    userId: 7,
    email: 'owner@bizflow.id',
    token: 'reset-tok-xyz',
    expiresAt: new Date('2026-12-31T00:00:00Z'),
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].body, /reset-password\?token=reset-tok-xyz/);
});

test('sanitizeAuditMetadata redacts password, session, csrf, bearer, and reset tokens', () => {
  const clean = sanitizeAuditMetadata({
    slug: 'toko-maju',
    password: 'SecretPassword1',
    sessionToken: 'sess_abc',
    csrfToken: 'csrf_xyz',
    csrf: 'csrf_raw',
    resetToken: 'rst_123',
    bearer: 'eyJhbGciOi...',
    nested: {
      authorization: 'Bearer secret',
      safeField: 'ok',
    },
  });
  assert.equal(clean.slug, 'toko-maju');
  assert.equal(clean.password, '[REDACTED]');
  assert.equal(clean.sessionToken, '[REDACTED]');
  assert.equal(clean.csrfToken, '[REDACTED]');
  assert.equal(clean.csrf, '[REDACTED]');
  assert.equal(clean.resetToken, '[REDACTED]');
  assert.equal(clean.bearer, '[REDACTED]');
  assert.deepEqual(clean.nested, { authorization: '[REDACTED]', safeField: 'ok' });
});

test('auditService exports append-only API without update or delete helpers', () => {
  const exportNames = Object.keys(auditService).map((k) => k.toLowerCase());
  for (const forbidden of ['update', 'delete', 'remove', 'truncate', 'drop']) {
    assert.equal(
      exportNames.some((name) => name.includes(forbidden)),
      false,
      `auditService tidak boleh mengekspor fungsi ${forbidden}`
    );
  }
  assert.equal(typeof auditService.writeAuditLog, 'function');
  assert.equal(typeof auditService.listOrganizationAuditLogs, 'function');
});
