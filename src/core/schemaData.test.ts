import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSchemaIntegrity, BIZFLOW_TABLES } from './schemaData';

test('all 32 BizFlow tables pass composite FK and MySQL 8.4 LTS integrity checks', () => {
  const report = auditSchemaIntegrity(BIZFLOW_TABLES);
  assert.equal(report.passed, true, `Schema issues: ${report.issues.join('; ')}`);
  assert.equal(report.totalTables, 32, `Expected 32 tables, got ${report.totalTables}`);
  assert.equal(report.compositeForeignKeyCount, 28, `Expected 28 composite FKs, got ${report.compositeForeignKeyCount}`);
});

test('all 6 approved referential action fixes use RESTRICT', () => {
  const expected: Array<[string, string]> = [
    ['organization_members', 'fk_om_org_inviter'],
    ['catalog_items', 'fk_ci_org_category'],
    ['sales', 'fk_sales_org_customer'],
    ['audit_logs', 'fk_audit_org_member'],
    ['audit_logs', 'fk_audit_org_branch'],
    ['module_dependencies', 'fk_mod_dep_module'],
  ];
  for (const [tableName, fkName] of expected) {
    const table = BIZFLOW_TABLES.find((t) => t.name === tableName);
    assert.ok(table, `Missing table ${tableName}`);
    const fk = table.foreignKeys.find((f) => f.name === fkName);
    assert.ok(fk, `Missing FK ${tableName}.${fkName}`);
    assert.equal(fk.onDelete, 'RESTRICT', `${tableName}.${fkName} should be RESTRICT`);
  }
});

test('security token and module dependency tables added during review are present', () => {
  const names = new Set(BIZFLOW_TABLES.map((t) => t.name));
  for (const required of [
    'module_dependencies',
    'user_sessions',
    'password_reset_tokens',
    'email_verification_tokens',
    'invitation_branches',
  ]) {
    assert.ok(names.has(required), `Missing required table: ${required}`);
  }
});

test('auditSchemaIntegrity catches missing composite unique target', () => {
  const badReport = auditSchemaIntegrity([
    {
      name: 'parent_bad',
      group: 'Operations',
      tenantScoped: true,
      addedInReview: false,
      summary: 'bad parent',
      columns: [
        { name: 'id', type: 'BIGINT', nullable: false, key: 'PK' },
        { name: 'organization_id', type: 'BIGINT', nullable: false },
      ],
      uniqueKeys: [],
      foreignKeys: [],
    },
    {
      name: 'child_bad',
      group: 'Operations',
      tenantScoped: true,
      addedInReview: false,
      summary: 'bad child',
      columns: [
        { name: 'id', type: 'BIGINT', nullable: false, key: 'PK' },
        { name: 'organization_id', type: 'BIGINT', nullable: false },
        { name: 'parent_id', type: 'BIGINT', nullable: false },
      ],
      uniqueKeys: [],
      foreignKeys: [
        {
          name: 'fk_bad',
          columns: ['organization_id', 'parent_id'],
          refTable: 'parent_bad',
          refColumns: ['organization_id', 'id'],
          compositeTenant: true,
          onDelete: 'RESTRICT',
        },
      ],
    },
  ]);
  assert.equal(badReport.passed, false);
  assert.equal(badReport.issues.length, 1);
});

test('auditSchemaIntegrity catches MySQL ERROR 1830 (SET NULL with NOT NULL column)', () => {
  const badReport = auditSchemaIntegrity([
    {
      name: 'parent_1830',
      group: 'Operations',
      tenantScoped: true,
      addedInReview: false,
      summary: 'parent',
      columns: [
        { name: 'id', type: 'BIGINT', nullable: false, key: 'PK' },
        { name: 'organization_id', type: 'BIGINT', nullable: false },
      ],
      uniqueKeys: [{ name: 'uq_parent_org_id', columns: ['organization_id', 'id'] }],
      foreignKeys: [],
    },
    {
      name: 'child_1830',
      group: 'Operations',
      tenantScoped: true,
      addedInReview: false,
      summary: 'child',
      columns: [
        { name: 'id', type: 'BIGINT', nullable: false, key: 'PK' },
        { name: 'organization_id', type: 'BIGINT', nullable: false },
        { name: 'parent_id', type: 'BIGINT', nullable: true },
      ],
      uniqueKeys: [],
      foreignKeys: [
        {
          name: 'fk_1830',
          columns: ['organization_id', 'parent_id'],
          refTable: 'parent_1830',
          refColumns: ['organization_id', 'id'],
          compositeTenant: true,
          onDelete: 'SET NULL',
        },
      ],
    },
  ]);
  assert.equal(badReport.passed, false);
  assert.ok(badReport.issues.some((i) => i.includes('ERROR 1830')));
});

test('auditSchemaIntegrity catches MySQL ERROR 3823 (CHECK referencing CASCADE FK column)', () => {
  const badReport = auditSchemaIntegrity([
    {
      name: 'mods_3823',
      group: 'Global Catalogue',
      tenantScoped: false,
      addedInReview: false,
      summary: 'mods',
      columns: [{ name: 'id', type: 'BIGINT', nullable: false, key: 'PK' }],
      uniqueKeys: [{ name: 'pk', columns: ['id'] }],
      foreignKeys: [],
    },
    {
      name: 'deps_3823',
      group: 'Global Catalogue',
      tenantScoped: false,
      addedInReview: false,
      summary: 'deps',
      columns: [
        { name: 'id', type: 'BIGINT', nullable: false, key: 'PK' },
        { name: 'module_id', type: 'BIGINT', nullable: false },
        { name: 'depends_on_module_id', type: 'BIGINT', nullable: false },
      ],
      uniqueKeys: [],
      foreignKeys: [
        {
          name: 'fk_mod_cascade',
          columns: ['module_id'],
          refTable: 'mods_3823',
          refColumns: ['id'],
          compositeTenant: false,
          onDelete: 'CASCADE',
        },
      ],
      checks: ['module_id <> depends_on_module_id'],
    },
  ]);
  assert.equal(badReport.passed, false);
  assert.ok(badReport.issues.some((i) => i.includes('ERROR 3823')));
});
