import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mysql, { type Connection, type RowDataPacket } from 'mysql2/promise';
import {
  assertSafeTestDatabaseName,
  buildPreMigrationV1Sql,
  EXPECTED_CHECK_CONSTRAINTS,
  EXPECTED_RESTRICT_FKS,
  validateOracleMysql84,
} from '../src/core/mysqlGatePolicy';

/**
 * BizFlow — Real Oracle MySQL 8.4.x LTS Database Gate Verification Script
 *
 * Executes BOTH isolated verification suites:
 *   Suite A — Fresh Installation (database/schema_mysql_v2.sql on empty DB)
 *     [PASS 1/8] Oracle MySQL 8.4.x LTS only (rejects MariaDB, Percona, <8.4, >=8.5)
 *     [PASS 2/8] schema_mysql_v2.sql executes cleanly
 *     [PASS 3/8] Exact 32 BASE TABLEs exist
 *     [PASS 4/8] Exact 28 composite tenant FKs (leading with organization_id) exist
 *     [PASS 5/8] All 10 CHECK constraints exist AND are enforced (errno 3819)
 *     [PASS 6/8] All 3 seed SQL files run twice idempotently with 0 warnings (6/20/4/32 rows)
 *     [PASS 7/8] Two-connection SELECT ... FOR UPDATE row locking blocks (errno 1205)
 *     [PASS 8/8] All 6 ON DELETE RESTRICT FKs verified in metadata AND unshadowed runtime DELETE (errno 1451)
 *
 *   Suite B — Upgrade Migration (isolated sibling temp DB: <db>_upgrade_tmp)
 *     - Empirically proves unmodified schema_mysql_v1.sql fails on Oracle MySQL 8.4.x (errno 3823/1830)
 *     - Loads pre-migration v1-equivalent baseline (6 FKs as NO ACTION) + seeds + fixture data
 *     - Runs database/migrations/0001_fix_referential_actions.sql verbatim
 *     - Asserts fixture row counts stay intact and all 6 FKs become DELETE_RULE = 'RESTRICT'
 *     - Asserts 100% parity with Fresh v2.0 DB (32 tables, 28 composite FKs, 10 CHECKs, all columns)
 *
 * Usage:
 *   MYSQL_TEST_URL="mysql://root:<password>@127.0.0.1:3306/bizflow_gate_test" npm run test:mysql-gate
 */

const ROOT = path.resolve(process.cwd());

