import { Router, type NextFunction, type Request, type Response } from 'express';
import { createCsrfProtectionMiddleware } from '../../security/csrf';
import { createRequireAuthMiddleware } from '../auth/authRoutes';
import type { AuthService } from '../auth/authService';
import { OrganizationService, OrgServiceError } from './orgService';
import { createOrganizationSchema, switchWorkspaceSchema } from './orgValidators';

export interface OrgRouterOptions {
  authService: AuthService | null;
  orgService: OrganizationService | null;
  csrfSecret: string;
}

function requestMeta(req: Request, res: Response) {
  return {
    requestId: String(res.locals.requestId ?? ''),
    ipAddress: req.ip || req.socket.remoteAddress || null,
  };
}

function handleOrgError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof OrgServiceError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  next(err);
}

/**
 * Blocks pending/unverified accounts from creating new tenant organizations.
 */
export function createRequireVerifiedUserMiddleware() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const auth = res.locals.auth;
    if (!auth) {
      res.status(401).json({
        error: 'Sesi tidak valid atau belum terautentikasi.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }
    if (auth.user.status !== 'active' || auth.user.emailVerifiedAt === null) {
      res.status(403).json({
        error: 'Verifikasi email Anda terlebih dahulu sebelum mendaftarkan organisasi.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }
    next();
  };
}

export function createOrganizationsRouter(options: OrgRouterOptions): Router {
  const router = Router();
  const csrfGuard = createCsrfProtectionMiddleware(options.csrfSecret);
  const requireAuth = createRequireAuthMiddleware(options.authService);
  const requireVerifiedUser = createRequireVerifiedUserMiddleware();

  router.post(
    '/',
    csrfGuard,
    requireAuth,
    requireVerifiedUser,
    async (req: Request, res: Response, next: NextFunction) => {
      if (!options.orgService) {
        res.status(503).json({
          error: 'Layanan organisasi belum terhubung ke database Oracle MySQL 8.4 LTS.',
          code: 'DATABASE_NOT_CONFIGURED',
        });
        return;
      }

      const parsed = createOrganizationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Input pendaftaran organisasi tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const auth = res.locals.auth!;
        const result = await options.orgService.createOrganization(
          auth.user.id,
          auth.sessionId,
          parsed.data,
          requestMeta(req, res)
        );
        res.status(201).json(result);
      } catch (err) {
        handleOrgError(err, res, next);
      }
    }
  );

  return router;
}

export function createWorkspacesRouter(options: OrgRouterOptions): Router {
  const router = Router();
  const csrfGuard = createCsrfProtectionMiddleware(options.csrfSecret);
  const requireAuth = createRequireAuthMiddleware(options.authService);

  router.get('/', requireAuth, async (_req: Request, res: Response, next: NextFunction) => {
    if (!options.orgService) {
      res.status(503).json({
        error: 'Layanan workspace belum terhubung ke database Oracle MySQL 8.4 LTS.',
        code: 'DATABASE_NOT_CONFIGURED',
      });
      return;
    }

    try {
      const auth = res.locals.auth!;
      const workspaces = await options.orgService.listWorkspaces(auth.user.id, auth.activeOrgId);
      res.status(200).json({
        activeOrgId: auth.activeOrgId,
        workspaces,
      });
    } catch (err) {
      handleOrgError(err, res, next);
    }
  });

  router.get('/current', requireAuth, async (_req: Request, res: Response, next: NextFunction) => {
    if (!options.orgService) {
      res.status(503).json({
        error: 'Layanan workspace belum terhubung ke database Oracle MySQL 8.4 LTS.',
        code: 'DATABASE_NOT_CONFIGURED',
      });
      return;
    }

    try {
      const auth = res.locals.auth!;
      const workspace = await options.orgService.getCurrentWorkspace(
        auth.user.id,
        auth.sessionId,
        auth.activeOrgId
      );
      res.status(200).json({
        activeOrgId: workspace?.organizationId ?? null,
        workspace,
      });
    } catch (err) {
      handleOrgError(err, res, next);
    }
  });

  router.post(
    '/switch',
    csrfGuard,
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      if (!options.orgService) {
        res.status(503).json({
          error: 'Layanan workspace belum terhubung ke database Oracle MySQL 8.4 LTS.',
          code: 'DATABASE_NOT_CONFIGURED',
        });
        return;
      }

      const parsed = switchWorkspaceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Input perpindahan workspace tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      try {
        const auth = res.locals.auth!;
        const workspace = await options.orgService.switchWorkspace(
          auth.user.id,
          auth.sessionId,
          auth.activeOrgId,
          parsed.data.organizationId,
          requestMeta(req, res)
        );
        res.status(200).json({
          activeOrgId: workspace.organizationId,
          workspace,
        });
      } catch (err) {
        handleOrgError(err, res, next);
      }
    }
  );

  return router;
}
