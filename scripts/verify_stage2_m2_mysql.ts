import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { eq, inArray } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { createApp } from '../server/app';
import { ROLE_PERMISSION_MATRIX } from '../src/core/accessControl';
import { assertSafeTestDatabaseName, validateOracleMysql84 } from '../src/core/mysqlGatePolicy';
import { createDbConnection } from '../src/db/client';
import {
  auditLogs,
  organizationMembers,
  organizations,
  permissions,
  rolePermissions,
  roles,
  userSessions,
  users,
} from '../src/db/schema';
import {
  listOrganizationAuditLogs,
  writeAuditLog,
} from '../src/server/modules/audit/auditService';
import { OrganizationService } from '../src/server/modules/organizations/orgService';
import { createInMemoryMailSink } from '../src/server/security/emailAdapter';

/**
 * BizFlow Stage 2 — Milestone 2 Real Oracle MySQL 8.4.x LTS Integration Test
 *
 * Tests Auth Hardening, Verified-Only Organization Registration, Atomic Transaction
 * Rollback, 8 Default Roles + Permissions Mapping, Multi-Workspace Switching,
 * Active Workspace Revocation, Append-Only Audit Logging, Sanitization, and
 * Cross-Tenant Isolation end-to-end against real Oracle MySQL 8.4.x LTS.
 *
 * Usage:
 *   MYSQL_TEST_URL="mysql://root:<pass>@127.0.0.1:3306/bizflow_gate_test" bun run test:stage2-m2-mysql
 */

class CookieJar {
  private readonly cookies = new Map<string, string>();

  absorb(setCookieHeaders: string[]): void {
    for (const raw of setCookieHeaders) {
      const [pair, ...attrs] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      const maxAgeAttr = attrs.find((a) => a.trim().toLowerCase().startsWith('max-age='));
      const maxAge = maxAgeAttr ? Number(maxAgeAttr.split('=')[1]) : undefined;
      if (!val || maxAge === 0) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  header(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

async function httpJson(
  baseUrl: string,
  method: string,
  route: string,
  options: {
    jar?: CookieJar;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; json: Record<string, unknown>; setCookies: string[] }> {
  const hdrs: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.jar) {
    const cookieStr = options.jar.header();
    if (cookieStr) hdrs['Cookie'] = cookieStr;
  }
  if (options.body !== undefined) {
    hdrs['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: hdrs,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (options.jar && setCookies.length > 0) {
    options.jar.absorb(setCookies);
  }
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json, setCookies };
}

async function fetchCsrf(baseUrl: string, jar: CookieJar): Promise<string> {
  const res = await httpJson(baseUrl, 'GET', '/api/auth/csrf', { jar });
  assert.equal(res.status, 200);
  return String(res.json.csrfToken ?? '');
}

async function main() {
  const rawUrl = process.env.MYSQL_TEST_URL ?? '';
  assert.ok(rawUrl, 'MYSQL_TEST_URL wajib diatur untuk test integrasi Stage 2 Milestone 2.');
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  const dbSafety = assertSafeTestDatabaseName(dbName);
  assert.ok(dbSafety.ok, dbSafety.reason);

  const bundle = createDbConnection(rawUrl);
  const mailSink = createInMemoryMailSink();
  const orgService = new OrganizationService(bundle.db);

  const app = createApp({
    db: bundle.db,
    authMailSink: mailSink,
    loginMaxPerWindow: 20,
    authMaxPerWindow: 40,
    rateWindowMs: 60_000,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const testEmails = ['m2-alice@bizflow.test', 'm2-bob@bizflow.test'];
  const testSlugs = ['m2-org-alpha', 'm2-org-beta', 'm2-org-gamma', 'm2-org-rollback'];

  async function cleanupFixtures() {
    const existingOrgs = await bundle.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(inArray(organizations.slug, testSlugs));
    const orgIds = existingOrgs.map((o) => o.id);
    if (orgIds.length > 0) {
      // Respect ON DELETE RESTRICT on audit_logs -> organizations/members in cleanup only
      await bundle.db.delete(auditLogs).where(inArray(auditLogs.organizationId, orgIds));
      await bundle.pool.query(
        `UPDATE user_sessions SET active_org_id = NULL WHERE active_org_id IN (${orgIds.map(() => '?').join(',')})`,
        orgIds
      );
      await bundle.db.delete(organizations).where(inArray(organizations.id, orgIds));
    }
    await bundle.db.delete(users).where(inArray(users.email, testEmails));
  }

  try {
    // 1. Confirm Oracle MySQL 8.4.x LTS & seed prerequisite counts
    const [verRows] = await bundle.pool.query<RowDataPacket[]>(
      'SELECT VERSION() AS ver, @@version_comment AS comment'
    );
    const verCheck = validateOracleMysql84(String(verRows[0].ver), String(verRows[0].comment));
    assert.ok(verCheck.ok, verCheck.reason);

    const seededPermissions = await bundle.db.select().from(permissions);
    assert.ok(
      seededPermissions.length >= 32,
      `Katalog permissions global wajib sudah di-seed (ditemukan ${seededPermissions.length}).`
    );
    await cleanupFixtures();
    console.log(`[PASS M2-1] Connected to ${verCheck.reason} (${seededPermissions.length} permissions seeded).`);

    // 2. Register Alice (unverified) — confirm no verification token leaked & org creation blocked (403)
    const jarA = new CookieJar();
    const csrfA = await fetchCsrf(baseUrl, jarA);
    const regA = await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { email: 'm2-alice@bizflow.test', password: 'StrongPassword1', fullName: 'Alice M2' },
    });
    assert.equal(regA.status, 201);
    const aliceVerifyMsg = mailSink.verificationTokens.get('m2-alice@bizflow.test');
    assert.ok(aliceVerifyMsg, 'Mail sink wajib menerima token verifikasi Alice.');
    assert.equal(JSON.stringify(regA.json).includes(aliceVerifyMsg.token), false);

    const unverifiedCreate = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        name: 'Blocked Pending Org',
        slug: 'm2-org-alpha',
        primaryBusinessTypeCode: 'RETAIL',
      },
    });
    assert.equal(unverifiedCreate.status, 403);
    assert.equal(unverifiedCreate.json.code, 'EMAIL_NOT_VERIFIED');
    console.log('[PASS M2-2] Akun unverified/pending ditolak mendaftarkan organisasi (403) & token tidak bocor.');

    // Verify Alice & also check resend/forgot-password never leak tokens in HTTP JSON
    const verifyA = await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { token: aliceVerifyMsg.token },
    });
    assert.equal(verifyA.status, 200);