function readSqlFile(relPath: string): string {
  const full = path.resolve(ROOT, relPath);
  if (!full.startsWith(ROOT + path.sep)) {
    throw new Error(`Unsafe SQL path: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8');
}

function getErrno(err: unknown): number | undefined {
  if (err && typeof err === 'object' && 'errno' in err) {
    return Number((err as { errno: unknown }).errno);
  }
  return undefined;
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) {
    throw new Error(`GATE FAILED: ${message}`);
  }
}

async function expectMysqlError(
  label: string,
  fn: () => Promise<unknown>,
  expectedErrnos: number | number[]
): Promise<number> {
  const allowed = Array.isArray(expectedErrnos) ? expectedErrnos : [expectedErrnos];
  try {
    await fn();
  } catch (err) {
    const errno = getErrno(err);
    assert(
      errno !== undefined && allowed.includes(errno),
      `${label}: expected MySQL errno ${allowed.join('/')}, got ${errno ?? 'none'} (${err instanceof Error ? err.message : String(err)})`
    );
    return errno;
  }
  throw new Error(`GATE FAILED: ${label} unexpectedly succeeded (expected errno ${allowed.join('/')}).`);
}

interface SchemaSnapshot {
  tables: string[];
  columns: string[];
  compositeFks: string[];
  checks: string[];
}

async function captureSchemaSnapshot(conn: Connection, dbName: string): Promise<SchemaSnapshot> {
  const [tableRows] = await conn.query<RowDataPacket[]>(
    `SELECT table_name AS table_name
     FROM information_schema.tables
     WHERE table_schema = ? AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
    [dbName]
  );

  const [colRows] = await conn.query<RowDataPacket[]>(
    `SELECT table_name AS table_name,
            column_name AS column_name,
            column_type AS column_type,
            is_nullable AS is_nullable
     FROM information_schema.columns
     WHERE table_schema = ?
     ORDER BY table_name, ordinal_position`,
    [dbName]
  );

  const [fkRows] = await conn.query<RowDataPacket[]>(
    `SELECT kcu.table_name AS table_name,
            kcu.constraint_name AS constraint_name,
            kcu.ordinal_position AS ordinal_position,
            kcu.column_name AS column_name,
            kcu.referenced_table_name AS referenced_table_name,
            kcu.referenced_column_name AS referenced_column_name,
            rc.delete_rule AS delete_rule
     FROM information_schema.key_column_usage kcu
     JOIN information_schema.referential_constraints rc
       ON rc.constraint_schema = kcu.table_schema
      AND rc.table_name = kcu.table_name
      AND rc.constraint_name = kcu.constraint_name
     JOIN (
       SELECT table_name, constraint_name
       FROM information_schema.key_column_usage
       WHERE table_schema = ? AND referenced_table_name IS NOT NULL
       GROUP BY table_name, constraint_name
       HAVING COUNT(*) >= 2
          AND MIN(CASE WHEN ordinal_position = 1 THEN column_name END) = 'organization_id'
     ) cf
       ON cf.table_name = kcu.table_name AND cf.constraint_name = kcu.constraint_name
     WHERE kcu.table_schema = ?
     ORDER BY kcu.table_name, kcu.constraint_name, kcu.ordinal_position`,
    [dbName, dbName]
  );

  const [chkRows] = await conn.query<RowDataPacket[]>(
    `SELECT tc.table_name AS table_name,
            tc.constraint_name AS constraint_name
     FROM information_schema.table_constraints tc
     WHERE tc.constraint_schema = ? AND tc.constraint_type = 'CHECK'
     ORDER BY tc.table_name, tc.constraint_name`,
    [dbName]
  );

  return {
    tables: tableRows.map((r) => String(r.table_name)),
    columns: colRows.map(
      (r) => `${r.table_name}.${r.column_name}:${r.column_type}:${r.is_nullable}`
    ),
    compositeFks: fkRows.map(
      (r) =>
        `${r.table_name}.${r.constraint_name}[${r.ordinal_position}]:${r.column_name}->${r.referenced_table_name}.${r.referenced_column_name}:${r.delete_rule}`
    ),
    checks: chkRows.map((r) => `${r.table_name}.${r.constraint_name}`),
  };
}

function buildDbUri(baseUrl: string, dbName: string): string {
  const u = new URL(baseUrl);
  u.pathname = `/${dbName}`;
  return u.toString();
}

async function seedIdempotentlyZeroWarnings(conn: Connection): Promise<void> {
  for (const seedPath of [
    'database/seed_business_types.sql',
    'database/seed_modules.sql',
    'database/seed_permissions.sql',
  ]) {
    const seedSql = readSqlFile(seedPath);
    console.log(`[INFO] Menjalankan seed ${seedPath} (run 1)...`);
    await conn.query(seedSql);
    const [warn1] = await conn.query<RowDataPacket[]>('SHOW WARNINGS');
    assert(
      warn1.length === 0,
      `Seed ${seedPath} (run 1) menghasilkan warning MySQL: ${JSON.stringify(warn1)}`
    );
    console.log(`[INFO] Menjalankan seed ${seedPath} (run 2)...`);
    await conn.query(seedSql);
    const [warn2] = await conn.query<RowDataPacket[]>('SHOW WARNINGS');
    assert(
      warn2.length === 0,
      `Seed ${seedPath} (run 2) menghasilkan warning MySQL: ${JSON.stringify(warn2)}`
    );
  }

  const [bt] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM business_types');
  const [mod] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM modules');
  const [dep] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM module_dependencies');
  const [perm] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM permissions');
  assert(Number(bt[0].cnt) === 6, `Expected 6 business_types, got ${bt[0].cnt}`);
  assert(Number(mod[0].cnt) === 20, `Expected 20 modules, got ${mod[0].cnt}`);
  assert(Number(dep[0].cnt) === 4, `Expected 4 module_dependencies, got ${dep[0].cnt}`);
  assert(Number(perm[0].cnt) === 32, `Expected 32 permissions, got ${perm[0].cnt}`);
}

async function runAllTenCheckTests(conn: Connection): Promise<void> {
  await conn.beginTransaction();
  try {
    const [invMod] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM modules WHERE code = 'INVENTORY'"
    );
    const invModId = Number(invMod[0].id);

    // 1. chk_module_dep_not_self
    await expectMysqlError(
      'CHECK chk_module_dep_not_self',
      () =>
        conn.query(
          'INSERT INTO module_dependencies (module_id, depends_on_module_id) VALUES (?, ?)',
          [invModId, invModId]
        ),
      3819
    );

    const [btRow] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM business_types WHERE code = 'RETAIL'"
    );
    const btId = Number(btRow[0].id);
    const [uRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO users (email, password_hash, full_name, status) VALUES ('chk@bizflow.test', 'hash', 'Check User', 'active')"
    );
    const userId = uRes.insertId;

    // 2. chk_org_tax_rate (low & high)
    await expectMysqlError(
      'CHECK chk_org_tax_rate (<0)',
      () =>
        conn.query(
          "INSERT INTO organizations (name, slug, primary_business_type_id, default_tax_rate, created_by_user_id) VALUES ('Bad Tax Low', 'chk-tax-low', ?, -0.01, ?)",
          [btId, userId]
        ),
      3819
    );
    await expectMysqlError(
      'CHECK chk_org_tax_rate (>100)',
      () =>
        conn.query(
          "INSERT INTO organizations (name, slug, primary_business_type_id, default_tax_rate, created_by_user_id) VALUES ('Bad Tax High', 'chk-tax-high', ?, 100.01, ?)",
          [btId, userId]
        ),
      3819
    );

    // Valid fixture graph inside rolled-back tx
    const [oRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO organizations (name, slug, primary_business_type_id, created_by_user_id) VALUES ('Check Org', 'chk-org', ?, ?)",
      [btId, userId]
    );
    const orgId = oRes.insertId;
    const [rRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO roles (organization_id, code, name) VALUES (?, 'OWNER', 'Owner')",
      [orgId]
    );
    const [mRes] = await conn.query<mysql.ResultSetHeader>(
      'INSERT INTO organization_members (organization_id, user_id, role_id) VALUES (?, ?, ?)',
      [orgId, userId, rRes.insertId]
    );
    const memberId = mRes.insertId;
    const [brRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO branches (organization_id, code, name) VALUES (?, 'CHKBR', 'Check Branch')",
      [orgId]
    );
    const branchId = brRes.insertId;
    const [whRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO warehouses (organization_id, branch_id, code, name) VALUES (?, ?, 'CHKWH', 'Check WH')",
      [orgId, branchId]
    );
    const whId = whRes.insertId;

    // 3. chk_catalog_price_non_neg
    await expectMysqlError(
      'CHECK chk_catalog_price_non_neg',
      () =>
        conn.query(
          "INSERT INTO catalog_items (organization_id, name, item_type, unit_price) VALUES (?, 'Neg Price', 'PHYSICAL_PRODUCT', -0.01)",
          [orgId]
        ),
      3819
    );

    // 4. chk_service_no_inventory
    await expectMysqlError(
      'CHECK chk_service_no_inventory',
      () =>
        conn.query(
          "INSERT INTO catalog_items (organization_id, name, item_type, track_inventory) VALUES (?, 'Bad Service', 'SERVICE', 1)",
          [orgId]
        ),
      3819
    );

    const [itemRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO catalog_items (organization_id, name, item_type, unit_price, track_inventory) VALUES (?, 'Valid Item', 'PHYSICAL_PRODUCT', 100.00, 1)",
      [orgId]
    );
    const itemId = itemRes.insertId;

    // 5. chk_inv_bal_non_neg
    await expectMysqlError(
      'CHECK chk_inv_bal_non_neg',
      () =>
        conn.query(
          'INSERT INTO inventory_balances (organization_id, warehouse_id, catalog_item_id, quantity) VALUES (?, ?, ?, -0.001)',
          [orgId, whId, itemId]
        ),
      3819
    );

    // 6. chk_sm_qty_nonzero
    await expectMysqlError(
      'CHECK chk_sm_qty_nonzero',
      () =>
        conn.query(
          "INSERT INTO stock_movements (organization_id, warehouse_id, catalog_item_id, member_id, movement_type, quantity) VALUES (?, ?, ?, ?, 'ADJUSTMENT', 0.000)",
          [orgId, whId, itemId, memberId]
        ),
      3819
    );

    // 7. chk_sales_totals_non_neg
    await expectMysqlError(
      'CHECK chk_sales_totals_non_neg',
      () =>
        conn.query(
          "INSERT INTO sales (organization_id, branch_id, warehouse_id, created_by_member_id, sale_number, grand_total) VALUES (?, ?, ?, ?, 'SL-BAD', -0.01)",
          [orgId, branchId, whId, memberId]
        ),
      3819
    );

    const [saleRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO sales (organization_id, branch_id, warehouse_id, created_by_member_id, sale_number, subtotal, grand_total) VALUES (?, ?, ?, ?, 'SL-CHK-OK', 100.00, 100.00)",
      [orgId, branchId, whId, memberId]
    );
    const saleId = saleRes.insertId;

    // 8. chk_sale_items_qty_pos
    await expectMysqlError(
      'CHECK chk_sale_items_qty_pos',
      () =>
        conn.query(
          "INSERT INTO sale_items (organization_id, sale_id, catalog_item_id, item_name_snapshot, quantity, unit_price, subtotal) VALUES (?, ?, ?, 'Valid Item', 0.000, 100.00, 0.00)",
          [orgId, saleId, itemId]
        ),
      3819
    );

    // 9. chk_sale_items_money_non_neg
    await expectMysqlError(
      'CHECK chk_sale_items_money_non_neg',
      () =>
        conn.query(
          "INSERT INTO sale_items (organization_id, sale_id, catalog_item_id, item_name_snapshot, quantity, unit_price, subtotal) VALUES (?, ?, ?, 'Valid Item', 1.000, 100.00, -0.01)",
          [orgId, saleId, itemId]
        ),
      3819
    );

    // 10. chk_payments_amount_pos
    await expectMysqlError(
      'CHECK chk_payments_amount_pos',
      () =>
        conn.query(
          "INSERT INTO payments (organization_id, sale_id, payment_method, amount, recorded_by_member_id, paid_at) VALUES (?, ?, 'cash', 0.00, ?, UTC_TIMESTAMP(6))",
          [orgId, saleId, memberId]
        ),
      3819
    );
  } finally {
    await conn.rollback();
  }
}

