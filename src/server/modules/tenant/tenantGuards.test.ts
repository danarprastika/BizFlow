import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectOrganizationSpoofing,
  hasTenantBranchScope,
  hasTenantPermission,
} from './tenantMiddleware';
import {
  auditLogQuerySchema,
  createBranchSchema,
  updateBranchSchema,
  updateMemberBranchesSchema,
  updateMemberRoleSchema,
} from './tenantValidators';

test('detectOrganizationSpoofing catches mismatches in headers, query, and body', () => {
  assert.deepEqual(
    detectOrganizationSpoofing(
      {
        headers: { 'x-organization-id': '10' },
        query: { organizationId: '10' },
        body: { organization_id: 10 },
      },
      10
    ),
    { spoofed: false }
  );

  const hdr = detectOrganizationSpoofing({ headers: { 'x-organization-id': '99' } }, 10);
  assert.equal(hdr.spoofed, true);
  assert.equal(hdr.source, 'header:x-organization-id');

  const hdrTenant = detectOrganizationSpoofing({ headers: { 'x-tenant-id': '99' } }, 10);
  assert.equal(hdrTenant.spoofed, true);
  assert.equal(hdrTenant.source, 'header:x-tenant-id');

  const qry = detectOrganizationSpoofing({ query: { organization_id: '42' } }, 10);
  assert.equal(qry.spoofed, true);
  assert.equal(qry.source, 'query:organization_id');

  const body = detectOrganizationSpoofing({ body: { organizationId: 77 } }, 10);
  assert.equal(body.spoofed, true);
  assert.equal(body.source, 'body:organizationId');
});

test('hasTenantPermission and hasTenantBranchScope enforce deny-by-default', () => {
  assert.equal(
    hasTenantPermission({ isOwner: true, permissions: new Set() }, 'branches.manage'),
    true
  );
  assert.equal(
    hasTenantPermission({ isOwner: false, permissions: new Set(['branches.view']) }, 'branches.view'),
    true
  );
  assert.equal(
    hasTenantPermission(
      { isOwner: false, permissions: new Set(['branches.view']) },
      'branches.manage'
    ),
    false
  );

  assert.equal(
    hasTenantBranchScope({ accessScope: 'all_branches', assignedBranchIds: [] }, 99),
    true
  );
  assert.equal(
    hasTenantBranchScope({ accessScope: 'assigned_branches', assignedBranchIds: [1, 2] }, 2),
    true
  );
  assert.equal(
    hasTenantBranchScope({ accessScope: 'assigned_branches', assignedBranchIds: [1, 2] }, 3),
    false
  );
  assert.equal(
    hasTenantBranchScope({ accessScope: 'assigned_branches', assignedBranchIds: [] }, 1),
    false
  );
});

test('tenant Zod validators normalize codes, dedup branches, and block unknown fields', () => {
  const created = createBranchSchema.parse({
    code: ' jkt-01 ',
    name: '  Cabang Jakarta  ',
    address: 'Jl. Sudirman',
  });
  assert.equal(created.code, 'JKT-01');
  assert.equal(created.name, 'Cabang Jakarta');

  assert.equal(
    createBranchSchema.safeParse({
      code: 'JKT-01',
      name: 'Cabang',
      organizationId: 5,
    }).success,
    false
  );

  assert.equal(updateBranchSchema.safeParse({}).success, false);
  assert.equal(updateBranchSchema.safeParse({ status: 'inactive' }).success, true);

  assert.equal(updateMemberRoleSchema.safeParse({ roleCode: 'ADMIN' }).success, true);
  assert.equal(updateMemberRoleSchema.safeParse({ roleCode: 'SUPERADMIN' }).success, false);

  const scope = updateMemberBranchesSchema.parse({
    accessScope: 'assigned_branches',
    branchIds: [3, 1, 3, 2],
  });
  assert.deepEqual(scope.branchIds, [3, 1, 2]);

  assert.equal(auditLogQuerySchema.safeParse({ branchId: '5', limit: '25' }).success, true);
  assert.equal(auditLogQuerySchema.safeParse({ organizationId: '1' }).success, false);
});
