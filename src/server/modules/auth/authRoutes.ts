import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  appendSetCookie,
  parseCookies,
  resolveCookieConfig,
  serializeCookie,
} from '../../security/cookies';
import { createCsrfProtectionMiddleware, issueCsrfToken } from '../../security/csrf';
import { createRateLimitMiddleware, MemoryRateLimiter } from '../../security/rateLimiter';
import {
  AuthService,
  AuthServiceError,
  type AuthenticatedContext,
} from './authService';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sessionIdParamSchema,
  verifyEmailSchema,
} from './authValidators';

export interface AuthRouterOptions {
  authService: AuthService | null;
  csrfSecret: string;
  rateLimiter?: MemoryRateLimiter;
  loginMaxPerWindow?: number;
  authMaxPerWindow?: number;
  rateWindowMs?: number;
}

declare global {
  namespace Express {
    interface Locals {
      requestId?: string;
      auth?: AuthenticatedContext;
    }
  }
}

function setSessionCookie(res: Response, token: string, maxAgeSeconds: number): void {
  const cfg = resolveCookieConfig();
  const cookie = serializeCookie(cfg.sessionCookieName, token, {
    httpOnly: true,
    secure: cfg.secure,
    sameSite: cfg.sameSite,
    path: '/',
    maxAgeSeconds,
  });
  res.setHeader('Set-Cookie', appendSetCookie(res.getHeader('Set-Cookie'), cookie));
}

function clearSessionCookie(res: Response): void {
  const cfg = resolveCookieConfig();
  const cookie = serializeCookie(cfg.sessionCookieName, '', {
    httpOnly: true,
    secure: cfg.secure,
    sameSite: cfg.sameSite,
    path: '/',
    maxAgeSeconds: 0,
  });
  res.setHeader('Set-Cookie', appendSetCookie(res.getHeader('Set-Cookie'), cookie));
}

function readSessionCookie(req: Request): string | undefined {
  const cfg = resolveCookieConfig();
  const cookies = parseCookies(req.headers.cookie);
  return cookies[cfg.sessionCookieName];
}

function requestMeta(req: Request) {
  return {
    ipAddress: req.ip || req.socket.remoteAddress || null,
    userAgent: req.get('user-agent') ?? null,
  };
}

function handleAuthError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof AuthServiceError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  next(err);
}