async function verifyAllSixRestrictFks(conn: Connection, dbName: string): Promise<void> {
  // Metadata assertion: exact DELETE_RULE = 'RESTRICT' for all 6 corrected constraints
  for (const fk of EXPECTED_RESTRICT_FKS) {
    const [rcRows] = await conn.query<RowDataPacket[]>(
      `SELECT DELETE_RULE AS DELETE_RULE
       FROM information_schema.referential_constraints
       WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
      [dbName, fk.table, fk.name]
    );
    const deleteRule = String(rcRows[0]?.DELETE_RULE ?? '');
    assert(
      deleteRule === 'RESTRICT',
      `Metadata FK ${fk.table}.${fk.name}: DELETE_RULE='${deleteRule}', diharapkan 'RESTRICT'.`
    );
  }

  // Unshadowed runtime DELETE tests — each FK is the SOLE referencing constraint inside a rolled-back tx
  await conn.beginTransaction();
  try {
    const [btRow] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM business_types WHERE code = 'RETAIL'"
    );
    const btId = Number(btRow[0].id);

    const insertUser = async (email: string) => {
      const [res] = await conn.query<mysql.ResultSetHeader>(
        "INSERT INTO users (email, password_hash, full_name, status) VALUES (?, 'hash', 'Test', 'active')",
        [email]
      );
      return res.insertId;
    };

    const uOwner = await insertUser('r-owner@bizflow.test');
    const uInviter = await insertUser('r-inviter@bizflow.test');
    const uInvitee = await insertUser('r-invitee@bizflow.test');
    const uAudit = await insertUser('r-audit@bizflow.test');

    const [oRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO organizations (name, slug, primary_business_type_id, created_by_user_id) VALUES ('Restrict Org', 'restrict-org', ?, ?)",
      [btId, uOwner]
    );
    const orgId = oRes.insertId;
    const [rRes] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO roles (organization_id, code, name) VALUES (?, 'STAFF', 'Staff')",
      [orgId]
    );
    const roleId = rRes.insertId;

    const [mOwner] = await conn.query<mysql.ResultSetHeader>(
      'INSERT INTO organization_members (organization_id, user_id, role_id) VALUES (?, ?, ?)',
      [orgId, uOwner, roleId]
    );
    const [mInviter] = await conn.query<mysql.ResultSetHeader>(
      'INSERT INTO organization_members (organization_id, user_id, role_id) VALUES (?, ?, ?)',
      [orgId, uInviter, roleId]
    );
    await conn.query(
      'INSERT INTO organization_members (organization_id, user_id, role_id, invited_by_member_id) VALUES (?, ?, ?, ?)',
      [orgId, uInvitee, roleId, mInviter.insertId]
    );
    const [mAudit] = await conn.query<mysql.ResultSetHeader>(
      'INSERT INTO organization_members (organization_id, user_id, role_id) VALUES (?, ?, ?)',
      [orgId, uAudit, roleId]
    );

    const [brMain] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO branches (organization_id, code, name) VALUES (?, 'BRMAIN', 'Branch Main')",
      [orgId]
    );
    const [brAuditOnly] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO branches (organization_id, code, name) VALUES (?, 'BRAUD', 'Branch Audit Only')",
      [orgId]
    );
    const [cat] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO catalog_categories (organization_id, name) VALUES (?, 'Cat Restrict')",
      [orgId]
    );
    await conn.query(
      "INSERT INTO catalog_items (organization_id, category_id, name, item_type) VALUES (?, ?, 'Item Restrict', 'SERVICE')",
      [orgId, cat.insertId]
    );
    const [cust] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO customers (organization_id, name) VALUES (?, 'Cust Restrict')",
      [orgId]
    );
    await conn.query(
      "INSERT INTO sales (organization_id, branch_id, customer_id, created_by_member_id, sale_number) VALUES (?, ?, ?, ?, 'SL-RST-1')",
      [orgId, brMain.insertId, cust.insertId, mOwner.insertId]
    );
    await conn.query(
      "INSERT INTO audit_logs (organization_id, member_id, branch_id, action, entity_type, result) VALUES (?, ?, NULL, 'm_only', 'test', 'success')",
      [orgId, mAudit.insertId]
    );
    await conn.query(
      "INSERT INTO audit_logs (organization_id, member_id, branch_id, action, entity_type, result) VALUES (?, NULL, ?, 'b_only', 'test', 'success')",
      [orgId, brAuditOnly.insertId]
    );
    const [modA] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO modules (code, name, is_core, is_available, sort_order) VALUES ('TMP_MOD_A', 'Tmp A', 0, 0, 998)"
    );
    const [modB] = await conn.query<mysql.ResultSetHeader>(
      "INSERT INTO modules (code, name, is_core, is_available, sort_order) VALUES ('TMP_MOD_B', 'Tmp B', 0, 0, 999)"
    );
    await conn.query(
      'INSERT INTO module_dependencies (module_id, depends_on_module_id) VALUES (?, ?)',
      [modA.insertId, modB.insertId]
    );

    // 1. fk_om_org_inviter (sole ref on mInviter)
    await expectMysqlError('RESTRICT fk_om_org_inviter', () => conn.query('DELETE FROM organization_members WHERE id = ?', [mInviter.insertId]), 1451);
    // 2. fk_ci_org_category (sole ref on cat)
    await expectMysqlError('RESTRICT fk_ci_org_category', () => conn.query('DELETE FROM catalog_categories WHERE id = ?', [cat.insertId]), 1451);
    // 3. fk_sales_org_customer (sole ref on cust)
    await expectMysqlError('RESTRICT fk_sales_org_customer', () => conn.query('DELETE FROM customers WHERE id = ?', [cust.insertId]), 1451);
    // 4. fk_audit_org_member (sole ref on mAudit)
    await expectMysqlError('RESTRICT fk_audit_org_member', () => conn.query('DELETE FROM organization_members WHERE id = ?', [mAudit.insertId]), 1451);
    // 5. fk_audit_org_branch (sole ref on brAuditOnly)
    await expectMysqlError('RESTRICT fk_audit_org_branch', () => conn.query('DELETE FROM branches WHERE id = ?', [brAuditOnly.insertId]), 1451);
    // 6. fk_mod_dep_module (sole ref on modA)
    await expectMysqlError('RESTRICT fk_mod_dep_module', () => conn.query('DELETE FROM modules WHERE id = ?', [modA.insertId]), 1451);
  } finally {
    await conn.rollback();
  }
}

async function runLockContentionTest(conn1: Connection, conn2: Connection): Promise<void> {
  await conn1.query('DELETE FROM organizations WHERE slug = ?', ['gate-lock-org']);
  await conn1.query('DELETE FROM users WHERE email = ?', ['gatelock@bizflow.test']);

  const [btRow] = await conn1.query<RowDataPacket[]>(
    "SELECT id FROM business_types WHERE code = 'RETAIL'"
  );
  const btId = Number(btRow[0].id);
  const [uRes] = await conn1.query<mysql.ResultSetHeader>(
    "INSERT INTO users (email, password_hash, full_name, status) VALUES ('gatelock@bizflow.test', 'hash', 'Lock User', 'active')"
  );
  const lockUserId = uRes.insertId;
  const [oRes] = await conn1.query<mysql.ResultSetHeader>(
    "INSERT INTO organizations (name, slug, primary_business_type_id, created_by_user_id) VALUES ('Lock Org', 'gate-lock-org', ?, ?)",
    [btId, lockUserId]
  );
  const lockOrgId = oRes.insertId;
  const [brRes] = await conn1.query<mysql.ResultSetHeader>(
    "INSERT INTO branches (organization_id, code, name) VALUES (?, 'JKT', 'Jakarta')",
    [lockOrgId]
  );
  const [whRes] = await conn1.query<mysql.ResultSetHeader>(
    "INSERT INTO warehouses (organization_id, branch_id, code, name) VALUES (?, ?, 'WH1', 'Gudang 1')",
    [lockOrgId, brRes.insertId]
  );
  const [itemRes] = await conn1.query<mysql.ResultSetHeader>(
    "INSERT INTO catalog_items (organization_id, name, item_type, unit_price, track_inventory) VALUES (?, 'Laptop', 'PHYSICAL_PRODUCT', 10000.00, 1)",
    [lockOrgId]
  );
  await conn1.query(
    'INSERT INTO inventory_balances (organization_id, warehouse_id, catalog_item_id, quantity) VALUES (?, ?, ?, 5.000)',
    [lockOrgId, whRes.insertId, itemRes.insertId]
  );

  try {
    await conn1.beginTransaction();
    await conn2.query('SET innodb_lock_wait_timeout = 1');
    await conn2.beginTransaction();
    await conn1.query(
      'SELECT quantity FROM inventory_balances WHERE organization_id = ? AND warehouse_id = ? AND catalog_item_id = ? FOR UPDATE',
      [lockOrgId, whRes.insertId, itemRes.insertId]
    );
    await expectMysqlError(
      'concurrent SELECT FOR UPDATE blocks second connection',
      () =>
        conn2.query(
          'SELECT quantity FROM inventory_balances WHERE organization_id = ? AND warehouse_id = ? AND catalog_item_id = ? FOR UPDATE',
          [lockOrgId, whRes.insertId, itemRes.insertId]
        ),
      1205
    );
  } finally {
    await conn2.rollback();
    await conn1.rollback();
    await conn1.query('DELETE FROM inventory_balances WHERE organization_id = ?', [lockOrgId]);
    await conn1.query('DELETE FROM catalog_items WHERE organization_id = ?', [lockOrgId]);
    await conn1.query('DELETE FROM warehouses WHERE organization_id = ?', [lockOrgId]);
    await conn1.query('DELETE FROM branches WHERE organization_id = ?', [lockOrgId]);
    await conn1.query('DELETE FROM organizations WHERE id = ?', [lockOrgId]);
    await conn1.query('DELETE FROM users WHERE id = ?', [lockUserId]);
  }
}

function diffArrays(label: string, fresh: string[], upgraded: string[]): void {
  const onlyFresh = fresh.filter((x) => !upgraded.includes(x));
  const onlyUpgraded = upgraded.filter((x) => !fresh.includes(x));
  assert(
    onlyFresh.length === 0 && onlyUpgraded.length === 0,
    `Schema parity mismatch (${label}): onlyFresh=${JSON.stringify(onlyFresh)} onlyUpgraded=${JSON.stringify(onlyUpgraded)}`
  );
}

async function runUpgradeMigrationSuite(
  rawUrl: string,
  baseDbName: string,
  freshSnapshot: SchemaSnapshot
): Promise<void> {
  const upgradeDb = `${baseDbName}_upgrade_tmp`;
  const probeDb = `${baseDbName}_v1_probe_tmp`;
  assert(assertSafeTestDatabaseName(upgradeDb).ok, `Unsafe upgrade DB name: ${upgradeDb}`);
  assert(assertSafeTestDatabaseName(probeDb).ok, `Unsafe probe DB name: ${probeDb}`);

  const adminConn = await mysql.createConnection({
    uri: buildDbUri(rawUrl, baseDbName),
    multipleStatements: true,
    timezone: 'Z',
  });

  try {
    // B1: Empirically prove raw schema_mysql_v1.sql is rejected by Oracle MySQL 8.4.x
    await adminConn.query(`DROP DATABASE IF EXISTS \`${probeDb}\``);
    await adminConn.query(
      `CREATE DATABASE \`${probeDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
    );
    const probeConn = await mysql.createConnection({
      uri: buildDbUri(rawUrl, probeDb),
      multipleStatements: true,
      timezone: 'Z',
    });
    try {
      const rawV1 = readSqlFile('database/schema_mysql_v1.sql');
      const v1Errno = await expectMysqlError(
        'raw schema_mysql_v1.sql must fail on Oracle MySQL 8.4.x (ERROR 3823/1830)',
        () => probeConn.query(rawV1),
        [3823, 1830]
      );
      console.log(`[PASS UPGRADE-B1] Raw schema_mysql_v1.sql ditolak sesuai temuan ADR-001 (errno ${v1Errno}).`);
    } finally {
      await probeConn.end();
      await adminConn.query(`DROP DATABASE IF EXISTS \`${probeDb}\``);
    }

    // B2: Load pre-migration v1-equivalent baseline (6 FKs as NO ACTION) + seeds + fixtures, then apply migration 0001
    await adminConn.query(`DROP DATABASE IF EXISTS \`${upgradeDb}\``);
    await adminConn.query(
      `CREATE DATABASE \`${upgradeDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
    );
    const upConn = await mysql.createConnection({
      uri: buildDbUri(rawUrl, upgradeDb),
      multipleStatements: true,
      timezone: 'Z',
    });
    try {
      const rawV1 = readSqlFile('database/schema_mysql_v1.sql');
      const { sql: preMigSql, replacedCount } = buildPreMigrationV1Sql(rawV1);
      assert(replacedCount === 6, `Expected 6 pre-migration FK transforms, got ${replacedCount}.`);
      await upConn.query(preMigSql);
      await seedIdempotentlyZeroWarnings(upConn);

      // Verify all 6 FKs are currently NO ACTION (NOT yet RESTRICT)
      for (const fk of EXPECTED_RESTRICT_FKS) {
        const [rc] = await upConn.query<RowDataPacket[]>(
          `SELECT DELETE_RULE AS DELETE_RULE FROM information_schema.referential_constraints
           WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
          [upgradeDb, fk.table, fk.name]
        );
        assert(
          String(rc[0]?.DELETE_RULE ?? '') === 'NO ACTION',
          `Pre-migration ${fk.table}.${fk.name} expected NO ACTION, got ${rc[0]?.DELETE_RULE}`
        );
      }

      // Insert fixture rows to prove migration preserves existing tenant data
      const [btRow] = await upConn.query<RowDataPacket[]>(
        "SELECT id FROM business_types WHERE code = 'RETAIL'"
      );
      const [uRes] = await upConn.query<mysql.ResultSetHeader>(
        "INSERT INTO users (email, password_hash, full_name, status) VALUES ('mig@bizflow.test', 'hash', 'Mig Owner', 'active')"
      );
      const [oRes] = await upConn.query<mysql.ResultSetHeader>(
        "INSERT INTO organizations (name, slug, primary_business_type_id, created_by_user_id) VALUES ('Mig Org', 'mig-org', ?, ?)",
        [Number(btRow[0].id), uRes.insertId]
      );
      const orgId = oRes.insertId;
      const [rRes] = await upConn.query<mysql.ResultSetHeader>(
        "INSERT INTO roles (organization_id, code, name) VALUES (?, 'OWNER', 'Owner')",
        [orgId]
      );
      const [mRes] = await upConn.query<mysql.ResultSetHeader>(
        'INSERT INTO organization_members (organization_id, user_id, role_id) VALUES (?, ?, ?)',
        [orgId, uRes.insertId, rRes.insertId]
      );
      const [brRes] = await upConn.query<mysql.ResultSetHeader>(
        "INSERT INTO branches (organization_id, code, name) VALUES (?, 'MIGBR', 'Mig Branch')",
        [orgId]
      );
      const [catRes] = await upConn.query<mysql.ResultSetHeader>(
        "INSERT INTO catalog_categories (organization_id, name) VALUES (?, 'Mig Cat')",
        [orgId]
      );
      await upConn.query(
        "INSERT INTO catalog_items (organization_id, category_id, name, item_type) VALUES (?, ?, 'Mig Item', 'SERVICE')",
        [orgId, catRes.insertId]
      );
      const [custRes] = await upConn.query<mysql.ResultSetHeader>(
        "INSERT INTO customers (organization_id, name) VALUES (?, 'Mig Customer')",
        [orgId]
      );
      await upConn.query(
        "INSERT INTO sales (organization_id, branch_id, customer_id, created_by_member_id, sale_number) VALUES (?, ?, ?, ?, 'SL-MIG-1')",
        [orgId, brRes.insertId, custRes.insertId, mRes.insertId]
      );
      await upConn.query(
        "INSERT INTO audit_logs (organization_id, member_id, branch_id, action, entity_type, result) VALUES (?, ?, ?, 'mig_fixture', 'sale', 'success')",
        [orgId, mRes.insertId, brRes.insertId]
      );

      // Run auditable migration 0001 verbatim
      const migrationSql = readSqlFile('database/migrations/0001_fix_referential_actions.sql');
      await upConn.query(migrationSql);

      // Verify fixture data preserved intact
      const [[orgCnt], [saleCnt], [auditCnt], [itemCnt]] = await Promise.all([
        upConn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM organizations WHERE id = ?', [orgId]),
        upConn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM sales WHERE organization_id = ?', [orgId]),
        upConn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM audit_logs WHERE organization_id = ?', [orgId]),
        upConn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM catalog_items WHERE organization_id = ?', [orgId]),
      ]);
      assert(
        Number(orgCnt[0].cnt) === 1 &&
          Number(saleCnt[0].cnt) === 1 &&
          Number(auditCnt[0].cnt) === 1 &&
          Number(itemCnt[0].cnt) === 1,
        'Fixture data hilang/berubah setelah migration 0001.'
      );

      // Verify all 6 FKs (including single-column fk_mod_dep_module) are now RESTRICT
      for (const fk of EXPECTED_RESTRICT_FKS) {
        const [rc] = await upConn.query<RowDataPacket[]>(
          `SELECT DELETE_RULE AS DELETE_RULE FROM information_schema.referential_constraints
           WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
          [upgradeDb, fk.table, fk.name]
        );
        assert(
          String(rc[0]?.DELETE_RULE ?? '') === 'RESTRICT',
          `Post-migration ${fk.table}.${fk.name} expected RESTRICT, got ${rc[0]?.DELETE_RULE}`
        );
      }

      // Verify 100% schema parity against Fresh v2.0 DB
      const upgradedSnapshot = await captureSchemaSnapshot(upConn, upgradeDb);
      diffArrays('tables', freshSnapshot.tables, upgradedSnapshot.tables);
      diffArrays('columns', freshSnapshot.columns, upgradedSnapshot.columns);
      diffArrays('compositeFks', freshSnapshot.compositeFks, upgradedSnapshot.compositeFks);
      diffArrays('checks', freshSnapshot.checks, upgradedSnapshot.checks);

      console.log(
        '[PASS UPGRADE-B2] Migration 0001_fix_referential_actions.sql sukses; data fixture utuh, seluruh 6 FK RESTRICT & paritas 100% dengan fresh v2.0 (32 tabel, 28 composite FK, 10 CHECK, seluruh kolom).'
      );
    } finally {
      await upConn.end();
      await adminConn.query(`DROP DATABASE IF EXISTS \`${upgradeDb}\``);
    }
  } finally {
    await adminConn.end();
  }
}

