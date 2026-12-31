import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeOptionalUniqueCode,
  normalizeWorkspaceSlug,
  validateEnvironmentConfig,
} from './envValidator';

test('flags missing secret, placeholder DB URL, and insecure cookies in production', () => {
  const checks = validateEnvironmentConfig({
    appEnv: 'production',
    secretKey: 'replace-with-64-char-random-hex-secret',
    databaseUrl: 'mysql+pymysql://user:password@localhost/bizflow_db',
    sessionCookieSecure: 'False',
    appTimezone: 'Asia/Jakarta',
  });
  const byKey = new Map(checks.map((c) => [c.key, c.status]));
  assert.equal(byKey.get('SECRET_KEY'), 'missing');
  assert.equal(byKey.get('DATABASE_URL'), 'missing');
  assert.equal(byKey.get('SESSION_COOKIE_SECURE'), 'missing');
  assert.equal(byKey.get('APP_TIMEZONE'), 'ok');
});

test('marks valid non-SQLite production configuration as ok', () => {
  const checks = validateEnvironmentConfig({
    appEnv: 'production',
    secretKey: 'a9f3e2c1b0d48f6e9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d',
    databaseUrl: 'mysql+pymysql://bizflow_prod:strong@db.internal:3306/bizflow_db',
    sessionCookieSecure: 'True',
    appTimezone: 'Asia/Jakarta',
  });
  assert.ok(checks.every((c) => c.status === 'ok'));
});

test('warns when SQLite is configured as DATABASE_URL', () => {
  const checks = validateEnvironmentConfig({
    appEnv: 'development',
    databaseUrl: 'sqlite:///local.db',
  });
  const dbCheck = checks.find((c) => c.key === 'DATABASE_URL');
  assert.equal(dbCheck?.status, 'warning');
});

test('normalizes blank optional unique codes to null for MySQL compatibility', () => {
  assert.equal(normalizeOptionalUniqueCode(''), null);
  assert.equal(normalizeOptionalUniqueCode('   '), null);
  assert.equal(normalizeOptionalUniqueCode(undefined), null);
  assert.equal(normalizeOptionalUniqueCode(' SKU-01 '), 'SKU-01');
});

test('normalizes workspace slugs safely', () => {
  assert.equal(normalizeWorkspaceSlug('Retail Nusantara Tbk!'), 'retail-nusantara-tbk');
  assert.equal(normalizeWorkspaceSlug('  --F&B  Cakra-- '), 'fb-cakra');
});
