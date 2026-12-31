import { and, asc, eq } from 'drizzle-orm';
import { ROLE_PERMISSION_MATRIX } from '../../../core/accessControl';
import type { RoleCode } from '../../../core/types';
import type { BizFlowDb } from '../../../db/client';
import {
  businessTypes,
  organizationMembers,
  organizations,
  permissions,
  rolePermissions,
  roles,
  userSessions,
} from '../../../db/schema';
import { writeAuditLog } from '../audit/auditService';
import type { CreateOrganizationInput } from './orgValidators';

export class OrgServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'OrgServiceError';
  }
}

export interface OrgRequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
}

export const DEFAULT_ORGANIZATION_ROLES: ReadonlyArray<{
  code: RoleCode;
  name: string;
  description: string;
}> = [
  { code: 'OWNER', name: 'Pemilik', description: 'Akses penuh organisasi termasuk kepemilikan.' },
  { code: 'ADMIN', name: 'Administrator', description: 'Pengelolaan tim, cabang, modul, dan operasional.' },
  { code: 'MANAGER', name: 'Manajer', description: 'Pengelolaan operasional harian dan laporan penjualan.' },
  { code: 'SUPERVISOR', name: 'Supervisor', description: 'Pengawasan transaksi, stok, dan cabang.' },
  { code: 'STAFF', name: 'Staf', description: 'Akses operasional dasar penjualan dan katalog.' },
  { code: 'ACCOUNTANT', name: 'Akuntan', description: 'Pengelolaan pembayaran dan laporan keuangan.' },
  { code: 'AUDITOR', name: 'Auditor', description: 'Akses baca penuh termasuk audit log organisasi.' },
  { code: 'VIEWER', name: 'Peninjau', description: 'Akses baca terbatas pada dashboard dan penjualan.' },
];

export interface WorkspaceSummary {
  organizationId: number;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'archived';
  businessTypeCode: string;
  businessTypeName: string;
  businessScale: 'micro' | 'small' | 'medium' | 'enterprise';
  countryCode: string;
  currencyCode: string;
  defaultTaxRate: string;
  timezone: string;
  memberId: number;
  membershipStatus: 'invited' | 'active' | 'suspended' | 'removed';
  accessScope: 'all_branches' | 'assigned_branches';
  roleCode: string;
  roleName: string;
  isActiveWorkspace: boolean;
}

export interface CreatedOrganizationResult {
  organization: {
    id: number;
    name: string;
    slug: string;
    description: string | null;
    primaryBusinessTypeCode: string;
    businessScale: 'micro' | 'small' | 'medium' | 'enterprise';
    countryCode: string;
    currencyCode: string;
    defaultTaxRate: string;
    timezone: string;
    status: 'active';
    onboardingStep: string;
  };
  membership: {
    id: number;
    roleCode: 'OWNER';
    accessScope: 'all_branches';
    status: 'active';
  };
  rolesSeeded: number;
  rolePermissionsSeeded: number;
  activeOrgId: number;
  auditLogId: number;
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { errno?: number; code?: string; cause?: { errno?: number; code?: string } };
  const errno = e.errno ?? e.cause?.errno;
  const code = e.code ?? e.cause?.code;
  return errno === 1062 || code === 'ER_DUP_ENTRY';
}

export class OrganizationService {
  constructor(private readonly db: BizFlowDb) {}

