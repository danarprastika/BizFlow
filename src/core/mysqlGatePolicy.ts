export interface MysqlVersionCheck {
  ok: boolean;
  reason: string;
  major?: number;
  minor?: number;
  patch?: number;
}

const SYSTEM_DATABASES = new Set([
  'mysql',
  'information_schema',
  'performance_schema',
  'sys',
]);

/**
 * Strictly accepts ONLY Oracle MySQL 8.4.x LTS.
 * Rejects MariaDB, Percona Server, MySQL < 8.4, and MySQL >= 8.5.
 */
export function validateOracleMysql84(
  versionStr: string,
  versionComment: string
): MysqlVersionCheck {
  const ver = versionStr.trim();
  const comment = versionComment.trim();

  if (/mariadb/i.test(ver) || /mariadb/i.test(comment)) {
    return {
      ok: false,
      reason: `MariaDB terdeteksi (${ver} / ${comment}); wajib Oracle MySQL 8.4.x LTS asli.`,
    };
  }

  if (/percona/i.test(ver) || /percona/i.test(comment)) {
    return {
      ok: false,
      reason: `Percona Server terdeteksi (${ver} / ${comment}); wajib Oracle MySQL 8.4.x LTS asli.`,
    };
  }

  if (!/mysql/i.test(comment)) {
    return {
      ok: false,
      reason: `Server bukan distribusi Oracle MySQL (${comment || 'kosong'}).`,
    };
  }

  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(ver);
  if (!match) {
    return {
      ok: false,
      reason: `Format versi MySQL tidak dapat dibaca: ${ver}`,
    };
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (major !== 8 || minor !== 4) {
    return {
      ok: false,
      reason: `Versi MySQL ${ver} ditolak; gate dikunci khusus untuk Oracle MySQL 8.4.x LTS.`,
      major,
      minor,
      patch,
    };
  }

  return {
    ok: true,
    reason: `Oracle MySQL ${ver} LTS valid (${comment}).`,
    major,
    minor,
    patch,
  };
}

/**
 * Guards against accidentally running destructive gate checks against
 * system or production-named databases.
 */
export function assertSafeTestDatabaseName(dbName: string): { ok: boolean; reason: string } {
  const trimmed = dbName.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Nama database pengujian wajib diisi.' };
  }
  if (!/^[A-Za-z0-9_]+$/.test(trimmed)) {
    return {
      ok: false,
      reason: `Nama database mengandung karakter tidak aman: ${trimmed}`,
    };
  }
  if (SYSTEM_DATABASES.has(trimmed.toLowerCase())) {
    return {
      ok: false,
      reason: `Database sistem "${trimmed}" dilarang untuk pengujian gate.`,
    };
  }
  if (/(^|_)prod(uction)?(_|$)/i.test(trimmed) || /^prod(uction)?/i.test(trimmed)) {
    return {
      ok: false,
      reason: `Database "${trimmed}" terindikasi production; gunakan database uji terisolasi.`,
    };
  }
  return { ok: true, reason: `Database uji "${trimmed}" aman digunakan.` };
}

/**
 * Creates a MySQL-8.4-loadable pre-migration baseline from historical schema_mysql_v1.sql
 * WITHOUT mutating the archived file on disk. Replaces the 6 incompatible referential actions
 * with ON DELETE NO ACTION so that 0001_fix_referential_actions.sql can be executed and verified
 * end-to-end against real Oracle MySQL 8.4.x.
 */
export function buildPreMigrationV1Sql(rawV1Sql: string): {
  sql: string;
  replacedCount: number;
} {
  let sql = rawV1Sql;
  let replacedCount = 0;

  const patterns: RegExp[] = [
    /(CONSTRAINT\s+fk_om_org_inviter[\s\S]*?ON DELETE\s+)SET NULL/i,
    /(CONSTRAINT\s+fk_ci_org_category[\s\S]*?ON DELETE\s+)SET NULL/i,
    /(CONSTRAINT\s+fk_sales_org_customer[\s\S]*?ON DELETE\s+)SET NULL/i,
    /(CONSTRAINT\s+fk_audit_org_member[\s\S]*?ON DELETE\s+)SET NULL/i,
    /(CONSTRAINT\s+fk_audit_org_branch[\s\S]*?ON DELETE\s+)SET NULL/i,
    /(CONSTRAINT\s+fk_mod_dep_module[\s\S]*?ON DELETE\s+)CASCADE/i,
  ];

  for (const rx of patterns) {
    if (!rx.test(sql)) {
      throw new Error(`Pattern pre-migration v1 tidak ditemukan: ${rx.source}`);
    }
    sql = sql.replace(rx, '$1NO ACTION');
    replacedCount += 1;
  }

  return { sql, replacedCount };
}

export const EXPECTED_RESTRICT_FKS = [
  { table: 'organization_members', name: 'fk_om_org_inviter' },
  { table: 'catalog_items', name: 'fk_ci_org_category' },
  { table: 'sales', name: 'fk_sales_org_customer' },
  { table: 'audit_logs', name: 'fk_audit_org_member' },
  { table: 'audit_logs', name: 'fk_audit_org_branch' },
  { table: 'module_dependencies', name: 'fk_mod_dep_module' },
] as const;

export const EXPECTED_CHECK_CONSTRAINTS = [
  { table: 'module_dependencies', name: 'chk_module_dep_not_self' },
  { table: 'organizations', name: 'chk_org_tax_rate' },
  { table: 'catalog_items', name: 'chk_catalog_price_non_neg' },
  { table: 'catalog_items', name: 'chk_service_no_inventory' },
  { table: 'inventory_balances', name: 'chk_inv_bal_non_neg' },
  { table: 'stock_movements', name: 'chk_sm_qty_nonzero' },
  { table: 'sales', name: 'chk_sales_totals_non_neg' },
  { table: 'sale_items', name: 'chk_sale_items_qty_pos' },
  { table: 'sale_items', name: 'chk_sale_items_money_non_neg' },
  { table: 'payments', name: 'chk_payments_amount_pos' },
] as const;
