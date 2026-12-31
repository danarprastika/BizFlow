import type { RepoNode, RoadmapItem, SecurityRisk, SpecInconsistency } from './types';

export const SPEC_INCONSISTENCIES: SpecInconsistency[] = [
  {
    id: 'INC-01',
    severity: 'CRITICAL',
    area: 'Stack & Runtime',
    title: 'Opsi C disetujui; MySQL 8.4 LTS tidak terjangkau di sandbox',
    finding:
      'ADR-001 telah menyetujui Opsi C (React+TS, Express, Drizzle ORM, mysql2, MySQL 8.4 LTS). Sandbox AI Studio tetap tidak memiliki MySQL lokal dan memblokir egress TCP port 3306.',
    specRef: 'ADR-001, Master Prompt §B',
    resolution:
      'Pengujian MySQL dipindahkan ke lokal Docker/native, VPS, atau GitHub Actions CI melalui scripts/verify_mysql_gate.ts (8 kriteria wajib sebelum Tahap 2).',
    status: 'Requires Decision',
  },
  {
    id: 'INC-02',
    severity: 'CRITICAL',
    area: 'Database Integrity',
    title: 'Composite FK tenant-scoped & 6 koreksi MySQL 8.4 LTS (ERROR 1830/3823)',
    finding:
      'Selain perlunya 28 composite FK tenant-scoped, audit MySQL 8.0/8.4 menemukan 5 FK ON DELETE SET NULL dengan organization_id NOT NULL (ERROR 1830) dan 1 CHECK vs ON DELETE CASCADE pada module_dependencies (ERROR 3823).',
    specRef: '§6.5, §7.3, ADR-001',
    resolution:
      'Keenam FK telah diubah ke ON DELETE RESTRICT di database/schema_mysql_v2.sql dan dicatat di 0001_fix_referential_actions.sql & CHANGELOG.md (tetap 32 tabel & 28 composite FK).',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-03',
    severity: 'CRITICAL',
    area: 'Auth & Security',
    title: 'Tabel user_sessions, password_reset_tokens & email_verification_tokens hilang',
    finding:
      'Bagian 5.1 mewajibkan reset token (hashed, one-time, expiring), verifikasi email, dan pencabutan sesi saat akun dinonaktifkan/reset password, tetapi Bagian 7.2/7.3 tidak mendefinisikan tabelnya.',
    specRef: '§5.1 vs §7.2–7.3',
    resolution:
      'Menambahkan ketiga tabel keamanan tersebut dengan kolom token_hash CHAR(64) UNIQUE dan FK ke users.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-04',
    severity: 'HIGH',
    area: 'Module System',
    title: 'Tabel module_dependencies tidak terdefinisi & SETTINGS hilang di Appendix A',
    finding:
      'Bagian 4.2 & 7.2 menyebut module_dependencies tanpa kolom, sementara Bagian 4.3 mencantumkan Settings sebagai core module namun Appendix A melewatkannya.',
    specRef: '§4.2, §4.3, Appendix A',
    resolution:
      'Menambahkan tabel module_dependencies beserta constraint anti-self-dependency, dan memasukkan SETTINGS di database/seed_modules.sql.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-05',
    severity: 'HIGH',
    area: 'Team & Invitations',
    title: 'Undangan tidak menyimpan jabatan, departemen, atau cakupan cabang',
    finding:
      'Bagian 5.3 menyebut data anggota undangan mencakup job_title, department, employee_code, dan cabang, tetapi tabel organization_invitations di 7.3 tidak memiliki kolom tersebut.',
    specRef: '§5.3 vs §7.3',
    resolution:
      'Menambahkan kolom tersebut pada organization_invitations serta tabel relasi invitation_branches.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-06',
    severity: 'HIGH',
    area: 'Sales & Inventory',
    title: 'Konfigurasi currency/tax hilang & belum ada VOID_REVERSAL / payment void',
    finding:
      'Transaksi penjualan menghitung pajak & reversal stok saat void, tetapi organizations belum memiliki currency_code/default_tax_rate, stock_movements belum punya VOID_REVERSAL, dan sales belum punya version lock.',
    specRef: '§5.9, §7.3',
    resolution:
      'Menambahkan currency_code, default_tax_rate, VOID_REVERSAL, sales.version, dan voided_at/voided_by_member_id pada payments.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-07',
    severity: 'HIGH',
    area: 'RBAC Seed',
    title: 'Permission route Bagian 8 belum terdaftar di daftar contoh Bagian 5.4',
    finding:
      'Route menggunakan modules.manage dan reports.sales.export yang tidak tercantum pada contoh permission Bagian 5.4.',
    specRef: '§5.4 vs §8',
    resolution:
      'Seluruh 32 kode permission direkonsiliasi lengkap dalam database/seed_permissions.sql.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-08',
    severity: 'MEDIUM',
    area: 'MySQL Semantics',
    title: 'Normalisasi string kosong "" menjadi NULL pada unique key opsional',
    finding:
      'Di MySQL, beberapa baris NULL diperbolehkan pada UNIQUE KEY, tetapi string kosong "" akan memicu konflik duplicate key pada SKU, employee_code, dan idempotency_key.',
    specRef: '§7.3',
    resolution:
      'Menyediakan utilitas normalizeOptionalUniqueCode() pada src/core/envValidator.ts dan aturan service layer.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-09',
    severity: 'MEDIUM',
    area: 'ERD Consistency',
    title: 'Diagram ERD PNG memiliki panah suppliers -> catalog_items tanpa FK',
    finding:
      'ERD menunjukkan relasi dari suppliers ke catalog_items padahal tabel catalog_items tidak memiliki supplier_id (dan modul Purchasing adalah Post-MVP).',
    specRef: '§7.3 vs ERD PNG',
    resolution:
      'ERD diperbarui di docs/DATABASE_ERD.md agar selaras penuh dengan DDL aktual.',
    status: 'Fixed in DDL/Docs',
  },
  {
    id: 'INC-10',
    severity: 'MEDIUM',
    area: 'Schedule Risk',
    title: 'Target MVP 31 Desember 2026 bertepatan dengan hari ini',
    finding:
      'Rencana sprint asli berdurasi 10 hari (22–31 Desember 2026). Seluruh 8 tahap P0 tidak mungkin selesai dan teruji aman dalam satu hari.',
    specRef: '§15 Implementation Roadmap',
    resolution:
      'Mengusulkan delivery bertahap dengan security gate ketat per tahap tanpa mengorbankan tes isolasi tenant.',
    status: 'Requires Decision',
  },
  {
    id: 'INC-11',
    severity: 'MEDIUM',
    area: 'Iframe Cookie Policy',
    title: 'Cookie SameSite=Lax terblokir pada embedded preview iframe',
    finding:
      'SameSite=Lax tepat untuk domain HTTPS mandiri, namun browser memblokir cookie tersebut saat aplikasi dibuka dalam iframe pihak ketiga.',
    specRef: '§5.1, §10.3',
    resolution:
      'Gunakan Bearer token di memori (atau HttpOnly; Secure; SameSite=None; Partitioned + Origin check) bila di-deploy dalam iframe.',
    status: 'Documented Rule',
  },
  {
    id: 'INC-12',
    severity: 'LOW',
    area: 'Document Quality',
    title: 'Penomoran bab bergeser antara Daftar Isi dan isi spesifikasi',
    finding:
      'Daftar Isi memuat 25 bagian sementara isi dokumen berakhir di Bab 21 akibat nomor bab yang tergeser satu angka sejak Bagian 5.',
    specRef: 'TOC vs Body',
    resolution:
      'Seluruh referensi dokumen di repositori ini menggunakan nomor bab aktual pada isi dokumen.',
    status: 'Documented Rule',
  },
];