  /**
   * Registers a new tenant organization inside one atomic database transaction:
   * 1. Verifies the business type exists and is active.
   * 2. Inserts the organization record (409 on duplicate slug).
   * 3. Seeds the 8 default system roles scoped to this organization.
   * 4. Maps global seeded permissions onto each role using ROLE_PERMISSION_MATRIX.
   * 5. Assigns the creator as active OWNER with all_branches scope.
   * 6. Sets user_sessions.active_org_id on the caller's verified session.
   * 7. Appends an audit_logs entry ('organization.created') in the same transaction.
   *
   * Optional `faultHook` is strictly for automated rollback integration tests
   * and is never exposed through any HTTP endpoint.
   */
  async createOrganization(
    userId: number,
    sessionId: number,
    input: CreateOrganizationInput,
    meta: OrgRequestMeta = {},
    faultHook?: () => Promise<void> | void
  ): Promise<CreatedOrganizationResult> {
    const now = new Date();

    try {
      return await this.db.transaction(async (tx) => {
        const [bizType] = await tx
          .select({
            id: businessTypes.id,
            code: businessTypes.code,
            isActive: businessTypes.isActive,
          })
          .from(businessTypes)
          .where(eq(businessTypes.code, input.primaryBusinessTypeCode))
          .limit(1);

        if (!bizType || bizType.isActive !== 1) {
          throw new OrgServiceError(
            400,
            'INVALID_BUSINESS_TYPE',
            'Jenis usaha tidak ditemukan atau tidak aktif.'
          );
        }

        const [orgInsert] = await tx.insert(organizations).values({
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          primaryBusinessTypeId: bizType.id,
          businessScale: input.businessScale,
          countryCode: input.countryCode,
          currencyCode: input.currencyCode,
          defaultTaxRate: input.defaultTaxRate,
          timezone: input.timezone,
          status: 'active',
          onboardingStep: 'organization_details',
          createdByUserId: userId,
          createdAt: now,
          updatedAt: now,
        });
        const orgId = Number(orgInsert.insertId);

        // Seed 8 tenant-scoped default roles
        const roleIdByCode = new Map<RoleCode, number>();
        for (const def of DEFAULT_ORGANIZATION_ROLES) {
          const [roleInsert] = await tx.insert(roles).values({
            organizationId: orgId,
            code: def.code,
            name: def.name,
            isSystem: 1,
            description: def.description,
            createdAt: now,
          });
          roleIdByCode.set(def.code, Number(roleInsert.insertId));
        }

        // Load global permissions catalogue (fail & rollback if unseeded)
        const allPermissions = await tx
          .select({
            id: permissions.id,
            code: permissions.code,
          })
          .from(permissions);

        if (allPermissions.length === 0) {
          throw new OrgServiceError(
            500,
            'PERMISSIONS_NOT_SEEDED',
            'Katalog permission global belum di-seed. Pembuatan organisasi dibatalkan.'
          );
        }

        const permIdByCode = new Map<string, number>();
        for (const p of allPermissions) {
          permIdByCode.set(p.code, p.id);
        }

        const rolePermRows: Array<{
          organizationId: number;
          roleId: number;
          permissionId: number;
          createdAt: Date;
        }> = [];

        for (const def of DEFAULT_ORGANIZATION_ROLES) {
          const roleId = roleIdByCode.get(def.code)!;
          const matrixCodes = ROLE_PERMISSION_MATRIX[def.code] ?? [];
          if (matrixCodes.includes('*')) {
            for (const p of allPermissions) {
              rolePermRows.push({
                organizationId: orgId,
                roleId,
                permissionId: p.id,
                createdAt: now,
              });
            }
          } else {
            const seen = new Set<number>();
            for (const code of matrixCodes) {
              const permId = permIdByCode.get(code);
              if (permId && !seen.has(permId)) {
                seen.add(permId);
                rolePermRows.push({
                  organizationId: orgId,
                  roleId,
                  permissionId: permId,
                  createdAt: now,
                });
              }
            }
          }
        }

        if (rolePermRows.length > 0) {
          await tx.insert(rolePermissions).values(rolePermRows);
        }

        // Assign creator as active OWNER with all_branches scope
        const ownerRoleId = roleIdByCode.get('OWNER')!;
        const [memberInsert] = await tx.insert(organizationMembers).values({
          organizationId: orgId,
          userId,
          roleId: ownerRoleId,
          memberType: 'employee',
          accessScope: 'all_branches',
          status: 'active',
          joinedAt: now,
          createdAt: now,
          updatedAt: now,
        });
        const memberId = Number(memberInsert.insertId);

        // Update session active workspace on server side only
        await tx
          .update(userSessions)
          .set({ activeOrgId: orgId, lastSeenAt: now })
          .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)));

        if (faultHook) {
          await faultHook();
        }

        const auditLogId = await writeAuditLog(tx, {
          organizationId: orgId,
          memberId,
          action: 'organization.created',
          entityType: 'organization',
          entityId: orgId,
          result: 'success',
          requestId: meta.requestId ?? null,
          ipAddress: meta.ipAddress ?? null,
          metadata: {
            slug: input.slug,
            businessTypeCode: bizType.code,
            businessScale: input.businessScale,
            rolesSeeded: DEFAULT_ORGANIZATION_ROLES.length,
            rolePermissionsSeeded: rolePermRows.length,
            assignedRoleCode: 'OWNER',
          },
        });

        return {
          organization: {
            id: orgId,
            name: input.name,
            slug: input.slug,
            description: input.description ?? null,
            primaryBusinessTypeCode: bizType.code,
            businessScale: input.businessScale,
            countryCode: input.countryCode,
            currencyCode: input.currencyCode,
            defaultTaxRate: input.defaultTaxRate,
            timezone: input.timezone,
            status: 'active',
            onboardingStep: 'organization_details',
          },
          membership: {
            id: memberId,
            roleCode: 'OWNER',
            accessScope: 'all_branches',
            status: 'active',
          },
          rolesSeeded: DEFAULT_ORGANIZATION_ROLES.length,
          rolePermissionsSeeded: rolePermRows.length,
          activeOrgId: orgId,
          auditLogId,
        };
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new OrgServiceError(
          409,
          'SLUG_ALREADY_TAKEN',
          'Slug organisasi sudah digunakan. Silakan pilih slug lain.'
        );
      }
      throw err;
    }
  }

  /**
   * Lists all organizations where the authenticated user currently holds an active membership
   * inside an active organization.
   */
  async listWorkspaces(userId: number, currentActiveOrgId: number | null): Promise<WorkspaceSummary[]> {
    const rows = await this.db
      .select({
        organizationId: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        status: organizations.status,
        businessTypeCode: businessTypes.code,
        businessTypeName: businessTypes.name,
        businessScale: organizations.businessScale,
        countryCode: organizations.countryCode,
        currencyCode: organizations.currencyCode,
        defaultTaxRate: organizations.defaultTaxRate,
        timezone: organizations.timezone,
        memberId: organizationMembers.id,
        membershipStatus: organizationMembers.status,
        accessScope: organizationMembers.accessScope,
        roleCode: roles.code,
        roleName: roles.name,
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
      .innerJoin(businessTypes, eq(organizations.primaryBusinessTypeId, businessTypes.id))
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.status, 'active'),
          eq(organizations.status, 'active')
        )
      )
      .orderBy(asc(organizations.id));

    return rows.map((row) => ({
      organizationId: row.organizationId,
      name: row.name,
      slug: row.slug,
      status: row.status,
      businessTypeCode: row.businessTypeCode,
      businessTypeName: row.businessTypeName,
      businessScale: row.businessScale,
      countryCode: row.countryCode,
      currencyCode: row.currencyCode,
      defaultTaxRate: String(row.defaultTaxRate),
      timezone: row.timezone,
      memberId: row.memberId,
      membershipStatus: row.membershipStatus,
      accessScope: row.accessScope,
      roleCode: row.roleCode,
      roleName: row.roleName,
      isActiveWorkspace: currentActiveOrgId === row.organizationId,
    }));
  }

  /**
   * Returns the live-verified active workspace for this session.
   * If active_org_id points to a workspace whose membership or organization is no longer active,
   * clears user_sessions.active_org_id and throws 403 WORKSPACE_ACCESS_REVOKED.
   */
  async getCurrentWorkspace(
    userId: number,
    sessionId: number,
    activeOrgId: number | null
  ): Promise<WorkspaceSummary | null> {
    if (!activeOrgId) {
      return null;
    }

    const [row] = await this.db
      .select({
        organizationId: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        status: organizations.status,
        businessTypeCode: businessTypes.code,
        businessTypeName: businessTypes.name,
        businessScale: organizations.businessScale,
        countryCode: organizations.countryCode,
        currencyCode: organizations.currencyCode,
        defaultTaxRate: organizations.defaultTaxRate,
        timezone: organizations.timezone,
        memberId: organizationMembers.id,
        membershipStatus: organizationMembers.status,
        accessScope: organizationMembers.accessScope,
        roleCode: roles.code,
        roleName: roles.name,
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
      .innerJoin(businessTypes, eq(organizations.primaryBusinessTypeId, businessTypes.id))
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.organizationId, activeOrgId)
        )
      )
      .limit(1);

    if (!row || row.membershipStatus !== 'active' || row.status !== 'active') {
      await this.db
        .update(userSessions)
        .set({ activeOrgId: null, lastSeenAt: new Date() })
        .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)));

      throw new OrgServiceError(
        403,
        'WORKSPACE_ACCESS_REVOKED',
        'Akses ke workspace aktif telah dicabut atau organisasi tidak aktif. Silakan pilih workspace lain.'
      );
    }

    return {
      organizationId: row.organizationId,
      name: row.name,
      slug: row.slug,
      status: row.status,
      businessTypeCode: row.businessTypeCode,
      businessTypeName: row.businessTypeName,
      businessScale: row.businessScale,
      countryCode: row.countryCode,
      currencyCode: row.currencyCode,
      defaultTaxRate: String(row.defaultTaxRate),
      timezone: row.timezone,
      memberId: row.memberId,
      membershipStatus: row.membershipStatus,
      accessScope: row.accessScope,
      roleCode: row.roleCode,
      roleName: row.roleName,
      isActiveWorkspace: true,
    };
  }

  /**
   * Switches the caller's server-side session active_org_id after verifying
   * live membership and active organization status in MySQL.
   */
  async switchWorkspace(
    userId: number,
    sessionId: number,
    previousActiveOrgId: number | null,
    targetOrgId: number,
    meta: OrgRequestMeta = {}
  ): Promise<WorkspaceSummary> {
    const [row] = await this.db
      .select({
        organizationId: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        status: organizations.status,
        businessTypeCode: businessTypes.code,
        businessTypeName: businessTypes.name,
        businessScale: organizations.businessScale,
        countryCode: organizations.countryCode,
        currencyCode: organizations.currencyCode,
        defaultTaxRate: organizations.defaultTaxRate,
        timezone: organizations.timezone,
        memberId: organizationMembers.id,
        membershipStatus: organizationMembers.status,
        accessScope: organizationMembers.accessScope,
        roleCode: roles.code,
        roleName: roles.name,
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
      .innerJoin(businessTypes, eq(organizations.primaryBusinessTypeId, businessTypes.id))
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.organizationId, targetOrgId)
        )
      )
      .limit(1);

    if (!row) {
      throw new OrgServiceError(
        403,
        'WORKSPACE_ACCESS_DENIED',
        'Anda tidak memiliki akses ke workspace tersebut.'
      );
    }

    if (row.membershipStatus !== 'active') {
      await writeAuditLog(this.db, {
        organizationId: targetOrgId,
        memberId: row.memberId,
        action: 'workspace.switched',
        entityType: 'organization',
        entityId: targetOrgId,
        result: 'denied',
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        metadata: {
          reason: 'MEMBERSHIP_INACTIVE',
          membershipStatus: row.membershipStatus,
        },
      });
      throw new OrgServiceError(
        403,
        'MEMBERSHIP_INACTIVE',
        'Keanggotaan Anda pada workspace tersebut tidak aktif.'
      );
    }

    if (row.status !== 'active') {
      await writeAuditLog(this.db, {
        organizationId: targetOrgId,
        memberId: row.memberId,
        action: 'workspace.switched',
        entityType: 'organization',
        entityId: targetOrgId,
        result: 'denied',
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        metadata: {
          reason: 'ORGANIZATION_INACTIVE',
          organizationStatus: row.status,
        },
      });
      throw new OrgServiceError(
        403,
        'ORGANIZATION_INACTIVE',
        'Organisasi sedang tidak aktif dan tidak dapat dipilih sebagai workspace.'
      );
    }

    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({ activeOrgId: targetOrgId, lastSeenAt: now })
        .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId)));

      await writeAuditLog(tx, {
        organizationId: targetOrgId,
        memberId: row.memberId,
        action: 'workspace.switched',
        entityType: 'organization',
        entityId: targetOrgId,
        result: 'success',
        requestId: meta.requestId ?? null,
        ipAddress: meta.ipAddress ?? null,
        metadata: {
          previousActiveOrgId,
          nextActiveOrgId: targetOrgId,
          roleCode: row.roleCode,
        },
      });
    });

    return {
      organizationId: row.organizationId,
      name: row.name,
      slug: row.slug,
      status: row.status,
      businessTypeCode: row.businessTypeCode,
      businessTypeName: row.businessTypeName,
      businessScale: row.businessScale,
      countryCode: row.countryCode,
      currencyCode: row.currencyCode,
      defaultTaxRate: String(row.defaultTaxRate),
      timezone: row.timezone,
      memberId: row.memberId,
      membershipStatus: row.membershipStatus,
      accessScope: row.accessScope,
      roleCode: row.roleCode,
      roleName: row.roleName,
      isActiveWorkspace: true,
    };
  }
}
