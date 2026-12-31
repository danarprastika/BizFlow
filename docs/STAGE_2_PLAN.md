# BizFlow — Stage 2 Implementation Plan
**Scope:** Identity, Authentication & Tenant Foundation  
**Locked Stack:** React + TypeScript, Node.js + Express, Drizzle ORM (`0.45.4`), `mysql2` (`3.27.0`), `drizzle-kit` (`0.31.11`), Oracle MySQL `8.4.x` LTS  
**Database Baseline:** Verified green on Oracle MySQL `8.4.13` LTS — [`runs/52947279364`](https://github.com/danarprastika/BizFlow/actions/runs/52947279364) (commit `2e1246e0b773dd8e6011e05770b1f8cbd5b66945`)  
**Invariants (Unchanged):** **32 tabel**, **28 composite tenant FKs**, **10 `CHECK` constraints**, **6 `ON DELETE RESTRICT`**.  
**Out of Scope (Ditahan hingga Stage 2 selesai):** Dashboard bisnis, katalog, inventory, sales, payments, modul operasional.

---

## Strategi Delivery & Pengujian Bertahap
Setiap milestone menghasilkan: source code modular, automated unit tests (lokal), **real Oracle MySQL `8.4.x` LTS integration & security tests** (GitHub Actions CI), serta pembaruan dokumentasi. Tidak ada milestone berikutnya yang dinyatakan selesai sebelum test CI hijau.

---

### Milestone 1 — Drizzle Schema v2.0 + Identity, Auth, Tokens & Session Management *(`PASS` — CI [`runs/52957227154`](https://github.com/danarprastika/BizFlow/actions/runs/52957227154), `c7d029c0`)*
- **Database Layer (tanpa mengubah DDL v2.0):**
  - `src/db/schema.ts`: Pemetaan lengkap **32 tabel** `database/schema_mysql_v2.sql` ke Drizzle ORM (`drizzle-orm/mysql-core`).
  - `src/db/client.ts`: Factory pool `mysql2/promise` + Drizzle (`timezone: 'Z'`, wajib `DATABASE_URL` dari `process.env`).
- **Security Primitives (`src/server/security/`):**
  - `password.ts`: Hashing & verifikasi **Argon2id** (`@node-rs/argon2`, `memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`) + dummy verify anti timing leak.
  - `tokens.ts`: Token acak 32 byte CSPRNG, `SHA-256` hex hash (`CHAR(64)`), perbandingan constant-time, CSRF double-submit token bertanda tangan HMAC, validasi `Origin`.
  - `cookies.ts`: Serializer & parser cookie `HttpOnly`, `Secure` (env-gated untuk HTTP lokal / wajib `true` di produksi), `SameSite` (`Lax` atau `None; Secure; Partitioned`).
  - `rateLimiter.ts`: Rate limiter sliding/fixed window per IP & bucket rute dengan `429` + `Retry-After`.
  - `csrf.ts`: Middleware CSRF & `Origin` check untuk mutasi berbasis cookie (`POST`/`PUT`/`PATCH`/`DELETE`).
- **Auth Module (`src/server/modules/auth/`):**
  - `POST /api/auth/register` (hash Argon2id, buat `email_verification_tokens`, buat sesi baru, set cookie HttpOnly).
  - `POST /api/auth/login` (verifikasi Argon2id, tolak akun `disabled`, rotasi sesi lama, set cookie HttpOnly baru).
  - `POST /api/auth/logout` (cabut sesi di DB `revoked_at`, hapus cookie).
  - `GET /api/auth/me` (deny-by-default `401` bila sesi tidak valid/dicabut/kedaluwarsa).
  - `GET /api/auth/csrf` (terbitkan token CSRF aman).
  - `GET /api/auth/sessions` & `POST /api/auth/sessions/:sessionId/revoke` (hanya sesi milik sendiri).
  - `POST /api/auth/verify-email` & `POST /api/auth/resend-verification` (single-use hashed token, expiry, uniform response).
  - `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` (atomic: update Argon2id, mark `used_at`, **cabut seluruh sesi aktif user**).
- **Testing & CI Gate:**
  - Unit tests lokal (`src/server/security/*.test.ts`, `src/server/modules/auth/*.test.ts`, `src/db/schema.test.ts`).
  - Integration test live Oracle MySQL `8.4.x` (`scripts/verify_stage2_m1_mysql.ts`) dijalankan pada `.github/workflows/mysql-gate.yml` (`bun run test:stage2-m1-mysql`).

---

### Milestone 2 — Auth Hardening, Organization Registration, Multi-Workspace & Append-Only Audit Logging *(`PASS` — CI [`runs/52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418), `e973284f`)*
- **Auth Hardening:** Startup production fail-fast (`SESSION_COOKIE_SECURE=false` & `SECRET_KEY` lemah/kosong ditolak), akun `pending`/unverified diblokir membuat organisasi (`403 EMAIL_NOT_VERIFIED`), email delivery adapter (`memory-test-sink`, `disabled`, HTTPS webhook & validasi SMTP), dokumentasi batas single-instance `MemoryRateLimiter` + rencana shared `RateLimitStore`, dan perluasan redaksi kunci sensitif (`csrf`, `bearer`).
- `POST /api/organizations`: Registrasi organisasi atomik (verifikasi `business_types`, insert `organizations`, seed 8 default `roles` & `role_permissions` dari tabel global `permissions`, insert creator sebagai `OWNER` dengan `all_branches` di `organization_members`, set `user_sessions.active_org_id`, catat `audit_logs`).
- `GET /api/workspaces`, `GET /api/workspaces/current`, `POST /api/workspaces/switch`: Verifikasi live membership & status organisasi server-side, bersihkan `active_org_id` bila akses hilang (`403 WORKSPACE_ACCESS_REVOKED`), tolak non-member (`403`), catat `audit_logs`.
- Append-only `auditService.ts` dengan `sanitizeAuditMetadata()` (tanpa fungsi/route update atau delete; dilengkapi panduan privilege `INSERT, SELECT` di MySQL produksi).
- **Tests:** Unit tests lokal (`hardening.test.ts`, `orgValidators.test.ts`, `server/app.test.ts`) dan integration test live Oracle MySQL `8.4.x` (`scripts/verify_stage2_m2_mysql.ts`, script `bun run test:stage2-m2-mysql` di `.github/workflows/mysql-gate.yml`).

---

### Milestone 3 — Tenant Isolation, RBAC Middleware & Branch-Level Access *(`APPROVED / READY TO START — PENDING CI`)*
- Middleware berantai `requireAuth` → `requireActiveWorkspace` (tolak spoofing `organization_id`) → `requirePermission` → `requireBranchAccess`.
- Endpoint `GET/POST /api/tenant/branches`, `GET /api/tenant/branches/:branchId`, `PATCH /api/tenant/branches/:branchId` (dasar manajemen cabang tenant untuk pengujian isolasi cabang; belum masuk operasional penjualan/inventaris).
- Endpoint `GET /api/tenant/roles`, `GET /api/tenant/members`, `PATCH /api/tenant/members/:memberId/role`, `PUT /api/tenant/members/:memberId/branches` (manajemen role & branch scope dengan proteksi ketat role `OWNER`).
- Endpoint `GET /api/tenant/audit-logs` (`audit.view` scoped ketat oleh `organization_id` dan `branch_id` bagi `assigned_branches`).
- **Tests (live Oracle MySQL 8.4):** Dua organisasi terpisah (`Org A` vs `Org B`), tolak manipulasi `organization_id` (`403`), tolak ID resource lintas tenant (`404`), tolak akses cabang tidak ditugaskan (`403`), role berbeda menghasilkan izin berbeda (`403` vs `200`), proteksi `OWNER`, organisasi/membership nonaktif ditolak, dan audit log tenant-scoped.

---

### Milestone 4 — Member Invitations & Stage 2 Security Closure
- `POST /api/tenant/invitations` (hash token SHA-256, expiry, `invitation_branches`, `team.invite`, tidak ada token plaintext di DB/audit).
- `POST /api/invitations/accept` (verifikasi hash token, kecocokan email, status `pending`, belum kedaluwarsa, status organisasi `active`, atomik buat `organization_members` + `branch_memberships` + tandai `accepted`).
- `POST /api/tenant/invitations/:id/revoke` (cabut undangan, audit trail).
- Antarmuka Stage 2 Auth & Workspace Foundation minimal (Register, Login, Forgot/Reset Password, Verify Email, Session Manager, Org Switcher, Team Invitations) — terhubung penuh ke API & database nyata tanpa data palsu atau dashboard bisnis.
- **Tests (live Oracle MySQL 8.4):** Token expiry, replay, revocation, wrong-email rejection, cross-tenant invite revoke (`404`).

---

## Catatan Penting Lingkungan
- **Google AI Studio preview** tidak menjalankan Oracle MySQL `8.4` lokal; seluruh endpoint `/api/auth/*` yang mengakses database akan mengembalikan `503 Service Unavailable` secara jujur ketika `DATABASE_URL` belum dikonfigurasi, **bukan** memakai mock/in-memory auth palsu.
- Seluruh pengujian database nyata dijalankan pada **GitHub Actions CI (`.github/workflows/mysql-gate.yml`)** terhadap `mysql:8.4`.
- Pengiriman email SMTP bersifat opsional (Stage 7 P1). Pada Milestone 1, endpoint `forgot-password` dan `register` menyimpan hash token di MySQL nyata tanpa mengembalikan token plaintext dalam response HTTP produksi (khusus environment test terisolasi, token diverifikasi melalui hook internal test / mail sink adapter yang dapat disuntikkan saat pengujian).
