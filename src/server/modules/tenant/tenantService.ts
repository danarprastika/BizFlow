import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { canModifyMemberRole } from '../../../core/accessControl';
import type { RoleCode } from '../../../core/types';
import type { BizFlowDb } from '../../../db/client';
import {
  auditLogs,
  branches,
  branchMemberships,
  organizationMembers,
  permissions,
  rolePermissions,
  roles,
  users,
} from '../../../db/schema';
import { type AuditLogEntry, writeAuditLog } from '../audit/auditService';
import type { TenantContext, TenantRequestMeta } from './tenantTypes';
import type {
  CreateBranchInput,
  UpdateBranchInput,
  UpdateMemberBranchesInput,
} from './tenantValidators';

export class TenantServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'TenantServiceError';
  }
}

export interface BranchSummary {
  id: number;
  organizationId: number;
  code: string;
  name: string;
  address: string | null;
  status: 'active' | 'inactive' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface TenantRoleSummary {
  id: number;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface TenantMemberSummary {
  memberId: number;
  userId: number;
  email: string;
  fullName: string;
  roleId: number;
  roleCode: string;
  roleName: string;
  memberType: 'employee' | 'contractor' | 'external_observer';
  accessScope: 'all_branches' | 'assigned_branches';
  status: 'invited' | 'active' | 'suspended' | 'removed';
  assignedBranchIds: number[];
  joinedAt: string | null;
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { errno?: number; code?: string; cause?: { errno?: number; code?: string } };
  const errno = e.errno ?? e.cause?.errno;
  const code = e.code ?? e.cause?.code;
  return errno === 1062 || code === 'ER_DUP_ENTRY';
}

function mapBranch(row: typeof branches.$inferSelect): BranchSummary {
  return {
    id: row.id,
    organizationId: row.organizationId,
    code: row.code,
    name: row.name,
    address: row.address ?? null,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class TenantService {
  constructor(private readonly db: BizFlowDb) {}

  /**
   * Lists branches strictly within the caller's active organization and branch scope.
   */
  async listBranches(tenant: TenantContext): Promise<BranchSummary[]> {
    if (tenant.accessScope === 'assigned_branches' && tenant.assignedBranchIds.length === 0) {
      return [];
    }

    const whereClause =
      tenant.accessScope === 'all_branches'
        ? eq(branches.organizationId, tenant.organizationId)
        : and(
            eq(branches.organizationId, tenant.organizationId),
            inArray(branches.id, tenant.assignedBranchIds)
          );

    const rows = await this.db
      .select()
      .from(branches)
      .where(whereClause)
      .orderBy(asc(branches.id));

    return rows.map(mapBranch);
  }

  /**
   * Reads a single branch strictly inside active organization (404 if missing/cross-tenant).
   */
  async getBranch(tenant: TenantContext, branchId: number): Promise<BranchSummary> {
    const [row] = await this.db
      .select()
      .from(branches)
      .where(and(eq(branches.organizationId, tenant.organizationId), eq(branches.id, branchId)))
      .limit(1);

    if (!row) {
      throw new TenantServiceError(404, 'BRANCH_NOT_FOUND', 'Cabang tidak ditemukan.');
    }

    return mapBranch(row);
  }

  /**
   * Creates a new branch atomically within the active organization with audit logging.
   */
  async createBranch(
    tenant: TenantContext,
    input: CreateBranchInput,
    meta: TenantRequestMeta = {}
  ): Promise<BranchSummary> {
    const now = new Date();
    try {
      return await this.db.transaction(async (tx) => {
        const [inserted] = await tx.insert(branches).values({
          organizationId: tenant.organizationId,
          code: input.code,
          name: input.name,
          address: input.address ?? null,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        });
        const branchId = Number(inserted.insertId);

        const [created] = await tx
          .select()
          .from(branches)
          .where(
            and(eq(branches.organizationId, tenant.organizationId), eq(branches.id, branchId))
          )
          .limit(1);

        await writeAuditLog(tx, {
          organizationId: tenant.organizationId,
          memberId: tenant.memberId,
          branchId,
          action: 'branch.created',
          entityType: 'branch',
          entityId: branchId,
          result: 'success',
          requestId: meta.requestId ?? null,
          ipAddress: meta.ipAddress ?? null,
          metadata: { code: input.code, name: input.name },
        });

        return mapBranch(created);
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new TenantServiceError(
          409,
          'BRANCH_CODE_EXISTS',
          'Kode cabang sudah digunakan di organisasi ini.'
        );
      }
      throw err;
    }
  }

  /**
   * Updates a branch strictly scoped by (organization_id, branch_id) with audit logging.
   */
  async updateBranch(
    tenant: TenantContext,
    branchId: number,
    input: UpdateBranchInput,
    meta: TenantRequestMeta = {}
  ): Promise<BranchSummary> {
    const now = new Date();
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.organizationId, tenant.organizationId), eq(branches.id, branchId)))
        .limit(1);

      if (!existing) {
        throw new TenantServiceError(404, 'BRANCH_NOT_FOUND', 'Cabang tidak ditemukan.');
      }

      const patch: Partial<typeof branches.$inferInsert> = { updatedAt: now };
      if (input.name !== undefined) patch.name = input.name;
      if (input.address !== undefined) patch.address = input.address;
      if (input.status !== undefined) patch.status = input.status;

      await tx
        .update(branches)
        .set(patch)
        .where(and(eq(branches.organizationId, tenant.organizationId), eq(branches.id, branchId)));

      const [updated] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.organizationId, tenant.organizationId), eq(branches.id, branchId)))
        .limit(1);

