import { Router, type NextFunction, type Request, type Response } from 'express';
import type { BizFlowDb } from '../../../db/client';
import { createCsrfProtectionMiddleware } from '../../security/csrf';
import { createRequireAuthMiddleware } from '../auth/authRoutes';
import type { AuthService } from '../auth/authService';
import {
  createRequireActiveWorkspaceMiddleware,
  createRequireBranchAccessMiddleware,
  createRequirePermissionMiddleware,
} from './tenantMiddleware';
import { TenantService, TenantServiceError } from './tenantService';
import {
  auditLogQuerySchema,
  branchIdParamSchema,
  createBranchSchema,
  memberIdParamSchema,
  updateBranchSchema,
  updateMemberBranchesSchema,
  updateMemberRoleSchema,
} from './tenantValidators';

export interface TenantRouterOptions {
  db: BizFlowDb | null;
  authService: AuthService | null;
  tenantService: TenantService | null;
  csrfSecret: string;
}

function requestMeta(req: Request, res: Response) {
  return {
    requestId: String(res.locals.requestId ?? ''),
    ipAddress: req.ip || req.socket.remoteAddress || null,
  };
}

function handleTenantError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof TenantServiceError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  next(err);
}

/**
 * Mounts Stage 2 Milestone 3 tenant-isolated routes under /api/tenant.
 * Every endpoint strictly chains:
 *   requireAuth -> requireActiveWorkspace -> requirePermission -> (optional) requireBranchAccess
 * Mutating endpoints additionally enforce CSRF HMAC & Origin checks.
 * Intentionally exposes NO UPDATE or DELETE endpoints for audit logs.
 */
export function createTenantRouter(options: TenantRouterOptions): Router {
  const router = Router();
  const csrfGuard = createCsrfProtectionMiddleware(options.csrfSecret);
  const requireAuth = createRequireAuthMiddleware(options.authService);
  const requireActiveWorkspace = createRequireActiveWorkspaceMiddleware(options.db);
  const requirePerm = (code: string) => createRequirePermissionMiddleware(options.db, code);
  const requireBranch = createRequireBranchAccessMiddleware(options.db, 'branchId');

  // --- Branches ---
  router.get(
    '/branches',
    requireAuth,
    requireActiveWorkspace,
    requirePerm('branches.view'),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const tenant = res.locals.tenant!;
        const list = await options.tenantService!.listBranches(tenant);
        res.status(200).json({ organizationId: tenant.organizationId, branches: list });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  router.post(
    '/branches',
    csrfGuard,
    requireAuth,
    requireActiveWorkspace,
    requirePerm('branches.manage'),
    async (req: Request, res: Response, next: NextFunction) => {
      const parsed = createBranchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Input cabang tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      try {
        const tenant = res.locals.tenant!;
        const branch = await options.tenantService!.createBranch(
          tenant,
          parsed.data,
          requestMeta(req, res)
        );
        res.status(201).json({ branch });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  router.get(
    '/branches/:branchId',
    requireAuth,
    requireActiveWorkspace,
    requirePerm('branches.view'),
    requireBranch,
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const tenant = res.locals.tenant!;
        const branch = await options.tenantService!.getBranch(tenant, res.locals.targetBranchId!);
        res.status(200).json({ branch });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  router.patch(
    '/branches/:branchId',
    csrfGuard,
    requireAuth,
    requireActiveWorkspace,
    requirePerm('branches.manage'),
    requireBranch,
    async (req: Request, res: Response, next: NextFunction) => {
      const paramParsed = branchIdParamSchema.safeParse(req.params);
      if (!paramParsed.success) {
        res.status(400).json({ error: 'branchId tidak valid.', code: 'VALIDATION_ERROR' });
        return;
      }
      const parsed = updateBranchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Input pembaruan cabang tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      try {
        const tenant = res.locals.tenant!;
        const branch = await options.tenantService!.updateBranch(
          tenant,
          res.locals.targetBranchId!,
          parsed.data,
          requestMeta(req, res)
        );
        res.status(200).json({ branch });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  // --- Roles & Members ---
  router.get(
    '/roles',
    requireAuth,
    requireActiveWorkspace,
    requirePerm('team.view'),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const tenant = res.locals.tenant!;
        const list = await options.tenantService!.listRoles(tenant);
        res.status(200).json({ organizationId: tenant.organizationId, roles: list });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  router.get(
    '/members',
    requireAuth,
    requireActiveWorkspace,
    requirePerm('team.view'),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const tenant = res.locals.tenant!;
        const list = await options.tenantService!.listMembers(tenant);
        res.status(200).json({ organizationId: tenant.organizationId, members: list });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  router.patch(
    '/members/:memberId/role',
    csrfGuard,
    requireAuth,
    requireActiveWorkspace,
    requirePerm('team.update_role'),
    async (req: Request, res: Response, next: NextFunction) => {
      const paramParsed = memberIdParamSchema.safeParse(req.params);
      if (!paramParsed.success) {
        res.status(400).json({ error: 'memberId tidak valid.', code: 'VALIDATION_ERROR' });
        return;
      }
      const parsed = updateMemberRoleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Role tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      try {
        const tenant = res.locals.tenant!;
        const result = await options.tenantService!.updateMemberRole(
          tenant,
          paramParsed.data.memberId,
          parsed.data.roleCode,
          requestMeta(req, res)
        );
        res.status(200).json(result);
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  router.put(
    '/members/:memberId/branches',
    csrfGuard,
    requireAuth,
    requireActiveWorkspace,
    requirePerm('team.update_role'),
    async (req: Request, res: Response, next: NextFunction) => {
      const paramParsed = memberIdParamSchema.safeParse(req.params);
      if (!paramParsed.success) {
        res.status(400).json({ error: 'memberId tidak valid.', code: 'VALIDATION_ERROR' });
        return;
      }
      const parsed = updateMemberBranchesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Cakupan cabang tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      try {
        const tenant = res.locals.tenant!;
        const result = await options.tenantService!.updateMemberBranchScope(
          tenant,
          paramParsed.data.memberId,
          parsed.data,
          requestMeta(req, res)
        );
        res.status(200).json(result);
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  // --- Read-Only Tenant-Scoped Audit Logs ---
  router.get(
    '/audit-logs',
    requireAuth,
    requireActiveWorkspace,
    requirePerm('audit.view'),
    async (req: Request, res: Response, next: NextFunction) => {
      const parsed = auditLogQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Parameter query audit log tidak valid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      try {
        const tenant = res.locals.tenant!;
        const logs = await options.tenantService!.listScopedAuditLogs(tenant, parsed.data);
        res.status(200).json({
          organizationId: tenant.organizationId,
          auditLogs: logs,
        });
      } catch (err) {
        handleTenantError(err, res, next);
      }
    }
  );

  return router;
}
