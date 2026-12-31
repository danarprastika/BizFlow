# ADR-001: Keputusan Stack Final — Opsi C (React+TS / Node.js+Express / Drizzle ORM / MySQL 8.4 LTS)

**Status:** Accepted — **Opsi C Disetujui** (Tahap 2 **ditahan** sampai MySQL 8.4 LTS Database Gate lulus)  
**Tanggal:** 31 Desember 2026  
**Keputusan Scope:** 6 perubahan aksi referensial ke `ON DELETE RESTRICT` telah disetujui dan diterapkan di `database/schema_mysql_v2.sql` + `database/migrations/0001_fix_referential_actions.sql`. File historis `database/schema_mysql_v1.sql` dipertahankan utuh. Invarian terjaga: **32 tabel**, **28 composite tenant FK**, seluruh **`CHECK` constraints**.

---

## A. Hasil Uji Konektivitas Lingkungan Saat Ini (Empiris)

Pengujian dilakukan langsung dari container runtime saat ini:

| Pengujian | Target | Hasil Aktual | Arti Teknis |
|---|---|---|---|
| Env Vars DB | `DATABASE_URL`, `MYSQL*`, `DB_*` | Tidak ada | Belum ada kredensial database terkonfigurasi |
| Local MySQL / Daemon | `127.0.0.1:3306`, `mysqld`, `docker` | `ECONNREFUSED` / tidak terpasang | Tidak ada server MySQL lokal maupun Docker/Podman |
| Outbound DNS | `example.com` | Resolusi berhasil | DNS berfungsi normal |
| Outbound HTTP/HTTPS | `example.com:80`, `:443`, `registry.npmjs.org:443` | `OPEN` | Trafik web HTTP/HTTPS diizinkan |
| Outbound Raw MySQL | `example.com:3306`, `1.1.1.1:3306`, `db4free.net:3306` | `TIMEOUT` | Egress TCP port `3306` diblokir oleh sandbox |
| Paket ORM / Driver DB | `package.json` | `drizzle-orm`, `mysql2`, `drizzle-kit` terpasang | Driver & tooling migrasi siap dipakai |

**Kesimpulan A:** Lingkungan AI Studio saat ini **tidak dapat terhubung ke server MySQL eksternal melalui protokol standar TCP 3306**, dan tidak memiliki daemon MySQL lokal.

---

## B. Kelayakan Uji Koneksi, Migration & Integration Test di Lingkungan Ini

| Kebutuhan Wajib | Dapat Dipenuhi di Container Ini? | Alasan |
|---|---|---|
| Koneksi MySQL 8.0+ (`mysql2` TCP 3306) | **Tidak** | Egress port `3306` timeout dan tidak ada server lokal |
| Eksekusi migration nyata ke MySQL 8.0+ | **Tidak** | Tidak ada target MySQL 8.0+ yang dapat dijangkau |
| Database integration testing (FK, `CHECK`, `FOR UPDATE`) | **Tidak** | Tanpa MySQL 8.0+ nyata, uji transaksi/locking tidak sah |
| Unit testing pure logic & HTTP contract | **Ya** | 21/21 tes `node:test` lulus via `tsx` |

*Catatan alternatif HTTP/HTTPS proxy (mis. serverless MySQL API via port 443):* Berpotensi melewati blokir TCP 3306, **tetapi** (1) memerlukan layanan cloud eksternal di luar container (dilarang membuat akun/biaya tanpa persetujuan), (2) bukan MySQL 8.0+ wire-protocol standar untuk `drizzle-kit`/`prisma migrate`, dan (3) sebagian layanan serverless MySQL (mis. Vitess) memiliki perilaku berbeda pada constraint InnoDB FK/CHECK.

---

## C. Evaluasi Kompatibilitas `database/schema_mysql_v1.sql` pada MySQL 8.0+ Nyata

Audit statis baris demi baris menemukan **6 error fatal MySQL 8.0+**, **1 celah relasi antar-kolom**, dan **peringatan deprecations** yang **wajib diperbaiki** sebelum DDL dijalankan pada MySQL 8.0+ sebenarnya. *(Belum diubah pada file SQL agar mematuhi larangan perubahan tanpa persetujuan.)*

### 1. Fatal — ERROR 1830 (HY000): `ON DELETE SET NULL` pada Composite FK dengan `organization_id NOT NULL`
Pada MySQL 8.0 InnoDB, `ON DELETE SET NULL` mencoba menyetel **seluruh** kolom dalam composite FK menjadi `NULL`, termasuk `organization_id` yang bertipe `NOT NULL`. Kelima constraint berikut **akan ditolak MySQL 8.0 saat `CREATE TABLE`**:
1. `organization_members.fk_om_org_inviter` (baris 280) — `(organization_id, invited_by_member_id)`
2. `catalog_items.fk_ci_org_category` (baris 411) — `(organization_id, category_id)`
3. `sales.fk_sales_org_customer` (baris 527) — `(organization_id, customer_id)`
4. `audit_logs.fk_audit_org_member` (baris 605) — `(organization_id, member_id)`
5. `audit_logs.fk_audit_org_branch` (baris 607) — `(organization_id, branch_id)`