      await writeAuditLog(tx, {
        organizationId: tenant.organizationId,
        memberId: tenant.memberId,
        branchId,
        action: 'branch.updated',
        entityType: 'branch',
        entityId: branchId,
        result: 'success',
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        metadata: {
          updatedFields: Object.keys(patch).filter((k) => k !== 'updatedAt'),
          status: updated.status,
        },
      });

      return mapBranch(updated);
    });
  }

  /**
   * Lists all tenant-scoped roles and their live assigned permission codes.
   */
  async listRoles(tenant: TenantContext): Promise<TenantRoleSummary[]> {
    const roleRows = await this.db
      .select()
      .from(roles)
      .where(eq(roles.organizationId, tenant.organizationId))
      .orderBy(asc(roles.id));

    const rpRows = await this.db
      .select({
        roleId: rolePermissions.roleId,
        permissionCode: permissions.code,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.organizationId, tenant.organizationId));

    const permsByRole = new Map<number, string[]>();
    for (const r of rpRows) {
      const list = permsByRole.get(r.roleId) ?? [];
      list.push(r.permissionCode);
      permsByRole.set(r.roleId, list);
    }

    return roleRows.map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description ?? null,
      isSystem: role.isSystem === 1,
      permissions: (permsByRole.get(role.id) ?? []).sort(),
    }));
  }

  /**
   * Lists members inside the active organization without exposing password hashes or tokens.
   */
  async listMembers(tenant: TenantContext): Promise<TenantMemberSummary[]> {
    const rows = await this.db
      .select({
        memberId: organizationMembers.id,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        roleId: roles.id,
        roleCode: roles.code,
        roleName: roles.name,
        memberType: organizationMembers.memberType,
        accessScope: organizationMembers.accessScope,
        status: organizationMembers.status,
        joinedAt: organizationMembers.joinedAt,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .innerJoin(
        roles,
        and(
          eq(roles.organizationId, organizationMembers.organizationId),
          eq(roles.id, organizationMembers.roleId)
        )
      )
      .where(eq(organizationMembers.organizationId, tenant.organizationId))
      .orderBy(asc(organizationMembers.id));

    const bmRows = await this.db
      .select({
        memberId: branchMemberships.memberId,
        branchId: branchMemberships.branchId,
      })
      .from(branchMemberships)
      .where(eq(branchMemberships.organizationId, tenant.organizationId));

    const branchesByMember = new Map<number, number[]>();
    for (const bm of bmRows) {
      const list = branchesByMember.get(bm.memberId) ?? [];
      list.push(bm.branchId);
      branchesByMember.set(bm.memberId, list);
    }

    return rows.map((row) => ({
      memberId: row.memberId,
      userId: row.userId,
      email: row.email,
      fullName: row.fullName,
      roleId: row.roleId,
      roleCode: row.roleCode,
      roleName: row.roleName,
      memberType: row.memberType,
      accessScope: row.accessScope,
      status: row.status,
      assignedBranchIds: (branchesByMember.get(row.memberId) ?? []).sort((a, b) => a - b),
      joinedAt: row.joinedAt ? row.joinedAt.toISOString() : null,
    }));
  }

  /**
   * Changes a member's role inside the active organization while protecting OWNER
   * from unauthorized demotion, modification, or escalation.
   */
  async updateMemberRole(
    tenant: TenantContext,
    targetMemberId: number,
    nextRoleCode: RoleCode,
    meta: TenantRequestMeta = {}
  ): Promise<{ memberId: number; previousRoleCode: string; roleCode: string }> {
    return this.db.transaction(async (tx) => {
      const [target] = await tx
        .select({
          memberId: organizationMembers.id,
          currentRoleCode: roles.code,
        })
        .from(organizationMembers)
        .innerJoin(
          roles,
          and(
            eq(roles.organizationId, organizationMembers.organizationId),
            eq(roles.id, organizationMembers.roleId)
          )
        )
        .where(
          and(
            eq(organizationMembers.organizationId, tenant.organizationId),
            eq(organizationMembers.id, targetMemberId)
          )
        )
        .limit(1);

      // Return 404 for both missing and cross-tenant member IDs
      if (!target) {
        throw new TenantServiceError(404, 'MEMBER_NOT_FOUND', 'Anggota tidak ditemukan.');
      }

      const guard = canModifyMemberRole(
        tenant.roleCode,
        target.currentRoleCode as RoleCode,
        nextRoleCode
      );
      if (!guard.allowed) {
        await writeAuditLog(tx, {
          organizationId: tenant.organizationId,
          memberId: tenant.memberId,
          action: 'member.role_update_denied',
          entityType: 'organization_member',
          entityId: targetMemberId,
          result: 'denied',
          requestId: meta.requestId ?? null,
          ipAddress: meta.ipAddress ?? null,
          metadata: {
            targetMemberId,
            actorRoleCode: tenant.roleCode,
            currentRoleCode: target.currentRoleCode,
            requestedRoleCode: nextRoleCode,
          },
        });
        throw new TenantServiceError(403, 'OWNER_PROTECTED', guard.reason);
      }

      const [nextRole] = await tx
        .select({ id: roles.id, code: roles.code })
        .from(roles)
        .where(
          and(eq(roles.organizationId, tenant.organizationId), eq(roles.code, nextRoleCode))
        )
        .limit(1);

      if (!nextRole) {
        throw new TenantServiceError(400, 'INVALID_ROLE', 'Role tidak tersedia di organisasi ini.');
      }

      await tx
        .update(organizationMembers)
        .set({ roleId: nextRole.id, updatedAt: new Date() })
        .where(
          and(
            eq(organizationMembers.organizationId, tenant.organizationId),
            eq(organizationMembers.id, targetMemberId)
          )
        );

      await writeAuditLog(tx, {
        organizationId: tenant.organizationId,
        memberId: tenant.memberId,
        action: 'member.role_updated',
        entityType: 'organization_member',
        entityId: targetMemberId,
        result: 'success',
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        metadata: {
          targetMemberId,
          previousRoleCode: target.currentRoleCode,
          nextRoleCode: nextRole.code,
        },
      });

      return {
        memberId: targetMemberId,
        previousRoleCode: target.currentRoleCode,
        roleCode: nextRole.code,
      };
    });
  }

  /**
   * Updates a member's accessScope and assigned branches inside the active organization.
   * Rejects any cross-tenant branch ID with 404 before mutating state.
   */
  async updateMemberBranchScope(
    tenant: TenantContext,
    targetMemberId: number,
    input: UpdateMemberBranchesInput,
    meta: TenantRequestMeta = {}
  ): Promise<{ memberId: number; accessScope: string; assignedBranchIds: number[] }> {
    return this.db.transaction(async (tx) => {
      const [target] = await tx
        .select({
          memberId: organizationMembers.id,
          roleCode: roles.code,
        })
        .from(organizationMembers)
        .innerJoin(
          roles,
          and(
            eq(roles.organizationId, organizationMembers.organizationId),
            eq(roles.id, organizationMembers.roleId)
          )
        )
        .where(
          and(
            eq(organizationMembers.organizationId, tenant.organizationId),
            eq(organizationMembers.id, targetMemberId)
          )
        )
        .limit(1);

      if (!target) {
        throw new TenantServiceError(404, 'MEMBER_NOT_FOUND', 'Anggota tidak ditemukan.');
      }

      if (target.roleCode === 'OWNER' && !tenant.isOwner) {
        await writeAuditLog(tx, {
          organizationId: tenant.organizationId,
          memberId: tenant.memberId,
          action: 'member.branch_scope_denied',
          entityType: 'organization_member',
          entityId: targetMemberId,
          result: 'denied',
          requestId: meta.requestId ?? null,
          ipAddress: meta.ipAddress ?? null,
          metadata: { targetMemberId, actorRoleCode: tenant.roleCode },
        });
        throw new TenantServiceError(
          403,
          'OWNER_PROTECTED',
          'Cakupan cabang milik OWNER tidak dapat diubah oleh non-OWNER.'
        );
      }

      let finalBranchIds: number[] = [];
      if (input.accessScope === 'assigned_branches' && input.branchIds.length > 0) {
        const validBranches = await tx
          .select({ id: branches.id })
          .from(branches)
          .where(
            and(
              eq(branches.organizationId, tenant.organizationId),
              inArray(branches.id, input.branchIds)
            )
          );
        if (validBranches.length !== input.branchIds.length) {
          throw new TenantServiceError(
            404,
            'BRANCH_NOT_FOUND',
            'Satu atau lebih cabang tidak ditemukan pada organisasi aktif.'
          );
        }
        finalBranchIds = input.branchIds;
      }

      await tx
        .update(organizationMembers)
        .set({ accessScope: input.accessScope, updatedAt: new Date() })
        .where(
          and(
            eq(organizationMembers.organizationId, tenant.organizationId),
            eq(organizationMembers.id, targetMemberId)
          )
        );

      await tx
        .delete(branchMemberships)
        .where(
          and(
            eq(branchMemberships.organizationId, tenant.organizationId),
            eq(branchMemberships.memberId, targetMemberId)
          )
        );

      if (input.accessScope === 'assigned_branches' && finalBranchIds.length > 0) {
        const now = new Date();
        await tx.insert(branchMemberships).values(
          finalBranchIds.map((branchId) => ({
            organizationId: tenant.organizationId,
            branchId,
            memberId: targetMemberId,
            createdAt: now,
          }))
        );
      }

      await writeAuditLog(tx, {
        organizationId: tenant.organizationId,
        memberId: tenant.memberId,
        action: 'member.branch_scope_updated',
        entityType: 'organization_member',
        entityId: targetMemberId,
        result: 'success',
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        metadata: {
          targetMemberId,
          accessScope: input.accessScope,
          assignedBranchIds: finalBranchIds,
        },
      });

      return {
        memberId: targetMemberId,
        accessScope: input.accessScope,
        assignedBranchIds: finalBranchIds,
      };
    });
  }

  /**
   * Lists append-only audit logs strictly filtered by active organization and,
   * for assigned_branches members, restricted strictly to their assigned branches.
   */
  async listScopedAuditLogs(
    tenant: TenantContext,
    options: { branchId?: number; limit?: number } = {}
  ): Promise<AuditLogEntry[]> {
    const safeLimit = Math.min(Math.max(Math.trunc(options.limit ?? 50) || 50, 1), 100);

    if (options.branchId !== undefined) {
      const [branch] = await this.db
        .select({ id: branches.id })
        .from(branches)
        .where(
          and(eq(branches.organizationId, tenant.organizationId), eq(branches.id, options.branchId))
        )
        .limit(1);

      if (!branch) {
        throw new TenantServiceError(404, 'BRANCH_NOT_FOUND', 'Cabang tidak ditemukan.');
      }

      if (
        tenant.accessScope === 'assigned_branches' &&
        !tenant.assignedBranchIds.includes(branch.id)
      ) {
        throw new TenantServiceError(
          403,
          'BRANCH_SCOPE_DENIED',
          'Anda tidak memiliki akses audit untuk cabang ini.'
        );
      }
    } else if (
      tenant.accessScope === 'assigned_branches' &&
      tenant.assignedBranchIds.length === 0
    ) {
      return [];
    }

    const whereClause =
      options.branchId !== undefined
        ? and(
            eq(auditLogs.organizationId, tenant.organizationId),
            eq(auditLogs.branchId, options.branchId)
          )
        : tenant.accessScope === 'assigned_branches'
          ? and(
              eq(auditLogs.organizationId, tenant.organizationId),
              inArray(auditLogs.branchId, tenant.assignedBranchIds)
            )
          : eq(auditLogs.organizationId, tenant.organizationId);

    const rows = await this.db
      .select()
      .from(auditLogs)
      .where(whereClause)
      .orderBy(desc(auditLogs.id))
      .limit(safeLimit);

    return rows.map((row) => ({
      id: row.id,
      organizationId: row.organizationId,
      memberId: row.memberId ?? null,
      branchId: row.branchId ?? null,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId ?? null,
      result: row.result,
      requestId: row.requestId ?? null,
      ipAddress: row.ipAddress ?? null,
      metadata:
        row.metadataJson && typeof row.metadataJson === 'object' && !Array.isArray(row.metadataJson)
          ? (row.metadataJson as Record<string, unknown>)
          : {},
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
