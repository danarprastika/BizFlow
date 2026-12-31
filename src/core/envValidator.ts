import type { EnvCheckItem } from './types';

export interface EnvValidationInput {
  appEnv: string;
  secretKey?: string;
  databaseUrl?: string;
  sessionCookieSecure?: string;
  sessionCookieHttpOnly?: string;
  appTimezone?: string;
}

const WEAK_SECRET_PATTERNS = ['replace-with', 'changeme', 'secret', 'dev-key', 'default'];

/**
 * Validates BizFlow environment configuration without exposing raw secret values.
 */
export function validateEnvironmentConfig(env: EnvValidationInput): EnvCheckItem[] {
  const isProd = env.appEnv === 'production';
  const checks: EnvCheckItem[] = [];

  const secret = (env.secretKey ?? '').trim();
  const isWeakSecret =
    secret.length === 0 ||
    secret.length < 32 ||
    WEAK_SECRET_PATTERNS.some((p) => secret.toLowerCase().includes(p));

  checks.push({
    key: 'SECRET_KEY',
    label: 'Session / CSRF Secret Key',
    requiredFor: 'Flask target & production signing',
    status: !isWeakSecret ? 'ok' : isProd ? 'missing' : 'warning',
    detail: !isWeakSecret
      ? 'Panjang >= 32 karakter dan bukan placeholder.'
      : isProd
        ? 'Wajib diisi secret acak >= 32 karakter pada production.'
        : 'Belum dikonfigurasi (aman hanya untuk development lokal).',
  });

  const dbUrl = (env.databaseUrl ?? '').trim();
  const isMysqlPlaceholder =
    dbUrl.includes('replace-with') || dbUrl.includes('user:password');
  checks.push({
    key: 'DATABASE_URL',
    label: 'Database Connection URL',
    requiredFor: 'MySQL 8.0+ InnoDB / Cloud SQL',
    status:
      dbUrl.length > 0 && !isMysqlPlaceholder
        ? dbUrl.startsWith('sqlite')
          ? 'warning'
          : 'ok'
        : isProd
          ? 'missing'
          : 'warning',
    detail:
      dbUrl.length === 0 || isMysqlPlaceholder
        ? 'Belum terhubung ke instance MySQL 8.0+ / Cloud SQL aktif.'
        : dbUrl.startsWith('sqlite')
          ? 'SQLite terdeteksi — tidak direkomendasikan sebagai DB utama sesuai spesifikasi.'
          : 'Connection string non-SQLite terdeteksi (nilai disembunyikan).',
  });

  const cookieSecure = (env.sessionCookieSecure ?? '').toLowerCase() === 'true';
  checks.push({
    key: 'SESSION_COOKIE_SECURE',
    label: 'Secure Session Cookie Flag',
    requiredFor: 'HTTPS Production Security',
    status: cookieSecure ? 'ok' : isProd ? 'missing' : 'warning',
    detail: cookieSecure
      ? 'Flag Secure aktif.'
      : isProd
        ? 'Wajib True pada environment production.'
        : 'False diperbolehkan hanya di localhost development.',
  });

  const tz = (env.appTimezone ?? 'Asia/Jakarta').trim();
  checks.push({
    key: 'APP_TIMEZONE',
    label: 'Default Organization Timezone',
    requiredFor: 'UTC storage -> local display',
    status: tz.length > 0 ? 'ok' : 'warning',
    detail: `Fallback timezone: ${tz || 'Asia/Jakarta'} (seluruh timestamp DB tetap UTC).`,
  });

  return checks;
}

/**
 * Normalizes optional unique business keys so empty strings become null in MySQL.
 */
export function normalizeOptionalUniqueCode(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Validates and normalizes an organization slug.
 */
export function normalizeWorkspaceSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}
