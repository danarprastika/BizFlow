import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import type { BizFlowDb } from '../../../db/client';
import {
  emailVerificationTokens,
  passwordResetTokens,
  userSessions,
  users,
} from '../../../db/schema';
import {
  consumeDummyPasswordVerify,
  hashPassword,
  verifyPassword,
} from '../../security/password';
import { generateOpaqueToken, hashTokenSha256 } from '../../security/tokens';
import type { LoginInput, RegisterInput } from './authValidators';

export class AuthServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

export interface AuthMailSink {
  sendVerificationToken?: (payload: {
    userId: number;
    email: string;
    token: string;
    expiresAt: Date;
  }) => Promise<void> | void;
  sendPasswordResetToken?: (payload: {
    userId: number;
    email: string;
    token: string;
    expiresAt: Date;
  }) => Promise<void> | void;
}

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuthenticatedContext {
  sessionId: number;
  activeOrgId: number | null;
  sessionExpiresAt: Date;
  user: {
    id: number;
    email: string;
    fullName: string;
    status: 'pending' | 'active' | 'disabled';
    emailVerifiedAt: Date | null;
  };
}

export interface SessionSummary {
  id: number;
  activeOrgId: number | null;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const EMAIL_VERIFY_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const PASSWORD_RESET_TTL_MS = 1000 * 60 * 30; // 30 minutes

function safeIp(ip?: string | null): string | null {
  if (!ip) return null;
  return String(ip).slice(0, 45);
}

function safeUserAgent(ua?: string | null): string | null {
  if (!ua) return null;
  return String(ua).slice(0, 255);
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { errno?: number; code?: string; cause?: { errno?: number; code?: string } };
  const errno = e.errno ?? e.cause?.errno;
  const code = e.code ?? e.cause?.code;
  return errno === 1062 || code === 'ER_DUP_ENTRY';
}

export class AuthService {
  constructor(
    private readonly db: BizFlowDb,
    private readonly mailSink: AuthMailSink = {}
  ) {}

