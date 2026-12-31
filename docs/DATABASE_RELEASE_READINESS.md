# BizFlow — Database Release Readiness Report (Schema v2.0)

**Tanggal Evaluasi:** 31 Desember 2026  
**Status Keseluruhan Gate:** **`BLOCKED` — Menunggu Eksekusi pada Oracle MySQL 8.4.x LTS Nyata**  
**Status Tahap 2:** **DITAHAN (Belum Dimulai)**

> Laporan ini memisahkan secara tegas hasil verifikasi yang **benar-benar dieksekusi di sandbox** (`PASS`) dari pengujian yang **belum dapat dieksekusi terhadap server Oracle MySQL 8.4.x LTS nyata** (`BLOCKED`). Tidak ada hasil pengujian database yang dipalsukan atau diubah secara manual.

---

## 1. Stack Final (Dikunci) & Environment Pengujian

| Komponen | Versi Dikunci / Terukur |
|---|---|
| Frontend | React `19.0.1` + TypeScript + Vite `8.4.6` |
| Backend | Node.js `v22.24.0` + Express `4.21.2` |
| ORM / Driver / Migration | `drizzle-orm` `0.45.4` + `mysql2` `3.27.0` + `drizzle-kit` `0.31.11` |
| Package Manager | Bun `1.4.5` (`bun.lock` frozen lockfile) |
| Target Database | **Oracle MySQL `8.4.x` LTS** (bukan MariaDB, Percona, PostgreSQL, atau SQLite) |

### Kondisi Jaringan & Database Sandbox (Terukur Langsung)
| Pemeriksaan | Hasil Aktual |
|---|---|
| Binary `mysql` / `mysqld` / `mariadb` / `docker` / `podman` | Tidak tersedia |
| Env vars `DATABASE_URL` / `MYSQL_TEST_URL` | Tidak diatur (`NO_MYSQL_ENV_VARS`) |
| TCP `127.0.0.1:3306` | `ECONNREFUSED` |
| TCP `example.com:3306` | `TIMEOUT` (egress TCP port `3306` diblokir sandbox) |
| TCP `registry.npmjs.org:443` | `OPEN` |

**Kesimpulan Environment:** Live Oracle MySQL `8.4.x` LTS **tidak dapat dijangkau dari sandbox AI Studio**. Oleh karena itu seluruh pengujian runtime MySQL berstatus **`BLOCKED`**.

---

## 2. Reproducibility & Dependency Audit

| Pemeriksaan | Perintah | Status | Detail Aktual |
|---|---|---|---|
| Clean frozen install | `bun install --frozen-lockfile` | **PASS** | `Checked 196 installs across 309 packages (no changes)` |
| Override `esbuild` | `bun pm ls --all \| grep esbuild` | **PASS** | `esbuild@0.18.20` terhapus; `@esbuild-kit/core-utils` memakai `0.25.12`, Vite memakai `0.28.2` |
| `drizzle-kit` CLI | `npx drizzle-kit --version` | **PASS** | `drizzle-kit: v0.31.11`, `drizzle-orm: v0.45.4` |
| `vite` CLI & build | `npx vite --version` / `compile_applet` | **PASS** | `vite/8.4.6 linux-x64 node-v22.24.0`, build produksi sukses |
| Dependency audit | `bun audit` | **PASS** | `No vulnerabilities found (checked 277 packages)` |
| Workflow CI YAML | `.github/workflows/mysql-gate.yml` | **PASS** | Valid memuat `image: mysql:8.4`, `bun install --frozen-lockfile`, `bun audit`, `npm test`, `npm run lint`, `npm run build`, `npx drizzle-kit --version`, `npm run test:mysql-gate` |

---

## 3. Hasil MySQL 8.4.x LTS Gate (`PASS 1/8` s.d. `8/8`)

