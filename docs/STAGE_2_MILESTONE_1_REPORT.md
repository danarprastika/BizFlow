# BizFlow — Stage 2 Milestone 1 Report
**Milestone:** Identity, Authentication, Token Lifecycle & Session Management  
**Tanggal:** 31 Desember 2026  
**Basis Database Terverifikasi:** Oracle MySQL `8.4.13` LTS — [`runs/52947279364`](https://github.com/danarprastika/BizFlow/actions/runs/52947279364) (`2e1246e0b773dd8e6011e05770b1f8cbd5b66945`)  
**Status Integrasi Live Oracle MySQL 8.4 (Milestone 1):** **`PENDING CI` — Menunggu Push & Eksekusi GitHub Actions**  
**Status Milestone 2:** **DITAHAN** (tidak dimulai sebelum integrasi Milestone 1 hijau di GitHub Actions)

> Laporan ini memisahkan secara jujur pengujian yang **sudah dieksekusi di sandbox AI Studio** (`PASS`) dari pengujian **live Oracle MySQL `8.4.x` LTS** (`PENDING CI`) karena container AI Studio tidak memiliki server MySQL lokal maupun akses `.git` (`HAS_GIT=0`). Tidak ada hasil integrasi database yang diklaim lulus sebelum benar-benar berjalan di GitHub Actions.

---

## 1. Status Sinkronisasi GitHub & CI
- **Repository:** `https://github.com/danarprastika/BizFlow` (branch `main`)
- **Kondisi `.git` di sandbox AI Studio:** Tidak ada (sinkronisasi dilakukan melalui panel **GitHub** bawaan Google AI Studio).
- **Workflow CI:** `.github/workflows/mysql-gate.yml`
  - Trigger otomatis: `push` ke `main`, `pull_request`, dan `workflow_dispatch`.
  - Proteksi antrean: `concurrency` (`cancel-in-progress: true`).
  - Database aktual: service container resmi `mysql:8.4` (**Oracle MySQL `8.4.x` LTS**).
  - Step pengujian berurutan: `bun install --frozen-lockfile` → `bun audit` → `bun run test` → `bun run lint` → `bun run build` → `bunx drizzle-kit --version` → `bun run test:mysql-gate` → `bun run test:stage2-m1-mysql` → ringkasan `GITHUB_STEP_SUMMARY` & artifact `mysql-gate-report`.
- **Commit URL / GitHub Actions Run URL (Milestone 1):** `PENDING — menunggu sinkronisasi dari panel GitHub AI Studio`.

---

## 2. Invarian Database v2.0 (Tidak Diubah)
- `database/schema_mysql_v2.sql`: **Utuh tanpa perubahan** (**32 tabel**, **28 composite tenant FK**, **10 `CHECK` constraints**, **6 `ON DELETE RESTRICT`**).
- `database/schema_mysql_v1.sql`: **Utuh sebagai arsip historis**.
- `database/migrations/0001_fix_referential_actions.sql`: **Utuh tanpa perubahan**.
- `database/seed_business_types.sql`, `database/seed_modules.sql`, `database/seed_permissions.sql`: **Utuh tanpa perubahan**.
- `src/db/schema.ts`: Cermin Drizzle ORM (`0.45.4`) untuk seluruh **32 tabel** yang terverifikasi identik terhadap `BIZFLOW_TABLES` melalui `src/db/schema.test.ts`.

---

## 3. Hasil Verifikasi Lokal (Sandbox AI Studio)

| Pemeriksaan | Perintah | Status | Catatan |
|---|---|---|---|
| Frozen dependency install | `bun install --frozen-lockfile` | **PASS** | `bun.lock` sinkron (`@node-rs/argon2`, `zod`) |
| Dependency audit | `bun audit` | **PASS** | `No vulnerabilities found` (hasil final dijalankan setelah edit terakhir) |
| Unit & API tests | `bun run test` | **PASS** | **38/38** test lulus (`src/core`, `src/db`, `src/server/security`, `src/server/modules/auth`, `server`) |
| Typecheck | `bun run lint` (`tsc --noEmit`) | **PASS** | Lulus tanpa error |
| Production build | `bun run build` / `compile_applet` | **PASS** | Vite build sukses |
| Auth tanpa MySQL lokal | `server/app.test.ts` | **PASS** | `/api/auth/me` & `/api/auth/register` mengembalikan `503` jujur (tidak ada mock auth) |

---

## 4. Cakupan Integration Test Live Oracle MySQL `8.4.x` LTS (`bun run test:stage2-m1-mysql`)

Script `scripts/verify_stage2_m1_mysql.ts` menjalankan Express app nyata + Drizzle ORM + `mysql2` terhadap database Oracle MySQL `8.4.x` LTS nyata dan memverifikasi baris tabel langsung di MySQL (**status: `PENDING CI`**):

| ID | Pengujian yang Diminta | Status Live MySQL | Verifikasi Nyata |
|---|---|---|---|
| M1-1 | Validasi engine Oracle MySQL `8.4.x` LTS | `PENDING CI` | `validateOracleMysql84()` menolak MariaDB/Percona/`<8.4`/`>=8.5` |
| M1-2 | Deny-by-default unauthenticated | `PENDING CI` | `GET /api/auth/me` → `401` |
| M1-3 | CSRF HMAC & Origin validation | `PENDING CI` | CSRF hilang (`403`), CSRF dimodifikasi (`403`), `Origin` asing (`403`) |
| M1-4 | User registration & Argon2id hashing | `PENDING CI` | `POST /api/auth/register` → `201`, cookie `HttpOnly`, kolom `users.password_hash` berawalan `$argon2id$`, duplikat email → `409` |
| M1-5 | Email verification token (hash & single-use) | `PENDING CI` | `token_hash` = SHA-256 hex (bukan plaintext), aktivasi `users.status = 'active'`, replay → `400` |
| M1-6 | Login & session rotation | `PENDING CI` | Cookie sesi lama dicabut (`401`), cookie sesi baru aktif (`200`) |
| M1-7 | Expired email token, resend anti-enumerasi, anti-IDOR revoke & disabled user | `PENDING CI` | Token email kedaluwarsa → `400`, `resend-verification` seragam (`200`), revoke sesi user lain → `404`, user `disabled` → `/me` `401` & login `403` |
| M1-8 | Session listing, own revocation & expired session | `PENDING CI` | `GET /api/auth/sessions` akurat, `POST /api/auth/sessions/:id/revoke` mencabut 1 sesi target (`401`) tanpa mengganggu sesi lain (`200`), sesi kedaluwarsa → `401` |
| M1-9 | Password reset (expired, single-use, cabut semua sesi, anti-enumerasi) | `PENDING CI` | Reset token kedaluwarsa → `400` tanpa mencabut sesi, `forgot-password` seragam (`200`), reset valid mencabut **semua** sesi aktif (`401`), replay → `400`, login unknown vs wrong password seragam (`401`), password baru berhasil (`200`) |
| M1-10 | Logout revocation | `PENDING CI` | `POST /api/auth/logout` mencabut baris `user_sessions` (`401`) |
| M1-11 | Authentication rate limiting | `PENDING CI` | `POST /api/auth/login` berulang mengembalikan `429` + header `Retry-After` |

---

## 5. Daftar File Baru & Diubah (Stage 2 Milestone 1)

### File Baru
- `docs/STAGE_2_PLAN.md`
- `docs/STAGE_2_MILESTONE_1_REPORT.md`
- `src/db/schema.ts`
- `src/db/client.ts`
- `src/db/schema.test.ts`
- `src/server/security/password.ts`
- `src/server/security/tokens.ts`
- `src/server/security/cookies.ts`
- `src/server/security/rateLimiter.ts`
- `src/server/security/csrf.ts`
- `src/server/security/security.test.ts`
- `src/server/modules/auth/authValidators.ts`
- `src/server/modules/auth/authValidators.test.ts`
- `src/server/modules/auth/authService.ts`
- `src/server/modules/auth/authRoutes.ts`
- `scripts/verify_stage2_m1_mysql.ts`

### File Diubah
- `package.json` (menambah `@node-rs/argon2`, `zod`, memperluas script `test`, menambah `test:stage2-m1-mysql`)
- `bun.lock` (terbarui otomatis dan terverifikasi `--frozen-lockfile`)
- `server/app.ts` (wiring `/api/auth`, allowlist `STAGE_2_PLAN.md` & `STAGE_2_MILESTONE_1_REPORT.md`, hapus keterangan `BLOCKED` lama)
- `server/app.test.ts` (menambah uji CSRF & fail-closed `503` saat DB belum terkonfigurasi)
- `server.ts` (inisialisasi opsional pool Drizzle + `mysql2` saat `DATABASE_URL` tersedia)
- `.github/workflows/mysql-gate.yml` (integrasi `bun run test:stage2-m1-mysql`, `concurrency`, `GITHUB_STEP_SUMMARY`, artifact `stage2-m1-output.txt`)
- `src/core/specData.ts` (memperbarui status Stage 2 M1 & struktur direktori)
- `docs/DATABASE_RELEASE_READINESS.md` & `database/CHANGELOG.md` (bukti `PASS` run `52947279364`)

---

## 6. Kriteria Membuka Milestone 2
1. Push perubahan di atas ke branch `main` melalui panel **GitHub** di Google AI Studio.
2. Pastikan seluruh step pada `.github/workflows/mysql-gate.yml` hijau — termasuk `bun run test:mysql-gate` dan **`bun run test:stage2-m1-mysql` (`11/11`)**.
3. Lampirkan **Workflow Run URL**, **Commit SHA**, dan output **Job Summary** untuk memperbarui status laporan ini dari `PENDING CI` menjadi `PASS` sebelum memulai **Milestone 2**.