export function createRequireAuthMiddleware(authService: AuthService | null) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!authService) {
      res.status(503).json({
        error: 'Layanan autentikasi belum terhubung ke database Oracle MySQL 8.4 LTS.',
        code: 'DATABASE_NOT_CONFIGURED',
      });
      return;
    }
    try {
      const token = readSessionCookie(req);
      const ctx = await authService.authenticateSession(token);
      if (!ctx) {
        res.status(401).json({
          error: 'Sesi tidak valid, telah dicabut, atau kedaluwarsa.',
          code: 'UNAUTHENTICATED',
        });
        return;
      }
      res.locals.auth = ctx;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();
  const limiter = options.rateLimiter ?? new MemoryRateLimiter();
  const windowMs = options.rateWindowMs ?? 15 * 60 * 1000;
  const authService = options.authService;
  const requireDb = (_req: Request, res: Response, next: NextFunction): void => {
    if (!authService) {
      res.status(503).json({
        error: 'Layanan autentikasi belum terhubung ke database Oracle MySQL 8.4 LTS.',
        code: 'DATABASE_NOT_CONFIGURED',
      });
      return;
    }
    next();
  };

  const csrfGuard = createCsrfProtectionMiddleware(options.csrfSecret);
  const requireAuth = createRequireAuthMiddleware(authService);

  const registerLimiter = createRateLimitMiddleware(limiter, {
    bucket: 'auth_register',
    maxRequests: options.authMaxPerWindow ?? 10,
    windowMs,
  });
  const loginLimiter = createRateLimitMiddleware(
    limiter,
    {
      bucket: 'auth_login',
      maxRequests: options.loginMaxPerWindow ?? 10,
      windowMs,
    },
    (req) => String(req.body?.email ?? '').trim().toLowerCase().slice(0, 120)
  );
  const tokenFlowLimiter = createRateLimitMiddleware(limiter, {
    bucket: 'auth_token_flow',
    maxRequests: options.authMaxPerWindow ?? 10,
    windowMs,
  });

  // Public CSRF bootstrap
  router.get('/csrf', (_req: Request, res: Response) => {
    const csrfToken = issueCsrfToken(res, options.csrfSecret);
    res.status(200).json({ csrfToken });
  });

  router.post(
    '/register',
    csrfGuard,
    registerLimiter,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = registerSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Input registrasi tidak valid.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        const cfg = resolveCookieConfig();
        const result = await authService!.registerUser(parsed.data, requestMeta(req));
        setSessionCookie(res, result.sessionToken, cfg.sessionTtlSeconds);
        res.status(201).json({
          user: {
            id: result.user.id,
            email: result.user.email,
            fullName: result.user.fullName,
            status: result.user.status,
            emailVerifiedAt: result.user.emailVerifiedAt?.toISOString() ?? null,
          },
          sessionId: result.sessionId,
          message: 'Akun berhasil dibuat. Verifikasi email telah dijadwalkan.',
        });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.post(
    '/login',
    csrfGuard,
    loginLimiter,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Input login tidak valid.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        const cfg = resolveCookieConfig();
        const priorToken = readSessionCookie(req);
        const result = await authService!.loginUser(parsed.data, priorToken, requestMeta(req));
        // Rotate CSRF token alongside session token on authentication
        const csrfToken = issueCsrfToken(res, options.csrfSecret);
        setSessionCookie(res, result.sessionToken, cfg.sessionTtlSeconds);
        res.status(200).json({
          user: {
            id: result.user.id,
            email: result.user.email,
            fullName: result.user.fullName,
            status: result.user.status,
            emailVerifiedAt: result.user.emailVerifiedAt?.toISOString() ?? null,
          },
          sessionId: result.sessionId,
          activeOrgId: result.activeOrgId,
          csrfToken,
        });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.post(
    '/logout',
    csrfGuard,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const token = readSessionCookie(req);
        await authService!.logoutSession(token);
        clearSessionCookie(res);
        res.status(200).json({ message: 'Logout berhasil. Sesi telah dicabut.' });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.get('/me', requireAuth, (req: Request, res: Response) => {
    const auth = res.locals.auth!;
    res.status(200).json({
      user: {
        id: auth.user.id,
        email: auth.user.email,
        fullName: auth.user.fullName,
        status: auth.user.status,
        emailVerifiedAt: auth.user.emailVerifiedAt?.toISOString() ?? null,
      },
      sessionId: auth.sessionId,
      activeOrgId: auth.activeOrgId,
      sessionExpiresAt: auth.sessionExpiresAt.toISOString(),
      requestId: req.get('x-request-id') ?? res.locals.requestId ?? '',
    });
  });

  router.get('/sessions', requireAuth, async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = res.locals.auth!;
      const sessions = await authService!.listUserSessions(auth.user.id, auth.sessionId);
      res.status(200).json({ sessions });
    } catch (err) {
      handleAuthError(err, res, next);
    }
  });

  router.post(
    '/sessions/:sessionId/revoke',
    csrfGuard,
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = sessionIdParamSchema.safeParse(req.params);
        if (!parsed.success) {
          res.status(400).json({ error: 'ID sesi tidak valid.', code: 'VALIDATION_ERROR' });
          return;
        }
        const auth = res.locals.auth!;
        await authService!.revokeUserSession(auth.user.id, parsed.data.sessionId);
        if (parsed.data.sessionId === auth.sessionId) {
          clearSessionCookie(res);
        }
        res.status(200).json({ message: 'Sesi berhasil dicabut.' });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.post(
    '/verify-email',
    csrfGuard,
    tokenFlowLimiter,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = verifyEmailSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Token verifikasi tidak valid.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        const verified = await authService!.verifyEmailToken(parsed.data.token);
        res.status(200).json({
          message: 'Email berhasil diverifikasi.',
          email: verified.email,
        });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.post(
    '/resend-verification',
    csrfGuard,
    tokenFlowLimiter,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = forgotPasswordSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Email tidak valid.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        await authService!.resendVerification(parsed.data.email);
        res.status(200).json({
          message: 'Jika email terdaftar dan belum terverifikasi, tautan verifikasi telah dikirim.',
        });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.post(
    '/forgot-password',
    csrfGuard,
    tokenFlowLimiter,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = forgotPasswordSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Email tidak valid.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        await authService!.requestPasswordReset(parsed.data.email);
        res.status(200).json({
          message: 'Jika email terdaftar, instruksi reset password telah dikirim.',
        });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  router.post(
    '/reset-password',
    csrfGuard,
    tokenFlowLimiter,
    requireDb,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = resetPasswordSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error: parsed.error.issues[0]?.message ?? 'Input reset password tidak valid.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        await authService!.resetPasswordWithToken(parsed.data.token, parsed.data.newPassword);
        clearSessionCookie(res);
        res.status(200).json({
          message: 'Password berhasil diubah dan seluruh sesi lama telah dicabut.',
        });
      } catch (err) {
        handleAuthError(err, res, next);
      }
    }
  );

  return router;
}
