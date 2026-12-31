import mysql from 'mysql2/promise';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import * as schema from './schema';

export type BizFlowDb = MySql2Database<typeof schema>;

export interface DbConnectionBundle {
  pool: mysql.Pool;
  db: BizFlowDb;
  close: () => Promise<void>;
}

/**
 * Validates that a MySQL connection URI uses mysql:/mysql2: and is not a placeholder.
 */
export function resolveDatabaseUrl(explicitUrl?: string): string | null {
  const candidate = (explicitUrl ?? process.env.DATABASE_URL ?? '').trim();
  if (!candidate) return null;
  if (candidate.includes('replace-with') || candidate.includes('user:password')) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'mysql:' && parsed.protocol !== 'mysql2:') {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Creates a pooled Drizzle ORM + mysql2 connection locked to UTC ('Z').
 * Throws immediately if DATABASE_URL is missing or invalid (never uses hardcoded defaults).
 */
export function createDbConnection(explicitUrl?: string): DbConnectionBundle {
  const uri = resolveDatabaseUrl(explicitUrl);
  if (!uri) {
    throw new Error(
      'DATABASE_URL tidak dikonfigurasi atau tidak valid. Gunakan URI Oracle MySQL 8.4 LTS (mysql://...).'
    );
  }

  const pool = mysql.createPool({
    uri,
    timezone: 'Z',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    multipleStatements: false,
  });

  const db = drizzle(pool, { schema, mode: 'default' });
  return {
    pool,
    db,
    close: async () => {
      await pool.end();
    },
  };
}
