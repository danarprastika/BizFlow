import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { evaluateAccessDecision } from '../src/core/accessControl';
import { validateEnvironmentConfig } from '../src/core/envValidator';
import { auditSchemaIntegrity, BIZFLOW_TABLES } from '../src/core/schemaData';
import {
  REPO_STRUCTURE,
  ROADMAP_ITEMS,
  SECURITY_RISKS,
  SPEC_INCONSISTENCIES,
} from '../src/core/specData';
import type {
  AccessDecisionInput,
  ArtifactMeta,
  HealthPayload,
  RoleCode,
} from '../src/core/types';
import type { BizFlowDb } from '../src/db/client';
import { createAuthRouter } from '../src/server/modules/auth/authRoutes';
import { AuthService, type AuthMailSink } from '../src/server/modules/auth/authService';
import {
  createOrganizationsRouter,
  createWorkspacesRouter,
} from '../src/server/modules/organizations/orgRoutes';
import { OrganizationService } from '../src/server/modules/organizations/orgService';
import { createTenantRouter } from '../src/server/modules/tenant/tenantRoutes';
import { TenantService } from '../src/server/modules/tenant/tenantService';
import { resolveEmailAdapterFromEnv } from '../src/server/security/emailAdapter';
import { assertProductionSecurityConfig } from '../src/server/security/runtimeConfig';

const ROOT_DIR = path.resolve(process.cwd());
const STARTED_AT = Date.now();

const ALLOWED_ARTIFACTS: Record<
  string,
  { relPath: string; category: ArtifactMeta['category']; description: string }
> = {
  'schema_mysql_v2.sql': {
    relPath: 'database/schema_mysql_v2.sql',
    category: 'SQL DDL',
    description: 'MySQL 8.4 LTS DDL v2.0 (32 tabel, 28 composite FK, 6 perbaikan ON DELETE RESTRICT).',
  },
  '0001_fix_referential_actions.sql': {
    relPath: 'database/migrations/0001_fix_referential_actions.sql',
    category: 'SQL DDL',
    description: 'Migrasi SQL auditable v1.0 → v2.0 (6 perubahan FK ke ON DELETE RESTRICT).',
  },
  'schema_mysql_v1.sql': {
    relPath: 'database/schema_mysql_v1.sql',
    category: 'SQL DDL',
    description: 'Baseline historis v1.0 (arsip audit Tahap 1, dipertahankan utuh).',
  },
  'CHANGELOG.md': {
    relPath: 'database/CHANGELOG.md',
    category: 'Architecture Doc',
    description: 'Catatan perubahan skema database v1.0 → v2.0 & audit seed SQL.',
  },
  'seed_business_types.sql': {
    relPath: 'database/seed_business_types.sql',
    category: 'SQL Seed',
    description: 'Seed idempoten 6 jenis usaha (sintaks row-alias MySQL 8.4 LTS).',
  },
  'seed_modules.sql': {
    relPath: 'database/seed_modules.sql',
    category: 'SQL Seed',
    description: 'Seed 20 modul, 4 dependensi & preset (sintaks zero-warning MySQL 8.4 LTS).',
  },
  'seed_permissions.sql': {
    relPath: 'database/seed_permissions.sql',
    category: 'SQL Seed',
    description: 'Seed 32 permission code (sintaks row-alias MySQL 8.4 LTS).',
  },
  'DATABASE_RELEASE_READINESS.md': {
    relPath: 'docs/DATABASE_RELEASE_READINESS.md',
    category: 'Architecture Doc',
    description: 'Laporan kesiapan rilis database v2.0 — PASS di Oracle MySQL 8.4.13 LTS (runs/52947279364).',
  },
  'STAGE_2_PLAN.md': {
    relPath: 'docs/STAGE_2_PLAN.md',
    category: 'Architecture Doc',
    description: 'Rencana implementasi Stage 2 (Identity, Auth & Tenant Foundation) dalam 4 milestone.',
  },
  'STAGE_2_MILESTONE_1_REPORT.md': {
    relPath: 'docs/STAGE_2_MILESTONE_1_REPORT.md',
    category: 'Architecture Doc',
    description: 'Laporan verifikasi Stage 2 Milestone 1 — PASS di Oracle MySQL 8.4.13 LTS (runs/52957227154).',
  },
  'STAGE_2_MILESTONE_2_REPORT.md': {
    relPath: 'docs/STAGE_2_MILESTONE_2_REPORT.md',
    category: 'Architecture Doc',
    description: 'Laporan verifikasi Stage 2 Milestone 2 — PASS di Oracle MySQL 8.4.13 LTS (runs/52962004418).',
  },
  'STAGE_2_MILESTONE_3_REPORT.md': {
    relPath: 'docs/STAGE_2_MILESTONE_3_REPORT.md',
    category: 'Architecture Doc',
    description: 'Laporan implementasi & status CI integrasi MySQL 8.4 LTS untuk Stage 2 Milestone 3.',
  },
  'MYSQL_GATE_GUIDE.md': {
    relPath: 'docs/MYSQL_GATE_GUIDE.md',
    category: 'Architecture Doc',
    description: 'Panduan uji 8 kriteria MySQL 8.4 LTS gate (Windows Docker, VPS, GitHub Actions CI).',
  },
  'ARCHITECTURE_ANALYSIS.md': {
    relPath: 'docs/ARCHITECTURE_ANALYSIS.md',
    category: 'Architecture Doc',
    description: 'Analisis arsitektur & 12 temuan ketidakkonsistenan.',
  },
  'DATABASE_ERD.md': {
    relPath: 'docs/DATABASE_ERD.md',
    category: 'Architecture Doc',
    description: 'ERD Mermaid diperbarui & konvensi database.',
  },
  'SECURITY.md': {
    relPath: 'docs/SECURITY.md',
    category: 'Architecture Doc',
    description: '8-step access pipeline & threat model multi-tenant.',
  },
  'DEPLOYMENT.md': {
    relPath: 'docs/DEPLOYMENT.md',
    category: 'Architecture Doc',
    description: 'Hosting compatibility gate & panduan backup/restore.',
  },
  'ADR_001_RUNTIME_AND_ORM.md': {
    relPath: 'docs/ADR_001_RUNTIME_AND_ORM.md',
    category: 'Architecture Doc',
    description: 'ADR disetujui — Opsi C (React+TS/Express/Drizzle/mysql2/MySQL 8.4 LTS).',
  },
};

