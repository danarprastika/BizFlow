import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test('GET /api/health returns security headers and real environment state', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.ok(res.headers.get('x-request-id'));
    const body = (await res.json()) as {
      service: string;
      database: { connected: boolean };
    };
    assert.equal(body.service, 'bizflow-stage1-workbench');
    assert.equal(body.database.connected, false);
  });
});

test('GET /api/spec/schema returns passing composite FK audit', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/spec/schema`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { audit: { passed: boolean; totalTables: number } };
    assert.equal(body.audit.passed, true);
    assert.equal(body.audit.totalTables, 32);
  });
});

test('GET /api/artifacts blocks path traversal attempts with 404', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/artifacts/..%2Fpackage.json`);
    assert.equal(res.status, 404);
  });
});

test('POST /api/verify/access-decision rejects spoofed tenant and redacts secrets', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/verify/access-decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        isAuthenticated: true,
        sessionRevoked: false,
        activeOrgId: 'org-retail-a',
        clientSuppliedOrgId: 'org-services-b',
        targetResourceOrgId: 'org-services-b',
        organizationStatus: 'active',
        membershipStatus: 'active',
        roleCode: 'OWNER',
        requiredModule: 'SALES',
        enabledModules: ['CATALOG', 'SALES'],
        requiredPermission: 'sales.create',
        accessScope: 'all_branches',
        assignedBranchIds: [],
        metadata: { password: 'should-never-appear' },
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      decision: {
        allowed: boolean;
        httpStatus: number;
        reasonCode: string;
        sanitizedAuditMetadata: { password: string };
      };
    };
    assert.equal(body.decision.allowed, false);
    assert.equal(body.decision.httpStatus, 403);
    assert.equal(body.decision.reasonCode, 'TENANT_SPOOFING_BLOCKED');
    assert.equal(body.decision.sanitizedAuditMetadata.password, '[REDACTED]');
  });
});

test('Stage 2 M1 auth routes enforce CSRF and fail closed with 503 when DB is unconfigured', async () => {
  await withServer(async (baseUrl) => {
    // Missing CSRF token is blocked before reaching DB
    const noCsrf = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'test@bizflow.test',
        password: 'StrongPassword1',
        fullName: 'Test User',
      }),
    });
    assert.equal(noCsrf.status, 403);

    // CSRF endpoint works and sets cookie
    const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
    assert.equal(csrfRes.status, 200);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    assert.ok(csrfToken && csrfToken.includes('.'));
    const setCookie = csrfRes.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.includes('bf_csrf='));

    // With valid CSRF token but no DB configured, returns honest 503 (never mocks auth)
    const regNoDb = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        Cookie: setCookie.split(';')[0],
      },
      body: JSON.stringify({
        email: 'test@bizflow.test',
        password: 'StrongPassword1',
        fullName: 'Test User',
      }),
    });
    assert.equal(regNoDb.status, 503);

    const meNoDb = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(meNoDb.status, 503);
  });
});

test('Stage 2 M2 enforces startup guards, CSRF on org/workspace routes, and no audit mutate routes', async () => {
  assert.throws(
    () =>
      createApp({
        envOverride: {
          NODE_ENV: 'production',
          SESSION_COOKIE_SECURE: 'false',
          SECRET_KEY: 'x'.repeat(40),
        },
      }),
    /SESSION_COOKIE_SECURE/
  );
  assert.throws(
    () =>
      createApp({
        envOverride: {
          NODE_ENV: 'production',
          SECRET_KEY: '',
        },
      }),
    /SECRET_KEY/
  );

  await withServer(async (baseUrl) => {
    const noCsrfOrg = await fetch(`${baseUrl}/api/organizations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Org Test',
        slug: 'org-test',
        primaryBusinessTypeCode: 'RETAIL',
      }),
    });
    assert.equal(noCsrfOrg.status, 403);

    const noCsrfSwitch = await fetch(`${baseUrl}/api/workspaces/switch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: 1 }),
    });
    assert.equal(noCsrfSwitch.status, 403);

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const res = await fetch(`${baseUrl}/api/audit-logs/1`, { method });
      assert.equal(res.status, 404);
    }
  });
});

test('Stage 2 M3 tenant routes enforce CSRF, fail closed with 503 without DB, and expose no audit mutations', async () => {
  await withServer(async (baseUrl) => {
    const branchesNoDb = await fetch(`${baseUrl}/api/tenant/branches`);
    assert.equal(branchesNoDb.status, 503);

    const noCsrfBranch = await fetch(`${baseUrl}/api/tenant/branches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'JKT-01', name: 'Jakarta' }),
    });
    assert.equal(noCsrfBranch.status, 403);

    const noCsrfRole = await fetch(`${baseUrl}/api/tenant/members/1/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roleCode: 'ADMIN' }),
    });
    assert.equal(noCsrfRole.status, 403);

    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const res = await fetch(`${baseUrl}/api/tenant/audit-logs/1`, { method });
      assert.equal(res.status, 404);
    }
  });
});