export const ROADMAP_ITEMS: RoadmapItem[] = [
  {
    stage: 1,
    dateWindow: 'Tahap 1 (Selesai)',
    priority: 'P0',
    title: 'Repository, Analysis & Environment',
    deliverables: [
      'Analisis spesifikasi & 12 temuan arsitektur',
      'DDL MySQL 8.0+ (32 tabel, 28 composite FK) & seed SQL tervalidasi',
      'Express API /api/health, env validator & 8-step access guard',
      'Automated unit/API tests & dokumentasi docs/',
    ],
    gate: 'npm test, lint, build & browser smoke check lulus',
    status: 'Done',
  },
  {
    stage: 2,
    dateWindow: 'Tahap 2 (M1 & M2 PASS, M3 Aktif)',
    priority: 'P0',
    title: 'Identity, Auth & Tenant Foundation',
    deliverables: [
      'Drizzle ORM schema 32 tabel + Argon2id, CSRF, rate limit & session rotation (M1 — PASS CI)',
      'Auth hardening, organization registration, multi-workspace & append-only audit logs (M2 — PASS CI)',
      'RBAC middleware, tenant isolation & branch-level access (M3 — APPROVED / Pending CI)',
      'Member invitations & integration tests di Oracle MySQL 8.4 LTS CI (M4 — Menunggu persetujuan)',
    ],
    gate: 'DB gate, M1 (11/11) & M2 (11/11) PASS di Oracle MySQL 8.4.13 LTS (run #52962004418); M3 menunggu run CI',
    status: 'In Progress',
  },
  {
    stage: 3,
    dateWindow: 'Tahap 3',
    priority: 'P0',
    title: 'Business Setup Wizard & Adaptive Modules',
    deliverables: [
      'Pemilihan business type & scale',
      'Preset rekomendasi modul & dependency validator',
      'Resume progres onboarding & konfigurasi modul di Settings',
      'Enforcement server-side terhadap endpoint modul nonaktif',
    ],
    gate: 'Wizard membuat workspace lengkap dalam satu transaksi atomik',
    status: 'Planned',
  },
  {
    stage: 4,
    dateWindow: 'Tahap 4',
    priority: 'P0',
    title: 'Team, Invitations & Branch Access Scope',
    deliverables: [
      'Undangan dengan hash token, expiry, revocation & one-time use',
      'CRUD cabang, gudang & branch_memberships',
      'Workspace switcher multi-organisasi',
      'Perlindungan role OWNER & audit perubahan akses',
    ],
    gate: 'Uji branch scope & token replay/expiry lulus',
    status: 'Planned',
  },
  {
    stage: 5,
    dateWindow: 'Tahap 5',
    priority: 'P0',
    title: 'Core Business Operations',
    deliverables: [
      'Catalog kategori & item (PHYSICAL_PRODUCT vs SERVICE)',
      'CRUD customers & suppliers (soft archive)',
      'Inventory balances & stock movements atomik (row locking)',
      'Sales draft/confirm/void + pembayaran manual + idempotency key',
    ],
    gate: 'Uji transaksi atomik stok & anti double-submit lulus',
    status: 'Planned',
  },
  {
    stage: 6,
    dateWindow: 'Tahap 6',
    priority: 'P0',
    title: 'Adaptive Dashboard, Audit, Notifications & CSV',
    deliverables: [
      'Dashboard berbasis query aktual & modul aktif',
      'Audit log viewer & in-app notifications per recipient',
      'Ekspor CSV dengan tenant filter & permission check',
      'Platform Admin minimal terpisah dari role tenant',
    ],
    gate: 'Nol angka statis & nol kebocoran lintas tenant pada export',
    status: 'Planned',
  },
  {
    stage: 7,
    dateWindow: 'Tahap 7',
    priority: 'P1',
    title: 'SMTP Flows & Hardening Tambahan',
    deliverables: [
      'Verifikasi email & reset password via SMTP',
      'Template email undangan & filter dashboard lanjutan',
      'Pencatatan biaya sederhana & preferensi notifikasi',
    ],
    gate: 'Hanya dimulai setelah seluruh P0 stabil dan lulus tes',
    status: 'Planned',
  },
  {
    stage: 8,
    dateWindow: 'Tahap 8',
    priority: 'P2',
    title: 'Post-MVP Enterprise Expansion',
    deliverables: [
      'Subscription plans, billing & payment gateway',
      'Custom role builder, MFA/SSO',
      'Projects/Tasks, Approval workflows, Purchasing, MRP/BOM',
      'Double-entry accounting, Excel/PDF & API keys',
    ],
    gate: 'Backlog pasca-MVP (tidak menghambat rilis P0)',
    status: 'Post-MVP',
  },
];

