import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canModifyMemberRole,
  checkModuleWithDependencies,
  evaluateAccessDecision,
  sanitizeAuditMetadata,
} from './accessControl';
import type { AccessDecisionInput } from './types';

function makeBaseInput(overrides: Partial<AccessDecisionInput> = {}): AccessDecisionInput {
  return {
    isAuthenticated: true,
    sessionRevoked: false,
    activeOrgId: 'org-retail-a',
    targetResourceOrgId: 'org-retail-a',
    organizationStatus: 'active',
    membershipStatus: 'active',
    roleCode: 'MANAGER',
    requiredModule: 'INVENTORY',
    enabledModules: ['CATALOG', 'WAREHOUSES', 'INVENTORY', 'SALES', 'CUSTOMERS'],
    requiredPermission: 'inventory.adjust',
    accessScope: 'assigned_branches',
    assignedBranchIds: ['br-jakarta'],
    targetBranchId: 'br-jakarta',
    ...overrides,
  };
}

test('allows valid same-tenant request within branch scope and enabled module', () => {
  const result = evaluateAccessDecision(makeBaseInput());
  assert.equal(result.allowed, true);
  assert.equal(result.httpStatus, 200);
  assert.equal(result.reasonCode, 'ALLOWED');
  assert.equal(result.steps.length, 8);
});

test('blocks unauthenticated or revoked session at Step 1 with 401', () => {
  const r1 = evaluateAccessDecision(makeBaseInput({ isAuthenticated: false }));
  assert.equal(r1.httpStatus, 401);
  assert.equal(r1.reasonCode, 'UNAUTHENTICATED');

  const r2 = evaluateAccessDecision(makeBaseInput({ sessionRevoked: true }));
  assert.equal(r2.httpStatus, 401);
  assert.equal(r2.reasonCode, 'UNAUTHENTICATED');
});

test('blocks client-supplied tenant spoofing mismatch at Step 2 with 403', () => {
  const result = evaluateAccessDecision(
    makeBaseInput({ clientSuppliedOrgId: 'org-services-b' })
  );
  assert.equal(result.allowed, false);
  assert.equal(result.httpStatus, 403);
  assert.equal(result.reasonCode, 'TENANT_SPOOFING_BLOCKED');
});

test('blocks disabled module or missing dependency even for OWNER', () => {
  const result = evaluateAccessDecision(
    makeBaseInput({
      roleCode: 'OWNER',
      requiredModule: 'INVENTORY',
      enabledModules: ['CATALOG'], // WAREHOUSES and INVENTORY missing
    })
  );
  assert.equal(result.allowed, false);
  assert.equal(result.httpStatus, 403);
  assert.equal(result.reasonCode, 'MODULE_DISABLED');

  const depCheck = checkModuleWithDependencies('INVENTORY', ['INVENTORY', 'CATALOG']);
  assert.equal(depCheck.active, false);
  assert.deepEqual(depCheck.missing, ['WAREHOUSES']);
});

test('blocks AUDITOR from mutating inventory with 403', () => {
  const result = evaluateAccessDecision(
    makeBaseInput({ roleCode: 'AUDITOR', requiredPermission: 'inventory.adjust' })
  );
  assert.equal(result.allowed, false);
  assert.equal(result.httpStatus, 403);
  assert.equal(result.reasonCode, 'PERMISSION_DENIED');
});

test('hides cross-tenant resource with 404 to prevent tenant enumeration', () => {
  const result = evaluateAccessDecision(
    makeBaseInput({ targetResourceOrgId: 'org-services-b' })
  );
  assert.equal(result.allowed, false);
  assert.equal(result.httpStatus, 404);
  assert.equal(result.reasonCode, 'CROSS_TENANT_RESOURCE_HIDDEN');
});

test('blocks assigned_branches member from accessing unassigned branch', () => {
  const result = evaluateAccessDecision(
    makeBaseInput({ targetBranchId: 'br-bekasi' })
  );
  assert.equal(result.allowed, false);
  assert.equal(result.httpStatus, 403);
  assert.equal(result.reasonCode, 'BRANCH_SCOPE_DENIED');
});

test('protects OWNER role from ADMIN modification or unauthorized ownership transfer', () => {
  assert.equal(canModifyMemberRole('ADMIN', 'OWNER', 'MANAGER').allowed, false);
  assert.equal(canModifyMemberRole('ADMIN', 'STAFF', 'OWNER').allowed, false);
  assert.equal(canModifyMemberRole('ADMIN', 'STAFF', 'SUPERVISOR').allowed, true);
  assert.equal(canModifyMemberRole('MANAGER', 'STAFF', 'SUPERVISOR').allowed, false);
});

test('sanitizes secrets, tokens, and cookies from audit metadata', () => {
  const sanitized = sanitizeAuditMetadata({
    action: 'login_attempt',
    password: 'super-secret-password',
    invitation_token: 'tok_12345',
    nested: { sessionCookie: 'abc', note: 'safe value' },
  });
  assert.equal(sanitized.action, 'login_attempt');
  assert.equal(sanitized.password, '[REDACTED]');
  assert.equal(sanitized.invitation_token, '[REDACTED]');
  assert.deepEqual(sanitized.nested, {
    sessionCookie: '[REDACTED]',
    note: 'safe value',
  });
});
