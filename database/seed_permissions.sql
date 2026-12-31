-- =============================================================================
-- BizFlow SaaS — Seed Global Permission Catalogue (Idempotent, MySQL 8.4 LTS)
-- Uses row alias syntax (AS new_row) instead of deprecated VALUES(col).
-- Minimum version: MySQL 8.0.20+ (NOT MariaDB).
-- =============================================================================

INSERT INTO permissions (code, module_code, action, description)
VALUES
    -- Dashboard & Organization
    ('dashboard.view',          'DASHBOARD',     'view',        'Melihat dashboard workspace.'),
    ('organization.view',       'ORGANIZATION',  'view',        'Melihat profil organisasi.'),
    ('organization.update',     'ORGANIZATION',  'update',      'Mengubah profil dan pengaturan organisasi.'),
    ('modules.manage',          'SETTINGS',      'manage',      'Mengaktifkan atau menonaktifkan modul organisasi.'),
    -- Team & Access
    ('team.view',               'TEAM',          'view',        'Melihat daftar anggota dan undangan.'),
    ('team.invite',             'TEAM',          'invite',      'Mengirim dan mencabut undangan anggota.'),
    ('team.update_role',        'TEAM',          'update_role', 'Mengubah role dan cakupan cabang anggota.'),
    ('team.suspend',            'TEAM',          'suspend',     'Menonaktifkan atau mengaktifkan kembali anggota.'),
    ('branches.view',           'ORGANIZATION',  'view',        'Melihat daftar cabang.'),
    ('branches.manage',         'ORGANIZATION',  'manage',      'Membuat, mengubah, dan mengarsipkan cabang.'),
    -- Warehouses
    ('warehouses.view',         'WAREHOUSES',    'view',        'Melihat daftar gudang pada cabang.'),
    ('warehouses.manage',       'WAREHOUSES',    'manage',      'Membuat, mengubah, dan mengarsipkan gudang.'),
    -- Catalog
    ('catalog.view',            'CATALOG',       'view',        'Melihat kategori dan item katalog.'),
    ('catalog.create',          'CATALOG',       'create',      'Menambah kategori dan item katalog.'),
    ('catalog.update',          'CATALOG',       'update',      'Mengubah item katalog.'),
    ('catalog.archive',         'CATALOG',       'archive',     'Mengarsipkan item katalog.'),
    -- Customers & Suppliers
    ('customers.view',          'CUSTOMERS',     'view',        'Melihat data pelanggan.'),
    ('customers.manage',        'CUSTOMERS',     'manage',      'Membuat, mengubah, dan mengarsipkan pelanggan.'),
    ('suppliers.view',          'SUPPLIERS',     'view',        'Melihat data pemasok.'),
    ('suppliers.manage',        'SUPPLIERS',     'manage',      'Membuat, mengubah, dan mengarsipkan pemasok.'),
    -- Inventory
    ('inventory.view',          'INVENTORY',     'view',        'Melihat saldo dan riwayat mutasi stok.'),
    ('inventory.adjust',        'INVENTORY',     'adjust',      'Mencatat opening balance, in, out, dan adjustment stok.'),
    -- Sales & Finance
    ('sales.view',              'SALES',         'view',        'Melihat daftar dan detail penjualan.'),
    ('sales.create',            'SALES',         'create',      'Membuat draft dan mengonfirmasi penjualan.'),
    ('sales.void',              'SALES',         'void',        'Membatalkan (void) transaksi penjualan.'),
    ('payments.view',           'FINANCE',       'view',        'Melihat catatan pembayaran manual.'),
    ('payments.record',         'FINANCE',       'record',      'Mencatat atau membatalkan pembayaran manual.'),
    -- Reports, Audit & Notifications
    ('reports.sales.view',      'REPORTS',       'view',        'Melihat ringkasan laporan penjualan.'),
    ('reports.sales.export',    'REPORTS',       'export',      'Mengekspor laporan penjualan ke CSV.'),
    ('reports.finance.view',    'FINANCE',       'view',        'Melihat laporan ringkasan pembayaran.'),
    ('audit.view',              'AUDIT',         'view',        'Melihat log aktivitas sesuai scope.'),
    ('notifications.view',      'NOTIFICATIONS', 'view',        'Melihat notifikasi milik sendiri.')
AS new_row
ON DUPLICATE KEY UPDATE
    module_code = new_row.module_code,
    action      = new_row.action,
    description = new_row.description;
