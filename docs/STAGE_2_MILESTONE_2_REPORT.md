# BizFlow — Stage 2 Milestone 2 Report
**Scope:** Auth Hardening, Organization Registration, Multi-Workspace Switching & Append-Only Audit Logging  
**Status Keseluruhan:** `PASS` — terverifikasi penuh pada Oracle MySQL `8.4.13` LTS di GitHub Actions CI  
**Bukti Validasi CI:**
- Workflow Run: [`#52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418) (commit `e973284f6c4aeec353904ef14f2eee5cf0c79866`, branch `main`) — **Database Gate `PASS`, Stage 2 M1 `11/11 PASS`, Stage 2 M2 `11/11 PASS`**
- Baseline Sebelumnya: Database Gate [`runs/52947279364`](https://github.com/danarprastika/BizFlow/actions/runs/52947279364) (`2e1246e0b773dd8e6011e05770b1f8cbd5b66945`), Stage 2 M1 [`runs/52957227154`](https://github.com/danarprastika/BizFlow/actions/runs/52957227154) (`c7d029c078fe8c7293519c77827f1bc221b0baf6`)

---

## 1. Perubahan & Invarian Database
- `database/schema_mysql_v2.sql`, `database/migrations/0001_fix_referential_actions.sql`, dan ketiga file seed SQL **tidak diubah**.
- Seluruh invarian v2.0 tetap utuh: **32 tabel**, **28 composite tenant FKs**, **10 `CHECK` constraints**, **6 `ON DELETE RESTRICT`**.
- Milestone 3 dan Milestone 4 belum dimulai; tidak ada dashboard bisnis, katalog, inventaris, atau penjualan yang ditambahkan.

---

## 2. Ringkasan Implementasi

### A. Auth Hardening
- `src/server/security/runtimeConfig.ts`: `assertProductionSecurityConfig()` menolak startup mode `production` bila `SESSION_COOKIE_SECURE=false` atau `SECRET_KEY` kosong, `< 32` karakter, atau masih memakai placeholder.
- `src/server/security/cookies.ts`: `resolveCookieConfig()` menolak `SESSION_COOKIE_SECURE=false` di produksi dan selalu memaksa prefiks `__Host-` + `Secure` di produksi.
- `src/server/security/emailAdapter.ts`: Menyediakan `createInMemoryMailSink()` (khusus pengujian integrasi), `createDisabledMailAdapter()` (dev lokal tanpa log token plaintext), `resolveSmtpConfigFromEnv()` (validasi SMTP), dan `createHttpsTransactionalMailAdapter()` (HTTPS-only webhook). Tidak ada token verifikasi/reset yang dikembalikan dalam response HTTP publik.
- `src/server/security/rateLimiter.ts`: Antarmuka `RateLimitStore` ditambahkan beserta dokumentasi batas single-instance `MemoryRateLimiter` dan rencana transisi ke store bersama (Redis/MySQL) sebelum horizontal scaling.
- `src/core/accessControl.ts`: Pola redaksi `sanitizeAuditMetadata()` diperluas untuk juga menyamarkan kunci `csrf` dan `bearer`.

### B. Registrasi Organisasi Atomik (`POST /api/organizations`)
- Wajib terautentikasi **dan** email terverifikasi (`createRequireVerifiedUserMiddleware` menolak status `pending` / `emailVerifiedAt === null` dengan `403 EMAIL_NOT_VERIFIED`).
- Validasi Zod `.strict()` (`src/server/modules/organizations/orgValidators.ts`) menormalisasi `slug`, memblokir slug sistem cadangan, memvalidasi timezone IANA, tarif pajak `0–100`, serta menolak injeksi field `role`, `roleCode`, `status`, atau `organizationId` (`400`).
- Satu transaksi MySQL atomik (`OrganizationService.createOrganization`):
  1. Verifikasi `business_types` aktif.
  2. Insert `organizations` (`409 SLUG_ALREADY_TAKEN` jika duplikat).
  3. Seed 8 system roles (`OWNER`, `ADMIN`, `MANAGER`, `SUPERVISOR`, `STAFF`, `ACCOUNTANT`, `AUDITOR`, `VIEWER`).
  4. Petakan `role_permissions` dari katalog global `permissions` berdasarkan `ROLE_PERMISSION_MATRIX` (`OWNER` menerima seluruh 32 permission; gagal & rollback bila tabel global `permissions` kosong).
  5. Insert pembuat sebagai `OWNER` (`status: 'active'`, `accessScope: 'all_branches'`).
  6. Update `user_sessions.active_org_id` server-side.
  7. Tulis `audit_logs` (`organization.created`) pada transaksi yang sama.

### C. Multi-Workspace Switching (`GET /api/workspaces`, `GET /api/workspaces/current`, `POST /api/workspaces/switch`)
- Tidak pernah mempercayai `organization_id` dari client tanpa verifikasi live membership dan status organisasi di MySQL.
- `GET /api/workspaces/current` membersihkan `user_sessions.active_org_id = NULL` dan mengembalikan `403 WORKSPACE_ACCESS_REVOKED` jika keanggotaan atau organisasi tidak lagi aktif.
- `POST /api/workspaces/switch` menolak non-member (`403 WORKSPACE_ACCESS_DENIED`), menolak organisasi/keanggotaan nonaktif (`403`), memperbarui `user_sessions.active_org_id`, dan menulis `audit_logs` (`workspace.switched`).

### D. Append-Only Audit Logging (`src/server/modules/audit/auditService.ts`)
- Hanya menyediakan `writeAuditLog()` (insert-only, sanitasi otomatis) dan `listOrganizationAuditLogs()` (read-only per `organization_id`).
- Tidak ada fungsi atau endpoint HTTP `PUT`/`PATCH`/`DELETE` untuk `audit_logs`.
- Batas privilege MySQL produksi (`GRANT INSERT, SELECT`, `REVOKE UPDATE, DELETE`) didokumentasikan di `docs/SECURITY.md`.

---

## 3. Matriks Pengujian

| Kategori | Lingkungan | Status |
|---|---|---|
| Clean install (`bun install --frozen-lockfile`) | Lokal AI Studio | `PASS` |
| Dependency audit (`bun audit`) | Lokal AI Studio | `PASS` (0 kerentanan dilaporkan) |
| Unit & API tests (`bun run test`) | Lokal AI Studio | `PASS` (`50/50`) |
| Typecheck & Vite build (`tsc --noEmit`, `vite build`) | Lokal AI Studio | `PASS` |
| Real Oracle MySQL `8.4.13` LTS Database Gate (`8/8` + `UPGRADE-B1/B2`) | GitHub Actions CI | `PASS` pada [`runs/52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418) |
| Stage 2 M1 Auth Integration (`11/11`) | GitHub Actions CI | `PASS` pada [`runs/52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418) |
| **Stage 2 M2 Org, Multi-Workspace & Audit Integration (`11/11`)** | **GitHub Actions CI (`mysql:8.4`)** | **`PASS (11/11)`** pada [`runs/52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418) |

