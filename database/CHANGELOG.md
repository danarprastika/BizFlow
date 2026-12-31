# BizFlow Database Changelog

## v2.0 — 31 Desember 2026 (Target: MySQL 8.4 LTS)
**Status:** Disetujui — siap dieksekusi pada MySQL 8.4 LTS gate.  
**File:** `database/schema_mysql_v2.sql` + `database/migrations/0001_fix_referential_actions.sql`  
**Invarian terjaga:** **32 tabel**, **28 composite tenant foreign keys**, seluruh **`CHECK` constraints**, tidak ada tabel/relasi yang dihapus.

### Perubahan Aksi Referensial (6 Perubahan yang Disetujui)
| # | Tabel | Constraint | v1.0 | v2.0 | Alasan |
|---|---|---|---|---|---|
| 1 | `organization_members` | `fk_om_org_inviter` | `ON DELETE SET NULL` | `ON DELETE RESTRICT` | Mengatasi MySQL ERROR 1830 (`organization_id NOT NULL` pada composite FK) |
| 2 | `catalog_items` | `fk_ci_org_category` | `ON DELETE SET NULL` | `ON DELETE RESTRICT` | Mengatasi MySQL ERROR 1830 + konsisten soft-archive |
| 3 | `sales` | `fk_sales_org_customer` | `ON DELETE SET NULL` | `ON DELETE RESTRICT` | Mengatasi MySQL ERROR 1830 + jaga integritas histori transaksi |
| 4 | `audit_logs` | `fk_audit_org_member` | `ON DELETE SET NULL` | `ON DELETE RESTRICT` | Mengatasi MySQL ERROR 1830 + jaga integritas jejak audit |
| 5 | `audit_logs` | `fk_audit_org_branch` | `ON DELETE SET NULL` | `ON DELETE RESTRICT` | Mengatasi MySQL ERROR 1830 + jaga integritas jejak audit |
| 6 | `module_dependencies` | `fk_mod_dep_module` | `ON DELETE CASCADE` | `ON DELETE RESTRICT` | Mengatasi MySQL ERROR 3823 (`CHECK (module_id <> depends_on_module_id)` konflik `CASCADE`) |

### Pembaruan Sintaks Seed (Zero-Warning MySQL 8.4 LTS)
- `database/seed_business_types.sql`: mengganti `VALUES(col)` (deprecated sejak MySQL 8.0.20) dengan row alias `AS new_row`.
- `database/seed_modules.sql`: mengganti `VALUES(col)` dengan row alias `AS new_row` pada `modules`; mengganti `VALUES(col)` pada `business_type_module_presets` (query `INSERT ... SELECT`) menggunakan subquery derived table yang bebas deprecation warning di MySQL 8.4 LTS.
- `database/seed_permissions.sql`: mengganti `VALUES(col)` dengan row alias `AS new_row`.

## v1.0 — 31 Desember 2026 (Baseline Audit Tahap 1)
- Disimpan utuh sebagai arsip historis di `database/schema_mysql_v1.sql`.
- Menambahkan 5 tabel yang hilang pada spesifikasi asli (`module_dependencies`, `user_sessions`, `password_reset_tokens`, `email_verification_tokens`, `invitation_branches`) dan 28 composite tenant FKs.
