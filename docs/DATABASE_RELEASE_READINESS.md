# BizFlow — Database Release Readiness Report (Schema v2.0)

**Tanggal Evaluasi:** 31 Desember 2026  
**Status Keseluruhan Gate:** **`PASS` — Terverifikasi pada Oracle MySQL `8.4.13` LTS Nyata via GitHub Actions CI**  
**Status Tahap 2:** **SIAP DIMULAI — Menunggu Persetujuan Eksplisit Pengguna**

> Seluruh pemeriksaan runtime database dieksekusi pada **Oracle MySQL `8.4.13` LTS (`MySQL Community Server - GPL`)** nyata melalui service container resmi `mysql:8.4` di GitHub Actions CI. Tidak ada hasil pengujian database yang dipalsukan. Runtime preview Google AI Studio tetap tidak memiliki server MySQL lokal.

---

## 1. Stack Final (Dikunci) & Environment Pengujian

| Komponen | Versi Dikunci / Terukur |
|---|---|
| Frontend | React `19.0.1` + TypeScript + Vite `8.4.6` |
| Backend | Node.js `v22.24.0` + Express `4.21.2` |
| ORM / Driver / Migration | `drizzle-orm` `0.45.4` + `mysql2` `3.27.0` + `drizzle-kit` `0.31.11` |
| Package Manager | Bun `1.4.5` (`bun.lock` frozen lockfile) |
| Target & Actual Database | **Oracle MySQL `8.4.13` LTS** (`MySQL Community Server - GPL`) — bukan MariaDB, Percona, PostgreSQL, atau SQLite |

### Lingkungan Eksekusi
| Lingkungan | Kondisi | Peran |
|---|---|---|
| **Google AI Studio Build Mode** | Tidak ada binary `mysql`/`docker`, TCP `3306` diblokir | Workspace pengembangan utama, unit tests, typecheck, Vite build |
| **GitHub Actions CI (`.github/workflows/mysql-gate.yml`)** | Official `mysql:8.4` service container (`ubuntu-latest`) | Gate integrasi live Oracle MySQL `8.4.13` LTS (Fresh Install + Upgrade Migration) |

---

## 2. Reproducibility & Dependency Audit

| Pemeriksaan | Perintah | Status | Detail Aktual |
|---|---|---|---|
| Clean frozen install | `bun install --frozen-lockfile` | **PASS** | Lulus di sandbox lokal & GitHub Actions CI (`runs/52947279364`) |
| Override `esbuild` | `bun pm ls --all \| grep esbuild` | **PASS** | `esbuild@0.18.20` terhapus; `@esbuild-kit/core-utils` memakai `0.25.12`, Vite memakai `0.28.2` |
| `drizzle-kit` CLI | `bunx drizzle-kit --version` | **PASS** | `drizzle-kit: v0.31.11`, `drizzle-orm: v0.45.4` (terverifikasi lokal & CI) |
| `vite` CLI & build | `bun run build` / `compile_applet` | **PASS** | `vite/8.4.6 linux-x64 node-v22.24.0`, build produksi sukses (lokal & CI) |
| Unit & API tests | `bun run test` | **PASS** | **28/28 lulus** (termasuk regression test `0001_fix_referential_actions.sql` untuk `errno 1826`), lulus di lokal & CI |
| Typecheck | `bun run lint` (`tsc --noEmit`) | **PASS** | Lulus di lokal & CI |
| Dependency audit | `bun audit` | **PASS** | `No vulnerabilities found (checked 277 packages)` (lokal & CI) |
| Workflow CI YAML | `.github/workflows/mysql-gate.yml` | **PASS** | Menggunakan `image: mysql:8.4`, perintah konsisten `bun`, `2>&1 \| tee`, `GITHUB_STEP_SUMMARY`, dan upload artifact `mysql-gate-report` |

---

## 3. Hasil MySQL `8.4.13` LTS Gate (`PASS 1/8` s.d. `8/8`)