### Daftar Skenario Real MySQL `scripts/verify_stage2_m2_mysql.ts`
1. `M2-1`: Verifikasi Oracle MySQL `8.4.x` LTS & seed katalog `permissions`.
2. `M2-2`: Akun `pending`/unverified ditolak `POST /api/organizations` (`403 EMAIL_NOT_VERIFIED`) & token verifikasi tidak bocor di HTTP response.
3. `M2-3`: Mass-assignment `role: 'OWNER'` ditolak (`400`) & `forgot-password` tidak membocorkan token.
4. `M2-4`: Pembuatan Org Alpha (`201`) membuat 8 role, mapping `role_permissions` akurat (`OWNER` 32/32), creator sebagai `OWNER`, `active_org_id`, dan `audit_logs`.
5. `M2-5`: Duplicate slug ditolak (`409 SLUG_ALREADY_TAKEN`).
6. `M2-6`: Rollback transaksi atomik menyisakan `0` baris dan menjaga `active_org_id` tetap utuh.
7. `M2-7`: Multi-org membership — `GET /api/workspaces` hanya menampilkan organisasi milik user aktif.
8. `M2-8`: Switch workspace Alpha ↔ Beta memperbarui `active_org_id` & mencatat `workspace.switched`.
9. `M2-9`: Non-member switch ditolak (`403 WORKSPACE_ACCESS_DENIED`).
10. `M2-10`: Kehilangan membership membersihkan `active_org_id = NULL` (`403 WORKSPACE_ACCESS_REVOKED`) & organisasi `suspended` ditolak (`403 ORGANIZATION_INACTIVE`).
11. `M2-11`: Sanitasi metadata `audit_logs`, tidak ada route mutate (`404`), dan isolasi lintas tenant.

---

## 4. Langkah Berikutnya
- Stage 2 Milestone 2 **selesai dan lulus penuh di Oracle MySQL `8.4.13` LTS CI** ([`runs/52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418)).
- Menunggu persetujuan resmi pengguna sebelum memulai **Stage 2 — Milestone 3** (Tenant Isolation, RBAC Middleware & Branch-Level Access).
