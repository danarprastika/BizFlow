# BizFlow — Security Architecture & Multi-Tenant Isolation Rules

## 1. 8-Step Server-Side Access Decision Pipeline
Setiap endpoint yang menyentuh data bisnis wajib menjalankan urutan ini di server:
1. **Authentication:** User telah terautentikasi dengan sesi valid & belum dicabut.
2. **Active Workspace Resolution:** `organization_id` berasal dari sesi/slug yang diverifikasi server (dilarang mempercayai `organization_id` dari body/query/header mentah).
3. **Tenant Membership & Status:** Organisasi berstatus `active`, dan membership berstatus `active`.
4. **Module Activation & Dependency Check:** Modul terkait aktif di `organization_modules` dan seluruh dependensinya aktif.
5. **Permission Check:** Role milik membership dalam organisasi yang sama memiliki kode permission yang diminta.
6. **Branch / Resource Scope Check:** Jika `access_scope = 'assigned_branches'`, cabang/gudang target wajib ada di `branch_memberships`.
7. **Cross-Tenant Resource Ownership:** Seluruh ID referensi (`customer_id`, `warehouse_id`, `catalog_item_id`, `sale_id`) wajib milik `organization_id` aktif (double protection: service filter + composite FK DB).
8. **Business Validation & Atomic Transaction:** Validasi aturan bisnis (`SERVICE` tanpa stok, stok >= 0, idempotency key) lalu eksekusi dalam transaksi atomik + append-only audit log tersanitasi.

## 2. Risiko Keamanan Utama & Mitigasi
| Risiko | Dampak | Mitigasi Wajib |
|---|---|---|
| IDOR / Cross-tenant read-write | Kebocoran data antarperusahaan | Active tenant dari server + composite FK `(organization_id, id)` + return `404` untuk resource lintas tenant |
| Parameter tampering `organization_id` | Privilege escalation / tenant spoofing | Tolak `organization_id` dari client payload/header; selalu cocokkan dengan membership server |
| Bypass menu tersembunyi | Akses ke modul nonaktif | Enforcement `module_access` wajib di middleware/service backend |
| Privilege escalation Owner | Pengambilalihan organisasi | Role `OWNER` dilindungi; tidak dapat dihapus/diturunkan oleh anggota biasa |
| Race condition stok negatif | Data inventaris rusak | Transaksi InnoDB + `SELECT ... FOR UPDATE` + `CHECK (quantity >= 0)` |
| Token reset/undangan bocor | Account takeover | Simpan hanya hash SHA-256 token acak, expiry ketat, single-use, revocation |
| Log mengandung rahasia | Kebocoran kredensial | Allowlist/redaction otomatis pada `audit_logs.metadata_json` |
| SQL Injection / XSS | Kompromi DB / sesi | Prepared statements / ORM + escaping output + keamanan header HTTP |

## 3. Hardening Runtime Stage 2 Milestone 2
- **Startup Invariants (Production):** `assertProductionSecurityConfig()` (`src/server/security/runtimeConfig.ts`) dan `resolveCookieConfig()` (`src/server/security/cookies.ts`) menghentikan startup server jika pada mode `production`:
  - `SESSION_COOKIE_SECURE` disetel ke `false` (cookie sesi dan CSRF wajib `Secure` + prefiks `__Host-`).
  - `SECRET_KEY` kosong, kurang dari 32 karakter, atau masih menggunakan pola placeholder (`replace-with`, `changeme`, `default`, dll.).
- **Email Delivery Adapter (`src/server/security/emailAdapter.ts`):** Token verifikasi email dan reset password **tidak pernah** dikembalikan dalam response HTTP publik. Pengujian integrasi memakai `createInMemoryMailSink()`, pengembangan lokal memakai adapter aman `disabled` (tanpa mencatat token plaintext), sedangkan produksi mendukung webhook transaksional HTTPS-only (`MAIL_PROVIDER_WEBHOOK_URL` + `MAIL_PROVIDER_API_KEY`) atau konfigurasi SMTP tervalidasi (`MAIL_SERVER`, `MAIL_PORT`, `MAIL_DEFAULT_SENDER`).
- **Akun Pending/Unverified:** Endpoint `POST /api/organizations` mewajibkan sesi terautentikasi **sekaligus** status akun `active` dan `email_verified_at IS NOT NULL` (`403 EMAIL_NOT_VERIFIED`).
- **Batasan `MemoryRateLimiter` & Rencana Horizontal Scaling:** `MemoryRateLimiter` (`src/server/security/rateLimiter.ts`) menyimpan penghitung di memori proses tunggal (cukup untuk 1 instance). Sebelum deployment multi-instance/horizontal scaling, implementasi wajib diganti ke adapter `RateLimitStore` bersama (Redis atau tabel MySQL terindeks TTL).
- **Batas Append-Only `audit_logs` (Aplikasi + Database):**
  - *Level Aplikasi:* `src/server/modules/audit/auditService.ts` hanya mengekspor `writeAuditLog()` (insert-only, sanitasi otomatis `password`, `sessionToken`, `csrf`, `bearer`, `resetToken`, `api_key`) dan `listOrganizationAuditLogs()` (read-only per `organization_id`). Tidak ada endpoint `PUT`/`PATCH`/`DELETE` untuk `audit_logs`.
  - *Level Database (Produksi):* Akun database aplikasi produksi wajib dibatasi dengan prinsip least privilege khusus tabel audit:
    ```sql
    GRANT INSERT, SELECT ON bizflow_db.audit_logs TO 'bizflow_app'@'%';
    REVOKE UPDATE, DELETE ON bizflow_db.audit_logs FROM 'bizflow_app'@'%';
    ```