| Gate | Pemeriksaan | Verifikasi Statis / Unit | Eksekusi Live Oracle MySQL `8.4.13` LTS |
|---|---|---|---|
| 1/8 | Versi engine Oracle MySQL `8.4.x` LTS (tolak MariaDB, Percona, `<8.4`, `>=8.5`) | **PASS** (`mysqlGatePolicy.test.ts`) | **PASS** — `Oracle MySQL 8.4.13 LTS valid (MySQL Community Server - GPL)` |
| 2/8 | Fresh install `database/schema_mysql_v2.sql` pada database kosong | **PASS** (audit statis DDL) | **PASS** |
| 3/8 | Exact **32** `BASE TABLE` terbentuk | **PASS** | **PASS** — 32 tabel dibuat |
| 4/8 | Exact **28** composite tenant FKs (`organization_id`, ...) terdaftar | **PASS** | **PASS** — 28 composite tenant FK terdaftar |
| 5/8 | Seluruh **10 `CHECK` constraints** aktif menolak pelanggaran (`errno 3819`) | **PASS** | **PASS** — 10 CHECK terdaftar & aktif (`errno 3819`) |
| 6/8 | 3 Seed SQL idempotent 2x tanpa warning (`SHOW WARNINGS` = 0; `6 / 20 / 4 / 32` baris) | **PASS** (0 sintaks `VALUES(`) | **PASS** — `6/20/4/32` baris akurat, 0 warning |
| 7/8 | Two-connection `SELECT ... FOR UPDATE` row locking (`errno 1205`) | N/A (wajib InnoDB nyata) | **PASS** — lock contention terverifikasi (`errno 1205`) |
| 8/8 | Metadata `DELETE_RULE='RESTRICT'` & 6 uji runtime *unshadowed* (`errno 1451`) | **PASS** | **PASS** — seluruh 6 FK `ON DELETE RESTRICT` lulus (`errno 1451`) |

---

## 4. Fresh Installation vs Upgrade Migration

| Suite | Cakupan | Status Live | Catatan Transparansi |
|---|---|---|---|
| **Suite A — Fresh Installation** | `database/schema_mysql_v2.sql` pada database Oracle MySQL `8.4.13` LTS kosong | **PASS** | Seluruh `PASS 1/8` s.d. `PASS 8/8` lulus |
| **Suite B1 — Probe Raw v1.0** | `database/schema_mysql_v1.sql` apa adanya di Oracle MySQL `8.4.13` LTS | **PASS** | Ditolak dengan `errno 1830` sesuai analisis ADR-001 |
| **Suite B2 — Upgrade Migration** | `database/migrations/0001_fix_referential_actions.sql` + verifikasi fixture, 6 `DELETE_RULE = 'RESTRICT'` & paritas 100% terhadap fresh v2.0 | **PASS** | **Penting:** Baseline pra-migrasi dari `buildPreMigrationV1Sql()` (`ON DELETE NO ACTION` pada 6 FK) adalah **simulasi kompatibilitas**, **bukan** database historis v1.0 yang pernah digunakan di produksi. File arsip `database/schema_mysql_v1.sql` di disk tetap tidak diubah. |

---

## 5. Rincian 6 Perbaikan `ON DELETE RESTRICT` & 10 `CHECK` Constraints

### 6 Foreign Keys `ON DELETE RESTRICT`
1. `organization_members.fk_om_org_inviter` (perbaikan ERROR 1830)
2. `catalog_items.fk_ci_org_category` (perbaikan ERROR 1830)
3. `sales.fk_sales_org_customer` (perbaikan ERROR 1830)
4. `audit_logs.fk_audit_org_member` (perbaikan ERROR 1830)
5. `audit_logs.fk_audit_org_branch` (perbaikan ERROR 1830)
6. `module_dependencies.fk_mod_dep_module` (perbaikan ERROR 3823)

*(Catatan migrasi: pada `database/migrations/0001_fix_referential_actions.sql`, masing-masing pasangan `DROP FOREIGN KEY` dan `ADD CONSTRAINT` dipisah ke dua statement `ALTER TABLE` berbeda karena Oracle MySQL 8.4 menolak penggunaan ulang nama FK yang sama dalam satu `ALTER TABLE` dengan `ERROR 1826 / ER_FK_DUP_NAME`.)*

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

