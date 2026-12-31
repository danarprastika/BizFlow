import type { AccessScope, RoleCode } from '../../../core/types';

export interface TenantContext {
  organizationId: number;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: 'active';
  memberId: number;
  userId: number;
  roleId: number;
  roleCode: RoleCode;
  roleName: string;
  membershipStatus: 'active';
  accessScope: AccessScope;
  assignedBranchIds: number[];
  permissions: ReadonlySet<string>;
  isOwner: boolean;
}

export interface TenantRequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
}
