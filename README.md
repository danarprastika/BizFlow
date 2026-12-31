# BizFlow SaaS — Stack Opsi C Disetujui & MySQL 8.4 LTS Database Gate

> **Visi:** One platform. Multiple businesses. Configured around the way each business works.

## Stack Final yang Disetujui (ADR-001 — Opsi C)
- **Frontend:** React 19 + TypeScript (Vite 8, Tailwind CSS v4)
- **Backend:** Node.js + Express (Modular Monolith, REST API)
- **ORM / Driver / Migrasi:** Drizzle ORM + `mysql2` + `drizzle-kit` + SQL migrations yang dapat diaudit
- **Database:** **MySQL 8.4 LTS** (InnoDB, minimal MySQL 8.0.20+; **bukan** PostgreSQL, **bukan** SQLite, **bukan** MariaDB)

## Status Saat Ini (Tahap 1 Selesai — Menunggu Lulus Database Gate Tahap 2)
1. **Skema MySQL 8.4 LTS v2.0 (`database/schema_mysql_v2.sql`):** 32 tabel, 28 composite tenant FKs, seluruh `CHECK` constraints dipertahankan, dan 6 perubahan aksi referensial ke `ON DELETE RESTRICT` telah diterapkan (catatan migrasi di `database/migrations/0001_fix_referential_actions.sql` dan `database/CHANGELOG.md`; arsip `database/schema_mysql_v1.sql` tetap utuh).
2. **Audit Seed SQL:** Ketiga file seed (`database/seed_business_types.sql`, `database/seed_modules.sql`, `database/seed_permissions.sql`) telah diperbarui ke sintaks row-alias zero-warning MySQL 8.4 LTS (`6 / 20 / 4 / 32` baris).
3. **Database Gate Runner & Lingkungan Uji:** Tersedia `scripts/verify_mysql_gate.ts` (`npm run test:mysql-gate`), `docker-compose.mysql.yml`, `.github/workflows/mysql-gate.yml`, `drizzle.config.ts`, dan panduan lengkap `docs/MYSQL_GATE_GUIDE.md`.
4. **Stage 1 Architecture & Environment Workbench:** Express + TypeScript + React berjalan di port `3000` dengan inspeksi environment aktual, validator skema statis (termasuk deteksi ERROR 1830 & ERROR 3823), 8-step access guard, dan unduhan artefak SQL/Markdown dengan path confinement.

> **Penting:** Sandbox AI Studio tidak menyediakan MySQL lokal dan memblokir TCP port `3306`. Oleh karena itu, **MySQL 8.4 LTS gate belum dieksekusi di sandbox ini** dan **Tahap 2 (Identity, Auth & Tenant Foundation) belum dimulai** sampai gate lulus pada server MySQL 8.4 LTS nyata.

## Perintah yang Dapat Dijalankan
```bash
npm test                                    # Unit & API tests (node:test via tsx)
npm run lint                                # Pemeriksaan tipe TypeScript
npm run build                               # Build produksi frontend Vite
npm run dev                                 # Express + Vite middleware di port 3000

# Jalankan di mesin lokal (Docker/native), VPS, atau GitHub Actions CI dengan MySQL 8.4 LTS:
MYSQL_TEST_URL="mysql://root:<PASS>@127.0.0.1:3306/bizflow_gate_test" npm run test:mysql-gate
```

Lihat langkah lengkap di **`docs/MYSQL_GATE_GUIDE.md`**.
