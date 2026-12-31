# Panduan Eksekusi Oracle MySQL 8.4.x LTS Database Gate — BizFlow

Dokumen ini menjelaskan cara menjalankan **Suite A (Fresh Installation)** dan **Suite B (Upgrade Migration v1 → v2)** terhadap **Oracle MySQL 8.4.x LTS asli** sebelum memulai **Tahap 2: Identity, Authentication & Tenant Foundation**.

> **Catatan Kejujuran Lingkungan:** Sandbox AI Studio saat ini tidak memiliki server MySQL lokal dan memblokir egress TCP port `3306`. Oleh karena itu, skrip `npm run test:mysql-gate` **wajib dijalankan** di mesin lokal Windows/Linux (Docker Desktop atau instalasi native MySQL 8.4), VPS pribadi, atau GitHub Actions CI.

---

## Kebijakan Versi Ketat
- Skrip `scripts/verify_mysql_gate.ts` memeriksa `SELECT VERSION(), @@version_comment` dan **hanya menerima Oracle MySQL `8.4.x` LTS**.
- **MariaDB**, **Percona Server**, **MySQL `< 8.4`** (termasuk `8.0.x`), dan **MySQL `>= 8.5`** otomatis ditolak.
- Nama database sistem (`mysql`, `information_schema`, `performance_schema`, `sys`) maupun database bernama `prod`/`production` otomatis ditolak agar data produksi selalu aman.

---

## Cakupan Pengujian

### Suite A — Fresh Installation (pada database kosong)
| # | Pengujian | Kriteria Lulus |
|---|---|---|
| 1 | Versi engine | Oracle MySQL `8.4.x` LTS asli |
| 2 | Eksekusi DDL v2.0 | `database/schema_mysql_v2.sql` sukses pada database kosong |
| 3 | Jumlah tabel | Tepat **32** `BASE TABLE` |
| 4 | Composite Tenant FKs | Tepat **28** composite FK yang diawali `organization_id` |
| 5 | Seluruh 10 `CHECK` constraints | Terdaftar 10/10 dan **semua 10 aktif menolak pelanggaran (`errno 3819`)** |
| 6 | Seed SQL idempotent 2x | 3 seed dijalankan 2x berturut-turut, **0 warning MySQL**, jumlah baris **6 / 20 / 4 / 32** |
| 7 | Transaction Row Locking | 2 koneksi konkuren `SELECT ... FOR UPDATE` memicu lock wait timeout (`errno 1205`) |
| 8 | 6 FK `ON DELETE RESTRICT` | Metadata `DELETE_RULE = 'RESTRICT'` **dan** uji runtime *unshadowed* per constraint (`errno 1451`) |

### Suite B — Upgrade Migration (pada database sementara terisolasi `<db>_upgrade_tmp`)
1. **Bukti empiris v1.0 mentah (`UPGRADE-B1`):** Menjalankan `database/schema_mysql_v1.sql` apa adanya di Oracle MySQL 8.4.x dan membuktikan ditolak (`errno 3823` atau `1830`), sesuai temuan ADR-001.
2. **Migrasi `0001_fix_referential_actions.sql` (`UPGRADE-B2`):**
   - Membuat baseline pra-migrasi yang kompatibel MySQL 8.4 (`ON DELETE NO ACTION` pada 6 FK tersebut tanpa mengubah file arsip v1.0 di disk).
   - Memuat 3 seed SQL + data fixture tenant.
   - Menjalankan `database/migrations/0001_fix_referential_actions.sql` secara utuh.
   - Memastikan seluruh baris fixture tetap utuh, keenam FK berubah ke `DELETE_RULE = 'RESTRICT'`, dan **paritas 100%** dengan database fresh v2.0 (32 tabel, seluruh kolom, 28 composite FK, dan 10 `CHECK`).
   - Menghapus database sementara `<db>_upgrade_tmp` dan `<db>_v1_probe_tmp` secara otomatis di blok `finally`.

---

## Cara Menjalankan di Lokal Windows (Docker Desktop — Direkomendasikan)

1. Buat file `.env.mysql` (jangan commit ke Git):
   ```env
   MYSQL_ROOT_PASSWORD=GantiDenganPasswordLokalKuat123!
   MYSQL_DATABASE=bizflow_gate_test
   MYSQL_USER=bizflow_test
   MYSQL_PASSWORD=GantiDenganPasswordAppLokal123!
   ```
2. Jalankan container **Oracle MySQL 8.4 LTS** (terikat aman hanya ke `127.0.0.1:3306`):
   ```powershell
   docker compose --env-file .env.mysql -f docker-compose.mysql.yml up -d
   docker compose -f docker-compose.mysql.yml ps
   ```
3. Jalankan gate lengkap (PowerShell):
   ```powershell
   bun install --frozen-lockfile
   $env:MYSQL_TEST_URL="mysql://root:GantiDenganPasswordLokalKuat123!@127.0.0.1:3306/bizflow_gate_test"
   npm run test:mysql-gate
   ```
   *(User database uji membutuhkan izin `CREATE`/`DROP DATABASE` untuk membuat dan membersihkan `<db>_v1_probe_tmp` serta `<db>_upgrade_tmp`.)*

---

## Cara Menjalankan di GitHub Actions CI (Workflow Utama AI Studio)
Workflow `.github/workflows/mysql-gate.yml` berjalan otomatis pada `push` ke `main`, `pull_request`, atau manual melalui tombol **Run workflow** (`workflow_dispatch`):
1. Menyalakan service container resmi **`mysql:8.4`** (Oracle MySQL 8.4.x LTS, tanpa biaya cloud tambahan).
2. Menjalankan `bun install --frozen-lockfile`, `bun audit`, `bun run test`, `bun run lint`, `bun run build`, dan `bunx drizzle-kit --version`.
3. Menjalankan `bun run test:mysql-gate` (Suite A Fresh Install + Suite B Upgrade Migration).
4. Menulis **Workflow Run URL**, **Commit SHA**, branch, dan seluruh output `[PASS 1/8]`–`[PASS 8/8]` / `UPGRADE-B1` / `UPGRADE-B2` ke **Job Summary** serta mengunggah artefak `mysql-gate-report`.

---

## Output yang Diharapkan
```text
[PASS 1/8] Oracle MySQL 8.4.x LTS valid (MySQL Community Server - GPL).
[PASS 2/8] Fresh install database/schema_mysql_v2.sql berhasil dieksekusi.
[PASS 3/8] Seluruh 32 tabel berhasil dibuat.
[PASS 4/8] Seluruh 28 composite tenant FK terdaftar.
[PASS 6/8] Ketiga seed SQL idempotent 2x tanpa warning MySQL (6/20/4/32 baris akurat).
[PASS 5/8] Seluruh 10 CHECK constraints terdaftar dan aktif menolak pelanggaran (errno 3819).
[PASS 7/8] SELECT ... FOR UPDATE lock contention terverifikasi (errno 1205).
[PASS 8/8] Metadata & uji runtime unshadowed untuk seluruh 6 FK ON DELETE RESTRICT lulus (errno 1451).
[PASS UPGRADE-B1] Raw schema_mysql_v1.sql ditolak sesuai temuan ADR-001 (errno 3823/1830).
[PASS UPGRADE-B2] Migration 0001_fix_referential_actions.sql sukses; data fixture utuh & paritas 100% dengan fresh v2.0 (32 tabel, 28 composite FK, 10 CHECK, seluruh kolom).

DATABASE GATE PASSED (Fresh Install + Upgrade Migration) — Siap melanjutkan ke Tahap 2.
```
