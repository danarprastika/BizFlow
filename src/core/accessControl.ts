import type {
  AccessDecisionInput,
  AccessDecisionResult,
  AccessDecisionStep,
  RoleCode,
} from './types';

export const CORE_MODULES = [
  'DASHBOARD',
  'ORGANIZATION',
  'TEAM',
  'NOTIFICATIONS',
  'AUDIT',
  'SETTINGS',
] as const;

export const MODULE_DEPENDENCIES: Record<string, string[]> = {
  INVENTORY: ['CATALOG', 'WAREHOUSES'],
  SALES: ['CATALOG'],
  FINANCE: ['SALES'],
};

export const ROLE_PERMISSION_MATRIX: Record<RoleCode, string[]> = {
  OWNER: ['*'],
  ADMIN: [
    'dashboard.view',
    'organization.view',
    'organization.update',
    'modules.manage',
    'team.view',
    'team.invite',
    'team.update_role',
    'team.suspend',
    'branches.view',
    'branches.manage',
    'warehouses.view',
    'warehouses.manage',
    'catalog.view',
    'catalog.create',
    'catalog.update',
    'catalog.archive',
    'customers.view',
    'customers.manage',
    'suppliers.view',
    'suppliers.manage',
    'inventory.view',
    'inventory.adjust',
    'sales.view',
    'sales.create',
    'sales.void',
    'payments.view',
    'payments.record',
    'reports.sales.view',
    'reports.sales.export',
    'reports.finance.view',
    'audit.view',
    'notifications.view',
  ],
  MANAGER: [
    'dashboard.view',
    'organization.view',
    'team.view',
    'branches.view',
    'warehouses.view',
    'catalog.view',
    'catalog.create',
    'catalog.update',
    'customers.view',
    'customers.manage',
    'suppliers.view',
    'inventory.view',
    'inventory.adjust',
    'sales.view',
    'sales.create',
    'sales.void',
    'payments.view',
    'payments.record',
    'reports.sales.view',
    'reports.sales.export',
    'notifications.view',
  ],
  SUPERVISOR: [
    'dashboard.view',
    'branches.view',
    'warehouses.view',
    'catalog.view',
    'customers.view',
    'inventory.view',
    'sales.view',
    'sales.create',
    'payments.view',
    'reports.sales.view',
    'notifications.view',
  ],
  STAFF: [
    'dashboard.view',
    'branches.view',
    'catalog.view',
    'customers.view',
    'inventory.view',
    'sales.view',
    'sales.create',
    'notifications.view',
  ],
  ACCOUNTANT: [
    'dashboard.view',
    'branches.view',
    'customers.view',
    'sales.view',
    'payments.view',
    'payments.record',
    'reports.sales.view',
    'reports.sales.export',
    'reports.finance.view',
    'notifications.view',
  ],
  AUDITOR: [
    'dashboard.view',
    'organization.view',
    'team.view',
    'branches.view',
    'warehouses.view',
    'catalog.view',
    'customers.view',
    'suppliers.view',
    'inventory.view',
    'sales.view',
    'payments.view',
    'reports.sales.view',
    'reports.finance.view',
    'audit.view',
    'notifications.view',
  ],
  VIEWER: [
    'dashboard.view',
    'branches.view',
    'catalog.view',
    'sales.view',
    'notifications.view',
  ],
};

const SENSITIVE_KEY_PATTERN =
  /(password|pass|secret|token|cookie|authorization|bearer|csrf|api[_-]?key|card|cvv|pin)/i;

/**
 * Strips secrets/tokens from audit metadata before append-only logging.
 */
export function sanitizeAuditMetadata(
  raw?: Record<string, unknown>
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = sanitizeAuditMetadata(value as Record<string, unknown>);
    } else if (Array.isArray(value)) {
      clean[key] = value.slice(0, 20).map((entry) =>
        entry && typeof entry === 'object'
          ? sanitizeAuditMetadata(entry as Record<string, unknown>)
          : entry
      );
    } else {
      clean[key] = typeof value === 'string' ? value.slice(0, 256) : value;
    }
  }
  return clean;
}

/**
 * Resolves whether a role has a specific permission code.
 */
export function roleHasPermission(role: RoleCode, permission: string): boolean {
  const perms = ROLE_PERMISSION_MATRIX[role] ?? [];
  return perms.includes('*') || perms.includes(permission);
}