async function main() {
  const rawUrl = process.env.MYSQL_TEST_URL ?? '';
  if (!rawUrl) {
    console.error(
      'ERROR: MYSQL_TEST_URL belum diatur. Gunakan database uji terisolasi Oracle MySQL 8.4.x LTS.'
    );
    process.exit(1);
  }

  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  assert(
    parsed.protocol === 'mysql:' || parsed.protocol === 'mysql2:',
    `Protokol tidak didukung: ${parsed.protocol}`
  );
  const dbSafety = assertSafeTestDatabaseName(dbName);
  assert(dbSafety.ok, dbSafety.reason);

  const conn1 = await mysql.createConnection({
    uri: rawUrl,
    multipleStatements: true,
    timezone: 'Z',
  });
  const conn2 = await mysql.createConnection({
    uri: rawUrl,
    timezone: 'Z',
  });

  try {
    // 1. Strict Oracle MySQL 8.4.x LTS check
    const [verRows] = await conn1.query<RowDataPacket[]>(
      'SELECT VERSION() AS ver, @@version_comment AS comment'
    );
    const versionStr = String(verRows[0]?.ver ?? '');
    const versionComment = String(verRows[0]?.comment ?? '');
    const verCheck = validateOracleMysql84(versionStr, versionComment);
    assert(verCheck.ok, verCheck.reason);
    console.log(`[PASS 1/8] ${verCheck.reason}`);

    // Guard: fresh installation requires an empty database
    const [existingTables] = await conn1.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables
       WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
      [dbName]
    );
    assert(
      Number(existingTables[0]?.cnt ?? 0) === 0,
      `Database fresh "${dbName}" tidak kosong (${existingTables[0]?.cnt} tabel ditemukan). Gunakan database uji baru yang kosong.`
    );

    // 2. Fresh install schema_mysql_v2.sql
    const ddl = readSqlFile('database/schema_mysql_v2.sql');
    await conn1.query(ddl);
    console.log('[PASS 2/8] Fresh install database/schema_mysql_v2.sql berhasil dieksekusi.');

    // Capture full schema snapshot
    const freshSnapshot = await captureSchemaSnapshot(conn1, dbName);

    // 3. Exact 32 tables
    assert(
      freshSnapshot.tables.length === 32,
      `Jumlah tabel diharapkan 32, ditemukan ${freshSnapshot.tables.length}.`
    );
    console.log(`[PASS 3/8] Seluruh ${freshSnapshot.tables.length} tabel berhasil dibuat.`);

    // 4. Exact 28 unique composite tenant foreign keys leading with organization_id
    const uniqueCompositeFkNames = new Set(
      freshSnapshot.compositeFks.map((line) => line.split('[')[0])
    );
    assert(
      uniqueCompositeFkNames.size === 28,
      `Jumlah composite tenant FK diharapkan 28, ditemukan ${uniqueCompositeFkNames.size}.`
    );
    console.log(`[PASS 4/8] Seluruh ${uniqueCompositeFkNames.size} composite tenant FK terdaftar.`);

    // 6. Execute all 3 seed SQL files twice idempotently with ZERO MySQL warnings
    await seedIdempotentlyZeroWarnings(conn1);
    console.log('[PASS 6/8] Ketiga seed SQL idempotent 2x tanpa warning MySQL (6/20/4/32 baris akurat).');

    // 5. Verify all 10 CHECK constraints exist and are enforced (errno 3819)
    assert(
      freshSnapshot.checks.length === EXPECTED_CHECK_CONSTRAINTS.length,
      `Jumlah CHECK constraints diharapkan ${EXPECTED_CHECK_CONSTRAINTS.length}, ditemukan ${freshSnapshot.checks.length}.`
    );
    const expectedCheckKeys = EXPECTED_CHECK_CONSTRAINTS.map((c) => `${c.table}.${c.name}`).sort();
    diffArrays('checks-expected', expectedCheckKeys, freshSnapshot.checks);
    await runAllTenCheckTests(conn1);
    console.log(`[PASS 5/8] Seluruh ${freshSnapshot.checks.length} CHECK constraints terdaftar dan aktif menolak pelanggaran (errno 3819).`);

    // 7. Real two-connection SELECT ... FOR UPDATE lock contention test
    await runLockContentionTest(conn1, conn2);
    console.log('[PASS 7/8] SELECT ... FOR UPDATE lock contention terverifikasi (errno 1205).');

    // 8. Metadata + unshadowed runtime ON DELETE RESTRICT on all 6 corrected FKs
    await verifyAllSixRestrictFks(conn1, dbName);
    console.log('[PASS 8/8] Metadata & uji runtime unshadowed untuk seluruh 6 FK ON DELETE RESTRICT lulus (errno 1451).');

    // Suite B: Isolated Upgrade Migration Test (v1 -> v2 via 0001_fix_referential_actions.sql)
    await runUpgradeMigrationSuite(rawUrl, dbName, freshSnapshot);

    console.log('\nDATABASE GATE PASSED (Fresh Install + Upgrade Migration) — Siap melanjutkan ke Tahap 2.');
  } finally {
    await conn1.end();
    await conn2.end();
  }
}

main().catch((err) => {
  if (err && typeof err === 'object') {
    const e = err as { message?: string; code?: string; errno?: number; sqlState?: string; sqlMessage?: string };
    console.error('GATE ERROR:', e.message ?? String(err));
    if (e.code || e.errno !== undefined || e.sqlState) {
      console.error(`MYSQL DETAILS: code=${e.code ?? ''} errno=${e.errno ?? ''} sqlState=${e.sqlState ?? ''} sqlMessage=${e.sqlMessage ?? ''}`);
    }
  } else {
    console.error(err);
  }
  process.exit(1);
});
