-- =============================================================================
-- Migration 0001: v1.0 -> v2.0 Approved Referential Action Corrections
-- Target Engine : MySQL 8.4 LTS (minimum MySQL 8.0.20+; NOT MariaDB)
-- Preserves     : All 32 tables, all 28 composite FKs, all CHECK constraints
-- Note          : DROP FOREIGN KEY and ADD CONSTRAINT are split into separate
--                 ALTER TABLE statements because Oracle MySQL 8.4 rejects
--                 reusing the same FK constraint name in one ALTER TABLE
--                 (ERROR 1826 / ER_FK_DUP_NAME).
-- =============================================================================

-- 1. organization_members.fk_om_org_inviter (ERROR 1830 fix)
ALTER TABLE organization_members
    DROP FOREIGN KEY fk_om_org_inviter;

ALTER TABLE organization_members
    ADD CONSTRAINT fk_om_org_inviter
        FOREIGN KEY (organization_id, invited_by_member_id)
        REFERENCES organization_members (organization_id, id)
        ON DELETE RESTRICT;

-- 2. catalog_items.fk_ci_org_category (ERROR 1830 fix)
ALTER TABLE catalog_items
    DROP FOREIGN KEY fk_ci_org_category;

ALTER TABLE catalog_items
    ADD CONSTRAINT fk_ci_org_category
        FOREIGN KEY (organization_id, category_id)
        REFERENCES catalog_categories (organization_id, id)
        ON DELETE RESTRICT;

-- 3. sales.fk_sales_org_customer (ERROR 1830 fix)
ALTER TABLE sales
    DROP FOREIGN KEY fk_sales_org_customer;

ALTER TABLE sales
    ADD CONSTRAINT fk_sales_org_customer
        FOREIGN KEY (organization_id, customer_id)
        REFERENCES customers (organization_id, id)
        ON DELETE RESTRICT;

-- 4. audit_logs.fk_audit_org_member (ERROR 1830 fix)
ALTER TABLE audit_logs
    DROP FOREIGN KEY fk_audit_org_member;

ALTER TABLE audit_logs
    ADD CONSTRAINT fk_audit_org_member
        FOREIGN KEY (organization_id, member_id)
        REFERENCES organization_members (organization_id, id)
        ON DELETE RESTRICT;

-- 5. audit_logs.fk_audit_org_branch (ERROR 1830 fix)
ALTER TABLE audit_logs
    DROP FOREIGN KEY fk_audit_org_branch;

ALTER TABLE audit_logs
    ADD CONSTRAINT fk_audit_org_branch
        FOREIGN KEY (organization_id, branch_id)
        REFERENCES branches (organization_id, id)
        ON DELETE RESTRICT;

-- 6. module_dependencies.fk_mod_dep_module (ERROR 3823 fix)
ALTER TABLE module_dependencies
    DROP FOREIGN KEY fk_mod_dep_module;

ALTER TABLE module_dependencies
    ADD CONSTRAINT fk_mod_dep_module
        FOREIGN KEY (module_id)
        REFERENCES modules (id)
        ON DELETE RESTRICT;
