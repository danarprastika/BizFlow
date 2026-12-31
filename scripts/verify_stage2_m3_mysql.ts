import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { and, eq, inArray } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2/promise';
import { createApp } from '../server/app';
import { assertSafeTestDatabaseName, validateOracleMysql84 } from '../src/core/mysqlGatePolicy';
import { createDbConnection } from '../src/db/client';
import {
  auditLogs,
  branches,
  branchMemberships,
  organizationMembers,
  organizations,
  permissions,
  roles,
  userSessions,
  users,
} from '../src/db/schema';
import { createInMemoryMailSink } from '../src/server/security/emailAdapter';

/**
 * BizFlow Stage 2 — Milestone 3 Real Oracle MySQL 8.4.x LTS Integration Test
 *
 * Tests requireAuth -> requireActiveWorkspace -> requirePermission -> requireBranchAccess,
 * two-tenant isolation, organization_id spoofing rejection, cross-tenant ID rejection (404),
 * assigned_branches vs all_branches access scope, OWNER protection, inactive org/membership
 * denial, and tenant/branch-scoped append-only audit logs against real Oracle MySQL 8.4.x.
 *
 * Usage:
 *   MYSQL_TEST_URL="mysql://root:<pass>@127.0.0.1:3306/bizflow_gate_test" bun run test:stage2-m3-mysql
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
): Promise<{ status: number; json: Record<string, unknown> }> {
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
  return { status: res.status, json };
}

async function registerAndVerify(
  baseUrl: string,
  mailSink: ReturnType<typeof createInMemoryMailSink>,
  email: string,
  fullName: string
): Promise<{ jar: CookieJar; csrf: string; userId: number; sessionId: number }> {
  const jar = new CookieJar();
  const csrfRes = await httpJson(baseUrl, 'GET', '/api/auth/csrf', { jar });
  assert.equal(csrfRes.status, 200);
  const csrf = String(csrfRes.json.csrfToken);

  const reg = await httpJson(baseUrl, 'POST', '/api/auth/register', {
    jar,
    headers: { 'X-CSRF-Token': csrf },
    body: { email, password: 'StrongPassword1', fullName },
  });
  assert.equal(reg.status, 201);

  const verifyTok = mailSink.verificationTokens.get(email.toLowerCase())?.token;
  assert.ok(verifyTok, `Token verifikasi untuk ${email} wajib diterima mail sink.`);
  const ver = await httpJson(baseUrl, 'POST', '/api/auth/verify-email', {
    jar,
    headers: { 'X-CSRF-Token': csrf },
    body: { token: verifyTok },
  });
  assert.equal(ver.status, 200);

  const userId = Number((reg.json.user as { id: number }).id);
  const sessionId = Number(reg.json.sessionId);
  return { jar, csrf, userId, sessionId };
}

async function main() {
  const rawUrl = process.env.MYSQL_TEST_URL ?? '';
  assert.ok(rawUrl, 'MYSQL_TEST_URL wajib diatur untuk test integrasi Stage 2 Milestone 3.');
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  const dbSafety = assertSafeTestDatabaseName(dbName);
  assert.ok(dbSafety.ok, dbSafety.reason);

  const bundle = createDbConnection(rawUrl);
  const mailSink = createInMemoryMailSink();

  const app = createApp({
    db: bundle.db,
    authMailSink: mailSink,
    loginMaxPerWindow: 40,
    authMaxPerWindow: 60,
    rateWindowMs: 60_000,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const testEmails = [
    'm3-alice@bizflow.test',
    'm3-bob@bizflow.test',
    'm3-carol@bizflow.test',
    'm3-dave@bizflow.test',
    'm3-eve@bizflow.test',
  ];
  const testSlugs = ['m3-org-alpha', 'm3-org-beta'];

  async function cleanupFixtures() {
    const existingOrgs = await bundle.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(inArray(organizations.slug, testSlugs));
    const orgIds = existingOrgs.map((o) => o.id);
    if (orgIds.length > 0) {
      // Respect ON DELETE RESTRICT ordering in cleanup only
      await bundle.db.delete(auditLogs).where(inArray(auditLogs.organizationId, orgIds));
      await bundle.db
        .delete(branchMemberships)
        .where(inArray(branchMemberships.organizationId, orgIds));
      await bundle.db.delete(branches).where(inArray(branches.organizationId, orgIds));
      await bundle.pool.query(
        `UPDATE user_sessions SET active_org_id = NULL WHERE active_org_id IN (${orgIds.map(() => '?').join(',')})`,
        orgIds
      );
      await bundle.db.delete(organizations).where(inArray(organizations.id, orgIds));
    }
    await bundle.db.delete(users).where(inArray(users.email, testEmails));
  }

  try {
    // 1. Confirm Oracle MySQL 8.4.x LTS & seeded permissions
    const [verRows] = await bundle.pool.query<RowDataPacket[]>(
      'SELECT VERSION() AS ver, @@version_comment AS comment'
    );
    const verCheck = validateOracleMysql84(String(verRows[0].ver), String(verRows[0].comment));
    assert.ok(verCheck.ok, verCheck.reason);
    const permRows = await bundle.db.select().from(permissions);
    assert.ok(permRows.length >= 32);
    await cleanupFixtures();
    console.log(`[PASS M3-1] Connected to ${verCheck.reason} (${permRows.length} permissions seeded).`);

    // 2. Unauthenticated & no-active-workspace denied
    const unauth = await httpJson(baseUrl, 'GET', '/api/tenant/branches');
    assert.equal(unauth.status, 401);

    const alice = await registerAndVerify(baseUrl, mailSink, 'm3-alice@bizflow.test', 'Alice Owner');
    const noWs = await httpJson(baseUrl, 'GET', '/api/tenant/branches', { jar: alice.jar });
    assert.equal(noWs.status, 403);
    assert.equal(noWs.json.code, 'NO_ACTIVE_WORKSPACE');
    console.log('[PASS M3-2] Deny-by-default: unauth (401) & tanpa active workspace (403) ditolak.');

    // 3. Setup Org Alpha (Alice OWNER) & Org Beta (Bob OWNER) + branches
    const orgARes = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: alice.jar,
      headers: { 'X-CSRF-Token': alice.csrf },
      body: { name: 'Alpha Corp', slug: 'm3-org-alpha', primaryBusinessTypeCode: 'RETAIL' },
    });
    assert.equal(orgARes.status, 201);
    const orgAId = Number((orgARes.json.organization as { id: number }).id);
    const aliceOwnerMemberId = Number((orgARes.json.membership as { id: number }).id);

    const bob = await registerAndVerify(baseUrl, mailSink, 'm3-bob@bizflow.test', 'Bob Owner');
    const orgBRes = await httpJson(baseUrl, 'POST', '/api/organizations', {
      jar: bob.jar,
      headers: { 'X-CSRF-Token': bob.csrf },
      body: { name: 'Beta Corp', slug: 'm3-org-beta', primaryBusinessTypeCode: 'SERVICES' },
    });
    assert.equal(orgBRes.status, 201);
    const orgBId = Number((orgBRes.json.organization as { id: number }).id);
    const bobOwnerMemberId = Number((orgBRes.json.membership as { id: number }).id);

    const bA1Res = await httpJson(baseUrl, 'POST', '/api/tenant/branches', {
      jar: alice.jar,
      headers: { 'X-CSRF-Token': alice.csrf },
      body: { code: 'jkt-01', name: 'Jakarta Utama' },
    });
    assert.equal(bA1Res.status, 201);
    const branchA1Id = Number((bA1Res.json.branch as { id: number }).id);

    const bA2Res = await httpJson(baseUrl, 'POST', '/api/tenant/branches', {
      jar: alice.jar,
      headers: { 'X-CSRF-Token': alice.csrf },
      body: { code: 'bdg-01', name: 'Bandung Cabang' },
    });
    assert.equal(bA2Res.status, 201);
    const branchA2Id = Number((bA2Res.json.branch as { id: number }).id);

    const bB1Res = await httpJson(baseUrl, 'POST', '/api/tenant/branches', {
      jar: bob.jar,
      headers: { 'X-CSRF-Token': bob.csrf },
      body: { code: 'sby-01', name: 'Surabaya Beta' },
    });
    assert.equal(bB1Res.status, 201);
    const branchB1Id = Number((bB1Res.json.branch as { id: number }).id);
    console.log('[PASS M3-3] Dua tenant terpisah (Alpha & Beta) dan cabang A1/A2/B1 berhasil dibuat.');

    // 4. Cross-tenant isolation (list + read + update return 404 for foreign resource IDs)
    const aliceList = await httpJson(baseUrl, 'GET', '/api/tenant/branches', { jar: alice.jar });
    assert.equal(aliceList.status, 200);
    const aliceBranchIds = (aliceList.json.branches as Array<{ id: number }>).map((b) => b.id);
    assert.deepEqual(aliceBranchIds, [branchA1Id, branchA2Id]);

    const aliceGetForeign = await httpJson(baseUrl, 'GET', `/api/tenant/branches/${branchB1Id}`, {
      jar: alice.jar,
    });
    assert.equal(aliceGetForeign.status, 404);

    const alicePatchForeign = await httpJson(baseUrl, 'PATCH', `/api/tenant/branches/${branchB1Id}`, {
      jar: alice.jar,
      headers: { 'X-CSRF-Token': alice.csrf },
      body: { name: 'Hacked Name' },
    });
    assert.equal(alicePatchForeign.status, 404);

    const bobGetForeign = await httpJson(baseUrl, 'GET', `/api/tenant/branches/${branchA1Id}`, {
      jar: bob.jar,
    });
    assert.equal(bobGetForeign.status, 404);
    console.log('[PASS M3-4] Isolasi lintas tenant lulus: resource tenant lain mengembalikan 404 tanpa bocor.');

    // 5. organization_id spoofing rejected (header, query, body) + audit log recorded on caller's org
    const spoofHdr = await httpJson(baseUrl, 'GET', '/api/tenant/branches', {
      jar: alice.jar,
      headers: { 'x-organization-id': String(orgBId) },
    });
    assert.equal(spoofHdr.status, 403);
    assert.equal(spoofHdr.json.code, 'TENANT_SPOOFING_BLOCKED');

    const spoofQuery = await httpJson(
      baseUrl,
      'GET',
      `/api/tenant/branches?organizationId=${orgBId}`,
      { jar: alice.jar }
    );
    assert.equal(spoofQuery.status, 403);
    assert.equal(spoofQuery.json.code, 'TENANT_SPOOFING_BLOCKED');

    const spoofBody = await httpJson(baseUrl, 'POST', '/api/tenant/branches', {
      jar: alice.jar,
      headers: { 'X-CSRF-Token': alice.csrf },
      body: { code: 'spoof-01', name: 'Spoofed', organization_id: orgBId },
    });
    assert.equal(spoofBody.status, 403);
    assert.equal(spoofBody.json.code, 'TENANT_SPOOFING_BLOCKED');

    const alphaAuditsAfterSpoof = await bundle.db
      .select()
      .from(auditLogs)
      .where(
        and(eq(auditLogs.organizationId, orgAId), eq(auditLogs.action, 'tenant.spoofing_blocked'))
      );
    assert.ok(alphaAuditsAfterSpoof.length >= 3);
    console.log('[PASS M3-5] Spoofing organization_id (header/query/body) ditolak (403) dan dicatat di audit_logs.');

    // 6. Seed Carol (VIEWER), Dave (ADMIN), Eve (MANAGER assigned_branches=[A1]) in Org Alpha
    //    (Direct DB setup for M3 testing; invitations API belongs to Milestone 4)
    const orgARoles = await bundle.db
      .select()
      .from(roles)
      .where(eq(roles.organizationId, orgAId));
    const roleId = (code: string) => {
      const found = orgARoles.find((r) => r.code === code);
      assert.ok(found, `Role ${code} wajib ada di Org Alpha.`);
      return found.id;
    };

    const carol = await registerAndVerify(baseUrl, mailSink, 'm3-carol@bizflow.test', 'Carol Viewer');
    const dave = await registerAndVerify(baseUrl, mailSink, 'm3-dave@bizflow.test', 'Dave Admin');
    const eve = await registerAndVerify(baseUrl, mailSink, 'm3-eve@bizflow.test', 'Eve Manager');

    const [carolMem] = await bundle.db.insert(organizationMembers).values({
      organizationId: orgAId,
      userId: carol.userId,
      roleId: roleId('VIEWER'),
      accessScope: 'all_branches',
      status: 'active',
      joinedAt: new Date(),
    });
    const carolMemberId = Number(carolMem.insertId);

    const [daveMem] = await bundle.db.insert(organizationMembers).values({
      organizationId: orgAId,
      userId: dave.userId,
      roleId: roleId('ADMIN'),
      accessScope: 'all_branches',
      status: 'active',
      joinedAt: new Date(),
    });
    const daveMemberId = Number(daveMem.insertId);

    const [eveMem] = await bundle.db.insert(organizationMembers).values({
      organizationId: orgAId,
      userId: eve.userId,
      roleId: roleId('MANAGER'),
      accessScope: 'assigned_branches',
      status: 'active',
      joinedAt: new Date(),
    });
    const eveMemberId = Number(eveMem.insertId);
    await bundle.db.insert(branchMemberships).values({
      organizationId: orgAId,
      branchId: branchA1Id,
      memberId: eveMemberId,
      createdAt: new Date(),
    });

    for (const u of [carol, dave, eve]) {
      const sw = await httpJson(baseUrl, 'POST', '/api/workspaces/switch', {
        jar: u.jar,
        headers: { 'X-CSRF-Token': u.csrf },
        body: { organizationId: orgAId },
      });
      assert.equal(sw.status, 200);
    }

    // RBAC differentiation: VIEWER vs AUDITOR vs ADMIN/OWNER
    assert.equal((await httpJson(baseUrl, 'GET', '/api/tenant/branches', { jar: carol.jar })).status, 200);
    assert.equal(
      (
        await httpJson(baseUrl, 'POST', '/api/tenant/branches', {
          jar: carol.jar,
          headers: { 'X-CSRF-Token': carol.csrf },
          body: { code: 'deny-01', name: 'Viewer Blocked' },
        })
      ).status,
      403
    );
    assert.equal((await httpJson(baseUrl, 'GET', '/api/tenant/members', { jar: carol.jar })).status, 403);
    assert.equal((await httpJson(baseUrl, 'GET', '/api/tenant/audit-logs', { jar: carol.jar })).status, 403);

    // Promote Carol to AUDITOR (by OWNER Alice) -> can view audit logs, still cannot create branches
    const carolToAuditor = await httpJson(
      baseUrl,
      'PATCH',
      `/api/tenant/members/${carolMemberId}/role`,
      {
        jar: alice.jar,
        headers: { 'X-CSRF-Token': alice.csrf },
        body: { roleCode: 'AUDITOR' },
      }
    );
    assert.equal(carolToAuditor.status, 200);
    assert.equal((await httpJson(baseUrl, 'GET', '/api/tenant/audit-logs', { jar: carol.jar })).status, 200);
    assert.equal(
      (
        await httpJson(baseUrl, 'POST', '/api/tenant/branches', {
          jar: carol.jar,
          headers: { 'X-CSRF-Token': carol.csrf },
          body: { code: 'aud-01', name: 'Auditor Blocked' },
        })
      ).status,
      403
    );
    console.log('[PASS M3-6] Perbedaan izin RBAC (VIEWER vs AUDITOR vs OWNER) terverifikasi.');

    // 7. OWNER protection & anti-privilege-escalation
    const adminDemoteOwner = await httpJson(
      baseUrl,
      'PATCH',
      `/api/tenant/members/${aliceOwnerMemberId}/role`,
      {
        jar: dave.jar,
        headers: { 'X-CSRF-Token': dave.csrf },
        body: { roleCode: 'STAFF' },
      }
    );
    assert.equal(adminDemoteOwner.status, 403);
    assert.equal(adminDemoteOwner.json.code, 'OWNER_PROTECTED');

    const adminPromoteOwner = await httpJson(
      baseUrl,
      'PATCH',
      `/api/tenant/members/${eveMemberId}/role`,
      {
        jar: dave.jar,
        headers: { 'X-CSRF-Token': dave.csrf },
        body: { roleCode: 'OWNER' },
      }
    );
    assert.equal(adminPromoteOwner.status, 403);
    assert.equal(adminPromoteOwner.json.code, 'OWNER_PROTECTED');

    const adminRestrictOwnerBranch = await httpJson(
      baseUrl,
      'PUT',
      `/api/tenant/members/${aliceOwnerMemberId}/branches`,
      {
        jar: dave.jar,
        headers: { 'X-CSRF-Token': dave.csrf },
        body: { accessScope: 'assigned_branches', branchIds: [branchA1Id] },
      }
    );
    assert.equal(adminRestrictOwnerBranch.status, 403);
    assert.equal(adminRestrictOwnerBranch.json.code, 'OWNER_PROTECTED');

    const ownerSelfDemote = await httpJson(
      baseUrl,
      'PATCH',
      `/api/tenant/members/${aliceOwnerMemberId}/role`,
      {
        jar: alice.jar,
        headers: { 'X-CSRF-Token': alice.csrf },
        body: { roleCode: 'ADMIN' },
      }
    );
    assert.equal(ownerSelfDemote.status, 403);
    assert.equal(ownerSelfDemote.json.code, 'OWNER_PROTECTED');

    // Cross-tenant member ID returns 404
    const crossTenantMember = await httpJson(
      baseUrl,
      'PATCH',
      `/api/tenant/members/${bobOwnerMemberId}/role`,
      {
        jar: alice.jar,
        headers: { 'X-CSRF-Token': alice.csrf },
        body: { roleCode: 'VIEWER' },
      }
    );
    assert.equal(crossTenantMember.status, 404);
    console.log('[PASS M3-7] Proteksi role OWNER & penolakan ID anggota lintas tenant (404) lulus.');

    // 8. Branch-level access scope (Eve assigned ONLY to A1)
    const eveList = await httpJson(baseUrl, 'GET', '/api/tenant/branches', { jar: eve.jar });
    assert.equal(eveList.status, 200);
    assert.deepEqual(
      (eveList.json.branches as Array<{ id: number }>).map((b) => b.id),
      [branchA1Id]
    );
    assert.equal(
      (await httpJson(baseUrl, 'GET', `/api/tenant/branches/${branchA1Id}`, { jar: eve.jar })).status,
      200
    );
    const eveA2 = await httpJson(baseUrl, 'GET', `/api/tenant/branches/${branchA2Id}`, { jar: eve.jar });
    assert.equal(eveA2.status, 403);
    assert.equal(eveA2.json.code, 'BRANCH_SCOPE_DENIED');

    const eveForeignB1 = await httpJson(baseUrl, 'GET', `/api/tenant/branches/${branchB1Id}`, {
      jar: eve.jar,
    });
    assert.equal(eveForeignB1.status, 404);
    console.log('[PASS M3-8] Pembatasan assigned_branches (A1 200, A2 403, B1 404) lulus.');

    // 9. Cross-tenant branch assignment rejected (404)
    const crossBranchAssign = await httpJson(
      baseUrl,
      'PUT',
      `/api/tenant/members/${eveMemberId}/branches`,
      {
        jar: alice.jar,
        headers: { 'X-CSRF-Token': alice.csrf },
        body: { accessScope: 'assigned_branches', branchIds: [branchA1Id, branchB1Id] },
      }
    );
    assert.equal(crossBranchAssign.status, 404);
    console.log('[PASS M3-9] Penugasan cabang lintas tenant ditolak (404).');

    // 10. Inactive membership & suspended organization denied on /api/tenant/*
    await bundle.db
      .update(organizationMembers)
      .set({ status: 'suspended' })
      .where(eq(organizationMembers.id, daveMemberId));
    const daveSuspended = await httpJson(baseUrl, 'GET', '/api/tenant/branches', { jar: dave.jar });
    assert.equal(daveSuspended.status, 403);
    assert.equal(daveSuspended.json.code, 'MEMBERSHIP_INACTIVE');

    const [daveSess] = await bundle.db
      .select()
      .from(userSessions)
      .where(eq(userSessions.id, dave.sessionId));
    assert.equal(daveSess.activeOrgId, null);

    await bundle.db
      .update(organizations)
      .set({ status: 'suspended' })
      .where(eq(organizations.id, orgBId));
    const bobSuspended = await httpJson(baseUrl, 'GET', '/api/tenant/branches', { jar: bob.jar });
    assert.equal(bobSuspended.status, 403);
    assert.equal(bobSuspended.json.code, 'ORGANIZATION_INACTIVE');
    // Restore Org B for clean teardown verification
    await bundle.db
      .update(organizations)
      .set({ status: 'active' })
      .where(eq(organizations.id, orgBId));
    console.log('[PASS M3-10] Membership & organisasi nonaktif ditolak (403) dan active_org_id dibersihkan.');

    // 11. Tenant-scoped & branch-scoped read-only audit logs
    const aliceAudit = await httpJson(baseUrl, 'GET', '/api/tenant/audit-logs?limit=100', {
      jar: alice.jar,
    });
    assert.equal(aliceAudit.status, 200);
    const aliceAuditRows = aliceAudit.json.auditLogs as Array<{
      organizationId: number;
      branchId: number | null;
    }>;
    assert.ok(aliceAuditRows.length > 0);
    assert.equal(aliceAuditRows.every((r) => r.organizationId === orgAId), true);

    // Promote Eve (still assigned_branches=[A1]) to AUDITOR -> only A1 audit rows visible!
    await httpJson(baseUrl, 'PATCH', `/api/tenant/members/${eveMemberId}/role`, {
      jar: alice.jar,
      headers: { 'X-CSRF-Token': alice.csrf },
      body: { roleCode: 'AUDITOR' },
    });
    const eveAudit = await httpJson(baseUrl, 'GET', '/api/tenant/audit-logs?limit=100', {
      jar: eve.jar,
    });
    assert.equal(eveAudit.status, 200);
    const eveAuditRows = eveAudit.json.auditLogs as Array<{
      organizationId: number;
      branchId: number | null;
    }>;
    assert.ok(eveAuditRows.length > 0);
    assert.equal(
      eveAuditRows.every((r) => r.organizationId === orgAId && r.branchId === branchA1Id),
      true
    );
    assert.equal(
      (
        await httpJson(baseUrl, 'GET', `/api/tenant/audit-logs?branchId=${branchA2Id}`, {
          jar: eve.jar,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await httpJson(baseUrl, 'GET', `/api/tenant/audit-logs?branchId=${branchB1Id}`, {
          jar: eve.jar,
        })
      ).status,
      404
    );

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      assert.equal(
        (await httpJson(baseUrl, method, '/api/tenant/audit-logs/1', { jar: alice.jar })).status,
        404
      );
    }
    console.log('[PASS M3-11] Audit log tenant-scoped & branch-scoped lulus (tanpa mutate routes).');

    // 12. Roles & members endpoints never expose passwordHash or tokens
    const rolesRes = await httpJson(baseUrl, 'GET', '/api/tenant/roles', { jar: alice.jar });
    assert.equal(rolesRes.status, 200);
    assert.equal((rolesRes.json.roles as unknown[]).length, 8);

    const membersRes = await httpJson(baseUrl, 'GET', '/api/tenant/members', { jar: alice.jar });
    assert.equal(membersRes.status, 200);
    const serialized = JSON.stringify(membersRes.json);
    assert.equal(serialized.includes('passwordHash'), false);
    assert.equal(serialized.includes('$argon2id$'), false);
    console.log('[PASS M3-12] Endpoint roles (8) & members bersih dari passwordHash/token rahasia.');

    await cleanupFixtures();
    console.log('\nSTAGE 2 MILESTONE 3 MYSQL INTEGRATION PASSED (12/12) — Oracle MySQL 8.4 LTS.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await bundle.close();
  }
}

main().catch((err) => {
  console.error('STAGE 2 M3 ERROR:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
