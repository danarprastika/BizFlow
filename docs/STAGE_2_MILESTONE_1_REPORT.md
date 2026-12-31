# BizFlow — Stage 2 Milestone 1 Report
**Milestone:** Identity, Authentication, Token Lifecycle & Session Management  
**Tanggal:** 31 Desember 2026  
**Status Integrasi Live Oracle MySQL `8.4.13` LTS (Milestone 1):** **`PASS` (`11/11`) — Terverifikasi di GitHub Actions CI**  
**Status Database Gate v2.0:** **`PASS` (`8/8` + `UPGRADE-B1` + `UPGRADE-B2`)**  
**Status Milestone 2:** **SIAP DIMULAI — Menunggu Persetujuan Pengguna**

> Seluruh pengujian integrasi Milestone 1 dieksekusi langsung melalui Express HTTP stack nyata + Drizzle ORM (`0.45.4`) + `mysql2` (`3.27.0`) terhadap **Oracle MySQL `8.4.13` LTS (`MySQL Community Server - GPL`)** pada service container resmi `mysql:8.4` di GitHub Actions CI. Tidak ada mock authentication maupun mock database yang digunakan pada pengujian integrasi ini.

---

## 1. Bukti Sinkronisasi GitHub & GitHub Actions CI
- **Repository:** `https://github.com/danarprastika/BizFlow` (branch `main`)
- **Commit URL:** `https://github.com/danarprastika/BizFlow/commit/c7d029c078fe8c7293519c77827f1bc221b0baf6`
- **Commit SHA:** `c7d029c078fe8c7293519c77827f1bc221b0baf6`
- **Workflow Run URL:** `https://github.com/danarprastika/BizFlow/actions/runs/52957227154`
- **Job URL:** `https://github.com/danarprastika/BizFlow/actions/runs/52957227154/job/163961076830`
- **Durasi Job:** `53s` (`success`)
- **MySQL Gate Step Result:** `success`
- **Stage 2 M1 Auth Integration Result:** `success`
- **Annotations:** `1 warning` non-blocking (detail teks pada panel Annotations tidak diperluas pada tangkapan layar).

---

## 2. Invarian Database v2.0 (Tetap Utuh)
- `database/schema_mysql_v2.sql`: **Utuh tanpa perubahan** (**32 tabel**, **28 composite tenant FK**, **10 `CHECK` constraints**, **6 `ON DELETE RESTRICT`**).
- `database/schema_mysql_v1.sql`: **Utuh sebagai arsip historis**.
- `database/migrations/0001_fix_referential_actions.sql`: **Utuh tanpa perubahan**.
- `database/seed_business_types.sql`, `database/seed_modules.sql`, `database/seed_permissions.sql`: **Utuh tanpa perubahan**.
- `src/db/schema.ts`: Cermin Drizzle ORM (`0.45.4`) untuk seluruh **32 tabel**, terverifikasi identik terhadap `BIZFLOW_TABLES` via `src/db/schema.test.ts`.

---

## 3. Ringkasan Step CI (`runs/52957227154`)

| Step | Status | Durasi |
|---|---|---|
| Initialize containers (`mysql:8.4`) | **PASS** | `31s` |
| Install dependencies (`bun install --frozen-lockfile`) | **PASS** | `1s` |
| Security dependency audit (`bun audit`) | **PASS** | `0s` |
| Run unit & API tests (`bun run test`) | **PASS** | `2s` |
| Typecheck & build (`bun run lint` + `bun run build`) | **PASS** | `1s` |
| Verify Drizzle Kit CLI (`bunx drizzle-kit --version`) | **PASS** | `0s` |
| Run real Oracle MySQL 8.4.x LTS gate (`bun run test:mysql-gate`) | **PASS** | `3s` |
| Run Stage 2 Milestone 1 Auth integration (`bun run test:stage2-m1-mysql`) | **PASS** | `3s` |
| Write gate summary & upload `mysql-gate-report` artifact | **PASS** | `1s` |

