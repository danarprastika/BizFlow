import test from 'node:test';
import assert from 'node:assert/strict';
import { getTableName } from 'drizzle-orm';
import { BIZFLOW_TABLES } from '../core/schemaData';
import { ALL_SCHEMA_TABLES } from './schema';

test('Drizzle ORM schema mirrors exact 32 tables of schema_mysql_v2.sql', () => {
  assert.equal(ALL_SCHEMA_TABLES.length, 32);

  const drizzleNames = ALL_SCHEMA_TABLES.map((t) => getTableName(t)).sort();
  const auditedNames = BIZFLOW_TABLES.map((t) => t.name).sort();
  assert.deepEqual(drizzleNames, auditedNames);
});