## 6. Seed SQL (Terverifikasi Live — Zero Warning)
- `database/seed_business_types.sql`: **6** baris, row-alias `AS new_row`, 0 `VALUES(`, **2x idempotent, 0 warning**.
- `database/seed_modules.sql`: **20** modul + **4** dependensi + preset jenis usaha, row-alias `AS new_row` / direct `JOIN`, 0 `VALUES(`, **2x idempotent, 0 warning**.
- `database/seed_permissions.sql`: **32** permission codes, row-alias `AS new_row`, 0 `VALUES(`, **2x idempotent, 0 warning**.

---

## 7. Security Verification

| Kontrol Keamanan | Status | Bukti |
|---|---|---|
| Tidak ada kredensial nyata tertanam | **PASS** | `docker-compose.mysql.yml` & `drizzle.config.ts` wajib membaca `process.env`. *(Catatan: `.github/workflows/mysql-gate.yml` memakai password uji ephemeral `ci_ephemeral_root_only` khusus container CI sementara).* |
| Proteksi database sistem & production | **PASS** | `assertSafeTestDatabaseName()` memblokir `mysql`, `information_schema`, `performance_schema`, `sys`, karakter non-`[A-Za-z0-9_]`, serta nama mengandung token `prod` / `production` (termasuk `bizflow_production_db` dan `bizflow_prod_test`). |
| Query terparameterisasi | **PASS** | Seluruh nilai runtime pada `scripts/verify_mysql_gate.ts` memakai placeholder `?` (`mysql2`). Nama database sementara hanya diinterpolasi setelah lolos allowlist regex ketat `[A-Za-z0-9_]+`. |
| Konfigurasi koneksi DB | **PASS** | `drizzle.config.ts` & `verify_mysql_gate.ts` memvalidasi protokol `mysql:`/`mysql2:`, menggunakan `timezone: 'Z'` (UTC), dan menolak jalan tanpa env var. `.env.example` memakai placeholder tanpa rahasia. |
| Sanitasi audit log & keamanan unduhan artefak | **PASS** | `sanitizeAuditMetadata()` menyensor kunci sensitif (`password`, `token`, `cookie`, `secret`, `api_key`); `/api/artifacts/:name` menggunakan allowlist eksplisit + boundary check `path.resolve` + `path.sep` (`..%2Fpackage.json` → `404`). |
| Tidak ada sink DOM / exec berbahaya | **PASS** | Pemindaian `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `shell: true` bersih. |

---

## 8. Bukti Eksekusi GitHub Actions CI (Hijau 100%)

- **Workflow Run URL:** `https://github.com/danarprastika/BizFlow/actions/runs/52947279364`
- **Job URL:** `https://github.com/danarprastika/BizFlow/actions/runs/52947279364/job/163927874279`
- **Commit SHA:** `2e1246e0b773dd8e6011e05770b1f8cbd5b66945`
- **Branch / Ref:** `main`
- **Status Job:** `success` (durasi total `38s`)
- **MySQL Gate Step Result:** `success`
- **Annotations:** `1 warning` non-blocking pada halaman job GitHub Actions (panel annotation tidak diperluas pada tangkapan layar).

