import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  datetime,
  decimal,
  foreignKey,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  tinyint,
  uniqueIndex,
  varchar,
  type AnyMySqlColumn,
} from 'drizzle-orm/mysql-core';

/**
 * BizFlow SaaS — Drizzle ORM Schema mirroring database/schema_mysql_v2.sql verbatim.
 * Invariants:
 *   - 32 tables
 *   - 28 composite tenant foreign keys (leading with organization_id)
 *   - 10 CHECK constraints
 *   - 6 approved ON DELETE RESTRICT corrections
 *
 * NOTE: database/schema_mysql_v2.sql remains the authoritative audited DDL blueprint.
 * Do NOT modify tables, FKs, or constraints here without a documented SQL migration.
 */

// -----------------------------------------------------------------------------
// 1. GLOBAL CATALOGUES (5 tables)
// -----------------------------------------------------------------------------

export const businessTypes = mysqlTable(
  'business_types',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    isActive: tinyint('is_active').notNull().default(1),
    sortOrder: int('sort_order').notNull().default(0),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [uniqueIndex('uq_business_types_code').on(t.code)]
);

export const modules = mysqlTable(
  'modules',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    scope: mysqlEnum('scope', ['CORE', 'BUSINESS', 'PLATFORM']).notNull().default('BUSINESS'),
    isCore: tinyint('is_core').notNull().default(0),
    isAvailable: tinyint('is_available').notNull().default(1),
    sortOrder: int('sort_order').notNull().default(0),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [uniqueIndex('uq_modules_code').on(t.code)]
);

export const moduleDependencies = mysqlTable(
  'module_dependencies',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    moduleId: bigint('module_id', { mode: 'number', unsigned: true }).notNull(),
    dependsOnModuleId: bigint('depends_on_module_id', { mode: 'number', unsigned: true }).notNull(),
    isRequired: tinyint('is_required').notNull().default(1),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_module_deps').on(t.moduleId, t.dependsOnModuleId),
    check('chk_module_dep_not_self', sql`${t.moduleId} <> ${t.dependsOnModuleId}`),
    foreignKey({
      name: 'fk_mod_dep_module',
      columns: [t.moduleId],
      foreignColumns: [modules.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_mod_dep_target',
      columns: [t.dependsOnModuleId],
      foreignColumns: [modules.id],
    }).onDelete('restrict'),
  ]
);

export const businessTypeModulePresets = mysqlTable(
  'business_type_module_presets',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    businessTypeId: bigint('business_type_id', { mode: 'number', unsigned: true }).notNull(),
    moduleId: bigint('module_id', { mode: 'number', unsigned: true }).notNull(),
    defaultEnabled: tinyint('default_enabled').notNull().default(1),
    sortOrder: int('sort_order').notNull().default(0),
  },
  (t) => [
    uniqueIndex('uq_bt_module_preset').on(t.businessTypeId, t.moduleId),
    foreignKey({
      name: 'fk_btmp_business_type',
      columns: [t.businessTypeId],
      foreignColumns: [businessTypes.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_btmp_module',
      columns: [t.moduleId],
      foreignColumns: [modules.id],
    }).onDelete('cascade'),
  ]
);