**Usulan Perbaikan (setelah disetujui):** Ubah kelima constraint tersebut menjadi `ON DELETE RESTRICT` agar selaras dengan kebijakan soft-archive BizFlow (tidak melakukan hard-delete pada master data atau histori audit).

### 2. Fatal — ERROR 3823 (HY000): `CHECK` Constraint pada Kolom FK `ON DELETE CASCADE`
- `module_dependencies.chk_module_dep_not_self` (baris 53: `CHECK (module_id <> depends_on_module_id)`) bentrok dengan `fk_mod_dep_module` (baris 55: `FOREIGN KEY (module_id) ... ON DELETE CASCADE`).
- MySQL 8.0.16+ menolak `CHECK` yang merujuk kolom dengan aksi referensial `ON DELETE CASCADE` / `SET NULL` / `ON UPDATE CASCADE`.

**Status Perbaikan (v2.0 — Disetujui & Diterapkan):** Seluruh 6 constraint di atas telah diubah menjadi `ON DELETE RESTRICT` pada `database/schema_mysql_v2.sql` dan dicatat dalam `database/migrations/0001_fix_referential_actions.sql` serta `database/CHANGELOG.md`.

### 3. Peringatan Deprecation MySQL 8.0.20+ / 8.4 pada File Seed (**Diperbaiki**)
- `database/seed_business_types.sql`, `database/seed_modules.sql`, dan `database/seed_permissions.sql` telah diperbarui dari sintaks `VALUES(col)` (deprecated) ke row alias `AS new_row` dan derived subquery alias `AS src` untuk target zero-warning di MySQL 8.4 LTS.

### 4. Kompatibilitas Hosting: MySQL 8.0.16+ vs MariaDB
- DDL menggunakan `COLLATE=utf8mb4_0900_ai_ci` dan enforced `CHECK` constraints.
- **MariaDB** (sering dilabeli "MySQL" oleh shared hosting murah) **tidak mendukung `utf8mb4_0900_ai_ci`**. Hosting produksi wajib memastikan **MySQL 8.0.16+ asli**.

### 5. Catatan Integritas Lintas Kolom (Bukan Error Syntax)
- Pada `sales`, `fk_sales_org_branch` dan `fk_sales_org_warehouse` menjamin keduanya milik tenant yang sama, namun belum menjamin `warehouse.branch_id = sales.branch_id` di tingkat DB. Ini dapat diperkuat dengan validasi transaksi service layer dan/atau composite key `(organization_id, branch_id, id)` pada `warehouses` di revisi skema berikutnya.

### 6. Bagian DDL yang Sudah Valid di MySQL 8.0+
- Seluruh 32 tabel `InnoDB`, `DECIMAL(18,2)` moneter, `DECIMAL(18,3)` kuantitas, UTC `DATETIME(6)`.
- `ALTER TABLE user_sessions` menambah single-column nullable FK `active_org_id` dengan `ON DELETE SET NULL` (valid).
- `CHECK` constraint pada `organizations`, `catalog_items`, `inventory_balances`, `stock_movements`, `sales`, `sale_items`, `payments` tidak merujuk kolom `CASCADE`/`SET NULL` (valid).
- Jumlah data seed konsisten: 6 business types, 20 modules, 32 permissions.

---

## D. Pemilihan ORM untuk Opsi C & Perbandingan Opsi C vs Opsi B

### ORM Terbaik untuk Opsi C: **Drizzle ORM (`drizzle-orm/mysql-core` + `mysql2` + `drizzle-kit`)**
| Kriteria | Drizzle ORM (Direkomendasikan) | Prisma |
|---|---|---|
| Composite Unique & Composite FK (28 FK) | Dukungan SQL-first sangat bersih | Didukung, namun raw SQL tetap dibutuhkan untuk constraint lanjutan |
| Row Locking (`SELECT ... FOR UPDATE`) | Native `.for('update')` dalam transaksi | Tidak native — wajib `$queryRaw` |
| `CHECK` Constraints & SQL Migration Audit | Menghasilkan file `.sql` murni yang dapat diaudit | Tidak memodelkan MySQL `CHECK` secara deklaratif |
| Deployment Footprint (VPS / Shared Node) | Ringan, pure JS/TS (`mysql2`) | Lebih berat (binary query engine) |
| Type Safety End-to-End dengan React + TS | Sangat kuat | Sangat kuat |

### Perbandingan Objektif: Opsi C vs Opsi B