---

## 4. Output Aktual Live Oracle MySQL `8.4.13` LTS

### Database Gate (`bun run test:mysql-gate`)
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

### Stage 2 Milestone 1 (`bun run test:stage2-m1-mysql`)
```text
$ tsx scripts/verify_stage2_m1_mysql.ts
[PASS M1-1] Connected to Oracle MySQL 8.4.13 LTS valid (MySQL Community Server - GPL).
[PASS M1-2] Deny-by-default: unauthenticated /api/auth/me returns 401.
[PASS M1-3] CSRF missing/tampered HMAC (403) dan cross-origin (403) ditolak.
[PASS M1-4] Register Argon2id, HttpOnly cookie, duplicate 409 & /api/auth/me lulus.
[PASS M1-5] Email verification SHA-256 hash, aktivasi user & tolak replay (400) lulus.
[PASS M1-6] Rotasi sesi saat login terverifikasi (cookie lama 401, baru 200).
[PASS M1-7] Token email kedaluwarsa (400), resend uniform (200), anti-IDOR revoke (404) & disabled user lulus.
[PASS M1-8] List/revoke sesi milik sendiri (401/200) & sesi kedaluwarsa (401) lulus.
[PASS M1-9] Reset token kedaluwarsa (400), cabut semua sesi aktif, tolak replay & anti-enumerasi login lulus.
[PASS M1-10] Logout mencabut sesi di database (401).
[PASS M1-11] Rate limiter login mengembalikan HTTP 429 + Retry-After.

STAGE 2 MILESTONE 1 MYSQL INTEGRATION PASSED (11/11) — Oracle MySQL 8.4 LTS.
```

---

## 5. Verifikasi Lokal (Sandbox AI Studio)
- `bun install --frozen-lockfile`: **PASS** (`Checked 199 installs across 324 packages (no changes)`)
- `bun audit`: **PASS** (`No vulnerabilities found (checked 292 packages)`)
- `bun run test`: **PASS** (**38/38** test lulus)
- `bun run lint` (`tsc --noEmit`): **PASS**
- `bun run build`: **PASS**
- Preview tanpa `DATABASE_URL`: endpoint `/api/auth/me` & `/api/auth/register` mengembalikan `503` jujur (tidak ada mock auth).

---

## 6. Daftar File Baru & Diubah (Milestone 1)

### File Baru
- `docs/STAGE_2_PLAN.md`
- `docs/STAGE_2_MILESTONE_1_REPORT.md`
- `src/db/schema.ts`, `src/db/client.ts`, `src/db/schema.test.ts`
- `src/server/security/password.ts`, `tokens.ts`, `cookies.ts`, `rateLimiter.ts`, `csrf.ts`, `security.test.ts`
- `src/server/modules/auth/authValidators.ts`, `authValidators.test.ts`, `authService.ts`, `authRoutes.ts`
- `scripts/verify_stage2_m1_mysql.ts`

### File Diubah
- `package.json`, `bun.lock`
- `server/app.ts`, `server/app.test.ts`, `server.ts`
- `.github/workflows/mysql-gate.yml`
- `src/core/specData.ts`
- `docs/DATABASE_RELEASE_READINESS.md`, `database/CHANGELOG.md`

---

## 7. Catatan & Langkah Selanjutnya
- **Milestone 1 resmi SELESAI & LULUS di Oracle MySQL `8.4.13` LTS nyata.**
- **Catatan transparansi:** `1 warning` annotation non-blocking di halaman job GitHub Actions belum diperluas sehingga detail pesannya tidak disimpulkan tanpa pemeriksaan langsung. Pengujian `UPGRADE-B2` tetap menggunakan simulasi kompatibilitas baseline pra-migrasi (bukan database v1.0 produksi historis).
- **Berikutnya:** Menunggu persetujuan eksplisit pengguna untuk memulai **Milestone 2 — Organization Registration, Membership, Multi-Workspace Switching & Append-Only Audit Logging**.
