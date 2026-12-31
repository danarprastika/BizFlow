import { and, eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import type { RoleCode } from '../../../core/types';
import type { BizFlowDb } from '../../../db/client';
import {
  branches,
  branchMemberships,
  organizationMembers,
  organizations,
  permissions,
  rolePermissions,
  roles,
  userSessions,
} from '../../../db/schema';
import { writeAuditLog } from '../audit/auditService';
import type { TenantContext } from './tenantTypes';

declare global {
  namespace Express {
    interface Locals {
      tenant?: TenantContext;
      targetBranchId?: number;
    }
  }
}

export interface SpoofDetectionResult {
  spoofed: boolean;
  source?: string;
  suppliedValue?: string;
}

function normalizeCandidate(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  if (Array.isArray(val)) {
    return val.length > 0 ? String(val[0]).trim() : undefined;
  }
  const s = String(val).trim();
  return s.length > 0 ? s : undefined;
}

/**
 * Pure helper inspecting common client-controlled tenant identifier fields.
 * Rejects any mismatch against the server-verified activeOrgId.
 */
export function detectOrganizationSpoofing(
  req: {
    headers?: Record<string, unknown>;
    query?: Record<string, unknown>;
    body?: unknown;
  },
  activeOrgId: number
): SpoofDetectionResult {
  const expected = String(activeOrgId);
  const candidates: Array<{ source: string; value: string | undefined }> = [
    { source: 'header:x-organization-id', value: normalizeCandidate(req.headers?.['x-organization-id']) },
    { source: 'header:x-tenant-id', value: normalizeCandidate(req.headers?.['x-tenant-id']) },
    { source: 'query:organizationId', value: normalizeCandidate(req.query?.organizationId) },
    { source: 'query:organization_id', value: normalizeCandidate(req.query?.organization_id) },
  ];

  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    const body = req.body as Record<string, unknown>;
    candidates.push(
      { source: 'body:organizationId', value: normalizeCandidate(body.organizationId) },
      { source: 'body:organization_id', value: normalizeCandidate(body.organization_id) }
    );
  }

  for (const c of candidates) {
    if (c.value !== undefined && c.value !== expected) {
      return {
        spoofed: true,
        source: c.source,
        suppliedValue: c.value.slice(0, 64),
      };
    }
  }

  return { spoofed: false };
}

/**
 * Pure helper determining whether a TenantContext satisfies a required permission.
 */
export function hasTenantPermission(
  tenant: Pick<TenantContext, 'isOwner' | 'permissions'>,
  permissionCode: string
): boolean {
  return tenant.isOwner || tenant.permissions.has('*') || tenant.permissions.has(permissionCode);
}

/**
 * Pure helper determining whether a TenantContext may access a branch ID
 * that has already been verified to belong to the active organization.
 */
export function hasTenantBranchScope(
  tenant: Pick<TenantContext, 'accessScope' | 'assignedBranchIds'>,
  branchId: number
): boolean {
  return tenant.accessScope === 'all_branches' || tenant.assignedBranchIds.includes(branchId);
}

function metaFrom(req: Request, res: Response) {
  return {
    requestId: String(res.locals.requestId ?? ''),
    ipAddress: req.ip || req.socket.remoteAddress || null,
  };
}

/**
 * Verifies live active workspace, organization status, membership status,
 * loads live DB permissions & assigned branch scope, and rejects client
 * organization_id spoofing.
 */