| Aspek | Opsi C: React+TS / Express / MySQL 8.0+ / Drizzle | Opsi B: Flask / SQLAlchemy 2.x / MySQL 8.0+ / Alembic |
|---|---|---|
| Kesesuaian Spesifikasi Awal | Menyimpang dari stack Python/Flask, **tetap mempertahankan MySQL 8.0+**, arsitektur modular monolith, REST API, session auth, dan RBAC | 100% sesuai spesifikasi dokumen asli |
| Keamanan & Session Auth | Kuat (`argon2`/`scrypt`, cookie `HttpOnly`/`Secure`, CSRF origin check, Drizzle parameterized query) | Kuat (`argon2-cffi`, Flask-Login/WTF CSRF, SQLAlchemy ORM parameterization) |
| Reuse Kode Tahap 1 | **Tinggi** — langsung memakai `src/core/accessControl.ts`, `envValidator.ts`, `schemaData.ts`, dan UI React/TS yang sudah ada | **Rendah** — logika core dan UI harus ditulis ulang ke Python/Jinja/Bootstrap |
| Kemudahan Pengembangan | Satu bahasa (TypeScript) untuk frontend, backend, shared validation, dan test | Dua bahasa (Python + JS), lebih sesuai bila fokus belajar ekosistem Python/Flask |
| Deployment Produksi | Sangat mudah di VPS (Node.js LTS + MySQL 8.0+) atau hosting PaaS dengan Node + MySQL | VPS (Gunicorn/Nginx + MySQL 8.0+) atau shared hosting yang benar-benar mendukung Python WSGI + MySQL 8.0+ |
| Pemeliharaan & Pengujian | Cepat (`tsx --test` + Drizzle SQL migration + real MySQL CI/lokal) | Matang (`pytest` + Alembic + SQLAlchemy 2.x) |
| Bisa Diverifikasi di Sandbox AI Studio Ini? | **Tidak penuh** (karena blokir egress TCP `3306` & tidak ada MySQL lokal) | **Tidak** (tidak ada `pip`, Flask, maupun MySQL lokal) |

---

## E. Keputusan Arsitektur Final (ADR Verdict)

1. **Stack Resmi Disetujui (Opsi C):**
   - Frontend: **React 19 + TypeScript** (Vite 8, Tailwind CSS v4)
   - Backend: **Node.js + Express** (Modular Monolith, REST API, session-based auth)
   - ORM / Driver / Migration: **Drizzle ORM + `mysql2` + `drizzle-kit` + SQL migrations yang dapat diaudit**
   - Database: **MySQL 8.4 LTS** (minimum MySQL 8.0.20+; **bukan** PostgreSQL, **bukan** SQLite, **bukan** MariaDB)
2. **Keputusan Koreksi Database:** Seluruh **6 perbaikan aksi referensial** (`ON DELETE RESTRICT`) telah diterapkan pada versi skema baru `database/schema_mysql_v2.sql` tanpa menghapus tabel (tetap 32), composite FK (tetap 28), maupun `CHECK` constraints.
3. **Pemindahan Eksekusi Uji Database:** Karena sandbox AI Studio tidak memiliki MySQL lokal dan memblokir TCP `3306`, pengujian MySQL dipindahkan ke lingkungan lokal Windows/Linux (`docker-compose.mysql.yml`), VPS, atau CI (`.github/workflows/mysql-gate.yml`) menggunakan skrip `npm run test:mysql-gate`. Lihat panduan lengkap di `docs/MYSQL_GATE_GUIDE.md`.
4. **Opsi A (PostgreSQL)** tetap **DITOLAK** dan tidak ada layanan cloud berbayar yang dibuat.

## F. Gate Wajib Sebelum Memulai Tahap 2 (Status: **BELUM LULUS DI SANDBOX**)
Tahap 2 (**Identity, Authentication & Tenant Foundation**) **BELUM dimulai** hingga 8 poin pada `scripts/verify_mysql_gate.ts` terbukti `[PASS 1/8]` s.d. `[PASS 8/8]` pada server **MySQL 8.4 LTS nyata**:
1. Koneksi MySQL asli valid (bukan MariaDB, `>= 8.0.20`).
2. `database/schema_mysql_v2.sql` berhasil dieksekusi.
3. Seluruh 32 tabel berhasil dibuat.
4. Seluruh 28 composite tenant FKs terdaftar.
5. `CHECK` constraints terdaftar dan aktif menolak pelanggaran (`errno 3819`).
6. Ketiga seed SQL berjalan idempotent 2x tanpa warning MySQL (`6 / 20 / 4 / 32` baris).
7. Pengujian `SELECT ... FOR UPDATE` konkuren memicu lock wait timeout (`errno 1205`).
8. Metadata & uji runtime FK `ON DELETE RESTRICT` menolak hard-delete (`errno 1451`).
