import { desc, eq } from 'drizzle-orm';
import { sanitizeAuditMetadata } from '../../../core/accessControl';
import type { BizFlowDb } from '../../../db/client';
import { auditLogs } from '../../../db/schema';

export type AuditResult = 'success' | 'denied' | 'failed';

/**
 * Minimal Drizzle executor surface satisfied by both BizFlowDb and transaction (tx).
 */
export type AuditExecutor = Pick<BizFlowDb, 'insert'>;

export interface WriteAuditLogInput {
  organizationId: number;
  memberId?: number | null;
  branchId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  result: AuditResult;
  requestId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: number;
  organizationId: number;
  memberId: number | null;
  branchId: number | null;
  action: string;
  entityType: string;
  entityId: string | null;
  result: AuditResult;
  requestId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

function safeStr(value: string | number | null | undefined, maxLen: number): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s ? s.slice(0, maxLen) : null;
}

/**
 * Append-only audit log writer.
 *
 * Security invariants:
 * - Always sanitizes metadata before storage (strips passwords, session/CSRF/reset tokens, keys).
 * - Accepts an active DB transaction executor so audit entries commit atomically with business state.
 * - Intentionally provides NO update or delete functions anywhere in this module.
 * - Production DB privilege boundary should additionally grant the app DB user only
 *   `INSERT, SELECT` on `audit_logs`.
 */
export async function writeAuditLog(
  executor: AuditExecutor,
  input: WriteAuditLogInput
): Promise<number> {
  const sanitized = sanitizeAuditMetadata(input.metadata);
  const [inserted] = await executor.insert(auditLogs).values({
    organizationId: input.organizationId,
    memberId: input.memberId ?? null,
    branchId: input.branchId ?? null,
    action: input.action.trim().slice(0, 100),
    entityType: input.entityType.trim().slice(0, 60),
    entityId: safeStr(input.entityId, 64),
    result: input.result,
    requestId: safeStr(input.requestId, 64),
    ipAddress: safeStr(input.ipAddress, 45),
    metadataJson: sanitized,
    createdAt: new Date(),
  });
  return Number(inserted.insertId);
}

/**
 * Read-only, tenant-scoped audit log listing.
 * Always filters strictly by organization_id.
 */
export async function listOrganizationAuditLogs(
  db: BizFlowDb,
  organizationId: number,
  limit = 50
): Promise<AuditLogEntry[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 50, 1), 200);
  const rows = await db
    .select({
      id: auditLogs.id,
      organizationId: auditLogs.organizationId,
      memberId: auditLogs.memberId,
      branchId: auditLogs.branchId,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      result: auditLogs.result,
      requestId: auditLogs.requestId,
      ipAddress: auditLogs.ipAddress,
      metadataJson: auditLogs.metadataJson,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(eq(auditLogs.organizationId, organizationId))
    .orderBy(desc(auditLogs.id))
    .limit(safeLimit);

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organizationId,
    memberId: row.memberId ?? null,
    branchId: row.branchId ?? null,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId ?? null,
    result: row.result,
    requestId: row.requestId ?? null,
    ipAddress: row.ipAddress ?? null,
    metadata:
      row.metadataJson && typeof row.metadataJson === 'object' && !Array.isArray(row.metadataJson)
        ? (row.metadataJson as Record<string, unknown>)
        : {},
    createdAt: row.createdAt.toISOString(),
  }));
}