  async registerUser(
    input: RegisterInput,
    meta: RequestMeta = {}
  ): Promise<{
    user: AuthenticatedContext['user'];
    sessionToken: string;
    sessionId: number;
    sessionExpiresAt: Date;
  }> {
    const passwordHash = await hashPassword(input.password);
    const verifyTokenPlain = generateOpaqueToken(32);
    const verifyTokenHash = hashTokenSha256(verifyTokenPlain);
    const verifyExpiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

    const sessionToken = generateOpaqueToken(32);
    const sessionTokenHash = hashTokenSha256(sessionToken);
    const sessionExpiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const now = new Date();

    let createdUserId = 0;
    let createdSessionId = 0;

    try {
      await this.db.transaction(async (tx) => {
        const [uInsert] = await tx.insert(users).values({
          email: input.email,
          passwordHash,
          fullName: input.fullName,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        });
        createdUserId = Number(uInsert.insertId);

        await tx.insert(emailVerificationTokens).values({
          userId: createdUserId,
          tokenHash: verifyTokenHash,
          expiresAt: verifyExpiresAt,
          createdAt: now,
        });

        const [sInsert] = await tx.insert(userSessions).values({
          userId: createdUserId,
          sessionTokenHash,
          activeOrgId: null,
          ipAddress: safeIp(meta.ipAddress),
          userAgent: safeUserAgent(meta.userAgent),
          expiresAt: sessionExpiresAt,
          createdAt: now,
          lastSeenAt: now,
        });
        createdSessionId = Number(sInsert.insertId);
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new AuthServiceError(
          409,
          'EMAIL_ALREADY_REGISTERED',
          'Email sudah terdaftar. Silakan masuk atau gunakan email lain.'
        );
      }
      throw err;
    }

    if (this.mailSink.sendVerificationToken) {
      await this.mailSink.sendVerificationToken({
        userId: createdUserId,
        email: input.email,
        token: verifyTokenPlain,
        expiresAt: verifyExpiresAt,
      });
    }

    return {
      user: {
        id: createdUserId,
        email: input.email,
        fullName: input.fullName,
        status: 'pending',
        emailVerifiedAt: null,
      },
      sessionToken,
      sessionId: createdSessionId,
      sessionExpiresAt,
    };
  }

  async loginUser(
    input: LoginInput,
    priorSessionToken?: string | null,
    meta: RequestMeta = {}
  ): Promise<{
    user: AuthenticatedContext['user'];
    sessionToken: string;
    sessionId: number;
    sessionExpiresAt: Date;
    activeOrgId: number | null;
  }> {
    const [found] = await this.db
      .select({
        id: users.id,
        email: users.email,
        passwordHash: users.passwordHash,
        fullName: users.fullName,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (!found) {
      await consumeDummyPasswordVerify(input.password);
      throw new AuthServiceError(401, 'INVALID_CREDENTIALS', 'Email atau password tidak valid.');
    }

    const passwordOk = await verifyPassword(found.passwordHash, input.password);
    if (!passwordOk) {
      throw new AuthServiceError(401, 'INVALID_CREDENTIALS', 'Email atau password tidak valid.');
    }

    if (found.status === 'disabled') {
      throw new AuthServiceError(
        403,
        'ACCOUNT_DISABLED',
        'Akun Anda telah dinonaktifkan. Hubungi administrator.'
      );
    }

    const newSessionToken = generateOpaqueToken(32);
    const newSessionTokenHash = hashTokenSha256(newSessionToken);
    const now = new Date();
    const sessionExpiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    let newSessionId = 0;

    await this.db.transaction(async (tx) => {
      // Session rotation: revoke any prior session presented on this client
      if (priorSessionToken) {
        const priorHash = hashTokenSha256(priorSessionToken);
        await tx
          .update(userSessions)
          .set({ revokedAt: now })
          .where(and(eq(userSessions.sessionTokenHash, priorHash), isNull(userSessions.revokedAt)));
      }

      const [sInsert] = await tx.insert(userSessions).values({
        userId: found.id,
        sessionTokenHash: newSessionTokenHash,
        activeOrgId: null,
        ipAddress: safeIp(meta.ipAddress),
        userAgent: safeUserAgent(meta.userAgent),
        expiresAt: sessionExpiresAt,
        createdAt: now,
        lastSeenAt: now,
      });
      newSessionId = Number(sInsert.insertId);
    });

    return {
      user: {
        id: found.id,
        email: found.email,
        fullName: found.fullName,
        status: found.status,
        emailVerifiedAt: found.emailVerifiedAt ?? null,
      },
      sessionToken: newSessionToken,
      sessionId: newSessionId,
      sessionExpiresAt,
      activeOrgId: null,
    };
  }

  async authenticateSession(rawToken: string | undefined): Promise<AuthenticatedContext | null> {
    if (!rawToken || rawToken.length < 20) return null;
    const tokenHash = hashTokenSha256(rawToken);
    const now = new Date();

    const rows = await this.db
      .select({
        sessionId: userSessions.id,
        activeOrgId: userSessions.activeOrgId,
        sessionExpiresAt: userSessions.expiresAt,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.sessionTokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row || row.status === 'disabled') return null;

    await this.db
      .update(userSessions)
      .set({ lastSeenAt: now })
      .where(eq(userSessions.id, row.sessionId));

    return {
      sessionId: row.sessionId,
      activeOrgId: row.activeOrgId ?? null,
      sessionExpiresAt: row.sessionExpiresAt,
      user: {
        id: row.userId,
        email: row.email,
        fullName: row.fullName,
        status: row.status,
        emailVerifiedAt: row.emailVerifiedAt ?? null,
      },
    };
  }

  async logoutSession(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    const tokenHash = hashTokenSha256(rawToken);
    await this.db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.sessionTokenHash, tokenHash), isNull(userSessions.revokedAt)));
  }

  async listUserSessions(userId: number, currentSessionId: number): Promise<SessionSummary[]> {
    const now = new Date();
    const rows = await this.db
      .select({
        id: userSessions.id,
        activeOrgId: userSessions.activeOrgId,
        ipAddress: userSessions.ipAddress,
        userAgent: userSessions.userAgent,
        expiresAt: userSessions.expiresAt,
        createdAt: userSessions.createdAt,
        lastSeenAt: userSessions.lastSeenAt,
      })
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .orderBy(desc(userSessions.lastSeenAt));

    return rows.map((r) => ({
      id: r.id,
      activeOrgId: r.activeOrgId ?? null,
      ipAddress: r.ipAddress ?? null,
      userAgent: r.userAgent ?? null,
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
      isCurrent: r.id === currentSessionId,
    }));
  }

  async revokeUserSession(userId: number, targetSessionId: number): Promise<void> {
    const [result] = await this.db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(userSessions.id, targetSessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt)
        )
      );

    if (result.affectedRows === 0) {
      throw new AuthServiceError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
    }
  }