export const SECURITY_RISKS: SecurityRisk[] = [
  {
    id: 'SEC-01',
    severity: 'CRITICAL',
    category: 'Multi-Tenant Isolation',
    threat: 'Client memanipulasi organization_id di body/query/header atau ID URL resource tenant lain (IDOR).',
    impact: 'Kebocoran atau modifikasi data lintas perusahaan.',
    mitigation: 'Active tenant wajib dari sesi server; composite FK (organization_id, id) di DB; kembalikan 404 untuk resource tenant lain.',
    verificationTest: 'test: cross-tenant spoofed organization_id returns 403 & cross-tenant resource returns 404',
  },
  {
    id: 'SEC-02',
    severity: 'CRITICAL',
    category: 'RBAC & Ownership',
    threat: 'Admin menurunkan atau menghapus role OWNER, atau staff mengakses endpoint modul yang disembunyikan di UI.',
    impact: 'Pengambilalihan organisasi atau bypass otorisasi.',
    mitigation: 'Proteksi eksplisit role OWNER via canModifyMemberRole() dan enforcement status modul di server.',
    verificationTest: 'test: ADMIN cannot demote OWNER; disabled module blocks even OWNER/ADMIN endpoints',
  },
  {
    id: 'SEC-03',
    severity: 'HIGH',
    category: 'Branch Scope',
    threat: 'Manager cabang Jakarta membaca/memodifikasi penjualan atau gudang cabang Bekasi.',
    impact: 'Pelanggaran segregasi akses operasional internal.',
    mitigation: 'Validasi branch_memberships pada setiap query dan mutasi bagi membership bertipe assigned_branches.',
    verificationTest: 'test: assigned_branches member denied on unassigned branch ID',
  },
  {
    id: 'SEC-04',
    severity: 'HIGH',
    category: 'Concurrency & Stock Integrity',
    threat: 'Dua checkout bersamaan mengurangi stok menjadi negatif atau menciptakan transaksi ganda.',
    impact: 'Selisih inventaris dan duplikasi pencatatan keuangan.',
    mitigation: 'Transaksi database atomik, row locking (FOR UPDATE), CHECK (quantity >= 0), dan UNIQUE idempotency_key.',
    verificationTest: 'test: MySQL InnoDB CHECK + concurrency test (Tahap 5)',
  },
  {
    id: 'SEC-05',
    severity: 'HIGH',
    category: 'Credential & Log Hygiene',
    threat: 'Token undangan/reset/password bocor ke database plaintext atau metadata audit_logs.',
    impact: 'Account takeover dan pelanggaran privasi.',
    mitigation: 'Simpan hanya SHA-256 hash token; sanitasi otomatis kunci sensitif di sanitizeAuditMetadata().',
    verificationTest: 'test: sanitizeAuditMetadata redacts password, token, cookie, and api_key',
  },
  {
    id: 'SEC-06',
    severity: 'MEDIUM',
    category: 'Session & Proxy Security',
    threat: 'Session tetap aktif setelah akun dinonaktifkan atau password direset.',
    impact: 'Akses tidak sah berkelanjutan dari perangkat lama.',
    mitigation: 'Tabel user_sessions server-side untuk pencabutan instan (revoked_at) + header keamanan HTTP.',
    verificationTest: 'test: revoked session fails Step 1 with HTTP 401',
  },
];

