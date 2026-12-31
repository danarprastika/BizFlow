-- =============================================================================
-- BizFlow SaaS — Validated MySQL 8.0+ (InnoDB) Multi-Tenant Baseline DDL (v1.0)
-- Target Engine : MySQL 8.0+ (InnoDB)
-- Charset       : utf8mb4 / utf8mb4_0900_ai_ci
-- Multi-Tenancy : Shared Database + Shared Schema with Composite Tenant FKs
-- Timestamps    : Stored in UTC (DATETIME(6)), rendered in organization.timezone
-- Stage         : Stage 1 Blueprint (DO NOT run directly on production without
--                 Alembic/Flask-Migrate tracking & backup verification)
-- =============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- 1. GLOBAL CATALOGUES (Business Setup & Permissions)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS business_types (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code        VARCHAR(50)     NOT NULL,
    name        VARCHAR(120)    NOT NULL,
    description TEXT            NULL,
    is_active   TINYINT(1)      NOT NULL DEFAULT 1,
    sort_order  INT             NOT NULL DEFAULT 0,
    created_at  DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_business_types_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS modules (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code         VARCHAR(50)     NOT NULL,
    name         VARCHAR(120)    NOT NULL,
    description  TEXT            NULL,
    scope        ENUM('CORE','BUSINESS','PLATFORM') NOT NULL DEFAULT 'BUSINESS',
    is_core      TINYINT(1)      NOT NULL DEFAULT 0,
    is_available TINYINT(1)      NOT NULL DEFAULT 1,
    sort_order   INT             NOT NULL DEFAULT 0,
    created_at   DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_modules_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Fix: Added explicit table omitted from Spec Section 7.3 & ERD
CREATE TABLE IF NOT EXISTS module_dependencies (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    module_id           BIGINT UNSIGNED NOT NULL,
    depends_on_module_id BIGINT UNSIGNED NOT NULL,
    is_required         TINYINT(1)      NOT NULL DEFAULT 1,
    created_at          DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_module_deps (module_id, depends_on_module_id),
    CONSTRAINT chk_module_dep_not_self CHECK (module_id <> depends_on_module_id),
    CONSTRAINT fk_mod_dep_module
        FOREIGN KEY (module_id) REFERENCES modules (id) ON DELETE CASCADE,
    CONSTRAINT fk_mod_dep_target
        FOREIGN KEY (depends_on_module_id) REFERENCES modules (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS business_type_module_presets (
    id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    business_type_id BIGINT UNSIGNED NOT NULL,
    module_id        BIGINT UNSIGNED NOT NULL,
    default_enabled  TINYINT(1)      NOT NULL DEFAULT 1,
    sort_order       INT             NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_bt_module_preset (business_type_id, module_id),
    CONSTRAINT fk_btmp_business_type
        FOREIGN KEY (business_type_id) REFERENCES business_types (id) ON DELETE CASCADE,
    CONSTRAINT fk_btmp_module
        FOREIGN KEY (module_id) REFERENCES modules (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS permissions (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code        VARCHAR(100)    NOT NULL,
    module_code VARCHAR(50)     NOT NULL,
    action      VARCHAR(50)     NOT NULL,
    description VARCHAR(255)    NOT NULL,
    created_at  DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_permissions_code (code),
    KEY idx_permissions_module (module_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- 2. GLOBAL IDENTITY, SESSIONS & SECURITY TOKENS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
    id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    email             VARCHAR(255)    NOT NULL,
    password_hash     VARCHAR(255)    NOT NULL, -- Argon2id hash
    full_name         VARCHAR(150)    NOT NULL,
    status            ENUM('pending','active','disabled') NOT NULL DEFAULT 'pending',
    email_verified_at DATETIME(6)     NULL,
    created_at        DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at        DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Fix: Added server-side session table required to revoke active sessions on disable/reset
CREATE TABLE IF NOT EXISTS user_sessions (
    id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id              BIGINT UNSIGNED NOT NULL,
    session_token_hash   CHAR(64)        NOT NULL, -- SHA-256 hex of opaque session ID
    active_org_id        BIGINT UNSIGNED NULL,
    ip_address           VARCHAR(45)     NULL,
    user_agent           VARCHAR(255)    NULL,
    expires_at           DATETIME(6)     NOT NULL,
    revoked_at           DATETIME(6)     NULL,
    created_at           DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    last_seen_at         DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_sessions_token (session_token_hash),
    KEY idx_user_sessions_user_active (user_id, revoked_at, expires_at),
    CONSTRAINT fk_user_sessions_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Fix: Added password_reset_tokens table required by Spec Section 5.1
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     BIGINT UNSIGNED NOT NULL,
    token_hash  CHAR(64)        NOT NULL,
    expires_at  DATETIME(6)     NOT NULL,
    used_at     DATETIME(6)     NULL,
    created_at  DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_password_reset_token (token_hash),
    KEY idx_password_reset_user (user_id, expires_at),
    CONSTRAINT fk_prt_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Fix: Added email_verification_tokens table required by Spec Section 5.1
CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     BIGINT UNSIGNED NOT NULL,
    token_hash  CHAR(64)        NOT NULL,
    expires_at  DATETIME(6)     NOT NULL,
    verified_at DATETIME(6)     NULL,
    created_at  DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_email_verify_token (token_hash),
    KEY idx_email_verify_user (user_id, expires_at),
    CONSTRAINT fk_evt_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Platform Admins strictly separated from tenant organization roles
CREATE TABLE IF NOT EXISTS platform_admins (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     BIGINT UNSIGNED NOT NULL,
    admin_level ENUM('super_admin','support_admin','ops_readonly') NOT NULL DEFAULT 'support_admin',
    is_active   TINYINT(1)      NOT NULL DEFAULT 1,
    granted_at  DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at  DATETIME(6)     NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_platform_admins_user (user_id),
    CONSTRAINT fk_platform_admins_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- 3. TENANTS (Organizations) & ONBOARDING STATE
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS organizations (
    id                       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name                     VARCHAR(150)    NOT NULL,
    slug                     VARCHAR(100)    NOT NULL,
    description              TEXT            NULL,
    primary_business_type_id BIGINT UNSIGNED NOT NULL,
    business_scale           ENUM('micro','small','medium','enterprise') NOT NULL DEFAULT 'small',
    country_code             CHAR(2)         NOT NULL DEFAULT 'ID',
    currency_code            CHAR(3)         NOT NULL DEFAULT 'IDR', -- Fix: added currency
    default_tax_rate         DECIMAL(5,2)    NOT NULL DEFAULT 0.00,  -- Fix: added default tax %
    timezone                 VARCHAR(64)     NOT NULL DEFAULT 'Asia/Jakarta',
    status                   ENUM('active','suspended','archived') NOT NULL DEFAULT 'active',
    onboarding_step          VARCHAR(40)     NOT NULL DEFAULT 'organization_details',
    onboarding_completed_at  DATETIME(6)     NULL,
    created_by_user_id       BIGINT UNSIGNED NOT NULL,
    created_at               DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at               DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_organizations_slug (slug),
    KEY idx_organizations_status (status),
    CONSTRAINT chk_org_tax_rate CHECK (default_tax_rate >= 0.00 AND default_tax_rate <= 100.00),
    CONSTRAINT fk_org_business_type
        FOREIGN KEY (primary_business_type_id) REFERENCES business_types (id) ON DELETE RESTRICT,
    CONSTRAINT fk_org_created_by
        FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Add FK on user_sessions.active_org_id now that organizations exists
ALTER TABLE user_sessions
    ADD CONSTRAINT fk_user_sessions_active_org
        FOREIGN KEY (active_org_id) REFERENCES organizations (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS organization_modules (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    module_id       BIGINT UNSIGNED NOT NULL,
    is_enabled      TINYINT(1)      NOT NULL DEFAULT 0,
    settings_json   JSON            NULL,
    enabled_at      DATETIME(6)     NULL,
    disabled_at     DATETIME(6)     NULL,
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_org_module (organization_id, module_id),
    CONSTRAINT fk_org_modules_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE,
    CONSTRAINT fk_org_modules_module
        FOREIGN KEY (module_id) REFERENCES modules (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- 4. TENANT-SCOPED AUTHORIZATION, MEMBERSHIPS & INVITATIONS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS roles (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    code            VARCHAR(50)     NOT NULL,
    name            VARCHAR(100)    NOT NULL,
    is_system       TINYINT(1)      NOT NULL DEFAULT 1,
    description     TEXT            NULL,
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_roles_org_code (organization_id, code),
    UNIQUE KEY uq_roles_org_id (organization_id, id), -- Enables composite FK
    CONSTRAINT fk_roles_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    role_id         BIGINT UNSIGNED NOT NULL,
    permission_id   BIGINT UNSIGNED NOT NULL,
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_role_permissions (organization_id, role_id, permission_id),
    CONSTRAINT fk_rp_org_role
        FOREIGN KEY (organization_id, role_id) REFERENCES roles (organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_permission
        FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS organization_members (
    id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id      BIGINT UNSIGNED NOT NULL,
    user_id              BIGINT UNSIGNED NOT NULL,
    role_id              BIGINT UNSIGNED NOT NULL,
    member_type          ENUM('employee','contractor','external_observer') NOT NULL DEFAULT 'employee',
    employee_code        VARCHAR(50)     NULL, -- Normalize "" -> NULL in service layer
    job_title            VARCHAR(100)    NULL,
    department           VARCHAR(100)    NULL,
    access_scope         ENUM('all_branches','assigned_branches') NOT NULL DEFAULT 'assigned_branches',
    status               ENUM('invited','active','suspended','removed') NOT NULL DEFAULT 'active',
    invited_by_member_id BIGINT UNSIGNED NULL,
    joined_at            DATETIME(6)     NULL,
    last_login_at        DATETIME(6)     NULL,
    created_at           DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at           DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_org_members_org_user (organization_id, user_id),
    UNIQUE KEY uq_org_members_org_empcode (organization_id, employee_code),
    UNIQUE KEY uq_org_members_org_id (organization_id, id), -- Enables composite FK
    KEY idx_org_members_user_status (user_id, status),
    CONSTRAINT fk_om_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE,
    CONSTRAINT fk_om_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
    CONSTRAINT fk_om_org_role
        FOREIGN KEY (organization_id, role_id) REFERENCES roles (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_om_org_inviter
        FOREIGN KEY (organization_id, invited_by_member_id) REFERENCES organization_members (organization_id, id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS branches (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    code            VARCHAR(40)     NOT NULL,
    name            VARCHAR(150)    NOT NULL,
    address         TEXT            NULL,
    status          ENUM('active','inactive','archived') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_branches_org_code (organization_id, code),
    UNIQUE KEY uq_branches_org_id (organization_id, id), -- Enables composite FK
    CONSTRAINT fk_branches_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS warehouses (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    branch_id       BIGINT UNSIGNED NOT NULL,
    code            VARCHAR(40)     NOT NULL,
    name            VARCHAR(150)    NOT NULL,
    status          ENUM('active','inactive','archived') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_warehouses_org_code (organization_id, code),
    UNIQUE KEY uq_warehouses_org_id (organization_id, id), -- Enables composite FK
    CONSTRAINT fk_warehouses_org_branch
        FOREIGN KEY (organization_id, branch_id) REFERENCES branches (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS branch_memberships (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    branch_id       BIGINT UNSIGNED NOT NULL,
    member_id       BIGINT UNSIGNED NOT NULL,
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_branch_memberships (organization_id, branch_id, member_id),
    CONSTRAINT fk_bm_org_branch
        FOREIGN KEY (organization_id, branch_id) REFERENCES branches (organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_bm_org_member
        FOREIGN KEY (organization_id, member_id) REFERENCES organization_members (organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS organization_invitations (
    id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id       BIGINT UNSIGNED NOT NULL,
    email                 VARCHAR(255)    NOT NULL,
    role_id               BIGINT UNSIGNED NOT NULL,
    member_type           ENUM('employee','contractor','external_observer') NOT NULL DEFAULT 'employee',
    job_title             VARCHAR(100)    NULL, -- Fix: added from Spec 5.3
    department            VARCHAR(100)    NULL, -- Fix: added from Spec 5.3
    employee_code         VARCHAR(50)     NULL, -- Fix: added from Spec 5.3
    access_scope          ENUM('all_branches','assigned_branches') NOT NULL DEFAULT 'assigned_branches',
    invitation_token_hash CHAR(64)        NOT NULL,
    status                ENUM('pending','accepted','expired','revoked') NOT NULL DEFAULT 'pending',
    invited_by_member_id  BIGINT UNSIGNED NOT NULL,
    expires_at            DATETIME(6)     NOT NULL,
    accepted_at           DATETIME(6)     NULL,
    created_at            DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_org_inv_token_hash (invitation_token_hash),
    UNIQUE KEY uq_org_inv_org_id (organization_id, id),
    KEY idx_org_inv_org_email_status (organization_id, email, status),
    CONSTRAINT fk_oi_org_role
        FOREIGN KEY (organization_id, role_id) REFERENCES roles (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_oi_org_inviter
        FOREIGN KEY (organization_id, invited_by_member_id) REFERENCES organization_members (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Fix: Join table so invitations persist exact assigned branch scope
CREATE TABLE IF NOT EXISTS invitation_branches (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    invitation_id   BIGINT UNSIGNED NOT NULL,
    branch_id       BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_invitation_branches (organization_id, invitation_id, branch_id),
    CONSTRAINT fk_ib_org_invitation
        FOREIGN KEY (organization_id, invitation_id) REFERENCES organization_invitations (organization_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_ib_org_branch
        FOREIGN KEY (organization_id, branch_id) REFERENCES branches (organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- 5. CATALOG, CUSTOMERS & SUPPLIERS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS catalog_categories (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name            VARCHAR(120)    NOT NULL,
    description     TEXT            NULL,
    status          ENUM('active','archived') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_cat_categories_org_name (organization_id, name),
    UNIQUE KEY uq_cat_categories_org_id (organization_id, id),
    CONSTRAINT fk_cc_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS catalog_items (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    category_id     BIGINT UNSIGNED NULL,
    code            VARCHAR(60)     NULL, -- SKU; normalize "" -> NULL
    name            VARCHAR(180)    NOT NULL,
    description     TEXT            NULL,
    item_type       ENUM('PHYSICAL_PRODUCT','SERVICE') NOT NULL DEFAULT 'PHYSICAL_PRODUCT',
    unit_of_measure VARCHAR(40)     NOT NULL DEFAULT 'unit',
    unit_price      DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    track_inventory TINYINT(1)      NOT NULL DEFAULT 0,
    status          ENUM('active','inactive','archived') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_catalog_items_org_code (organization_id, code),
    UNIQUE KEY uq_catalog_items_org_id (organization_id, id),
    KEY idx_catalog_items_org_status_type (organization_id, status, item_type),
    CONSTRAINT chk_catalog_price_non_neg CHECK (unit_price >= 0.00),
    CONSTRAINT chk_service_no_inventory CHECK (item_type <> 'SERVICE' OR track_inventory = 0),
    CONSTRAINT fk_ci_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE,
    CONSTRAINT fk_ci_org_category
        FOREIGN KEY (organization_id, category_id) REFERENCES catalog_categories (organization_id, id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS customers (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name            VARCHAR(150)    NOT NULL,
    email           VARCHAR(255)    NULL,
    phone           VARCHAR(40)     NULL,
    address         TEXT            NULL,
    notes           TEXT            NULL,
    status          ENUM('active','archived') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_customers_org_id (organization_id, id),
    KEY idx_customers_org_status_name (organization_id, status, name),
    CONSTRAINT fk_customers_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS suppliers (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    name            VARCHAR(150)    NOT NULL,
    email           VARCHAR(255)    NULL,
    phone           VARCHAR(40)     NULL,
    address         TEXT            NULL,
    notes           TEXT            NULL,
    status          ENUM('active','archived') NOT NULL DEFAULT 'active',
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_suppliers_org_id (organization_id, id),
    KEY idx_suppliers_org_status_name (organization_id, status, name),
    CONSTRAINT fk_suppliers_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- 6. INVENTORY, SALES & PAYMENTS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inventory_balances (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    warehouse_id    BIGINT UNSIGNED NOT NULL,
    catalog_item_id BIGINT UNSIGNED NOT NULL,
    quantity        DECIMAL(18,3)   NOT NULL DEFAULT 0.000,
    updated_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_inv_bal_org_wh_item (organization_id, warehouse_id, catalog_item_id),
    CONSTRAINT chk_inv_bal_non_neg CHECK (quantity >= 0.000),
    CONSTRAINT fk_ib_org_warehouse
        FOREIGN KEY (organization_id, warehouse_id) REFERENCES warehouses (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_ib_org_item
        FOREIGN KEY (organization_id, catalog_item_id) REFERENCES catalog_items (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS stock_movements (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    warehouse_id    BIGINT UNSIGNED NOT NULL,
    catalog_item_id BIGINT UNSIGNED NOT NULL,
    member_id       BIGINT UNSIGNED NOT NULL,
    movement_type   ENUM('OPENING','IN','OUT','ADJUSTMENT','SALE','VOID_REVERSAL','RETURN') NOT NULL,
    quantity        DECIMAL(18,3)   NOT NULL,
    reference_type  VARCHAR(50)     NULL,
    reference_id    BIGINT UNSIGNED NULL,
    note            VARCHAR(255)    NULL,
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_sm_org_wh_item_created (organization_id, warehouse_id, catalog_item_id, created_at),
    KEY idx_sm_org_ref (organization_id, reference_type, reference_id),
    CONSTRAINT chk_sm_qty_nonzero CHECK (quantity <> 0.000),
    CONSTRAINT fk_sm_org_warehouse
        FOREIGN KEY (organization_id, warehouse_id) REFERENCES warehouses (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_sm_org_item
        FOREIGN KEY (organization_id, catalog_item_id) REFERENCES catalog_items (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_sm_org_member
        FOREIGN KEY (organization_id, member_id) REFERENCES organization_members (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS sales (
    id                   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id      BIGINT UNSIGNED NOT NULL,
    branch_id            BIGINT UNSIGNED NOT NULL,
    warehouse_id         BIGINT UNSIGNED NULL,
    customer_id          BIGINT UNSIGNED NULL,
    created_by_member_id BIGINT UNSIGNED NOT NULL,
    sale_number          VARCHAR(60)     NOT NULL,
    status               ENUM('DRAFT','CONFIRMED','VOID') NOT NULL DEFAULT 'DRAFT',
    payment_status       ENUM('UNPAID','PARTIALLY_PAID','PAID') NOT NULL DEFAULT 'UNPAID',
    subtotal             DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    discount_total       DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    tax_total            DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    grand_total          DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    idempotency_key      VARCHAR(100)    NULL, -- Normalize "" -> NULL
    version              INT UNSIGNED    NOT NULL DEFAULT 1, -- Optimistic/state concurrency guard
    created_at           DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    confirmed_at         DATETIME(6)     NULL,
    voided_at            DATETIME(6)     NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sales_org_number (organization_id, sale_number),
    UNIQUE KEY uq_sales_org_idempotency (organization_id, idempotency_key),
    UNIQUE KEY uq_sales_org_id (organization_id, id),
    KEY idx_sales_org_branch_created (organization_id, branch_id, created_at),
    KEY idx_sales_org_status_pay (organization_id, status, payment_status),
    CONSTRAINT chk_sales_totals_non_neg CHECK (
        subtotal >= 0.00 AND discount_total >= 0.00 AND tax_total >= 0.00 AND grand_total >= 0.00
    ),
    CONSTRAINT fk_sales_org_branch
        FOREIGN KEY (organization_id, branch_id) REFERENCES branches (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_sales_org_warehouse
        FOREIGN KEY (organization_id, warehouse_id) REFERENCES warehouses (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_sales_org_customer
        FOREIGN KEY (organization_id, customer_id) REFERENCES customers (organization_id, id) ON DELETE SET NULL,
    CONSTRAINT fk_sales_org_member
        FOREIGN KEY (organization_id, created_by_member_id) REFERENCES organization_members (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS sale_items (
    id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id    BIGINT UNSIGNED NOT NULL,
    sale_id            BIGINT UNSIGNED NOT NULL,
    catalog_item_id    BIGINT UNSIGNED NOT NULL,
    item_name_snapshot VARCHAR(180)    NOT NULL,
    item_code_snapshot VARCHAR(60)     NULL,
    quantity           DECIMAL(18,3)   NOT NULL,
    unit_price         DECIMAL(18,2)   NOT NULL,
    discount_amount    DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    tax_amount         DECIMAL(18,2)   NOT NULL DEFAULT 0.00,
    subtotal           DECIMAL(18,2)   NOT NULL,
    PRIMARY KEY (id),
    KEY idx_sale_items_org_sale (organization_id, sale_id),
    CONSTRAINT chk_sale_items_qty_pos CHECK (quantity > 0.000),
    CONSTRAINT chk_sale_items_money_non_neg CHECK (
        unit_price >= 0.00 AND discount_amount >= 0.00 AND tax_amount >= 0.00 AND subtotal >= 0.00
    ),
    CONSTRAINT fk_si_org_sale
        FOREIGN KEY (organization_id, sale_id) REFERENCES sales (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_si_org_item
        FOREIGN KEY (organization_id, catalog_item_id) REFERENCES catalog_items (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS payments (
    id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id       BIGINT UNSIGNED NOT NULL,
    sale_id               BIGINT UNSIGNED NOT NULL,
    payment_method        VARCHAR(40)     NOT NULL, -- cash, bank_transfer, qris_manual, etc.
    amount                DECIMAL(18,2)   NOT NULL,
    status                ENUM('recorded','voided') NOT NULL DEFAULT 'recorded',
    reference_number      VARCHAR(100)    NULL,
    recorded_by_member_id BIGINT UNSIGNED NOT NULL,
    voided_by_member_id   BIGINT UNSIGNED NULL,
    paid_at               DATETIME(6)     NOT NULL,
    voided_at             DATETIME(6)     NULL,
    created_at            DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_payments_org_sale (organization_id, sale_id),
    KEY idx_payments_org_paid_at (organization_id, paid_at),
    CONSTRAINT chk_payments_amount_pos CHECK (amount > 0.00),
    CONSTRAINT fk_pay_org_sale
        FOREIGN KEY (organization_id, sale_id) REFERENCES sales (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_pay_org_recorder
        FOREIGN KEY (organization_id, recorded_by_member_id) REFERENCES organization_members (organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_pay_org_voider
        FOREIGN KEY (organization_id, voided_by_member_id) REFERENCES organization_members (organization_id, id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- 7. AUDIT LOGS (APPEND-ONLY) & NOTIFICATIONS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS audit_logs (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    member_id       BIGINT UNSIGNED NULL,
    branch_id       BIGINT UNSIGNED NULL,
    action          VARCHAR(100)    NOT NULL,
    entity_type     VARCHAR(60)     NOT NULL,
    entity_id       VARCHAR(64)     NULL,
    result          ENUM('success','denied','failed') NOT NULL,
    request_id      VARCHAR(64)     NULL,
    ip_address      VARCHAR(45)     NULL,
    metadata_json   JSON            NULL, -- Must be sanitized; never store secrets/tokens
    created_at      DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_audit_org_created (organization_id, created_at),
    KEY idx_audit_org_action (organization_id, action, result),
    KEY idx_audit_org_branch (organization_id, branch_id, created_at),
    CONSTRAINT fk_audit_org
        FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE RESTRICT,
    CONSTRAINT fk_audit_org_member
        FOREIGN KEY (organization_id, member_id) REFERENCES organization_members (organization_id, id) ON DELETE SET NULL,
    CONSTRAINT fk_audit_org_branch
        FOREIGN KEY (organization_id, branch_id) REFERENCES branches (organization_id, id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS notifications (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id     BIGINT UNSIGNED NOT NULL,
    recipient_member_id BIGINT UNSIGNED NOT NULL,
    type                VARCHAR(60)     NOT NULL,
    title               VARCHAR(160)    NOT NULL,
    body                TEXT            NOT NULL,
    link_path           VARCHAR(255)    NULL,
    read_at             DATETIME(6)     NULL,
    created_at          DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_notif_org_recipient_read (organization_id, recipient_member_id, read_at, created_at),
    CONSTRAINT fk_notif_org_recipient
        FOREIGN KEY (organization_id, recipient_member_id) REFERENCES organization_members (organization_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS platform_audit_logs (
    id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    platform_admin_id BIGINT UNSIGNED NULL,
    target_org_id     BIGINT UNSIGNED NULL,
    action            VARCHAR(100)    NOT NULL,
    reason            VARCHAR(255)    NULL,
    result            ENUM('success','denied','failed') NOT NULL,
    request_id        VARCHAR(64)     NULL,
    metadata_json     JSON            NULL,
    created_at        DATETIME(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_plat_audit_created (created_at),
    KEY idx_plat_audit_target_org (target_org_id, created_at),
    CONSTRAINT fk_plat_audit_admin
        FOREIGN KEY (platform_admin_id) REFERENCES platform_admins (id) ON DELETE SET NULL,
    CONSTRAINT fk_plat_audit_org
        FOREIGN KEY (target_org_id) REFERENCES organizations (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

SET FOREIGN_KEY_CHECKS = 1;