/**
 * Checks whether a module and all its required dependencies are active.
 */
export function checkModuleWithDependencies(
  moduleCode: string,
  enabledModules: string[]
): { active: boolean; missing: string[] } {
  const normalizedTarget = moduleCode.toUpperCase();
  const activeSet = new Set([
    ...CORE_MODULES,
    ...enabledModules.map((m) => m.toUpperCase()),
  ]);
  if (!activeSet.has(normalizedTarget)) {
    return { active: false, missing: [normalizedTarget] };
  }
  const deps = MODULE_DEPENDENCIES[normalizedTarget] ?? [];
  const missing = deps.filter((d) => !activeSet.has(d));
  return { active: missing.length === 0, missing };
}

/**
 * Protects OWNER membership from demotion/removal by non-owner members.
 */
export function canModifyMemberRole(
  actorRole: RoleCode,
  targetCurrentRole: RoleCode,
  targetNextRole: RoleCode
): { allowed: boolean; reason: string } {
  if (actorRole !== 'OWNER' && actorRole !== 'ADMIN') {
    return { allowed: false, reason: 'Hanya OWNER atau ADMIN yang dapat mengubah role.' };
  }
  if (targetCurrentRole === 'OWNER' && actorRole !== 'OWNER') {
    return { allowed: false, reason: 'Role OWNER dilindungi dan tidak dapat diubah oleh ADMIN.' };
  }
  if (targetNextRole === 'OWNER' && actorRole !== 'OWNER') {
    return { allowed: false, reason: 'Transfer kepemilikan hanya dapat dilakukan oleh OWNER.' };
  }
  if (targetCurrentRole === 'OWNER' && targetNextRole !== 'OWNER') {
    return {
      allowed: false,
      reason: 'Gunakan alur transfer kepemilikan eksplisit untuk menurunkan role OWNER.',
    };
  }
  return { allowed: true, reason: 'Perubahan role diizinkan.' };
}

/**
 * Implements the 8-step server-side access decision pipeline (Spec Section 6.4).
 * Never trusts client-supplied organization_id over the server-verified activeOrgId.
 */