| Gate | Pemeriksaan | Verifikasi Statis / Unit | Eksekusi Live Oracle MySQL 8.4.x |
|---|---|---|---|
| 1/8 | Versi engine Oracle MySQL `8.4.x` LTS (tolak MariaDB, Percona, `<8.4`, `>=8.5`) | **PASS** (`mysqlGatePolicy.test.ts`) | **BLOCKED** (tidak ada server MySQL 8.4.x) |
| 2/8 | Fresh install `database/schema_mysql_v2.sql` pada database kosong | **PASS** (audit statis DDL) | **BLOCKED** |
| 3/8 | Exact **32** `BASE TABLE` terbentuk | **PASS** (32 `CREATE TABLE` terverifikasi statis) | **BLOCKED** |
| 4/8 | Exact **28** composite tenant FKs (`organization_id`, ...) terdaftar | **PASS** (28 composite FK terverifikasi statis) | **BLOCKED** |
| 5/8 | Seluruh **10 `CHECK` constraints** aktif menolak pelanggaran (`errno 3819`) | **PASS** (10 constraint terdaftar di `EXPECTED_CHECK_CONSTRAINTS` & bebas konflik ERROR 3823) | **BLOCKED** |
| 6/8 | 3 Seed SQL idempotent 2x tanpa warning (`SHOW WARNINGS` = 0; `6 / 20 / 4 / 32` baris) | **PASS** (0 sintaks `VALUES(` tersisa pada ketiga file seed) | **BLOCKED** |
| 7/8 | Two-connection `SELECT ... FOR UPDATE` row locking (`errno 1205`) | N/A (wajib InnoDB nyata) | **BLOCKED** |
| 8/8 | Metadata `DELETE_RULE='RESTRICT'` & 6 uji runtime *unshadowed* (`errno 1451`) | **PASS** (6/6 constraint bernilai `RESTRICT` di `schemaData.ts` & `schema_mysql_v2.sql`) | **BLOCKED** |

---

## 4. Fresh Installation vs Upgrade Migration

| Suite | Cakupan | Status Live | Catatan Transparansi |
|---|---|---|---|
| **Suite A — Fresh Installation** | `database/schema_mysql_v2.sql` pada database Oracle MySQL 8.4.x kosong | **BLOCKED** | Belum dijalankan pada server MySQL 8.4.x nyata |
| **Suite B1 — Probe Raw v1.0** | `database/schema_mysql_v1.sql` apa adanya di Oracle MySQL 8.4.x (diharapkan `errno 3823`/`1830`) | **BLOCKED** | Belum dijalankan pada server MySQL 8.4.x nyata |
| **Suite B2 — Upgrade Migration** | `database/migrations/0001_fix_referential_actions.sql` + verifikasi fixture & paritas 100% terhadap fresh v2.0 | **BLOCKED** | **Penting:** Baseline pra-migrasi yang dibuat oleh `buildPreMigrationV1Sql()` (`ON DELETE NO ACTION` pada 6 FK) adalah **simulasi kompatibilitas**, **bukan** database historis v1.0 yang pernah digunakan di produksi. File arsip `database/schema_mysql_v1.sql` di disk tetap tidak diubah. |

---

## 5. Rincian 6 Perbaikan `ON DELETE RESTRICT` & 10 `CHECK` Constraints

### 6 Foreign Keys `ON DELETE RESTRICT`
1. `organization_members.fk_om_org_inviter` (perbaikan ERROR 1830)
2. `catalog_items.fk_ci_org_category` (perbaikan ERROR 1830)
3. `sales.fk_sales_org_customer` (perbaikan ERROR 1830)
4. `audit_logs.fk_audit_org_member` (perbaikan ERROR 1830)
5. `audit_logs.fk_audit_org_branch` (perbaikan ERROR 1830)
6. `module_dependencies.fk_mod_dep_module` (perbaikan ERROR 3823)

### 10 `CHECK` Constraints
1. `module_dependencies.chk_module_dep_not_self`
2. `organizations.chk_org_tax_rate`
3. `catalog_items.chk_catalog_price_non_neg`
4. `catalog_items.chk_service_no_inventory`
5. `inventory_balances.chk_inv_bal_non_neg`
6. `stock_movements.chk_sm_qty_nonzero`
7. `sales.chk_sales_totals_non_neg`
8. `sale_items.chk_sale_items_qty_pos`
9. `sale_items.chk_sale_items_money_non_neg`
10. `payments.chk_payments_amount_pos`

---

## 6. Seed SQL (Static Audit)
- `database/seed_business_types.sql`: **6** baris target, row-alias `AS new_row`, 0 `VALUES(`.
- `database/seed_modules.sql`: **20** modul + **4** dependensi + preset jenis usaha, row-alias `AS new_row` / derived subquery `AS src`, 0 `VALUES(`.
- `database/seed_permissions.sql`: **32** permission codes, row-alias `AS new_row`, 0 `VALUES(`.
- Verifikasi `SHOW WARNINGS = 0` pada Oracle MySQL 8.4.x live: **BLOCKED**.

---

## 7. Security Verification