export const REPO_STRUCTURE: RepoNode[] = [
  { path: 'database/schema_mysql_v2.sql', kind: 'file', purpose: 'DDL MySQL 8.4 LTS v2.0 (32 tabel, 28 composite FK, 6 perbaikan RESTRICT)', stage1State: 'Created' },
  { path: 'database/migrations/0001_fix_referential_actions.sql', kind: 'file', purpose: 'Migrasi SQL auditable v1.0 → v2.0', stage1State: 'Created' },
  { path: 'database/schema_mysql_v1.sql', kind: 'file', purpose: 'Baseline historis v1.0 (arsip audit Tahap 1)', stage1State: 'Created' },
  { path: 'database/CHANGELOG.md', kind: 'file', purpose: 'Changelog perubahan skema & seed SQL', stage1State: 'Created' },
  { path: 'database/seed_business_types.sql', kind: 'file', purpose: 'Seed idempoten 6 jenis usaha (row-alias MySQL 8.4 LTS)', stage1State: 'Created' },
  { path: 'database/seed_modules.sql', kind: 'file', purpose: 'Seed 20 modul, 4 dependensi & preset (zero-warning MySQL 8.4 LTS)', stage1State: 'Created' },
  { path: 'database/seed_permissions.sql', kind: 'file', purpose: 'Seed 32 permission code (row-alias MySQL 8.4 LTS)', stage1State: 'Created' },
  { path: 'drizzle.config.ts', kind: 'file', purpose: 'Konfigurasi Drizzle Kit (dialect mysql, env DATABASE_URL)', stage1State: 'Created' },
  { path: 'scripts/verify_mysql_gate.ts', kind: 'file', purpose: 'Runner 8 pengujian wajib MySQL 8.4 LTS (npm run test:mysql-gate)', stage1State: 'Created' },
  { path: 'docker-compose.mysql.yml', kind: 'file', purpose: 'MySQL 8.4 LTS lokal terikat 127.0.0.1:3306', stage1State: 'Created' },
  { path: '.github/workflows/mysql-gate.yml', kind: 'file', purpose: 'CI GitHub Actions dengan service container mysql:8.4', stage1State: 'Created' },
  { path: 'docs/ADR_001_RUNTIME_AND_ORM.md', kind: 'file', purpose: 'ADR disetujui — Opsi C (Express + Drizzle + MySQL 8.4 LTS)', stage1State: 'Created' },
  { path: 'docs/MYSQL_GATE_GUIDE.md', kind: 'file', purpose: 'Panduan uji MySQL 8.4 LTS (Windows Docker, VPS, CI)', stage1State: 'Created' },
  { path: 'docs/ARCHITECTURE_ANALYSIS.md', kind: 'file', purpose: 'Analisis arsitektur & 12 ketidakkonsistenan spesifikasi', stage1State: 'Created' },
  { path: 'docs/DATABASE_ERD.md', kind: 'file', purpose: 'ERD Mermaid diperbarui & konvensi database', stage1State: 'Created' },
  { path: 'docs/SECURITY.md', kind: 'file', purpose: '8-step access pipeline & threat model multi-tenant', stage1State: 'Created' },
  { path: 'docs/DEPLOYMENT.md', kind: 'file', purpose: 'Hosting gate, least-privilege DB & backup/restore', stage1State: 'Created' },
  { path: 'src/core/', kind: 'dir', purpose: 'Pure TypeScript domain logic (accessControl, envValidator, schemaData, specData) + unit tests', stage1State: 'Created' },
  { path: 'server/app.ts', kind: 'file', purpose: 'Express app factory, security headers, API routes & path-confined artifact downloads', stage1State: 'Created' },
  { path: 'server.ts', kind: 'file', purpose: 'Entry point server port 3000 (Vite middleware dev / static prod)', stage1State: 'Created' },
  { path: 'src/components/', kind: 'dir', purpose: 'Antarmuka Stage 1 Workbench (Overview, Analysis, Database, Access Guard, Roadmap)', stage1State: 'Created' },
  { path: '.env.example', kind: 'file', purpose: 'Template environment variables tanpa kredensial', stage1State: 'Created' },
  { path: 'README.md', kind: 'file', purpose: 'Dokumentasi Opsi C, perintah uji & status MySQL gate', stage1State: 'Created' },
  { path: 'src/db/', kind: 'dir', purpose: 'Drizzle ORM schema (32 tabel v2.0) & typed mysql2 pool client', stage1State: 'Created' },
  { path: 'src/server/security/', kind: 'dir', purpose: 'Argon2id hashing, SHA-256 tokens, HMAC CSRF, secure cookies & rate limiter', stage1State: 'Created' },
  { path: 'src/server/modules/auth/', kind: 'dir', purpose: 'Stage 2 M1 Identity, Auth, Email Verification, Password Reset & Session API', stage1State: 'Created' },
  { path: 'scripts/verify_stage2_m1_mysql.ts', kind: 'file', purpose: 'Test integrasi Stage 2 M1 terhadap Oracle MySQL 8.4 LTS nyata (PASS CI)', stage1State: 'Created' },
  { path: 'src/server/modules/audit/', kind: 'dir', purpose: 'Append-only audit logging service tersanitasi (Stage 2 M2)', stage1State: 'Created' },
  { path: 'src/server/modules/organizations/', kind: 'dir', purpose: 'Organization registration & multi-workspace switching API (Stage 2 M2)', stage1State: 'Created' },
  { path: 'scripts/verify_stage2_m2_mysql.ts', kind: 'file', purpose: 'Test integrasi Stage 2 M2 terhadap Oracle MySQL 8.4 LTS nyata (PASS CI)', stage1State: 'Created' },
  { path: 'docs/STAGE_2_PLAN.md', kind: 'file', purpose: 'Rencana implementasi Stage 2 (4 milestone)', stage1State: 'Created' },
  { path: 'docs/STAGE_2_MILESTONE_2_REPORT.md', kind: 'file', purpose: 'Laporan Stage 2 Milestone 2 — PASS di Oracle MySQL 8.4.13 LTS (runs/52962004418)', stage1State: 'Created' },
  { path: 'src/server/modules/tenant/', kind: 'dir', purpose: 'Tenant isolation, RBAC middleware, branch scope, roles, members & scoped audit logs (Stage 2 M3)', stage1State: 'Created' },
  { path: 'scripts/verify_stage2_m3_mysql.ts', kind: 'file', purpose: 'Test integrasi Stage 2 M3 (12 skenario) terhadap Oracle MySQL 8.4 LTS nyata di CI', stage1State: 'Created' },
  { path: 'docs/STAGE_2_MILESTONE_3_REPORT.md', kind: 'file', purpose: 'Laporan implementasi & status CI Stage 2 Milestone 3', stage1State: 'Created' },
];