export const permissions = mysqlTable(
  'permissions',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    code: varchar('code', { length: 100 }).notNull(),
    moduleCode: varchar('module_code', { length: 50 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    description: varchar('description', { length: 255 }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_permissions_code').on(t.code),
    index('idx_permissions_module').on(t.moduleCode),
  ]
);

// -----------------------------------------------------------------------------
// 2. GLOBAL IDENTITY, SESSIONS & SECURITY TOKENS (5 tables)
// -----------------------------------------------------------------------------

export const users = mysqlTable(
  'users',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    status: mysqlEnum('status', ['pending', 'active', 'disabled']).notNull().default('pending'),
    emailVerifiedAt: datetime('email_verified_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [uniqueIndex('uq_users_email').on(t.email)]
);

export const userSessions = mysqlTable(
  'user_sessions',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    userId: bigint('user_id', { mode: 'number', unsigned: true }).notNull(),
    sessionTokenHash: char('session_token_hash', { length: 64 }).notNull(),
    activeOrgId: bigint('active_org_id', { mode: 'number', unsigned: true }).references(
      (): AnyMySqlColumn => organizations.id,
      { onDelete: 'set null' }
    ),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: varchar('user_agent', { length: 255 }),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 6 }).notNull(),
    revokedAt: datetime('revoked_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    lastSeenAt: datetime('last_seen_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_user_sessions_token').on(t.sessionTokenHash),
    index('idx_user_sessions_user_active').on(t.userId, t.revokedAt, t.expiresAt),
    foreignKey({
      name: 'fk_user_sessions_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
  ]
);

export const passwordResetTokens = mysqlTable(
  'password_reset_tokens',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    userId: bigint('user_id', { mode: 'number', unsigned: true }).notNull(),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 6 }).notNull(),
    usedAt: datetime('used_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_password_reset_token').on(t.tokenHash),
    index('idx_password_reset_user').on(t.userId, t.expiresAt),
    foreignKey({
      name: 'fk_prt_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
  ]
);

export const emailVerificationTokens = mysqlTable(
  'email_verification_tokens',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    userId: bigint('user_id', { mode: 'number', unsigned: true }).notNull(),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 6 }).notNull(),
    verifiedAt: datetime('verified_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_email_verify_token').on(t.tokenHash),
    index('idx_email_verify_user').on(t.userId, t.expiresAt),
    foreignKey({
      name: 'fk_evt_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
  ]
);

export const platformAdmins = mysqlTable(
  'platform_admins',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    userId: bigint('user_id', { mode: 'number', unsigned: true }).notNull(),
    adminLevel: mysqlEnum('admin_level', ['super_admin', 'support_admin', 'ops_readonly'])
      .notNull()
      .default('support_admin'),
    isActive: tinyint('is_active').notNull().default(1),
    grantedAt: datetime('granted_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    revokedAt: datetime('revoked_at', { mode: 'date', fsp: 6 }),
  },
  (t) => [
    uniqueIndex('uq_platform_admins_user').on(t.userId),
    foreignKey({
      name: 'fk_platform_admins_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
  ]
);

// -----------------------------------------------------------------------------
// 3. TENANTS & ONBOARDING STATE (2 tables)
// -----------------------------------------------------------------------------

export const organizations = mysqlTable(
  'organizations',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    name: varchar('name', { length: 150 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull(),
    description: text('description'),
    primaryBusinessTypeId: bigint('primary_business_type_id', {
      mode: 'number',
      unsigned: true,
    }).notNull(),
    businessScale: mysqlEnum('business_scale', ['micro', 'small', 'medium', 'enterprise'])
      .notNull()
      .default('small'),
    countryCode: char('country_code', { length: 2 }).notNull().default('ID'),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('IDR'),
    defaultTaxRate: decimal('default_tax_rate', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Jakarta'),
    status: mysqlEnum('status', ['active', 'suspended', 'archived']).notNull().default('active'),
    onboardingStep: varchar('onboarding_step', { length: 40 })
      .notNull()
      .default('organization_details'),
    onboardingCompletedAt: datetime('onboarding_completed_at', { mode: 'date', fsp: 6 }),
    createdByUserId: bigint('created_by_user_id', { mode: 'number', unsigned: true }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_organizations_slug').on(t.slug),
    index('idx_organizations_status').on(t.status),
    check('chk_org_tax_rate', sql`${t.defaultTaxRate} >= 0.00 AND ${t.defaultTaxRate} <= 100.00`),
    foreignKey({
      name: 'fk_org_business_type',
      columns: [t.primaryBusinessTypeId],
      foreignColumns: [businessTypes.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_org_created_by',
      columns: [t.createdByUserId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
  ]
);

export const organizationModules = mysqlTable(
  'organization_modules',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    moduleId: bigint('module_id', { mode: 'number', unsigned: true }).notNull(),
    isEnabled: tinyint('is_enabled').notNull().default(0),
    settingsJson: json('settings_json'),
    enabledAt: datetime('enabled_at', { mode: 'date', fsp: 6 }),
    disabledAt: datetime('disabled_at', { mode: 'date', fsp: 6 }),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_org_module').on(t.organizationId, t.moduleId),
    foreignKey({
      name: 'fk_org_modules_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_org_modules_module',
      columns: [t.moduleId],
      foreignColumns: [modules.id],
    }).onDelete('restrict'),
  ]
);

// -----------------------------------------------------------------------------
// 4. TENANT-SCOPED AUTHORIZATION, MEMBERSHIPS & INVITATIONS (8 tables)
// -----------------------------------------------------------------------------

export const roles = mysqlTable(
  'roles',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    code: varchar('code', { length: 50 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    isSystem: tinyint('is_system').notNull().default(1),
    description: text('description'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_roles_org_code').on(t.organizationId, t.code),
    uniqueIndex('uq_roles_org_id').on(t.organizationId, t.id),
    foreignKey({
      name: 'fk_roles_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
  ]
);

export const rolePermissions = mysqlTable(
  'role_permissions',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    roleId: bigint('role_id', { mode: 'number', unsigned: true }).notNull(),
    permissionId: bigint('permission_id', { mode: 'number', unsigned: true }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_role_permissions').on(t.organizationId, t.roleId, t.permissionId),
    foreignKey({
      name: 'fk_rp_org_role',
      columns: [t.organizationId, t.roleId],
      foreignColumns: [roles.organizationId, roles.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_rp_permission',
      columns: [t.permissionId],
      foreignColumns: [permissions.id],
    }).onDelete('cascade'),
  ]
);

export const organizationMembers = mysqlTable(
  'organization_members',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    userId: bigint('user_id', { mode: 'number', unsigned: true }).notNull(),
    roleId: bigint('role_id', { mode: 'number', unsigned: true }).notNull(),
    memberType: mysqlEnum('member_type', ['employee', 'contractor', 'external_observer'])
      .notNull()
      .default('employee'),
    employeeCode: varchar('employee_code', { length: 50 }),
    jobTitle: varchar('job_title', { length: 100 }),
    department: varchar('department', { length: 100 }),
    accessScope: mysqlEnum('access_scope', ['all_branches', 'assigned_branches'])
      .notNull()
      .default('assigned_branches'),
    status: mysqlEnum('status', ['invited', 'active', 'suspended', 'removed'])
      .notNull()
      .default('active'),
    invitedByMemberId: bigint('invited_by_member_id', { mode: 'number', unsigned: true }),
    joinedAt: datetime('joined_at', { mode: 'date', fsp: 6 }),
    lastLoginAt: datetime('last_login_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_org_members_org_user').on(t.organizationId, t.userId),
    uniqueIndex('uq_org_members_org_empcode').on(t.organizationId, t.employeeCode),
    uniqueIndex('uq_org_members_org_id').on(t.organizationId, t.id),
    index('idx_org_members_user_status').on(t.userId, t.status),
    foreignKey({
      name: 'fk_om_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_om_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_om_org_role',
      columns: [t.organizationId, t.roleId],
      foreignColumns: [roles.organizationId, roles.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_om_org_inviter',
      columns: [t.organizationId, t.invitedByMemberId],
      foreignColumns: [t.organizationId, t.id],
    }).onDelete('restrict'),
  ]
);

export const branches = mysqlTable(
  'branches',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    code: varchar('code', { length: 40 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    address: text('address'),
    status: mysqlEnum('status', ['active', 'inactive', 'archived']).notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_branches_org_code').on(t.organizationId, t.code),
    uniqueIndex('uq_branches_org_id').on(t.organizationId, t.id),
    foreignKey({
      name: 'fk_branches_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
  ]
);

export const warehouses = mysqlTable(
  'warehouses',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    branchId: bigint('branch_id', { mode: 'number', unsigned: true }).notNull(),
    code: varchar('code', { length: 40 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    status: mysqlEnum('status', ['active', 'inactive', 'archived']).notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_warehouses_org_code').on(t.organizationId, t.code),
    uniqueIndex('uq_warehouses_org_id').on(t.organizationId, t.id),
    foreignKey({
      name: 'fk_warehouses_org_branch',
      columns: [t.organizationId, t.branchId],
      foreignColumns: [branches.organizationId, branches.id],
    }).onDelete('restrict'),
  ]
);

export const branchMemberships = mysqlTable(
  'branch_memberships',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    branchId: bigint('branch_id', { mode: 'number', unsigned: true }).notNull(),
    memberId: bigint('member_id', { mode: 'number', unsigned: true }).notNull(),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_branch_memberships').on(t.organizationId, t.branchId, t.memberId),
    foreignKey({
      name: 'fk_bm_org_branch',
      columns: [t.organizationId, t.branchId],
      foreignColumns: [branches.organizationId, branches.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_bm_org_member',
      columns: [t.organizationId, t.memberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('cascade'),
  ]
);

export const organizationInvitations = mysqlTable(
  'organization_invitations',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    roleId: bigint('role_id', { mode: 'number', unsigned: true }).notNull(),
    memberType: mysqlEnum('member_type', ['employee', 'contractor', 'external_observer'])
      .notNull()
      .default('employee'),
    jobTitle: varchar('job_title', { length: 100 }),
    department: varchar('department', { length: 100 }),
    employeeCode: varchar('employee_code', { length: 50 }),
    accessScope: mysqlEnum('access_scope', ['all_branches', 'assigned_branches'])
      .notNull()
      .default('assigned_branches'),
    invitationTokenHash: char('invitation_token_hash', { length: 64 }).notNull(),
    status: mysqlEnum('status', ['pending', 'accepted', 'expired', 'revoked'])
      .notNull()
      .default('pending'),
    invitedByMemberId: bigint('invited_by_member_id', { mode: 'number', unsigned: true }).notNull(),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 6 }).notNull(),
    acceptedAt: datetime('accepted_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_org_inv_token_hash').on(t.invitationTokenHash),
    uniqueIndex('uq_org_inv_org_id').on(t.organizationId, t.id),
    index('idx_org_inv_org_email_status').on(t.organizationId, t.email, t.status),
    foreignKey({
      name: 'fk_oi_org_role',
      columns: [t.organizationId, t.roleId],
      foreignColumns: [roles.organizationId, roles.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_oi_org_inviter',
      columns: [t.organizationId, t.invitedByMemberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('restrict'),
  ]
);

export const invitationBranches = mysqlTable(
  'invitation_branches',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    invitationId: bigint('invitation_id', { mode: 'number', unsigned: true }).notNull(),
    branchId: bigint('branch_id', { mode: 'number', unsigned: true }).notNull(),
  },
  (t) => [
    uniqueIndex('uq_invitation_branches').on(t.organizationId, t.invitationId, t.branchId),
    foreignKey({
      name: 'fk_ib_org_invitation',
      columns: [t.organizationId, t.invitationId],
      foreignColumns: [organizationInvitations.organizationId, organizationInvitations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_ib_org_branch',
      columns: [t.organizationId, t.branchId],
      foreignColumns: [branches.organizationId, branches.id],
    }).onDelete('cascade'),
  ]
);

// -----------------------------------------------------------------------------
// 5. CATALOG, CUSTOMERS & SUPPLIERS (4 tables)
// -----------------------------------------------------------------------------

export const catalogCategories = mysqlTable(
  'catalog_categories',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    status: mysqlEnum('status', ['active', 'archived']).notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_cat_categories_org_name').on(t.organizationId, t.name),
    uniqueIndex('uq_cat_categories_org_id').on(t.organizationId, t.id),
    foreignKey({
      name: 'fk_cc_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
  ]
);

export const catalogItems = mysqlTable(
  'catalog_items',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    categoryId: bigint('category_id', { mode: 'number', unsigned: true }),
    code: varchar('code', { length: 60 }),
    name: varchar('name', { length: 180 }).notNull(),
    description: text('description'),
    itemType: mysqlEnum('item_type', ['PHYSICAL_PRODUCT', 'SERVICE'])
      .notNull()
      .default('PHYSICAL_PRODUCT'),
    unitOfMeasure: varchar('unit_of_measure', { length: 40 }).notNull().default('unit'),
    unitPrice: decimal('unit_price', { precision: 18, scale: 2 }).notNull().default('0.00'),
    trackInventory: tinyint('track_inventory').notNull().default(0),
    status: mysqlEnum('status', ['active', 'inactive', 'archived']).notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_catalog_items_org_code').on(t.organizationId, t.code),
    uniqueIndex('uq_catalog_items_org_id').on(t.organizationId, t.id),
    index('idx_catalog_items_org_status_type').on(t.organizationId, t.status, t.itemType),
    check('chk_catalog_price_non_neg', sql`${t.unitPrice} >= 0.00`),
    check('chk_service_no_inventory', sql`${t.itemType} <> 'SERVICE' OR ${t.trackInventory} = 0`),
    foreignKey({
      name: 'fk_ci_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_ci_org_category',
      columns: [t.organizationId, t.categoryId],
      foreignColumns: [catalogCategories.organizationId, catalogCategories.id],
    }).onDelete('restrict'),
  ]
);

export const customers = mysqlTable(
  'customers',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 40 }),
    address: text('address'),
    notes: text('notes'),
    status: mysqlEnum('status', ['active', 'archived']).notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_customers_org_id').on(t.organizationId, t.id),
    index('idx_customers_org_status_name').on(t.organizationId, t.status, t.name),
    foreignKey({
      name: 'fk_customers_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
  ]
);

export const suppliers = mysqlTable(
  'suppliers',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 40 }),
    address: text('address'),
    notes: text('notes'),
    status: mysqlEnum('status', ['active', 'archived']).notNull().default('active'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_suppliers_org_id').on(t.organizationId, t.id),
    index('idx_suppliers_org_status_name').on(t.organizationId, t.status, t.name),
    foreignKey({
      name: 'fk_suppliers_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
  ]
);

// -----------------------------------------------------------------------------
// 6. INVENTORY, SALES & PAYMENTS (5 tables)
// -----------------------------------------------------------------------------

export const inventoryBalances = mysqlTable(
  'inventory_balances',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    warehouseId: bigint('warehouse_id', { mode: 'number', unsigned: true }).notNull(),
    catalogItemId: bigint('catalog_item_id', { mode: 'number', unsigned: true }).notNull(),
    quantity: decimal('quantity', { precision: 18, scale: 3 }).notNull().default('0.000'),
    updatedAt: datetime('updated_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    uniqueIndex('uq_inv_bal_org_wh_item').on(t.organizationId, t.warehouseId, t.catalogItemId),
    check('chk_inv_bal_non_neg', sql`${t.quantity} >= 0.000`),
    foreignKey({
      name: 'fk_ib_org_warehouse',
      columns: [t.organizationId, t.warehouseId],
      foreignColumns: [warehouses.organizationId, warehouses.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_ib_org_item',
      columns: [t.organizationId, t.catalogItemId],
      foreignColumns: [catalogItems.organizationId, catalogItems.id],
    }).onDelete('restrict'),
  ]
);

export const stockMovements = mysqlTable(
  'stock_movements',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    warehouseId: bigint('warehouse_id', { mode: 'number', unsigned: true }).notNull(),
    catalogItemId: bigint('catalog_item_id', { mode: 'number', unsigned: true }).notNull(),
    memberId: bigint('member_id', { mode: 'number', unsigned: true }).notNull(),
    movementType: mysqlEnum('movement_type', [
      'OPENING',
      'IN',
      'OUT',
      'ADJUSTMENT',
      'SALE',
      'VOID_REVERSAL',
      'RETURN',
    ]).notNull(),
    quantity: decimal('quantity', { precision: 18, scale: 3 }).notNull(),
    referenceType: varchar('reference_type', { length: 50 }),
    referenceId: bigint('reference_id', { mode: 'number', unsigned: true }),
    note: varchar('note', { length: 255 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    index('idx_sm_org_wh_item_created').on(
      t.organizationId,
      t.warehouseId,
      t.catalogItemId,
      t.createdAt
    ),
    index('idx_sm_org_ref').on(t.organizationId, t.referenceType, t.referenceId),
    check('chk_sm_qty_nonzero', sql`${t.quantity} <> 0.000`),
    foreignKey({
      name: 'fk_sm_org_warehouse',
      columns: [t.organizationId, t.warehouseId],
      foreignColumns: [warehouses.organizationId, warehouses.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sm_org_item',
      columns: [t.organizationId, t.catalogItemId],
      foreignColumns: [catalogItems.organizationId, catalogItems.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sm_org_member',
      columns: [t.organizationId, t.memberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('restrict'),
  ]
);

export const sales = mysqlTable(
  'sales',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    branchId: bigint('branch_id', { mode: 'number', unsigned: true }).notNull(),
    warehouseId: bigint('warehouse_id', { mode: 'number', unsigned: true }),
    customerId: bigint('customer_id', { mode: 'number', unsigned: true }),
    createdByMemberId: bigint('created_by_member_id', { mode: 'number', unsigned: true }).notNull(),
    saleNumber: varchar('sale_number', { length: 60 }).notNull(),
    status: mysqlEnum('status', ['DRAFT', 'CONFIRMED', 'VOID']).notNull().default('DRAFT'),
    paymentStatus: mysqlEnum('payment_status', ['UNPAID', 'PARTIALLY_PAID', 'PAID'])
      .notNull()
      .default('UNPAID'),
    subtotal: decimal('subtotal', { precision: 18, scale: 2 }).notNull().default('0.00'),
    discountTotal: decimal('discount_total', { precision: 18, scale: 2 }).notNull().default('0.00'),
    taxTotal: decimal('tax_total', { precision: 18, scale: 2 }).notNull().default('0.00'),
    grandTotal: decimal('grand_total', { precision: 18, scale: 2 }).notNull().default('0.00'),
    idempotencyKey: varchar('idempotency_key', { length: 100 }),
    version: int('version', { unsigned: true }).notNull().default(1),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
    confirmedAt: datetime('confirmed_at', { mode: 'date', fsp: 6 }),
    voidedAt: datetime('voided_at', { mode: 'date', fsp: 6 }),
  },
  (t) => [
    uniqueIndex('uq_sales_org_number').on(t.organizationId, t.saleNumber),
    uniqueIndex('uq_sales_org_idempotency').on(t.organizationId, t.idempotencyKey),
    uniqueIndex('uq_sales_org_id').on(t.organizationId, t.id),
    index('idx_sales_org_branch_created').on(t.organizationId, t.branchId, t.createdAt),
    index('idx_sales_org_status_pay').on(t.organizationId, t.status, t.paymentStatus),
    check(
      'chk_sales_totals_non_neg',
      sql`${t.subtotal} >= 0.00 AND ${t.discountTotal} >= 0.00 AND ${t.taxTotal} >= 0.00 AND ${t.grandTotal} >= 0.00`
    ),
    foreignKey({
      name: 'fk_sales_org_branch',
      columns: [t.organizationId, t.branchId],
      foreignColumns: [branches.organizationId, branches.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sales_org_warehouse',
      columns: [t.organizationId, t.warehouseId],
      foreignColumns: [warehouses.organizationId, warehouses.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sales_org_customer',
      columns: [t.organizationId, t.customerId],
      foreignColumns: [customers.organizationId, customers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_sales_org_member',
      columns: [t.organizationId, t.createdByMemberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('restrict'),
  ]
);

export const saleItems = mysqlTable(
  'sale_items',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    saleId: bigint('sale_id', { mode: 'number', unsigned: true }).notNull(),
    catalogItemId: bigint('catalog_item_id', { mode: 'number', unsigned: true }).notNull(),
    itemNameSnapshot: varchar('item_name_snapshot', { length: 180 }).notNull(),
    itemCodeSnapshot: varchar('item_code_snapshot', { length: 60 }),
    quantity: decimal('quantity', { precision: 18, scale: 3 }).notNull(),
    unitPrice: decimal('unit_price', { precision: 18, scale: 2 }).notNull(),
    discountAmount: decimal('discount_amount', { precision: 18, scale: 2 })
      .notNull()
      .default('0.00'),
    taxAmount: decimal('tax_amount', { precision: 18, scale: 2 }).notNull().default('0.00'),
    subtotal: decimal('subtotal', { precision: 18, scale: 2 }).notNull(),
  },
  (t) => [
    index('idx_sale_items_org_sale').on(t.organizationId, t.saleId),
    check('chk_sale_items_qty_pos', sql`${t.quantity} > 0.000`),
    check(
      'chk_sale_items_money_non_neg',
      sql`${t.unitPrice} >= 0.00 AND ${t.discountAmount} >= 0.00 AND ${t.taxAmount} >= 0.00 AND ${t.subtotal} >= 0.00`
    ),
    foreignKey({
      name: 'fk_si_org_sale',
      columns: [t.organizationId, t.saleId],
      foreignColumns: [sales.organizationId, sales.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_si_org_item',
      columns: [t.organizationId, t.catalogItemId],
      foreignColumns: [catalogItems.organizationId, catalogItems.id],
    }).onDelete('restrict'),
  ]
);

export const payments = mysqlTable(
  'payments',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    saleId: bigint('sale_id', { mode: 'number', unsigned: true }).notNull(),
    paymentMethod: varchar('payment_method', { length: 40 }).notNull(),
    amount: decimal('amount', { precision: 18, scale: 2 }).notNull(),
    status: mysqlEnum('status', ['recorded', 'voided']).notNull().default('recorded'),
    referenceNumber: varchar('reference_number', { length: 100 }),
    recordedByMemberId: bigint('recorded_by_member_id', {
      mode: 'number',
      unsigned: true,
    }).notNull(),
    voidedByMemberId: bigint('voided_by_member_id', { mode: 'number', unsigned: true }),
    paidAt: datetime('paid_at', { mode: 'date', fsp: 6 }).notNull(),
    voidedAt: datetime('voided_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    index('idx_payments_org_sale').on(t.organizationId, t.saleId),
    index('idx_payments_org_paid_at').on(t.organizationId, t.paidAt),
    check('chk_payments_amount_pos', sql`${t.amount} > 0.00`),
    foreignKey({
      name: 'fk_pay_org_sale',
      columns: [t.organizationId, t.saleId],
      foreignColumns: [sales.organizationId, sales.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_pay_org_recorder',
      columns: [t.organizationId, t.recordedByMemberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_pay_org_voider',
      columns: [t.organizationId, t.voidedByMemberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('restrict'),
  ]
);

// -----------------------------------------------------------------------------
// 7. AUDIT LOGS (APPEND-ONLY) & NOTIFICATIONS (3 tables)
// -----------------------------------------------------------------------------

export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    memberId: bigint('member_id', { mode: 'number', unsigned: true }),
    branchId: bigint('branch_id', { mode: 'number', unsigned: true }),
    action: varchar('action', { length: 100 }).notNull(),
    entityType: varchar('entity_type', { length: 60 }).notNull(),
    entityId: varchar('entity_id', { length: 64 }),
    result: mysqlEnum('result', ['success', 'denied', 'failed']).notNull(),
    requestId: varchar('request_id', { length: 64 }),
    ipAddress: varchar('ip_address', { length: 45 }),
    metadataJson: json('metadata_json'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    index('idx_audit_org_created').on(t.organizationId, t.createdAt),
    index('idx_audit_org_action').on(t.organizationId, t.action, t.result),
    index('idx_audit_org_branch').on(t.organizationId, t.branchId, t.createdAt),
    foreignKey({
      name: 'fk_audit_org',
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_audit_org_member',
      columns: [t.organizationId, t.memberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_audit_org_branch',
      columns: [t.organizationId, t.branchId],
      foreignColumns: [branches.organizationId, branches.id],
    }).onDelete('restrict'),
  ]
);

export const notifications = mysqlTable(
  'notifications',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    organizationId: bigint('organization_id', { mode: 'number', unsigned: true }).notNull(),
    recipientMemberId: bigint('recipient_member_id', { mode: 'number', unsigned: true }).notNull(),
    type: varchar('type', { length: 60 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    body: text('body').notNull(),
    linkPath: varchar('link_path', { length: 255 }),
    readAt: datetime('read_at', { mode: 'date', fsp: 6 }),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    index('idx_notif_org_recipient_read').on(
      t.organizationId,
      t.recipientMemberId,
      t.readAt,
      t.createdAt
    ),
    foreignKey({
      name: 'fk_notif_org_recipient',
      columns: [t.organizationId, t.recipientMemberId],
      foreignColumns: [organizationMembers.organizationId, organizationMembers.id],
    }).onDelete('cascade'),
  ]
);

export const platformAuditLogs = mysqlTable(
  'platform_audit_logs',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    platformAdminId: bigint('platform_admin_id', { mode: 'number', unsigned: true }),
    targetOrgId: bigint('target_org_id', { mode: 'number', unsigned: true }),
    action: varchar('action', { length: 100 }).notNull(),
    reason: varchar('reason', { length: 255 }),
    result: mysqlEnum('result', ['success', 'denied', 'failed']).notNull(),
    requestId: varchar('request_id', { length: 64 }),
    metadataJson: json('metadata_json'),
    createdAt: datetime('created_at', { mode: 'date', fsp: 6 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(6)`),
  },
  (t) => [
    index('idx_plat_audit_created').on(t.createdAt),
    index('idx_plat_audit_target_org').on(t.targetOrgId, t.createdAt),
    foreignKey({
      name: 'fk_plat_audit_admin',
      columns: [t.platformAdminId],
      foreignColumns: [platformAdmins.id],
    }).onDelete('set null'),
    foreignKey({
      name: 'fk_plat_audit_org',
      columns: [t.targetOrgId],
      foreignColumns: [organizations.id],
    }).onDelete('set null'),
  ]
);

export const ALL_SCHEMA_TABLES = [
  businessTypes,
  modules,
  moduleDependencies,
  businessTypeModulePresets,
  permissions,
  users,
  userSessions,
  passwordResetTokens,
  emailVerificationTokens,
  platformAdmins,
  organizations,
  organizationModules,
  roles,
  rolePermissions,
  organizationMembers,
  branches,
  warehouses,
  branchMemberships,
  organizationInvitations,
  invitationBranches,
  catalogCategories,
  catalogItems,
  customers,
  suppliers,
  inventoryBalances,
  stockMovements,
  sales,
  saleItems,
  payments,
  auditLogs,
  notifications,
  platformAuditLogs,
] as const;
