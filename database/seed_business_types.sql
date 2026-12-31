-- =============================================================================
-- BizFlow SaaS — Seed Business Types (Idempotent, MySQL 8.4 LTS zero-warning)
-- Uses row alias syntax (AS new_row) instead of deprecated VALUES(col).
-- Minimum version: MySQL 8.0.20+ (NOT MariaDB).
-- =============================================================================

INSERT INTO business_types (code, name, description, is_active, sort_order)
VALUES
    ('RETAIL',        'Retail',                  'Toko fisik/online yang menjual produk jadi dengan pelacakan stok.', 1, 10),
    ('FNB',           'Food & Beverage (F&B)',   'Restoran, kafe, atau katering dengan stok bahan & pemasok.',       1, 20),
    ('DISTRIBUTOR',   'Distributor / Wholesale', 'Grosir dan distribusi barang dengan banyak gudang.',               1, 30),
    ('SERVICES',      'Professional Services',   'Konsultan, agensi, atau jasa tanpa inventaris fisik.',             1, 40),
    ('MANUFACTURING', 'Manufacturing',           'Produksi barang jadi dengan pemasok dan gudang bahan baku.',       1, 50),
    ('OTHER',         'Other Business',          'Jenis usaha lainnya dengan konfigurasi modul manual.',             1, 60)
AS new_row
ON DUPLICATE KEY UPDATE
    name        = new_row.name,
    description = new_row.description,
    is_active   = new_row.is_active,
    sort_order  = new_row.sort_order;