### Output Aktual Gate (`mysql-gate summary`)
```text
$ tsx scripts/verify_mysql_gate.ts
[PASS 1/8] Oracle MySQL 8.4.13 LTS valid (MySQL Community Server - GPL).
[PASS 2/8] Fresh install database/schema_mysql_v2.sql berhasil dieksekusi.
[PASS 3/8] Seluruh 32 tabel berhasil dibuat.
[PASS 4/8] Seluruh 28 composite tenant FK terdaftar.
[INFO] Menjalankan seed database/seed_business_types.sql (run 1)...
[INFO] Menjalankan seed database/seed_business_types.sql (run 2)...
[INFO] Menjalankan seed database/seed_modules.sql (run 1)...
[INFO] Menjalankan seed database/seed_modules.sql (run 2)...
[INFO] Menjalankan seed database/seed_permissions.sql (run 1)...
[INFO] Menjalankan seed database/seed_permissions.sql (run 2)...
[PASS 6/8] Ketiga seed SQL idempotent 2x tanpa warning MySQL (6/20/4/32 baris akurat).
[PASS 5/8] Seluruh 10 CHECK constraints terdaftar dan aktif menolak pelanggaran (errno 3819).
[PASS 7/8] SELECT ... FOR UPDATE lock contention terverifikasi (errno 1205).
[PASS 8/8] Metadata & uji runtime unshadowed untuk seluruh 6 FK ON DELETE RESTRICT lulus (errno 1451).
[PASS UPGRADE-B1] Raw schema_mysql_v1.sql ditolak sesuai temuan ADR-001 (errno 1830).
[INFO] Menjalankan seed database/seed_business_types.sql (run 1)...
[INFO] Menjalankan seed database/seed_business_types.sql (run 2)...
[INFO] Menjalankan seed database/seed_modules.sql (run 1)...
[INFO] Menjalankan seed database/seed_modules.sql (run 2)...
[INFO] Menjalankan seed database/seed_permissions.sql (run 1)...
[INFO] Menjalankan seed database/seed_permissions.sql (run 2)...
[PASS UPGRADE-B2] Migration 0001_fix_referential_actions.sql sukses; data fixture utuh, seluruh 6 FK RESTRICT & paritas 100% dengan fresh v2.0 (32 tabel, 28 composite FK, 10 CHECK, seluruh kolom).

DATABASE GATE PASSED (Fresh Install + Upgrade Migration) — Siap melanjutkan ke Tahap 2.
```

### Riwayat Perbaikan CI Menuju Hijau
1. **Run `52944330224` (`46474862`):** `CHECK chk_payments_amount_pos` gagal karena uji `INSERT INTO payments` di `verify_mysql_gate.ts` belum menyertakan kolom wajib `paid_at` (`errno 1364`). Diperbaiki dengan menambahkan `paid_at = UTC_TIMESTAMP(6)` dan redirect `2>&1 | tee` pada workflow.
2. **Run `52946275242` (`ca00cc67`):** Seluruh Suite A (`PASS 1/8`–`8/8`) + `UPGRADE-B1` lulus; `UPGRADE-B2` gagal karena `0001_fix_referential_actions.sql` menggabungkan `DROP FOREIGN KEY` dan `ADD CONSTRAINT` bernama sama dalam satu `ALTER TABLE` (`errno 1826 / ER_FK_DUP_NAME`). Diperbaiki dengan memisah keenam pasangan menjadi 12 `ALTER TABLE` terpisah + regression test di `mysqlGatePolicy.test.ts` + pengecekan metadata pasca-migrasi keenam FK `RESTRICT`.
3. **Run `52947279364` (`2e1246e0`):** **SELURUH STEP HIJAU (`success`)**.

---

## 9. Catatan & Batasan yang Tetap Dicatat
1. **Database Historis v1.0 Nyata:** Belum pernah ada deployment v1.0 produksi; pengujian migrasi `UPGRADE-B2` menggunakan simulasi kompatibilitas (`ON DELETE NO ACTION` pada 6 FK) yang dihasilkan `buildPreMigrationV1Sql()`.
2. **Integritas Lintas Kolom `sales` (`warehouse.branch_id = sales.branch_id`):** Tetap dicatat sebagai aturan validasi transaksi service layer / kandidat penyempurnaan skema di tahap mendatang (lihat ADR-001 §C.5).
3. **GitHub Actions Annotation (`1 warning`):** Non-blocking pada run `52947279364`; detail teks tidak diperluas pada tangkapan layar sehingga tidak disimpulkan tanpa pemeriksaan langsung.
4. **Deployment:** **Ditahan** — belum ada deployment Cloud Run maupun pembuatan database cloud berbayar tanpa persetujuan eksplisit pengguna.
5. **Tahap 2 (`Identity, Authentication & Tenant Foundation`):** Seluruh hard gate database telah terpenuhi; **menunggu persetujuan pengguna untuk mulai implementasi Tahap 2**.