    const forgotCheck = await httpJson(baseUrl, 'POST', '/api/auth/forgot-password', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { email: 'm2-alice@bizflow.test' },
    });
    assert.equal(forgotCheck.status, 200);
    const resetMsg = mailSink.passwordResetTokens.get('m2-alice@bizflow.test');
    assert.ok(resetMsg);
    assert.equal(JSON.stringify(forgotCheck.json).includes(resetMsg.token), false);

    const meA = await httpJson(baseUrl, 'GET', '/api/auth/me', { jar: jarA });
    const aliceId = Number((meA.json.user as { id: number }).id);
    const aliceSessionId = Number(meA.json.sessionId);

    // 3. Mass-assignment rejected (400) before DB insert
    const massAssign = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        name: 'Evil Org',
        slug: 'm2-org-alpha',
        primaryBusinessTypeCode: 'RETAIL',
        role: 'OWNER',
      },
    });
    assert.equal(massAssign.status, 400);
    console.log('[PASS M2-3] Mass-assignment field role/OWNER ditolak (400) & forgot-password tidak membocorkan token.');

    // 4. Create Org Alpha (201) -> verify 8 default roles, exact permissions, OWNER member, active_org_id & audit log
    const createA = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        name: 'Alpha Retail',
        slug: 'm2-org-alpha',
        primaryBusinessTypeCode: 'RETAIL',
        businessScale: 'small',
        defaultTaxRate: 11,
        timezone: 'Asia/Jakarta',
      },
    });
    assert.equal(createA.status, 201);
    const orgAId = Number((createA.json.organization as { id: number }).id);
    assert.equal(Number(createA.json.activeOrgId), orgAId);
    assert.equal(Number(createA.json.rolesSeeded), 8);

    const orgARoles = await bundle.db
      .select()
      .from(roles)
      .where(eq(roles.organizationId, orgAId));
    assert.equal(orgARoles.length, 8);
    const roleByCode = new Map(orgARoles.map((r) => [r.code, r.id]));

    const orgARolePerms = await bundle.db
      .select()
      .from(rolePermissions)
      .where(eq(rolePermissions.organizationId, orgAId));
    const countForRole = (code: keyof typeof ROLE_PERMISSION_MATRIX) =>
      orgARolePerms.filter((rp) => rp.roleId === roleByCode.get(code)).length;

    assert.equal(countForRole('OWNER'), seededPermissions.length);
    assert.equal(countForRole('ADMIN'), ROLE_PERMISSION_MATRIX.ADMIN.length);
    assert.equal(countForRole('AUDITOR'), ROLE_PERMISSION_MATRIX.AUDITOR.length);
    assert.equal(countForRole('VIEWER'), ROLE_PERMISSION_MATRIX.VIEWER.length);

    const [ownerMember] = await bundle.db
      .select()
      .from(organizationMembers)
      .where(eq(organizationMembers.organizationId, orgAId));
    assert.equal(ownerMember.userId, aliceId);
    assert.equal(ownerMember.roleId, roleByCode.get('OWNER'));
    assert.equal(ownerMember.accessScope, 'all_branches');
    assert.equal(ownerMember.status, 'active');

    const [aliceSessionRow] = await bundle.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, aliceSessionId));
    assert.equal(aliceSessionRow.activeOrgId, orgAId);

    const orgAAudits = await listOrganizationAuditLogs(bundle.db, orgAId);
    assert.equal(orgAAudits.length, 1);
    assert.equal(orgAAudits[0].action, 'organization.created');
    assert.equal(orgAAudits[0].result, 'success');
    console.log('[PASS M2-4] Org Alpha dibuat atomik: 8 role, matrix permission lengkap, OWNER aktif, session & audit_logs.');

    // 5. Duplicate slug rejected (409)
    const dupSlug = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        name: 'Duplicate Alpha',
        slug: 'm2-org-alpha',
        primaryBusinessTypeCode: 'RETAIL',
      },
    });
    assert.equal(dupSlug.status, 409);
    assert.equal(dupSlug.json.code, 'SLUG_ALREADY_TAKEN');
    console.log('[PASS M2-5] Duplicate slug organisasi ditolak (409 SLUG_ALREADY_TAKEN).');

    // 6. Atomic transaction rollback leaves ZERO partial rows
    await assert.rejects(
      () =>
        orgService.createOrganization(
          aliceId,
          aliceSessionId,
          {
            name: 'Rollback Org',
            slug: 'm2-org-rollback',
            primaryBusinessTypeCode: 'RETAIL',
            businessScale: 'small',
            countryCode: 'ID',
            currencyCode: 'IDR',
            defaultTaxRate: '0.00',
            timezone: 'Asia/Jakarta',
          },
          { requestId: 'rollback-test', ipAddress: '127.0.0.1' },
          () => {
            throw new Error('SIMULATED_TX_FAILURE');
          }
        ),
      /SIMULATED_TX_FAILURE/
    );
    const rolledBackOrgs = await bundle.db
      .select()
      .from(organizations)
      .where(eq(organizations.slug, 'm2-org-rollback'));
    assert.equal(rolledBackOrgs.length, 0);
    const [sessionAfterRollback] = await bundle.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, aliceSessionId));
    assert.equal(sessionAfterRollback.activeOrgId, orgAId);
    console.log('[PASS M2-6] Rollback transaksi atomik diverifikasi (0 baris tersisa, active_org_id utuh).');

    // 7. Multi-org membership: Alice creates Org Beta, Bob creates Org Gamma
    const createB = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: {
        name: 'Beta Services',
        slug: 'm2-org-beta',
        primaryBusinessTypeCode: 'SERVICES',
      },
    });
    assert.equal(createB.status, 201);
    const orgBId = Number((createB.json.organization as { id: number }).id);

    const jarB = new CookieJar();
    const csrfB = await fetchCsrf(baseUrl, jarB);
    await httpJson(baseUrl, 'POST', '/api/auth/register', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { email: 'm2-bob@bizflow.test', password: 'BobPassword1', fullName: 'Bob M2' },
    });
    const bobVerifyToken = mailSink.verificationTokens.get('m2-bob@bizflow.test')?.token;
    assert.ok(bobVerifyToken);
    await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: { token: bobVerifyToken },
    });
    const createC = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: jarB,
      headers: { 'X-CSRF-Token': csrfB },
      body: {
        name: 'Gamma F&B',
        slug: 'm2-org-gamma',
        primaryBusinessTypeCode: 'FNB',
      },
    });
    assert.equal(createC.status, 201);
    const orgCId = Number((createC.json.organization as { id: number }).id);

    const listAlice = await httpJson(baseUrl, 'GET', '/api/workspaces', { jar: jarA });
    assert.equal(listAlice.status, 200);
    const aliceWsIds = (listAlice.json.workspaces as Array<{ organizationId: number }>).map(
      (w) => w.organizationId
    );
    assert.deepEqual(aliceWsIds.sort((a, b) => a - b), [orgAId, orgBId].sort((a, b) => a - b));
    assert.equal(aliceWsIds.includes(orgCId), false);
    console.log('[PASS M2-7] Listing multi-workspace hanya menampilkan organisasi milik user aktif.');

    // 8. Switch workspace Alpha <-> Beta + audit log recorded
    const switchToA = await httpJson(baseUrl, 'POST', '/api/workspaces/switch', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { organizationId: orgAId },
    });
    assert.equal(switchToA.status, 200);
    assert.equal(Number(switchToA.json.activeOrgId), orgAId);

    const switchToB = await httpJson(baseUrl, 'POST', '/api/workspaces/switch', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { organizationId: orgBId },
    });
    assert.equal(switchToB.status, 200);
    assert.equal(Number(switchToB.json.activeOrgId), orgBId);

    const orgBAudits = await listOrganizationAuditLogs(bundle.db, orgBId);
    assert.equal(orgBAudits.some((a) => a.action === 'workspace.switched' && a.result === 'success'), true);
    console.log('[PASS M2-8] Perpindahan workspace (Alpha <-> Beta) memperbarui active_org_id & menulis audit_logs.');

    // 9. Non-member switch (Alice -> Bob's Gamma) rejected with 403
    const nonMemberSwitch = await httpJson(baseUrl, 'POST', '/api/workspaces/switch', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { organizationId: orgCId },
    });
    assert.equal(nonMemberSwitch.status, 403);
    assert.equal(nonMemberSwitch.json.code, 'WORKSPACE_ACCESS_DENIED');

    const currentStillB = await httpJson(baseUrl, 'GET', '/api/workspaces/current', { jar: jarA });
    assert.equal(currentStillB.status, 200);
    assert.equal(Number(currentStillB.json.activeOrgId), orgBId);
    console.log('[PASS M2-9] Non-member switch ditolak (403) dan active_org_id tetap aman.');

    // 10. Active workspace loses membership -> GET /api/workspaces/current returns 403 & clears active_org_id
    await bundle.db
      .update(organizationMembers)
      .set({ status: 'suspended' })
      .where(eq(organizationMembers.organizationId, orgBId));

    const lostMembership = await httpJson(baseUrl, 'GET', '/api/workspaces/current', { jar: jarA });
    assert.equal(lostMembership.status, 403);
    assert.equal(lostMembership.json.code, 'WORKSPACE_ACCESS_REVOKED');

    const [sessionCleared] = await bundle.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, aliceSessionId));
    assert.equal(sessionCleared.activeOrgId, null);

    // Suspended org switch rejected with 403 ORGANIZATION_INACTIVE
    await bundle.db
      .update(organizations)
      .set({ status: 'suspended' })
      .where(eq(organizations.id, orgAId));
    const suspendedOrgSwitch = await httpJson(baseUrl, 'POST', '/api/workspaces/switch', {
      jar: jarA,
      headers: { 'X-CSRF-Token': csrfA },
      body: { organizationId: orgAId },
    });
    assert.equal(suspendedOrgSwitch.status, 403);
    assert.equal(suspendedOrgSwitch.json.code, 'ORGANIZATION_INACTIVE');
    console.log('[PASS M2-10] Membership nonaktif membersihkan active_org_id (403) & org suspended ditolak (403).');

    // 11. Audit log sanitization, append-only HTTP check & cross-tenant isolation
    await writeAuditLog(bundle.db, {
      organizationId: orgAId,
      memberId: ownerMember.id,
      action: 'security.sanitization_check',
      entityType: 'organization',
      entityId: orgAId,
      result: 'success',
      requestId: 'san-check-1',
      ipAddress: '127.0.0.1',
      metadata: {
        password: 'PlainPassword!',
        sessionToken: 'plain-session-tok',
        csrfToken: 'plain-csrf-tok',
        resetToken: 'plain-reset-tok',
        safeNote: 'kept-safe',
      },
    });
    const sanitizedList = await listOrganizationAuditLogs(bundle.db, orgAId, 10);
    const sanRow = sanitizedList.find((r) => r.action === 'security.sanitization_check');
    assert.ok(sanRow);
    assert.equal(sanRow.metadata.password, '[REDACTED]');
    assert.equal(sanRow.metadata.sessionToken, '[REDACTED]');
    assert.equal(sanRow.metadata.csrfToken, '[REDACTED]');
    assert.equal(sanRow.metadata.resetToken, '[REDACTED]');
    assert.equal(sanRow.metadata.safeNote, 'kept-safe');

    // Cross-tenant isolation: Org A logs never contain Org B or Org C logs
    assert.equal(sanitizedList.every((r) => r.organizationId === orgAId), true);
    const orgCAudits = await listOrganizationAuditLogs(bundle.db, orgCId, 10);
    assert.equal(orgCAudits.every((r) => r.organizationId === orgCId), true);

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const mut = await httpJson(baseUrl, method, `/api/audit-logs/${sanRow.id}`, { jar: jarA });
      assert.equal(mut.status, 404);
    }
    console.log('[PASS M2-11] Sanitasi metadata audit_logs, append-only (no mutate routes) & isolasi lintas tenant lulus.');

    await cleanupFixtures();
    console.log('\nSTAGE 2 MILESTONE 2 MYSQL INTEGRATION PASSED (11/11) — Oracle MySQL 8.4 LTS.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await bundle.close();
  }
}

main().catch((err) => {
  console.error('STAGE 2 M2 ERROR:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