| Kontrol Keamanan | Status | Bukti |
|---|---|---|
| Tidak ada kredensial nyata tertanam | **PASS** | Pemindaian pola secret/private key bersih (`ZERO_DANGEROUS_PATTERNS`). `docker-compose.mysql.yml` & `drizzle.config.ts` wajib membaca `process.env`. *(Catatan: `.github/workflows/mysql-gate.yml` memakai password uji ephemeral `ci_ephemeral_root_only` khusus container CI sementara).* |
| Proteksi database sistem & production | **PASS** | `assertSafeTestDatabaseName()` memblokir `mysql`, `information_schema`, `performance_schema`, `sys`, karakter non-`[A-Za-z0-9_]`, serta nama mengandung token `prod` / `production` (termasuk `bizflow_production_db` dan `bizflow_prod_test`). |
| Query terparameterisasi | **PASS** | Seluruh nilai runtime pada `scripts/verify_mysql_gate.ts` memakai placeholder `?` (`mysql2`). Nama database sementara hanya diinterpolasi setelah lolos allowlist regex ketat `[A-Za-z0-9_]+`. |
| Konfigurasi koneksi DB | **PASS** | `drizzle.config.ts` & `verify_mysql_gate.ts` memvalidasi protokol `mysql:`/`mysql2:`, menggunakan `timezone: 'Z'` (UTC), dan menolak jalan tanpa env var. `.env.example` memakai placeholder tanpa rahasia. |
| Sanitasi audit log & keamanan unduhan artefak | **PASS** | `sanitizeAuditMetadata()` menyensor kunci sensitif (`password`, `token`, `cookie`, `secret`, `api_key`); `/api/artifacts/:name` menggunakan allowlist eksplisit + boundary check `path.resolve` + `path.sep` (`..%2Fpackage.json` → `404`). |
| Tidak ada sink DOM / exec berbahaya | **PASS** | Pemindaian `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `shell: true` bersih. |

---

## 8. Batasan Pengujian yang Masih Tersisa
1. **Oracle MySQL 8.4.x Live Gate (`BLOCKED`):** Harus dijalankan di mesin lokal Windows/Linux (`docker-compose.mysql.yml` / native MySQL 8.4), VPS, atau GitHub Actions CI (`.github/workflows/mysql-gate.yml`) menggunakan `npm run test:mysql-gate`.
2. **Database Historis v1.0 Nyata:** Belum pernah ada deployment v1.0 produksi; pengujian migrasi Suite B menggunakan simulasi kompatibilitas (`ON DELETE NO ACTION` pada 6 FK).
3. **Integritas Lintas Kolom `sales` (`warehouse.branch_id = sales.branch_id`):** Masih dicatat sebagai aturan validasi transaksi service layer / kandidat penyempurnaan skema di tahap mendatang (lihat ADR-001 §C.5).

## 9. Workflow Resmi: Google AI Studio Build Mode + GitHub Actions CI
- **Development environment utama:** Google AI Studio Build Mode (runtime preview **bukan** server MySQL lokal).
- **Sinkronisasi kode:** Repository GitHub dua arah melalui panel GitHub di AI Studio (`.gitignore` mengecualikan `.env*` dan `.playwright-cli/`).
- **Deployment:** **Ditahan** — belum ada deployment Cloud Run maupun pembuatan database cloud berbayar sampai gate & security testing lulus serta konfigurasi biaya disetujui.
- **Bukti gate GitHub Actions (belum tersedia hingga run selesai):**
  - **Workflow Run URL:** `BLOCKED — menunggu sinkronisasi GitHub & eksekusi workflow`
  - **Commit SHA:** `BLOCKED — menunggu commit teruji di GitHub`
  - **Output `[PASS 1/8]`–`[PASS 8/8]`, `[PASS UPGRADE-B1]`, `[PASS UPGRADE-B2]`:** `BLOCKED`

### Langkah Membuka Gate Tahap 2
1. Hubungkan/sinkronkan proyek ini ke repository GitHub Anda melalui tombol GitHub di AI Studio.
2. Pastikan branch `main` (atau Pull Request) memicu workflow **`.github/workflows/mysql-gate.yml`** (juga tersedia tombol manual **Run workflow** via `workflow_dispatch`).
3. Setelah workflow selesai hijau, salin **Workflow Run URL**, **Commit SHA**, dan output dari **Job Summary / `mysql-gate-report`** ke sini agar laporan ini diperbarui sebelum menyetujui **Tahap 2: Identity, Authentication & Tenant Foundation**.