export function evaluateAccessDecision(
  input: AccessDecisionInput
): AccessDecisionResult {
  const steps: AccessDecisionStep[] = [];
  const sanitizedAuditMetadata = sanitizeAuditMetadata({
    ...input.metadata,
    activeOrgId: input.activeOrgId,
    clientSuppliedOrgId: input.clientSuppliedOrgId ?? null,
    targetResourceOrgId: input.targetResourceOrgId,
    requiredModule: input.requiredModule,
    requiredPermission: input.requiredPermission,
    targetBranchId: input.targetBranchId ?? null,
    roleCode: input.roleCode,
  });

  // Step 1: Authentication
  const authOk = input.isAuthenticated && !input.sessionRevoked;
  steps.push({
    step: 1,
    name: 'Authentication',
    passed: authOk,
    detail: authOk
      ? 'Sesi terautentikasi dan belum dicabut.'
      : input.sessionRevoked
        ? 'Sesi telah dicabut (revoked/logout/password reset).'
        : 'Pengguna belum terautentikasi.',
  });
  if (!authOk) {
    return {
      allowed: false,
      httpStatus: 401,
      reasonCode: 'UNAUTHENTICATED',
      summary: 'Akses ditolak pada Langkah 1 (Authentication).',
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 2: Active Workspace Resolution (reject tenant spoofing)
  const spoofedTenant =
    Boolean(input.clientSuppliedOrgId) &&
    input.clientSuppliedOrgId !== input.activeOrgId;
  steps.push({
    step: 2,
    name: 'Active Workspace Resolution',
    passed: !spoofedTenant && Boolean(input.activeOrgId),
    detail: spoofedTenant
      ? `Terdeteksi mismatch organization_id dari client (${input.clientSuppliedOrgId}) terhadap sesi server (${input.activeOrgId}).`
      : `Active organization terverifikasi dari sesi server: ${input.activeOrgId}.`,
  });
  if (spoofedTenant || !input.activeOrgId) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'TENANT_SPOOFING_BLOCKED',
      summary: 'Parameter organization_id dari client ditolak karena tidak cocok dengan sesi server.',
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 3: Tenant & Membership Status
  const orgOk = input.organizationStatus === 'active';
  const memOk = input.membershipStatus === 'active';
  steps.push({
    step: 3,
    name: 'Tenant Membership & Status',
    passed: orgOk && memOk,
    detail:
      orgOk && memOk
        ? 'Organisasi dan membership keduanya berstatus active.'
        : `Organisasi=${input.organizationStatus}, Membership=${input.membershipStatus}.`,
  });
  if (!orgOk || !memOk) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: !orgOk ? 'ORGANIZATION_INACTIVE' : 'MEMBERSHIP_INACTIVE',
      summary: 'Akses ditolak karena organisasi atau keanggotaan tidak aktif.',
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 4: Module Activation & Dependencies
  const modCheck = checkModuleWithDependencies(
    input.requiredModule,
    input.enabledModules
  );
  steps.push({
    step: 4,
    name: 'Module & Dependency Check',
    passed: modCheck.active,
    detail: modCheck.active
      ? `Modul ${input.requiredModule} beserta dependensinya aktif.`
      : `Modul/dependensi belum aktif: ${modCheck.missing.join(', ')}.`,
  });
  if (!modCheck.active) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'MODULE_DISABLED',
      summary: `Endpoint ditolak server karena modul ${modCheck.missing.join(', ')} tidak aktif.`,
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 5: RBAC Permission
  const permOk = roleHasPermission(input.roleCode, input.requiredPermission);
  steps.push({
    step: 5,
    name: 'RBAC Permission Check',
    passed: permOk,
    detail: permOk
      ? `Role ${input.roleCode} memiliki permission ${input.requiredPermission}.`
      : `Role ${input.roleCode} tidak memiliki permission ${input.requiredPermission}.`,
  });
  if (!permOk) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'PERMISSION_DENIED',
      summary: `Role ${input.roleCode} tidak diizinkan menjalankan ${input.requiredPermission}.`,
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 6: Cross-Tenant Resource Ownership (return 404 to prevent enumeration)
  const sameTenant = input.targetResourceOrgId === input.activeOrgId;
  steps.push({
    step: 6,
    name: 'Cross-Tenant Resource Isolation',
    passed: sameTenant,
    detail: sameTenant
      ? `Resource milik tenant aktif (${input.activeOrgId}).`
      : `Resource milik tenant lain (${input.targetResourceOrgId}) — dikembalikan sebagai 404 aman.`,
  });
  if (!sameTenant) {
    return {
      allowed: false,
      httpStatus: 404,
      reasonCode: 'CROSS_TENANT_RESOURCE_HIDDEN',
      summary: 'Resource lintas tenant ditolak dengan HTTP 404 tanpa membocorkan keberadaannya.',
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 7: Branch Scope
  let branchOk = true;
  let branchDetail = 'Scope all_branches aktif atau request tidak terikat cabang.';
  if (input.targetBranchId && input.accessScope === 'assigned_branches') {
    branchOk = input.assignedBranchIds.includes(input.targetBranchId);
    branchDetail = branchOk
      ? `Cabang ${input.targetBranchId} termasuk dalam assignment anggota.`
      : `Cabang ${input.targetBranchId} berada di luar assignment anggota (${input.assignedBranchIds.join(', ') || 'kosong'}).`;
  }
  steps.push({
    step: 7,
    name: 'Branch Scope Check',
    passed: branchOk,
    detail: branchDetail,
  });
  if (!branchOk) {
    return {
      allowed: false,
      httpStatus: 403,
      reasonCode: 'BRANCH_SCOPE_DENIED',
      summary: `Anggota tidak memiliki cakupan akses ke cabang ${input.targetBranchId}.`,
      steps,
      sanitizedAuditMetadata,
    };
  }

  // Step 8: Audit Log Sanitization Ready
  steps.push({
    step: 8,
    name: 'Sanitized Audit Ready',
    passed: true,
    detail: 'Payload audit siap ditulis secara append-only tanpa kredensial atau token.',
  });

  return {
    allowed: true,
    httpStatus: 200,
    reasonCode: 'ALLOWED',
    summary: 'Seluruh gerbang keamanan server-side lulus. Request diizinkan.',
    steps,
    sanitizedAuditMetadata,
  };
}
