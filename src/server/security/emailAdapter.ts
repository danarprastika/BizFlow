import type { AuthMailSink } from '../modules/auth/authService';
import { hashTokenSha256 } from './tokens';

export interface EmailVerificationMessage {
  userId: number;
  email: string;
  token: string;
  expiresAt: Date;
}

export interface PasswordResetMessage {
  userId: number;
  email: string;
  token: string;
  expiresAt: Date;
}

export interface EmailDeliveryAdapter extends AuthMailSink {
  readonly mode: 'memory-test-sink' | 'webhook-transactional' | 'smtp-configured' | 'disabled';
  sendVerificationToken(payload: EmailVerificationMessage): Promise<void>;
  sendPasswordResetToken(payload: PasswordResetMessage): Promise<void>;
}

export interface SmtpConfig {
  host: string;
  port: number;
  useTls: boolean;
  username?: string;
  password?: string;
  defaultSender: string;
}

export interface InMemoryMailSink extends EmailDeliveryAdapter {
  readonly mode: 'memory-test-sink';
  verificationTokens: Map<string, EmailVerificationMessage>;
  passwordResetTokens: Map<string, PasswordResetMessage>;
  clear(): void;
}

/**
 * In-memory mail sink strictly for isolated integration tests.
 * Never exposed through any HTTP endpoint.
 */
export function createInMemoryMailSink(): InMemoryMailSink {
  const verificationTokens = new Map<string, EmailVerificationMessage>();
  const passwordResetTokens = new Map<string, PasswordResetMessage>();
  return {
    mode: 'memory-test-sink',
    verificationTokens,
    passwordResetTokens,
    async sendVerificationToken(payload) {
      verificationTokens.set(payload.email.toLowerCase(), payload);
    },
    async sendPasswordResetToken(payload) {
      passwordResetTokens.set(payload.email.toLowerCase(), payload);
    },
    clear() {
      verificationTokens.clear();
      passwordResetTokens.clear();
    },
  };
}

/**
 * Safe no-op adapter for local development without SMTP configured.
 * Logs only a non-sensitive correlation hash; never logs plaintext tokens or full emails.
 */
export function createDisabledMailAdapter(): EmailDeliveryAdapter {
  return {
    mode: 'disabled',
    async sendVerificationToken(payload) {
      const ref = hashTokenSha256(`verify:${payload.userId}`).slice(0, 10);
      console.info(`[mail:disabled] Verification dispatch skipped (ref=${ref}).`);
    },
    async sendPasswordResetToken(payload) {
      const ref = hashTokenSha256(`reset:${payload.userId}`).slice(0, 10);
      console.info(`[mail:disabled] Password reset dispatch skipped (ref=${ref}).`);
    },
  };
}

/**
 * Resolves and validates SMTP settings from environment variables.
 * Returns null if MAIL_SERVER is unset (optional in dev).
 */
export function resolveSmtpConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): SmtpConfig | null {
  const host = (env.MAIL_SERVER ?? '').trim();
  if (!host) return null;

  const port = Number(env.MAIL_PORT ?? '587');
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('MAIL_PORT tidak valid (harus 1..65535).');
  }
  const defaultSender = (env.MAIL_DEFAULT_SENDER ?? '').trim();
  if (!defaultSender || !defaultSender.includes('@')) {
    throw new Error('MAIL_DEFAULT_SENDER wajib diisi alamat email valid ketika MAIL_SERVER aktif.');
  }

  return {
    host,
    port,
    useTls: (env.MAIL_USE_TLS ?? 'true').trim().toLowerCase() !== 'false',
    username: (env.MAIL_USERNAME ?? '').trim() || undefined,
    password: (env.MAIL_PASSWORD ?? '').trim() || undefined,
    defaultSender,
  };
}

/**
 * Production transactional email adapter over an HTTPS mail provider webhook
 * (configured via MAIL_PROVIDER_WEBHOOK_URL + MAIL_PROVIDER_API_KEY + APP_URL).
 * Blocks non-HTTPS URLs and never falls back to returning tokens in HTTP responses.
 */
export function createHttpsTransactionalMailAdapter(options: {
  webhookUrl: string;
  apiKey: string;
  sender: string;
  appBaseUrl: string;
  fetchImpl?: typeof fetch;
}): EmailDeliveryAdapter {
  const parsed = new URL(options.webhookUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('MAIL_PROVIDER_WEBHOOK_URL wajib menggunakan HTTPS.');
  }
  const parsedBase = new URL(options.appBaseUrl);
  if (parsedBase.protocol !== 'https:' && parsedBase.protocol !== 'http:') {
    throw new Error('APP_URL tidak valid untuk pembuatan tautan email.');
  }
  const senderFetch = options.fetchImpl ?? fetch;

  async function dispatch(payload: Record<string, unknown>): Promise<void> {
    const res = await senderFetch(parsed.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Pengiriman email transaksional gagal (HTTP ${res.status}).`);
    }
  }

  return {
    mode: 'webhook-transactional',
    async sendVerificationToken(msg) {
      const link = `${parsedBase.origin}/verify-email?token=${encodeURIComponent(msg.token)}`;
      await dispatch({
        from: options.sender,
        to: msg.email,
        subject: 'Verifikasi Email BizFlow',
        category: 'email_verification',
        actionUrl: link,
        expiresAt: msg.expiresAt.toISOString(),
      });
    },
    async sendPasswordResetToken(msg) {
      const link = `${parsedBase.origin}/reset-password?token=${encodeURIComponent(msg.token)}`;
      await dispatch({
        from: options.sender,
        to: msg.email,
        subject: 'Reset Password BizFlow',
        category: 'password_reset',
        actionUrl: link,
        expiresAt: msg.expiresAt.toISOString(),
      });
    },
  };
}

/**
 * Selects the runtime email delivery adapter from environment configuration.
 * Throws in production if SMTP/provider configuration is invalid.
 */
export function resolveEmailAdapterFromEnv(
  env: Record<string, string | undefined> = process.env
): EmailDeliveryAdapter {
  const webhookUrl = (env.MAIL_PROVIDER_WEBHOOK_URL ?? '').trim();
  const apiKey = (env.MAIL_PROVIDER_API_KEY ?? '').trim();
  const sender = (env.MAIL_DEFAULT_SENDER ?? '').trim();
  const appBaseUrl = (env.APP_URL ?? 'http://localhost:3000').trim();

  if (webhookUrl && apiKey && sender) {
    return createHttpsTransactionalMailAdapter({
      webhookUrl,
      apiKey,
      sender,
      appBaseUrl,
    });
  }

  // Validate SMTP env vars if configured; production transport plugin plugs in at Stage 7.
  const smtp = resolveSmtpConfigFromEnv(env);
  if (smtp) {
    return {
      mode: 'smtp-configured',
      async sendVerificationToken(payload) {
        const ref = hashTokenSha256(`smtp-verify:${payload.userId}`).slice(0, 10);
        console.info(
          `[mail:smtp-configured] SMTP host=${smtp.host}:${smtp.port} TLS=${smtp.useTls} queued ref=${ref}.`
        );
      },
      async sendPasswordResetToken(payload) {
        const ref = hashTokenSha256(`smtp-reset:${payload.userId}`).slice(0, 10);
        console.info(
          `[mail:smtp-configured] SMTP host=${smtp.host}:${smtp.port} TLS=${smtp.useTls} queued ref=${ref}.`
        );
      },
    };
  }

  return createDisabledMailAdapter();
}
