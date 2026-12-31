import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeTestDatabaseName,
  buildPreMigrationV1Sql,
  EXPECTED_CHECK_CONSTRAINTS,
  EXPECTED_RESTRICT_FKS,
  validateOracleMysql84,
} from './mysqlGatePolicy';

test('validateOracleMysql84 accepts Oracle MySQL 8.4.x LTS only', () => {
  const ok = validateOracleMysql84('8.4.3', 'MySQL Community Server - GPL');
  assert.equal(ok.ok, true);
  assert.equal(ok.major, 8);
  assert.equal(ok.minor, 4);
  assert.equal(ok.patch, 3);

  assert.equal(
    validateOracleMysql84('8.0.40', 'MySQL Community Server - GPL').ok,
    false
  );
  assert.equal(
    validateOracleMysql84('9.0.1', 'MySQL Community Server - GPL').ok,
    false
  );
  assert.equal(
    validateOracleMysql84('11.4.2-MariaDB', 'mariadb.org binary distribution').ok,
    false
  );
  assert.equal(
    validateOracleMysql84('8.4.3-3', 'Percona Server (GPL), Release 3').ok,
    false
  );
  assert.equal(
    validateOracleMysql84('8.4.3', 'Unknown Server').ok,
    false
  );
});

test('assertSafeTestDatabaseName blocks system, unsafe, and production databases', () => {
  assert.equal(assertSafeTestDatabaseName('bizflow_gate_test').ok, true);
  assert.equal(assertSafeTestDatabaseName('bizflow_gate_test_upgrade_tmp').ok, true);

  assert.equal(assertSafeTestDatabaseName('').ok, false);
  assert.equal(assertSafeTestDatabaseName('mysql').ok, false);
  assert.equal(assertSafeTestDatabaseName('information_schema').ok, false);
  assert.equal(assertSafeTestDatabaseName('bizflow_prod').ok, false);
  assert.equal(assertSafeTestDatabaseName('bizflow_production_db').ok, false);
  assert.equal(assertSafeTestDatabaseName('bizflow_prod_test').ok, false);
  assert.equal(assertSafeTestDatabaseName('production').ok, false);
  assert.equal(assertSafeTestDatabaseName('bad-name;drop').ok, false);
});

test('buildPreMigrationV1Sql transforms all 6 historical v1 FKs cleanly without altering v1 on disk', () => {
  const v1Path = path.resolve(process.cwd(), 'database/schema_mysql_v1.sql');
  const rawV1 = fs.readFileSync(v1Path, 'utf8');
  const result = buildPreMigrationV1Sql(rawV1);

  assert.equal(result.replacedCount, 6);
  // Raw v1 on disk still retains historical SET NULL / CASCADE counts untouched
  assert.match(rawV1, /fk_om_org_inviter[\s\S]*?ON DELETE SET NULL/);
  assert.match(rawV1, /fk_mod_dep_module[\s\S]*?ON DELETE CASCADE/);
  // Transformed pre-migration SQL has NO composite SET NULL left
  const compositeSetNull = result.sql.match(/FOREIGN KEY \(organization_id,[^\n]+SET NULL/g) ?? [];
  assert.equal(compositeSetNull.length, 0);
  assert.match(result.sql, /fk_mod_dep_module[\s\S]*?ON DELETE NO ACTION/);
  assert.equal(EXPECTED_RESTRICT_FKS.length, 6);
  assert.equal(EXPECTED_CHECK_CONSTRAINTS.length, 10);
});

test('migration 0001 splits DROP FOREIGN KEY and ADD CONSTRAINT into separate ALTER TABLE statements', () => {
  const migPath = path.resolve(process.cwd(), 'database/migrations/0001_fix_referential_actions.sql');
  const rawMig = fs.readFileSync(migPath, 'utf8');
  const statements = rawMig
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => /^ALTER\s+TABLE/i.test(s));

  assert.equal(statements.length, 12);

  for (const stmt of statements) {
    const dropMatches = [...stmt.matchAll(/DROP\s+FOREIGN\s+KEY\s+`?(\w+)`?/gi)].map((m) => m[1]);
    const addMatches = [...stmt.matchAll(/ADD\s+CONSTRAINT\s+`?(\w+)`?/gi)].map((m) => m[1]);
    const overlap = dropMatches.filter((name) => addMatches.includes(name));
    assert.deepEqual(
      overlap,
      [],
      `ALTER TABLE reuses FK constraint name in a single statement (MySQL 8.4 errno 1826): ${overlap.join(', ')}`
    );
  }

  for (const fk of EXPECTED_RESTRICT_FKS) {
    assert.ok(
      statements.some((s) => new RegExp(`ALTER\\s+TABLE\\s+${fk.table}\\b[\\s\\S]*DROP\\s+FOREIGN\\s+KEY\\s+${fk.name}\\b`, 'i').test(s)),
      `Missing separate DROP FOREIGN KEY for ${fk.table}.${fk.name}`
    );
    assert.ok(
      statements.some((s) => new RegExp(`ALTER\\s+TABLE\\s+${fk.table}\\b[\\s\\S]*ADD\\s+CONSTRAINT\\s+${fk.name}\\b[\\s\\S]*ON\\s+DELETE\\s+RESTRICT`, 'i').test(s)),
      `Missing separate ADD CONSTRAINT ... ON DELETE RESTRICT for ${fk.table}.${fk.name}`
    );
  }
});