export function createRequireActiveWorkspaceMiddleware(db: BizFlowDb | null) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!db) {
      res.status(503).json({
        error: 'Layanan tenant belum terhubung ke database Oracle MySQL 8.4 LTS.',
        code: 'DATABASE_NOT_CONFIGURED',
      });
      return;
    }

    const auth = res.locals.auth;
    if (!auth) {
      res.status(401).json({
        error: 'Sesi tidak valid atau belum terautentikasi.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }

    if (!auth.activeOrgId) {
      res.status(403).json({
        error: 'Tidak ada workspace aktif pada sesi ini. Pilih workspace terlebih dahulu.',
        code: 'NO_ACTIVE_WORKSPACE',
      });
      return;
    }

    try {
      const [row] = await db
        .select({
          organizationId: organizations.id,
          organizationName: organizations.name,
          organizationSlug: organizations.slug,
          organizationStatus: organizations.status,
          memberId: organizationMembers.id,
          roleId: organizationMembers.roleId,
          roleCode: roles.code,
          roleName: roles.name,
          membershipStatus: organizationMembers.status,
          accessScope: organizationMembers.accessScope,
        })
        .from(organizationMembers)
        .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
        .innerJoin(
          roles,
          and(
            eq(roles.organizationId, organizationMembers.organizationId),
            eq(roles.id, organizationMembers.roleId)
          )
        )
        .where(
          and(
            eq(organizationMembers.organizationId, auth.activeOrgId),
            eq(organizationMembers.userId, auth.user.id)
          )
        )
        .limit(1);

      if (!row || row.membershipStatus !== 'active' || row.organizationStatus !== 'active') {
        await db
          .update(userSessions)
          .set({ activeOrgId: null, lastSeenAt: new Date() })
          .where(and(eq(userSessions.id, auth.sessionId), eq(userSessions.userId, auth.user.id)));

        const code = !row
          ? 'WORKSPACE_ACCESS_REVOKED'
          : row.organizationStatus !== 'active'
            ? 'ORGANIZATION_INACTIVE'
            : 'MEMBERSHIP_INACTIVE';

        res.status(403).json({
          error: 'Akses ke workspace aktif tidak valid atau telah dinonaktifkan.',
          code,
        });
        return;
      }

      // Check for client-side organization_id spoofing against verified session org
      const spoof = detectOrganizationSpoofing(req, row.organizationId);
      if (spoof.spoofed) {
        const meta = metaFrom(req, res);
        await writeAuditLog(db, {
          organizationId: row.organizationId,
          memberId: row.memberId,
          action: 'tenant.spoofing_blocked',
          entityType: 'organization',
          entityId: row.organizationId,
          result: 'denied',
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: {
            source: spoof.source ?? 'unknown',
            suppliedValue: spoof.suppliedValue ?? '',
            activeOrgId: row.organizationId,
          },
        });
        res.status(403).json({
          error: 'Parameter organization_id dari client ditolak karena tidak cocok dengan sesi server.',
          code: 'TENANT_SPOOFING_BLOCKED',
        });
        return;
      }

      // Load live permissions from DB scoped strictly to active organization + role
      const permRows = await db
        .select({ code: permissions.code })
        .from(rolePermissions)
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(
          and(
            eq(rolePermissions.organizationId, row.organizationId),
            eq(rolePermissions.roleId, row.roleId)
          )
        );

      const permissionSet = new Set(permRows.map((p) => p.code));

      // Load assigned branch IDs only when membership uses assigned_branches scope
      let assignedBranchIds: number[] = [];
      if (row.accessScope === 'assigned_branches') {
        const bRows = await db
          .select({ branchId: branchMemberships.branchId })
          .from(branchMemberships)
          .where(
            and(
              eq(branchMemberships.organizationId, row.organizationId),
              eq(branchMemberships.memberId, row.memberId)
            )
          );
        assignedBranchIds = bRows.map((b) => b.branchId);
      }

      const roleCode = row.roleCode as RoleCode;
      res.locals.tenant = {
        organizationId: row.organizationId,
        organizationName: row.organizationName,
        organizationSlug: row.organizationSlug,
        organizationStatus: 'active',
        memberId: row.memberId,
        userId: auth.user.id,
        roleId: row.roleId,
        roleCode,
        roleName: row.roleName,
        membershipStatus: 'active',
        accessScope: row.accessScope,
        assignedBranchIds,
        permissions: permissionSet,
        isOwner: roleCode === 'OWNER',
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Enforces RBAC permission check on the active tenant context (deny-by-default).
 */
export function createRequirePermissionMiddleware(db: BizFlowDb | null, permissionCode: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const tenant = res.locals.tenant;
    if (!tenant) {
      res.status(403).json({
        error: 'Konteks workspace aktif belum terverifikasi.',
        code: 'NO_ACTIVE_WORKSPACE',
      });
      return;
    }

    if (!hasTenantPermission(tenant, permissionCode)) {
      if (db) {
        const meta = metaFrom(req, res);
        await writeAuditLog(db, {
          organizationId: tenant.organizationId,
          memberId: tenant.memberId,
          action: 'permission.denied',
          entityType: 'permission',
          entityId: permissionCode,
          result: 'denied',
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: {
            requiredPermission: permissionCode,
            roleCode: tenant.roleCode,
            method: req.method,
            path: req.originalUrl.slice(0, 120),
          },
        });
      }
      res.status(403).json({
        error: `Role ${tenant.roleCode} tidak memiliki izin (${permissionCode}).`,
        code: 'PERMISSION_DENIED',
      });
      return;
    }

    next();
  };
}

/**
 * Verifies branch ownership inside the active tenant (returning 404 for missing
 * or cross-tenant branch IDs) AND enforces branch assignment scope (403).
 */
export function createRequireBranchAccessMiddleware(
  db: BizFlowDb | null,
  paramName = 'branchId'
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!db) {
      res.status(503).json({
        error: 'Layanan tenant belum terhubung ke database Oracle MySQL 8.4 LTS.',
        code: 'DATABASE_NOT_CONFIGURED',
      });
      return;
    }

    const tenant = res.locals.tenant;
    if (!tenant) {
      res.status(403).json({
        error: 'Konteks workspace aktif belum terverifikasi.',
        code: 'NO_ACTIVE_WORKSPACE',
      });
      return;
    }

    const rawId = Number(req.params[paramName]);
    if (!Number.isInteger(rawId) || rawId <= 0) {
      res.status(400).json({
        error: `${paramName} tidak valid.`,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const [branch] = await db
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, rawId), eq(branches.organizationId, tenant.organizationId)))
        .limit(1);

      // Return 404 for both non-existent and cross-tenant IDs (prevent enumeration)
      if (!branch) {
        res.status(404).json({
          error: 'Cabang tidak ditemukan.',
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      if (!hasTenantBranchScope(tenant, branch.id)) {
        const meta = metaFrom(req, res);
        await writeAuditLog(db, {
          organizationId: tenant.organizationId,
          memberId: tenant.memberId,
          branchId: branch.id,
          action: 'branch.access_denied',
          entityType: 'branch',
          entityId: branch.id,
          result: 'denied',
          requestId: meta.requestId,
          ipAddress: meta.ipAddress,
          metadata: {
            branchId: branch.id,
            accessScope: tenant.accessScope,
          },
        });
        res.status(403).json({
          error: 'Anda tidak memiliki akses ke cabang ini.',
          code: 'BRANCH_SCOPE_DENIED',
        });
        return;
      }

      res.locals.targetBranchId = branch.id;
      next();
    } catch (err) {
      next(err);
    }
  };
}
