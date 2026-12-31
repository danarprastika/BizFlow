export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type Priority = 'P0' | 'P1' | 'P2';
export type TableGroup =
  | 'Global Catalogue'
  | 'Identity & Security'
  | 'Tenant & Onboarding'
  | 'Authorization & Scope'
  | 'Catalog & Counterparties'
  | 'Operations'
  | 'Audit & Platform';

export interface SpecInconsistency {
  id: string;
  severity: Severity;
  area: string;
  title: string;
  finding: string;
  specRef: string;
  resolution: string;
  status: 'Fixed in DDL/Docs' | 'Requires Decision' | 'Documented Rule';
}

export interface ColumnDef {
  name: string;
  type: string;
  nullable: boolean;
  key?: 'PK' | 'FK' | 'UK' | 'PK/FK';
  note?: string;
}

export interface ForeignKeyDef {
  name: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  compositeTenant: boolean;
  onDelete: string;
}

export interface TableDef {
  name: string;
  group: TableGroup;
  tenantScoped: boolean;
  addedInReview: boolean;
  summary: string;
  columns: ColumnDef[];
  uniqueKeys: { name: string; columns: string[] }[];
  foreignKeys: ForeignKeyDef[];
  checks?: string[];
  notes?: string;
}

export interface SchemaAuditResult {
  totalTables: number;
  tenantScopedTables: number;
  globalTables: number;
  tablesAddedInReview: number;
  compositeForeignKeyCount: number;
  passed: boolean;
  issues: string[];
}

export interface RoadmapItem {
  stage: number;
  dateWindow: string;
  priority: Priority;
  title: string;
  deliverables: string[];
  gate: string;
  status: 'Done' | 'In Progress' | 'Pending Gate' | 'Planned' | 'Post-MVP';
}

export interface SecurityRisk {
  id: string;
  severity: Severity;
  category: string;
  threat: string;
  impact: string;
  mitigation: string;
  verificationTest: string;
}

export interface RepoNode {
  path: string;
  kind: 'dir' | 'file';
  purpose: string;
  stage1State: 'Created' | 'Planned (Stage 2+)' | 'Blocked (Stack Gate)';
}

export interface EnvCheckItem {
  key: string;
  label: string;
  requiredFor: string;
  status: 'ok' | 'warning' | 'missing';
  detail: string;
}

export interface HealthPayload {
  status: 'ok' | 'degraded';
  service: string;
  stage: string;
  runtime: string;
  timestampUtc: string;
  uptimeSeconds: number;
  requestId: string;
  database: {
    targetEngine: string;
    configured: boolean;
    connected: boolean;
    detail: string;
  };
  environmentChecks: {
    nodeVersion: string;
    pythonAvailable: string;
    pipAvailable: boolean;
    mysqlClientAvailable: boolean;
    postgresClientAvailable: boolean;
  };
}

export interface ArtifactMeta {
  name: string;
  path: string;
  category: 'SQL DDL' | 'SQL Seed' | 'Architecture Doc';
  description: string;
  bytes: number;
}

export type RoleCode =
  | 'OWNER'
  | 'ADMIN'
  | 'MANAGER'
  | 'SUPERVISOR'
  | 'STAFF'
  | 'ACCOUNTANT'
  | 'AUDITOR'
  | 'VIEWER';

export type AccessScope = 'all_branches' | 'assigned_branches';
export type OrgStatus = 'active' | 'suspended' | 'archived';
export type MembershipStatus = 'invited' | 'active' | 'suspended' | 'removed';

export interface AccessDecisionInput {
  isAuthenticated: boolean;
  sessionRevoked: boolean;
  activeOrgId: string;
  clientSuppliedOrgId?: string;
  targetResourceOrgId: string;
  organizationStatus: OrgStatus;
  membershipStatus: MembershipStatus;
  roleCode: RoleCode;
  requiredModule: string;
  enabledModules: string[];
  requiredPermission: string;
  accessScope: AccessScope;
  assignedBranchIds: string[];
  targetBranchId?: string;
  metadata?: Record<string, unknown>;
}

export interface AccessDecisionStep {
  step: number;
  name: string;
  passed: boolean;
  detail: string;
}

export interface AccessDecisionResult {
  allowed: boolean;
  httpStatus: 200 | 401 | 403 | 404;
  reasonCode: string;
  summary: string;
  steps: AccessDecisionStep[];
  sanitizedAuditMetadata: Record<string, unknown>;
}