function probeBinary(cmd: string, args: string[]): string | null {
  try {
    const out = execFileSync(cmd, args, {
      encoding: 'utf8',
      timeout: 2000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out.split('\n')[0] ?? null;
  } catch {
    return null;
  }
}

const CACHED_PROBE = {
  pythonVersion: probeBinary('python3', ['--version']) ?? 'Unavailable',
  pipAvailable: Boolean(probeBinary('python3', ['-m', 'pip', '--version'])),
  mysqlClientAvailable: Boolean(probeBinary('which', ['mysql'])),
  postgresClientAvailable: Boolean(probeBinary('which', ['psql'])),
};

const VALID_ROLES = new Set<RoleCode>([
  'OWNER',
  'ADMIN',
  'MANAGER',
  'SUPERVISOR',
  'STAFF',
  'ACCOUNTANT',
  'AUDITOR',
  'VIEWER',
]);

function resolveSafeArtifactPath(name: string): string | null {
  const entry = ALLOWED_ARTIFACTS[name];
  if (!entry) return null;
  const resolved = path.resolve(ROOT_DIR, entry.relPath);
  const rootPrefix = ROOT_DIR.endsWith(path.sep) ? ROOT_DIR : `${ROOT_DIR}${path.sep}`;
  if (!resolved.startsWith(rootPrefix)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

export interface CreateAppOptions {
  db?: BizFlowDb;
  authMailSink?: AuthMailSink;
  csrfSecret?: string;
  loginMaxPerWindow?: number;
  authMaxPerWindow?: number;
  rateWindowMs?: number;
  envOverride?: Record<string, string | undefined>;
}

export function createApp(options: CreateAppOptions = {}) {
  const effectiveEnv = options.envOverride ?? process.env;
  // Fail fast in production if SESSION_COOKIE_SECURE=false or SECRET_KEY is missing/weak.
  const runtimeSecurity = assertProductionSecurityConfig(effectiveEnv);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const csrfSecret =
    options.csrfSecret ||
    runtimeSecurity.secretKey ||
    crypto.randomBytes(32).toString('hex');

  const mailAdapter = options.authMailSink ?? resolveEmailAdapterFromEnv(effectiveEnv);
  const authService = options.db ? new AuthService(options.db, mailAdapter) : null;
  const orgService = options.db ? new OrganizationService(options.db) : null;
  const tenantService = options.db ? new TenantService(options.db) : null;

  // Baseline security headers & correlation request ID
  app.use((req: Request, res: Response, next: NextFunction) => {
    const reqId = crypto.randomBytes(8).toString('hex');
    res.locals.requestId = reqId;
    res.setHeader('X-Request-Id', reqId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cache-Control', req.path.startsWith('/api/') ? 'no-store' : 'public, max-age=0');
    next();
  });

  // Stage 2 Milestone 1 — Identity, Authentication & Session routes
  app.use(
    '/api/auth',
    createAuthRouter({
      authService,
      csrfSecret,
      loginMaxPerWindow: options.loginMaxPerWindow,
      authMaxPerWindow: options.authMaxPerWindow,
      rateWindowMs: options.rateWindowMs,
    })
  );

  // Stage 2 Milestone 2 — Organization Registration & Multi-Workspace Switching
  app.use(
    '/api/organizations',
    createOrganizationsRouter({
      authService,
      orgService,
      csrfSecret,
    })
  );
  app.use(
    '/api/workspaces',
    createWorkspacesRouter({
      authService,
      orgService,
      csrfSecret,
    })
  );

  // Stage 2 Milestone 3 — Tenant Isolation, RBAC Middleware & Branch-Level Access
  app.use(
    '/api/tenant',
    createTenantRouter({
      db: options.db ?? null,
      authService,
      tenantService,
      csrfSecret,
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    const dbUrl = (process.env.DATABASE_URL ?? '').trim();
    const isDbConfigured =
      dbUrl.length > 0 && !dbUrl.includes('replace-with') && !dbUrl.includes('user:password');

    const payload: HealthPayload = {
      status: isDbConfigured ? 'ok' : 'degraded',
      service: 'bizflow-stage1-workbench',
      stage: 'Stage 2 M3 — Tenant Isolation, RBAC & Branch Access',
      runtime: `Node.js ${process.version} / Express`,
      timestampUtc: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
      requestId: String(res.locals.requestId ?? ''),
      database: {
        targetEngine: 'Oracle MySQL 8.4.x LTS (InnoDB) — Verified CI',
        configured: isDbConfigured || Boolean(options.db),
        connected: Boolean(options.db),
        detail: options.db
          ? 'Terhubung ke Oracle MySQL 8.4 LTS melalui Drizzle ORM + mysql2.'
          : 'Skema v2.0 lulus CI (runs/52947279364). Runtime preview ini tidak memiliki server MySQL lokal.',
      },
      environmentChecks: {
        nodeVersion: process.version,
        pythonAvailable: CACHED_PROBE.pythonVersion,
        pipAvailable: CACHED_PROBE.pipAvailable,
        mysqlClientAvailable: CACHED_PROBE.mysqlClientAvailable,
        postgresClientAvailable: CACHED_PROBE.postgresClientAvailable,
      },
    };
    res.status(200).json(payload);
  });

  app.get('/api/environment', (_req: Request, res: Response) => {
    const envChecks = validateEnvironmentConfig({
      appEnv: process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development',
      secretKey: process.env.SECRET_KEY,
      databaseUrl: process.env.DATABASE_URL,
      sessionCookieSecure: process.env.SESSION_COOKIE_SECURE,
      sessionCookieHttpOnly: process.env.SESSION_COOKIE_HTTPONLY,
      appTimezone: process.env.APP_TIMEZONE ?? 'Asia/Jakarta',
    });
    res.json({
      checks: envChecks,
      binaries: CACHED_PROBE,
      decisionGateRequired: true,
    });
  });

  app.get('/api/spec/inconsistencies', (_req: Request, res: Response) => {
    res.json({ items: SPEC_INCONSISTENCIES });
  });

  app.get('/api/spec/schema', (_req: Request, res: Response) => {
    res.json({
      tables: BIZFLOW_TABLES,
      audit: auditSchemaIntegrity(BIZFLOW_TABLES),
    });
  });

  app.get('/api/spec/roadmap', (_req: Request, res: Response) => {
    res.json({
      roadmap: ROADMAP_ITEMS,
      securityRisks: SECURITY_RISKS,
      repoStructure: REPO_STRUCTURE,
    });
  });

  app.get('/api/artifacts', (_req: Request, res: Response) => {
    const list: ArtifactMeta[] = [];
    for (const [name, meta] of Object.entries(ALLOWED_ARTIFACTS)) {
      const safePath = resolveSafeArtifactPath(name);
      if (safePath) {
        const stat = fs.statSync(safePath);
        list.push({
          name,
          path: meta.relPath,
          category: meta.category,
          description: meta.description,
          bytes: stat.size,
        });
      }
    }
    res.json({ artifacts: list });
  });

  app.get('/api/artifacts/:name', (req: Request, res: Response) => {
    const name = String(req.params.name ?? '');
    const safePath = resolveSafeArtifactPath(name);
    if (!safePath) {
      res.status(404).json({ error: 'Artifact tidak ditemukan.' });
      return;
    }
    const content = fs.readFileSync(safePath, 'utf8');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.setHeader('Content-Type', name.endsWith('.sql') ? 'application/sql; charset=utf-8' : 'text/markdown; charset=utf-8');
      res.send(content);
      return;
    }
    res.json({ name, content });
  });

  app.post('/api/verify/access-decision', (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Payload JSON tidak valid.' });
      return;
    }
    const roleCode = String(body.roleCode ?? 'VIEWER') as RoleCode;
    if (!VALID_ROLES.has(roleCode)) {
      res.status(400).json({ error: 'roleCode tidak dikenal.' });
      return;
    }
    const requiredModule = String(body.requiredModule ?? '').trim();
    const requiredPermission = String(body.requiredPermission ?? '').trim();
    const activeOrgId = String(body.activeOrgId ?? '').trim();
    const targetResourceOrgId = String(body.targetResourceOrgId ?? '').trim();

    if (!requiredModule || !requiredPermission || !activeOrgId || !targetResourceOrgId) {
      res.status(400).json({
        error: 'activeOrgId, targetResourceOrgId, requiredModule, dan requiredPermission wajib diisi.',
      });
      return;
    }

    const enabledModules = Array.isArray(body.enabledModules)
      ? body.enabledModules.filter((m): m is string => typeof m === 'string')
      : [];
    const assignedBranchIds = Array.isArray(body.assignedBranchIds)
      ? body.assignedBranchIds.filter((b): b is string => typeof b === 'string')
      : [];

    const input: AccessDecisionInput = {
      isAuthenticated: Boolean(body.isAuthenticated),
      sessionRevoked: Boolean(body.sessionRevoked),
      activeOrgId,
      clientSuppliedOrgId:
        typeof body.clientSuppliedOrgId === 'string' && body.clientSuppliedOrgId.trim()
          ? body.clientSuppliedOrgId.trim()
          : undefined,
      targetResourceOrgId,
      organizationStatus:
        body.organizationStatus === 'suspended' || body.organizationStatus === 'archived'
          ? body.organizationStatus
          : 'active',
      membershipStatus:
        body.membershipStatus === 'invited' ||
        body.membershipStatus === 'suspended' ||
        body.membershipStatus === 'removed'
          ? body.membershipStatus
          : 'active',
      roleCode,
      requiredModule,
      enabledModules,
      requiredPermission,
      accessScope:
        body.accessScope === 'all_branches' ? 'all_branches' : 'assigned_branches',
      assignedBranchIds,
      targetBranchId:
        typeof body.targetBranchId === 'string' && body.targetBranchId.trim()
          ? body.targetBranchId.trim()
          : undefined,
      metadata:
        body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
          ? (body.metadata as Record<string, unknown>)
          : undefined,
    };

    const decision = evaluateAccessDecision(input);
    res.status(200).json({
      evaluatedAtUtc: new Date().toISOString(),
      requestId: String(res.locals.requestId ?? ''),
      decision,
    });
  });

  // Safe API 404 handler
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Safe error handler (never leaks stack traces)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const requestId = String(res.locals.requestId ?? '');
    console.error(`[${requestId}] Unhandled server error:`, err.message);
    res.status(500).json({ error: 'Terjadi kesalahan internal server.', requestId });
  });

  return app;
}
