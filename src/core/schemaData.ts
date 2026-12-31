import type { SchemaAuditResult, TableDef } from './types';

export const BIZFLOW_TABLES: TableDef[] = [
  // Global Catalogue
  {
    name: 'business_types',
    group: 'Global Catalogue',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Daftar 6 jenis usaha awal untuk preset onboarding.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'code', type: 'VARCHAR(50)', nullable: false, key: 'UK' },
      { name: 'name', type: 'VARCHAR(120)', nullable: false },
      { name: 'description', type: 'TEXT', nullable: true },
      { name: 'is_active', type: 'TINYINT(1)', nullable: false },
      { name: 'sort_order', type: 'INT', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_business_types_code', columns: ['code'] }],
    foreignKeys: [],
  },
  {
    name: 'modules',
    group: 'Global Catalogue',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Katalog modul CORE, BUSINESS, dan PLATFORM beserta flag ketersediaan MVP.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'code', type: 'VARCHAR(50)', nullable: false, key: 'UK' },
      { name: 'name', type: 'VARCHAR(120)', nullable: false },
      { name: 'scope', type: 'ENUM', nullable: false, note: 'CORE/BUSINESS/PLATFORM' },
      { name: 'is_core', type: 'TINYINT(1)', nullable: false },
      { name: 'is_available', type: 'TINYINT(1)', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_modules_code', columns: ['code'] }],
    foreignKeys: [],
    notes: 'Termasuk modul core SETTINGS yang sebelumnya hilang dari Appendix A.',
  },
  {
    name: 'module_dependencies',
    group: 'Global Catalogue',
    tenantScoped: false,
    addedInReview: true,
    summary: 'Graf dependensi wajib antarmodul (mis. INVENTORY -> CATALOG, WAREHOUSES).',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'module_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'depends_on_module_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'is_required', type: 'TINYINT(1)', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_module_deps', columns: ['module_id', 'depends_on_module_id'] }],
    foreignKeys: [
      { name: 'fk_mod_dep_module', columns: ['module_id'], refTable: 'modules', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
      { name: 'fk_mod_dep_target', columns: ['depends_on_module_id'], refTable: 'modules', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
    ],
    checks: ['module_id <> depends_on_module_id'],
  },
  {
    name: 'business_type_module_presets',
    group: 'Global Catalogue',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Preset rekomendasi modul default per jenis usaha.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'business_type_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'module_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'default_enabled', type: 'TINYINT(1)', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_bt_module_preset', columns: ['business_type_id', 'module_id'] }],
    foreignKeys: [
      { name: 'fk_btmp_business_type', columns: ['business_type_id'], refTable: 'business_types', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
      { name: 'fk_btmp_module', columns: ['module_id'], refTable: 'modules', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'permissions',
    group: 'Global Catalogue',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Katalog global permission code termasuk modules.manage & reports.sales.export.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'code', type: 'VARCHAR(100)', nullable: false, key: 'UK' },
      { name: 'module_code', type: 'VARCHAR(50)', nullable: false },
      { name: 'action', type: 'VARCHAR(50)', nullable: false },
      { name: 'description', type: 'VARCHAR(255)', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_permissions_code', columns: ['code'] }],
    foreignKeys: [],
  },

  // Identity & Security
  {
    name: 'users',
    group: 'Identity & Security',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Identitas pengguna global yang dapat tergabung ke banyak organisasi.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'email', type: 'VARCHAR(255)', nullable: false, key: 'UK' },
      { name: 'password_hash', type: 'VARCHAR(255)', nullable: false, note: 'Argon2id' },
      { name: 'full_name', type: 'VARCHAR(150)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false, note: 'pending/active/disabled' },
      { name: 'email_verified_at', type: 'DATETIME(6)', nullable: true },
    ],
    uniqueKeys: [{ name: 'uq_users_email', columns: ['email'] }],
    foreignKeys: [],
  },
  {
    name: 'user_sessions',
    group: 'Identity & Security',
    tenantScoped: false,
    addedInReview: true,
    summary: 'Sesi server-side untuk mendukung pencabutan akses saat disable/reset password.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'user_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'session_token_hash', type: 'CHAR(64)', nullable: false, key: 'UK', note: 'SHA-256 hex' },
      { name: 'active_org_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'expires_at', type: 'DATETIME(6)', nullable: false },
      { name: 'revoked_at', type: 'DATETIME(6)', nullable: true },
    ],
    uniqueKeys: [{ name: 'uq_user_sessions_token', columns: ['session_token_hash'] }],
    foreignKeys: [
      { name: 'fk_user_sessions_user', columns: ['user_id'], refTable: 'users', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
      { name: 'fk_user_sessions_active_org', columns: ['active_org_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'SET NULL' },
    ],
  },
  {
    name: 'password_reset_tokens',
    group: 'Identity & Security',
    tenantScoped: false,
    addedInReview: true,
    summary: 'Token reset password sekali pakai, ter-hash SHA-256, dan memiliki kedaluwarsa.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'user_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'token_hash', type: 'CHAR(64)', nullable: false, key: 'UK' },
      { name: 'expires_at', type: 'DATETIME(6)', nullable: false },
      { name: 'used_at', type: 'DATETIME(6)', nullable: true },
    ],
    uniqueKeys: [{ name: 'uq_password_reset_token', columns: ['token_hash'] }],
    foreignKeys: [
      { name: 'fk_prt_user', columns: ['user_id'], refTable: 'users', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'email_verification_tokens',
    group: 'Identity & Security',
    tenantScoped: false,
    addedInReview: true,
    summary: 'Token verifikasi email ter-hash SHA-256 sebelum aktivasi/undangan sensitif.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'user_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'token_hash', type: 'CHAR(64)', nullable: false, key: 'UK' },
      { name: 'expires_at', type: 'DATETIME(6)', nullable: false },
      { name: 'verified_at', type: 'DATETIME(6)', nullable: true },
    ],
    uniqueKeys: [{ name: 'uq_email_verify_token', columns: ['token_hash'] }],
    foreignKeys: [
      { name: 'fk_evt_user', columns: ['user_id'], refTable: 'users', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },

  // Tenant & Onboarding
  {
    name: 'organizations',
    group: 'Tenant & Onboarding',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Entitas tenant utama dengan profil, skala usaha, currency, pajak default, dan progres onboarding.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'slug', type: 'VARCHAR(100)', nullable: false, key: 'UK' },
      { name: 'primary_business_type_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'business_scale', type: 'ENUM', nullable: false },
      { name: 'country_code', type: 'CHAR(2)', nullable: false },
      { name: 'currency_code', type: 'CHAR(3)', nullable: false, note: 'Ditambahkan saat validasi' },
      { name: 'default_tax_rate', type: 'DECIMAL(5,2)', nullable: false, note: 'Ditambahkan saat validasi' },
      { name: 'timezone', type: 'VARCHAR(64)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false },
      { name: 'onboarding_step', type: 'VARCHAR(40)', nullable: false },
      { name: 'created_by_user_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
    ],
    uniqueKeys: [{ name: 'uq_organizations_slug', columns: ['slug'] }],
    foreignKeys: [
      { name: 'fk_org_business_type', columns: ['primary_business_type_id'], refTable: 'business_types', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
      { name: 'fk_org_created_by', columns: ['created_by_user_id'], refTable: 'users', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
    ],
    checks: ['default_tax_rate BETWEEN 0.00 AND 100.00'],
  },
  {
    name: 'organization_modules',
    group: 'Tenant & Onboarding',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Sumber kebenaran status aktivasi modul per organisasi.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'module_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'is_enabled', type: 'TINYINT(1)', nullable: false },
      { name: 'settings_json', type: 'JSON', nullable: true },
    ],
    uniqueKeys: [{ name: 'uq_org_module', columns: ['organization_id', 'module_id'] }],
    foreignKeys: [
      { name: 'fk_org_modules_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
      { name: 'fk_org_modules_module', columns: ['module_id'], refTable: 'modules', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
    ],
  },

  // Authorization & Scope
  {
    name: 'roles',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Role default tenant-scoped terpisah dari Platform Admin.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'code', type: 'VARCHAR(50)', nullable: false },
      { name: 'name', type: 'VARCHAR(100)', nullable: false },
      { name: 'is_system', type: 'TINYINT(1)', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_roles_org_code', columns: ['organization_id', 'code'] },
      { name: 'uq_roles_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_roles_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'role_permissions',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Pemetaan permission global ke role milik tenant yang sama.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'role_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'permission_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
    ],
    uniqueKeys: [{ name: 'uq_role_permissions', columns: ['organization_id', 'role_id', 'permission_id'] }],
    foreignKeys: [
      { name: 'fk_rp_org_role', columns: ['organization_id', 'role_id'], refTable: 'roles', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'CASCADE' },
      { name: 'fk_rp_permission', columns: ['permission_id'], refTable: 'permissions', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'organization_members',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Keanggotaan user pada organisasi dengan role, jabatan terpisah, dan access scope.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'user_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'role_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'member_type', type: 'ENUM', nullable: false },
      { name: 'employee_code', type: 'VARCHAR(50)', nullable: true },
      { name: 'access_scope', type: 'ENUM', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false },
      { name: 'invited_by_member_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
    ],
    uniqueKeys: [
      { name: 'uq_org_members_org_user', columns: ['organization_id', 'user_id'] },
      { name: 'uq_org_members_org_empcode', columns: ['organization_id', 'employee_code'] },
      { name: 'uq_org_members_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_om_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
      { name: 'fk_om_user', columns: ['user_id'], refTable: 'users', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
      { name: 'fk_om_org_role', columns: ['organization_id', 'role_id'], refTable: 'roles', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_om_org_inviter', columns: ['organization_id', 'invited_by_member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'branches',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Cabang organisasi untuk isolasi akses dan pelaporan per lokasi.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'code', type: 'VARCHAR(40)', nullable: false },
      { name: 'name', type: 'VARCHAR(150)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_branches_org_code', columns: ['organization_id', 'code'] },
      { name: 'uq_branches_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_branches_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'warehouses',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Gudang yang terikat ke cabang dalam organisasi yang sama.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'branch_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'code', type: 'VARCHAR(40)', nullable: false },
      { name: 'name', type: 'VARCHAR(150)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_warehouses_org_code', columns: ['organization_id', 'code'] },
      { name: 'uq_warehouses_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_warehouses_org_branch', columns: ['organization_id', 'branch_id'], refTable: 'branches', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'branch_memberships',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Relasi penugasan cabang untuk anggota dengan access_scope assigned_branches.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'branch_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'member_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
    ],
    uniqueKeys: [{ name: 'uq_branch_memberships', columns: ['organization_id', 'branch_id', 'member_id'] }],
    foreignKeys: [
      { name: 'fk_bm_org_branch', columns: ['organization_id', 'branch_id'], refTable: 'branches', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'CASCADE' },
      { name: 'fk_bm_org_member', columns: ['organization_id', 'member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'organization_invitations',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Undangan anggota sekali pakai dengan token hash, expiry, dan profil jabatan awal.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'email', type: 'VARCHAR(255)', nullable: false },
      { name: 'role_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'member_type', type: 'ENUM', nullable: false },
      { name: 'job_title', type: 'VARCHAR(100)', nullable: true },
      { name: 'department', type: 'VARCHAR(100)', nullable: true },
      { name: 'employee_code', type: 'VARCHAR(50)', nullable: true },
      { name: 'access_scope', type: 'ENUM', nullable: false },
      { name: 'invitation_token_hash', type: 'CHAR(64)', nullable: false, key: 'UK' },
      { name: 'status', type: 'ENUM', nullable: false },
      { name: 'invited_by_member_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'expires_at', type: 'DATETIME(6)', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_org_inv_token_hash', columns: ['invitation_token_hash'] },
      { name: 'uq_org_inv_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_oi_org_role', columns: ['organization_id', 'role_id'], refTable: 'roles', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_oi_org_inviter', columns: ['organization_id', 'invited_by_member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'invitation_branches',
    group: 'Authorization & Scope',
    tenantScoped: true,
    addedInReview: true,
    summary: 'Daftar cabang yang otomatis diberikan saat undangan diterima.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'invitation_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'branch_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
    ],
    uniqueKeys: [{ name: 'uq_invitation_branches', columns: ['organization_id', 'invitation_id', 'branch_id'] }],
    foreignKeys: [
      { name: 'fk_ib_org_invitation', columns: ['organization_id', 'invitation_id'], refTable: 'organization_invitations', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'CASCADE' },
      { name: 'fk_ib_org_branch', columns: ['organization_id', 'branch_id'], refTable: 'branches', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'CASCADE' },
    ],
  },

  // Catalog & Counterparties
  {
    name: 'catalog_categories',
    group: 'Catalog & Counterparties',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Kategori item katalog tenant-scoped.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'name', type: 'VARCHAR(120)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_cat_categories_org_name', columns: ['organization_id', 'name'] },
      { name: 'uq_cat_categories_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_cc_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'catalog_items',
    group: 'Catalog & Counterparties',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Produk fisik dan jasa generik; SERVICE wajib track_inventory = 0.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'category_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'code', type: 'VARCHAR(60)', nullable: true },
      { name: 'name', type: 'VARCHAR(180)', nullable: false },
      { name: 'item_type', type: 'ENUM', nullable: false, note: 'PHYSICAL_PRODUCT/SERVICE' },
      { name: 'unit_price', type: 'DECIMAL(18,2)', nullable: false },
      { name: 'track_inventory', type: 'TINYINT(1)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_catalog_items_org_code', columns: ['organization_id', 'code'] },
      { name: 'uq_catalog_items_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_ci_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
      { name: 'fk_ci_org_category', columns: ['organization_id', 'category_id'], refTable: 'catalog_categories', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
    checks: ['unit_price >= 0.00', "item_type <> 'SERVICE' OR track_inventory = 0"],
  },
  {
    name: 'customers',
    group: 'Catalog & Counterparties',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Data pelanggan dengan soft archive.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'name', type: 'VARCHAR(150)', nullable: false },
      { name: 'email', type: 'VARCHAR(255)', nullable: true },
      { name: 'phone', type: 'VARCHAR(40)', nullable: true },
      { name: 'status', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_customers_org_id', columns: ['organization_id', 'id'] }],
    foreignKeys: [
      { name: 'fk_customers_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'suppliers',
    group: 'Catalog & Counterparties',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Data pemasok dengan soft archive.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'name', type: 'VARCHAR(150)', nullable: false },
      { name: 'email', type: 'VARCHAR(255)', nullable: true },
      { name: 'phone', type: 'VARCHAR(40)', nullable: true },
      { name: 'status', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_suppliers_org_id', columns: ['organization_id', 'id'] }],
    foreignKeys: [
      { name: 'fk_suppliers_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'CASCADE' },
    ],
  },

  // Operations
  {
    name: 'inventory_balances',
    group: 'Operations',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Saldo stok terkini per gudang dan item; terkunci saat transaksi penjualan.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'warehouse_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'catalog_item_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'quantity', type: 'DECIMAL(18,3)', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_inv_bal_org_wh_item', columns: ['organization_id', 'warehouse_id', 'catalog_item_id'] }],
    foreignKeys: [
      { name: 'fk_ib_org_warehouse', columns: ['organization_id', 'warehouse_id'], refTable: 'warehouses', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_ib_org_item', columns: ['organization_id', 'catalog_item_id'], refTable: 'catalog_items', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
    checks: ['quantity >= 0.000'],
  },
  {
    name: 'stock_movements',
    group: 'Operations',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Ledger histori mutasi stok append-only termasuk VOID_REVERSAL.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'warehouse_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'catalog_item_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'member_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'movement_type', type: 'ENUM', nullable: false, note: 'OPENING/IN/OUT/ADJUSTMENT/SALE/VOID_REVERSAL/RETURN' },
      { name: 'quantity', type: 'DECIMAL(18,3)', nullable: false },
    ],
    uniqueKeys: [],
    foreignKeys: [
      { name: 'fk_sm_org_warehouse', columns: ['organization_id', 'warehouse_id'], refTable: 'warehouses', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_sm_org_item', columns: ['organization_id', 'catalog_item_id'], refTable: 'catalog_items', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_sm_org_member', columns: ['organization_id', 'member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
    checks: ['quantity <> 0.000'],
  },
  {
    name: 'sales',
    group: 'Operations',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Header transaksi penjualan dengan idempotency key dan optimistic version lock.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'branch_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'warehouse_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'customer_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'created_by_member_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'sale_number', type: 'VARCHAR(60)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false, note: 'DRAFT/CONFIRMED/VOID' },
      { name: 'payment_status', type: 'ENUM', nullable: false, note: 'UNPAID/PARTIALLY_PAID/PAID' },
      { name: 'grand_total', type: 'DECIMAL(18,2)', nullable: false },
      { name: 'idempotency_key', type: 'VARCHAR(100)', nullable: true },
      { name: 'version', type: 'INT UNSIGNED', nullable: false },
    ],
    uniqueKeys: [
      { name: 'uq_sales_org_number', columns: ['organization_id', 'sale_number'] },
      { name: 'uq_sales_org_idempotency', columns: ['organization_id', 'idempotency_key'] },
      { name: 'uq_sales_org_id', columns: ['organization_id', 'id'] },
    ],
    foreignKeys: [
      { name: 'fk_sales_org_branch', columns: ['organization_id', 'branch_id'], refTable: 'branches', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_sales_org_warehouse', columns: ['organization_id', 'warehouse_id'], refTable: 'warehouses', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_sales_org_customer', columns: ['organization_id', 'customer_id'], refTable: 'customers', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_sales_org_member', columns: ['organization_id', 'created_by_member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'sale_items',
    group: 'Operations',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Detail baris penjualan dengan snapshot nama, kode, dan harga historis.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'sale_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'catalog_item_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'item_name_snapshot', type: 'VARCHAR(180)', nullable: false },
      { name: 'quantity', type: 'DECIMAL(18,3)', nullable: false },
      { name: 'unit_price', type: 'DECIMAL(18,2)', nullable: false },
      { name: 'subtotal', type: 'DECIMAL(18,2)', nullable: false },
    ],
    uniqueKeys: [],
    foreignKeys: [
      { name: 'fk_si_org_sale', columns: ['organization_id', 'sale_id'], refTable: 'sales', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_si_org_item', columns: ['organization_id', 'catalog_item_id'], refTable: 'catalog_items', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'payments',
    group: 'Operations',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Catatan pembayaran manual terkait transaksi penjualan beserta jejak void.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'sale_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'payment_method', type: 'VARCHAR(40)', nullable: false },
      { name: 'amount', type: 'DECIMAL(18,2)', nullable: false },
      { name: 'status', type: 'ENUM', nullable: false, note: 'recorded/voided' },
      { name: 'recorded_by_member_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'voided_by_member_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
    ],
    uniqueKeys: [],
    foreignKeys: [
      { name: 'fk_pay_org_sale', columns: ['organization_id', 'sale_id'], refTable: 'sales', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_pay_org_recorder', columns: ['organization_id', 'recorded_by_member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_pay_org_voider', columns: ['organization_id', 'voided_by_member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
    checks: ['amount > 0.00'],
  },

  // Audit & Platform
  {
    name: 'audit_logs',
    group: 'Audit & Platform',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Log aktivitas bisnis & keamanan append-only per organisasi.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'member_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'branch_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'action', type: 'VARCHAR(100)', nullable: false },
      { name: 'result', type: 'ENUM', nullable: false, note: 'success/denied/failed' },
      { name: 'metadata_json', type: 'JSON', nullable: true, note: 'Sanitized' },
    ],
    uniqueKeys: [],
    foreignKeys: [
      { name: 'fk_audit_org', columns: ['organization_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
      { name: 'fk_audit_org_member', columns: ['organization_id', 'member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
      { name: 'fk_audit_org_branch', columns: ['organization_id', 'branch_id'], refTable: 'branches', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'notifications',
    group: 'Audit & Platform',
    tenantScoped: true,
    addedInReview: false,
    summary: 'Notifikasi in-app khusus penerima (recipient_member_id).',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'organization_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'recipient_member_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'FK' },
      { name: 'type', type: 'VARCHAR(60)', nullable: false },
      { name: 'title', type: 'VARCHAR(160)', nullable: false },
      { name: 'read_at', type: 'DATETIME(6)', nullable: true },
    ],
    uniqueKeys: [],
    foreignKeys: [
      { name: 'fk_notif_org_recipient', columns: ['organization_id', 'recipient_member_id'], refTable: 'organization_members', refColumns: ['organization_id', 'id'], compositeTenant: true, onDelete: 'CASCADE' },
    ],
  },
  {
    name: 'platform_admins',
    group: 'Audit & Platform',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Akses administrator platform terpisah dari role organisasi.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'user_id', type: 'BIGINT UNSIGNED', nullable: false, key: 'UK' },
      { name: 'admin_level', type: 'ENUM', nullable: false },
      { name: 'is_active', type: 'TINYINT(1)', nullable: false },
    ],
    uniqueKeys: [{ name: 'uq_platform_admins_user', columns: ['user_id'] }],
    foreignKeys: [
      { name: 'fk_platform_admins_user', columns: ['user_id'], refTable: 'users', refColumns: ['id'], compositeTenant: false, onDelete: 'RESTRICT' },
    ],
  },
  {
    name: 'platform_audit_logs',
    group: 'Audit & Platform',
    tenantScoped: false,
    addedInReview: false,
    summary: 'Jejak audit operasi administrasi lintas platform.',
    columns: [
      { name: 'id', type: 'BIGINT UNSIGNED', nullable: false, key: 'PK' },
      { name: 'platform_admin_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'target_org_id', type: 'BIGINT UNSIGNED', nullable: true, key: 'FK' },
      { name: 'action', type: 'VARCHAR(100)', nullable: false },
      { name: 'reason', type: 'VARCHAR(255)', nullable: true },
      { name: 'result', type: 'ENUM', nullable: false },
    ],
    uniqueKeys: [],
    foreignKeys: [
      { name: 'fk_plat_audit_admin', columns: ['platform_admin_id'], refTable: 'platform_admins', refColumns: ['id'], compositeTenant: false, onDelete: 'SET NULL' },
      { name: 'fk_plat_audit_org', columns: ['target_org_id'], refTable: 'organizations', refColumns: ['id'], compositeTenant: false, onDelete: 'SET NULL' },
    ],
  },
];

/**
 * Validates multi-tenant structural invariants across the schema definition:
 * - Every tenant-scoped table has organization_id
 * - Every composite tenant FK references an existing table whose target columns
 *   form a PRIMARY or UNIQUE key (required by MySQL InnoDB)
 */
export function auditSchemaIntegrity(tables: TableDef[]): SchemaAuditResult {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const issues: string[] = [];
  let tenantScopedTables = 0;
  let tablesAddedInReview = 0;
  let compositeForeignKeyCount = 0;

  for (const table of tables) {
    if (table.addedInReview) tablesAddedInReview += 1;
    if (table.tenantScoped) {
      tenantScopedTables += 1;
      const hasOrgCol = table.columns.some((c) => c.name === 'organization_id');
      if (!hasOrgCol) {
        issues.push(`Table ${table.name} is tenant-scoped but missing organization_id.`);
      }
    }

    for (const fk of table.foreignKeys) {
      const target = byName.get(fk.refTable);
      if (!target) {
        issues.push(`FK ${table.name}.${fk.name} references unknown table ${fk.refTable}.`);
        continue;
      }
      if (fk.onDelete === 'SET NULL') {
        for (const colName of fk.columns) {
          const colDef = table.columns.find((c) => c.name === colName);
          if (colDef && !colDef.nullable) {
            issues.push(
              `MySQL ERROR 1830: FK ${table.name}.${fk.name} uses ON DELETE SET NULL with NOT NULL column ${colName}.`
            );
          }
        }
      }
      if (fk.compositeTenant) {
        compositeForeignKeyCount += 1;
        if (fk.columns[0] !== 'organization_id' || fk.refColumns[0] !== 'organization_id') {
          issues.push(
            `Composite FK ${table.name}.${fk.name} must lead with organization_id.`
          );
        }
        const hasMatchingUnique = target.uniqueKeys.some(
          (uk) =>
            uk.columns.length === fk.refColumns.length &&
            uk.columns.every((col, idx) => col === fk.refColumns[idx])
        );
        if (!hasMatchingUnique) {
          issues.push(
            `Composite FK ${table.name}.${fk.name} targets ${fk.refTable}(${fk.refColumns.join(', ')}) without a matching UNIQUE KEY.`
          );
        }
      }
    }

    // MySQL 8.0/8.4 ERROR 3823: CHECK constraint cannot reference FK columns with CASCADE/SET NULL
    if (table.checks && table.checks.length > 0) {
      const refActionCols = new Set<string>();
      for (const fk of table.foreignKeys) {
        if (fk.onDelete === 'CASCADE' || fk.onDelete === 'SET NULL') {
          for (const col of fk.columns) refActionCols.add(col);
        }
      }
      for (const chk of table.checks) {
        for (const col of refActionCols) {
          const pattern = new RegExp(`\\b${col}\\b`);
          if (pattern.test(chk)) {
            issues.push(
              `MySQL ERROR 3823: CHECK "${chk}" on ${table.name} references FK column "${col}" with CASCADE/SET NULL action.`
            );
          }
        }
      }
    }
  }

  return {
    totalTables: tables.length,
    tenantScopedTables,
    globalTables: tables.length - tenantScopedTables,
    tablesAddedInReview,
    compositeForeignKeyCount,
    passed: issues.length === 0,
    issues,
  };
}
