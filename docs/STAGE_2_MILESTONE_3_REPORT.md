# BizFlow — Stage 2 Milestone 3 Report
**Scope:** Tenant Isolation, RBAC Middleware, Branch-Level Access, Roles/Members & Scoped Audit Logs  
**Status Keseluruhan:** `IMPLEMENTED LOCALLY — PENDING CI` (menunggu hasil run GitHub Actions pada Oracle MySQL `8.4.x` LTS)  
**Baseline Disetujui Sebelumnya:**
- Workflow Run [`#52962004418`](https://github.com/danarprastika/BizFlow/actions/runs/52962004418) (`e973284f6c4aeec353904ef14f2eee5cf0c79866`, branch `main`) — **Database Gate `PASS`, Stage 2 M1 `11/11 PASS`, Stage 2 M2 `11/11 PASS`**

---

## 1. Perubahan & Invarian Database
- `database/schema_mysql_v2.sql`, `database/migrations/0001_fix_referential_actions.sql`, dan ketiga file seed SQL **tidak diubah**.
- Seluruh invarian v2.0 tetap utuh: **32 tabel**, **28 composite tenant FKs**, **10 `CHECK` constraints**, **6 `ON DELETE RESTRICT`**.
- Milestone 4 (undangan anggota) belum dimulai; tidak ada dashboard bisnis, inventaris, katalog, atau penjualan yang ditambahkan.

---

## 2. Ringkasan Implementasi

### A. Middleware Berantai (`src/server/modules/tenant/tenantMiddleware.ts`)
- **`requireAuth`** → **`requireActiveWorkspace`** → **`requirePermission`** → **`requireBranchAccess`**.
- `requireActiveWorkspace`:
  - Membaca `active_org_id` dari sesi server (bukan input client); mengembalikan `403 NO_ACTIVE_WORKSPACE` jika kosong.
  - Memverifikasi live status organisasi & membership di MySQL; membersihkan `user_sessions.active_org_id = NULL` bila dicabut/nonaktif (`403`).
  - Memeriksa spoofing `organization_id` pada header (`x-organization-id`, `x-tenant-id`), query, dan body (`403 TENANT_SPOOFING_BLOCKED` + audit `denied` pada organisasi asli).
  - Memuat permission langsung dari `role_permissions` + `permissions` serta daftar cabang dari `branch_memberships` (khusus `assigned_branches`).
- `requirePermission`: *deny-by-default*, mencatat penolakan `permission.denied` ke `audit_logs`, mengembalikan `403 PERMISSION_DENIED`.
- `requireBranchAccess`: memverifikasi kepemilikan cabang dalam `organization_id` aktif (mengembalikan `404 BRANCH_NOT_FOUND` untuk ID hilang maupun lintas tenant demi mencegah enumerasi) serta cakupan `assigned_branches` (`403 BRANCH_SCOPE_DENIED`).

### B. Endpoint Tenant-Scoped (`src/server/modules/tenant/tenantRoutes.ts` & `tenantService.ts`)
- `GET /api/tenant/branches` (`branches.view`) — terfilter otomatis menurut `organization_id` dan `assigned_branches`.
- `POST /api/tenant/branches` (`csrfGuard`, `branches.manage`) — atomik + `audit_logs` (`branch.created`).
- `GET /api/tenant/branches/:branchId` (`branches.view`, `requireBranchAccess`).
- `PATCH /api/tenant/branches/:branchId` (`csrfGuard`, `branches.manage`, `requireBranchAccess`) — atomik + `audit_logs` (`branch.updated`).
- `GET /api/tenant/roles` (`team.view`) — daftar 8 role tenant beserta permission live.
- `GET /api/tenant/members` (`team.view`) — tanpa `passwordHash` atau token rahasia.
- `PATCH /api/tenant/members/:memberId/role` (`csrfGuard`, `team.update_role`) — melindungi role `OWNER` via `canModifyMemberRole()` (`403 OWNER_PROTECTED`) dan menolak ID anggota lintas tenant (`404`).
- `PUT /api/tenant/members/:memberId/branches` (`csrfGuard`, `team.update_role`) — melindungi `OWNER` dan menolak penugasan ID cabang lintas tenant (`404 BRANCH_NOT_FOUND`).
- `GET /api/tenant/audit-logs` (`audit.view`) — read-only, terfilter `organization_id` (dan terbatas ke `assignedBranchIds` bagi anggota `assigned_branches`). Tidak ada route `PUT`/`PATCH`/`DELETE`.

---

## 3. Matriks Pengujian

| Kategori | Lingkungan | Status |
|---|---|---|
| Clean install (`bun install --frozen-lockfile`) | Lokal AI Studio | `PASS` |
| Dependency audit (`bun audit`) | Lokal AI Studio | `PASS` (0 kerentanan dilaporkan) |
| Unit & API tests (`bun run test`) | Lokal AI Studio | `PASS` (`54/54`) |
| Typecheck & Vite build (`tsc --noEmit`, `vite build`) | Lokal AI Studio | `PASS` |
| Database Gate (`8/8` + `UPGRADE-B1/B2`) | GitHub Actions CI | `PASS` pada `#52962004418` (akan diuji ulang saat push) |
| Stage 2 M1 Auth Integration (`11/11`) | GitHub Actions CI | `PASS` pada `#52962004418` (akan diuji ulang saat push) |
| Stage 2 M2 Org & Audit Integration (`11/11`) | GitHub Actions CI | `PASS` pada `#52962004418` (akan diuji ulang saat push) |
| **Stage 2 M3 Tenant Isolation, RBAC & Branch Access (`12/12`)** | **GitHub Actions CI (`mysql:8.4`)** | **`PENDING CI`** — `bun run test:stage2-m3-mysql` terintegrasi di `.github/workflows/mysql-gate.yml` |

---

## 4. Langkah Berikutnya
1. Sinkronkan perubahan dokumentasi M2 (`PASS`) dan implementasi M3 ke branch `main` di GitHub.
2. Jalankan `.github/workflows/mysql-gate.yml` pada Oracle MySQL `8.4` nyata.
3. Setelah **Database Gate**, **M1**, **M2**, dan **M3 (`12/12`)** seluruhnya `success`, perbarui status laporan ini menjadi `PASS` dan tunggu persetujuan sebelum memulai Milestone 4.