  async verifyEmailToken(rawToken: string): Promise<{ userId: number; email: string }> {
    const tokenHash = hashTokenSha256(rawToken);
    const now = new Date();

    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: emailVerificationTokens.id,
          userId: emailVerificationTokens.userId,
          expiresAt: emailVerificationTokens.expiresAt,
          verifiedAt: emailVerificationTokens.verifiedAt,
          email: users.email,
          userStatus: users.status,
        })
        .from(emailVerificationTokens)
        .innerJoin(users, eq(emailVerificationTokens.userId, users.id))
        .where(eq(emailVerificationTokens.tokenHash, tokenHash))
        .limit(1);

      if (!row || row.verifiedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
        throw new AuthServiceError(
          400,
          'INVALID_VERIFICATION_TOKEN',
          'Token verifikasi email tidak valid atau sudah kedaluwarsa.'
        );
      }
      if (row.userStatus === 'disabled') {
        throw new AuthServiceError(403, 'ACCOUNT_DISABLED', 'Akun telah dinonaktifkan.');
      }

      const [consumed] = await tx
        .update(emailVerificationTokens)
        .set({ verifiedAt: now })
        .where(
          and(
            eq(emailVerificationTokens.id, row.id),
            isNull(emailVerificationTokens.verifiedAt)
          )
        );

      if (consumed.affectedRows !== 1) {
        throw new AuthServiceError(
          400,
          'INVALID_VERIFICATION_TOKEN',
          'Token verifikasi email sudah digunakan.'
        );
      }

      await tx
        .update(users)
        .set({
          emailVerifiedAt: now,
          status: 'active',
          updatedAt: now,
        })
        .where(and(eq(users.id, row.userId), ne(users.status, 'disabled')));

      return { userId: row.userId, email: row.email };
    });
  }

  async resendVerification(email: string): Promise<void> {
    const [found] = await this.db
      .select({
        id: users.id,
        email: users.email,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    // Uniform silent return prevents email enumeration
    if (!found || found.status === 'disabled' || found.emailVerifiedAt !== null) {
      return;
    }

    const tokenPlain = generateOpaqueToken(32);
    const tokenHash = hashTokenSha256(tokenPlain);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_VERIFY_TTL_MS);

    await this.db.transaction(async (tx) => {
      await tx
        .update(emailVerificationTokens)
        .set({ verifiedAt: now })
        .where(
          and(
            eq(emailVerificationTokens.userId, found.id),
            isNull(emailVerificationTokens.verifiedAt)
          )
        );

      await tx.insert(emailVerificationTokens).values({
        userId: found.id,
        tokenHash,
        expiresAt,
        createdAt: now,
      });
    });

    if (this.mailSink.sendVerificationToken) {
      await this.mailSink.sendVerificationToken({
        userId: found.id,
        email: found.email,
        token: tokenPlain,
        expiresAt,
      });
    }
  }

  async requestPasswordReset(email: string): Promise<void> {
    const [found] = await this.db
      .select({ id: users.id, email: users.email, status: users.status })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    // Uniform silent return prevents email enumeration
    if (!found || found.status === 'disabled') {
      return;
    }

    const tokenPlain = generateOpaqueToken(32);
    const tokenHash = hashTokenSha256(tokenPlain);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

    await this.db.transaction(async (tx) => {
      // Invalidate any prior unused reset tokens for this account
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(eq(passwordResetTokens.userId, found.id), isNull(passwordResetTokens.usedAt))
        );

      await tx.insert(passwordResetTokens).values({
        userId: found.id,
        tokenHash,
        expiresAt,
        createdAt: now,
      });
    });

    if (this.mailSink.sendPasswordResetToken) {
      await this.mailSink.sendPasswordResetToken({
        userId: found.id,
        email: found.email,
        token: tokenPlain,
        expiresAt,
      });
    }
  }

  async resetPasswordWithToken(rawToken: string, newPassword: string): Promise<{ userId: number }> {
    const tokenHash = hashTokenSha256(rawToken);
    const newHash = await hashPassword(newPassword);
    const now = new Date();

    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: passwordResetTokens.id,
          userId: passwordResetTokens.userId,
          expiresAt: passwordResetTokens.expiresAt,
          usedAt: passwordResetTokens.usedAt,
          userStatus: users.status,
        })
        .from(passwordResetTokens)
        .innerJoin(users, eq(passwordResetTokens.userId, users.id))
        .where(eq(passwordResetTokens.tokenHash, tokenHash))
        .limit(1);

      if (!row || row.usedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
        throw new AuthServiceError(
          400,
          'INVALID_RESET_TOKEN',
          'Token reset password tidak valid atau sudah kedaluwarsa.'
        );
      }
      if (row.userStatus === 'disabled') {
        throw new AuthServiceError(403, 'ACCOUNT_DISABLED', 'Akun telah dinonaktifkan.');
      }

      const [consumed] = await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(and(eq(passwordResetTokens.id, row.id), isNull(passwordResetTokens.usedAt)));

      if (consumed.affectedRows !== 1) {
        throw new AuthServiceError(
          400,
          'INVALID_RESET_TOKEN',
          'Token reset password sudah digunakan.'
        );
      }

      await tx
        .update(users)
        .set({ passwordHash: newHash, updatedAt: now })
        .where(eq(users.id, row.userId));

      // Security requirement: immediately revoke ALL active sessions on password reset
      await tx
        .update(userSessions)
        .set({ revokedAt: now })
        .where(and(eq(userSessions.userId, row.userId), isNull(userSessions.revokedAt)));

      return { userId: row.userId };
    });
  }
}
