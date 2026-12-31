# BizFlow — Stage 1 Principal Architect Analysis

**Tanggal Analisis:** 31 Desember 2026  
**Basis Dokumen:** `BizFlow_Master_Project_Specification.md` (v1.0), `BizFlow_AI_Developer_Prompt.md`, `BizFlow_ERD_Overview.png`

## 1. Runtime & Stack Compatibility Finding (Blocker Gate)

Spesifikasi asli mewajibkan **Python + Flask + SQLAlchemy 2.x + MySQL 8.0+ (InnoDB) + Flask-Migrate + Argon2id + pytest**, serta melarang penggantian stack tanpa persetujuan.

Hasil inspeksi environment saat ini:
- **Node.js v22.24.0**, **React 19**, **Vite 8**, **Express 4**, **TypeScript 7**, `tsx`, dan `bun` tersedia dan dikelola pada **port 3000**.
- **Python 3.11.2** tersedia, namun **tidak memiliki `pip`**, **tidak ada Flask/SQLAlchemy/pytest**, dan **tidak ada MySQL server (`mysql`/`mysqld`)** maupun PostgreSQL lokal.
- Oleh karena itu, pengujian integrasi Flask + MySQL **tidak dapat dijalankan secara jujur** di container ini.

**Keputusan Tahap 1:**
- Memproduksi blueprint **MySQL 8.0+ DDL & seed SQL yang sudah divalidasi** (`database/*.sql`) serta dokumentasi arsitektur (`docs/*.md`).
- Membangun **Stage 1 Architecture, Environment & Access Guard Workbench** yang benar-benar berjalan di runtime yang tersedia (Express + TypeScript + React) dengan automated tests (`npm test`).
- **Berhenti di Decision Gate sebelum Tahap 2** untuk konfirmasi apakah implementasi penuh menggunakan:
  - **Opsi A (Direkomendasikan untuk platform ini):** Full-stack TypeScript/Express + React + Cloud SQL (PostgreSQL) / Drizzle ORM.
  - **Opsi B (Sesuai dokumen asli):** Repository Flask + SQLAlchemy + MySQL 8.0+ dijalankan di environment lokal/VPS yang memiliki Python & MySQL.

## 2. Daftar Ketidakkonsistenan & Kekurangan Arsitektur

1. **Penomoran Bab Tidak Konsisten:** Daftar Isi memuat 25 bagian, namun isi dokumen bergeser mulai Bab 5 (`Functional Requirements`) hingga Bab 21 (`Final Definition of Success`).
2. **Tabel `module_dependencies` Hilang di Kamus Data & ERD:** Disebut di Bagian 4.2 dan 7.2, tetapi tidak memiliki definisi kolom di 7.3 maupun relasi di ERD PNG. *(Diperbaiki pada `database/schema_mysql_v1.sql`.)*
3. **Relasi ERD PNG Tidak Konsisten dengan Schema:** `suppliers` menunjuk ke `catalog_items` padahal tidak ada `supplier_id` di tabel; panah `organizations -> roles` dan `branches -> warehouses` tidak eksplisit.
4. **Composite Foreign Keys Belum Lengkap:** Relasi tenant-scoped pada `role_permissions`, `organization_invitations`, `sales`, `sale_items`, `payments`, `inventory_balances`, `stock_movements`, `audit_logs`, dan `notifications` wajib memakai composite FK `(organization_id, <fk_id>)`. *(Diperbaiki.)*
5. **Tabel Keamanan Token & Sesi Hilang:** Bagian 5.1 mewajibkan reset token (hashed, one-time, expiring), verifikasi email, dan pencabutan sesi saat akun dinonaktifkan/reset password, tetapi Bagian 7.2/7.3 belum memiliki `user_sessions`, `password_reset_tokens`, dan `email_verification_tokens`. *(Diperbaiki.)*
6. **Field Undangan & Multi-Cabang Belum Lengkap:** `organization_invitations` belum memiliki `job_title`, `department`, `employee_code`, `access_scope`, maupun tabel relasi `invitation_branches`. *(Diperbaiki.)*
7. **Core Module `SETTINGS` & Permission Code Hilang:** Bagian 4.3 menyebut `Settings` sebagai core module, Appendix A tidak mencantumkannya. Route Bagian 8 memakai `modules.manage` dan `reports.sales.export` yang belum terdaftar di Bagian 5.4. *(Diperbaiki di `database/seed_modules.sql` & `database/seed_permissions.sql`.)*
8. **MySQL Unique Constraint `""` vs `NULL`:** Kolom opsional `code`/`employee_code`/`idempotency_key` akan bentrok jika string kosong `""` disimpan alih-alih `NULL`. Wajib normalisasi `"" -> NULL` di service layer.
9. **Mata Uang & Pajak Belum Ada pada `organizations`:** Bagian 5.9 menyebut perhitungan pajak, namun tabel `organizations` hanya punya `country_code` dan `timezone`. *(Ditambahkan `currency_code` dan `default_tax_rate`.)*
10. **Celah Void Penjualan & Pembalikan Stok:** `stock_movements.movement_type` tidak punya `VOID_REVERSAL`; `payments` belum punya `voided_at` / `voided_by_member_id`; `sales` belum punya `version` untuk concurrency control. *(Diperbaiki.)*
11. **Konflik Cookie `SameSite=Lax` di Embedded Iframe:** Sesuai untuk hosting standalone HTTPS, tetapi terblokir pada preview iframe pihak ketiga (butuh Bearer in-memory atau `HttpOnly; Secure; SameSite=None; Partitioned` + Origin check).
12. **Realisme Jadwal MVP:** Tanggal hari ini adalah **31 Desember 2026**, tepat pada deadline MVP yang semula dirancang sebagai sprint 10 hari (22–31 Desember 2026). Seluruh 8 tahap P0 tidak realistis diselesaikan dan diaudit dalam satu hari; rilis harus diprioritaskan bertahap tanpa memotong kontrol keamanan.
