# BizFlow — Validated Database Schema & ERD (MySQL 8.0+ InnoDB)

Dokumen ini mendokumentasikan skema `database/schema_mysql_v1.sql` (32 tabel, 28 composite tenant foreign keys).

## Konvensi Wajib
- **Engine:** InnoDB (`utf8mb4` / `utf8mb4_0900_ai_ci`)
- **Primary Key:** `BIGINT UNSIGNED AUTO_INCREMENT`
- **Money:** `DECIMAL(18,2)` (dilarang `FLOAT`/`DOUBLE`)
- **Quantity:** `DECIMAL(18,3)`
- **Timestamps:** UTC `DATETIME(6)`, dikonversi ke `organizations.timezone` di layer presentasi
- **Soft Archive:** Gunakan `status = 'archived'`/`'inactive'` untuk master data yang memiliki histori transaksi
- **Null Normalization:** Normalisasi string kosong `""` menjadi `NULL` pada `catalog_items.code`, `organization_members.employee_code`, dan `sales.idempotency_key`

## Daftar Perbaikan dari Spesifikasi Asli
1. Menambahkan `UNIQUE KEY uq_<table>_org_id (organization_id, id)` pada tabel induk tenant agar seluruh relasi anak memakai **composite foreign keys**.
2. Menambahkan tabel: `module_dependencies`, `user_sessions`, `password_reset_tokens`, `email_verification_tokens`, dan `invitation_branches`.
3. Menambahkan kolom `currency_code`, `default_tax_rate`, dan `onboarding_step` pada `organizations`.
4. Menambahkan `CHECK` constraint:
   - `catalog_items`: `item_type <> 'SERVICE' OR track_inventory = 0`
   - `inventory_balances`: `quantity >= 0.000`
   - `sales` & `sale_items`: nilai moneter non-negatif, qty positif
   - `payments`: `amount > 0.00`
5. Menambahkan `VOID_REVERSAL` pada `stock_movements.movement_type`, `version` pada `sales`, dan `voided_at` / `voided_by_member_id` pada `payments`.

## Mermaid ERD (Diperbarui)

```mermaid
erDiagram
  users ||--o{ user_sessions : owns
  users ||--o{ password_reset_tokens : requests
  users ||--o{ email_verification_tokens : verifies
  users ||--o| platform_admins : elevated_to
  users ||--o{ organization_members : joins
  business_types ||--o{ organizations : classifies
  business_types ||--o{ business_type_module_presets : recommends
  modules ||--o{ business_type_module_presets : preset
  modules ||--o{ module_dependencies : requires
  organizations ||--o{ organization_modules : configures
  modules ||--o{ organization_modules : state
  organizations ||--o{ roles : owns
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : defines
  organizations ||--o{ organization_members : has
  roles ||--o{ organization_members : assigned
  organizations ||--o{ branches : owns
  branches ||--o{ warehouses : contains
  branches ||--o{ branch_memberships : scopes
  organization_members ||--o{ branch_memberships : assigned
  organizations ||--o{ organization_invitations : sends
  organization_invitations ||--o{ invitation_branches : restricts
  organizations ||--o{ catalog_categories : owns
  catalog_categories ||--o{ catalog_items : groups
  organizations ||--o{ customers : owns
  organizations ||--o{ suppliers : owns
  warehouses ||--o{ inventory_balances : stores
  catalog_items ||--o{ inventory_balances : counted
  warehouses ||--o{ stock_movements : tracks
  catalog_items ||--o{ stock_movements : moves
  sales ||--|{ sale_items : contains
  sales ||--o{ payments : receives
  organizations ||--o{ audit_logs : records
  organization_members ||--o{ notifications : receives
  platform_admins ||--o{ platform_audit_logs : logs
```
