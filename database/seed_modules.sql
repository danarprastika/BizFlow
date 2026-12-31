-- =============================================================================
-- BizFlow SaaS — Seed Modules, Dependencies & Business Type Presets
-- Target: MySQL 8.4 LTS (minimum MySQL 8.0.20+; NOT MariaDB)
-- Uses row alias syntax (AS new_row) instead of deprecated VALUES(col).
-- =============================================================================

INSERT INTO modules (code, name, description, scope, is_core, is_available, sort_order)
VALUES
    -- Core modules (always enabled per tenant)
    ('DASHBOARD',      'Dashboard',            'Ringkasan operasional adaptif sesuai modul aktif.', 'CORE',     1, 1, 10),
    ('ORGANIZATION',   'Organization Profile', 'Profil perusahaan, zona waktu, dan mata uang.',      'CORE',     1, 1, 20),
    ('TEAM',           'Team & Access',        'Anggota, undangan, role, dan cakupan cabang.',       'CORE',     1, 1, 30),
    ('NOTIFICATIONS',  'Notifications',        'Notifikasi in-app untuk event penting.',             'CORE',     1, 1, 40),
    ('AUDIT',          'Audit & Security',     'Log aktivitas bisnis dan keamanan append-only.',     'CORE',     1, 1, 50),
    ('SETTINGS',       'Settings',             'Konfigurasi modul dan preferensi workspace.',        'CORE',     1, 1, 60),
    -- MVP business modules
    ('CATALOG',        'Products & Services',  'Katalog produk fisik dan layanan generik.',          'BUSINESS', 0, 1, 110),
    ('CUSTOMERS',      'Customers',            'Data pelanggan dan informasi kontak.',               'BUSINESS', 0, 1, 120),
    ('SUPPLIERS',      'Suppliers',            'Data pemasok dan informasi kontak.',                 'BUSINESS', 0, 1, 130),
    ('WAREHOUSES',     'Warehouses',           'Gudang yang terikat ke cabang organisasi.',          'BUSINESS', 0, 1, 140),
    ('INVENTORY',      'Inventory',            'Saldo stok per gudang dan histori mutasi atomik.',   'BUSINESS', 0, 1, 150),
    ('SALES',          'Sales',                'Transaksi penjualan draft, confirm, dan void.',      'BUSINESS', 0, 1, 160),
    ('FINANCE',        'Finance (Basic)',      'Pencatatan pembayaran manual dan status bayar.',     'BUSINESS', 0, 1, 170),
    ('REPORTS',        'Reporting (CSV)',      'Ringkasan periode dan ekspor CSV aman.',             'BUSINESS', 0, 1, 180),
    -- Post-MVP modules (not activatable in MVP)
    ('PURCHASING',     'Purchasing',           'Purchase order dan penerimaan barang (Post-MVP).',   'BUSINESS', 0, 0, 210),
    ('PROJECTS',       'Projects & Tasks',     'Manajemen proyek dan tugas tim (Post-MVP).',         'BUSINESS', 0, 0, 220),
    ('WORKFLOWS',      'Workflow Approval',    'Alur persetujuan berjenjang (Post-MVP).',            'BUSINESS', 0, 0, 230),
    ('PRODUCTION',     'Production / MRP',     'BOM, produksi, dan quality control (Post-MVP).',     'BUSINESS', 0, 0, 240),
    ('SUBSCRIPTIONS',  'Subscription & Plans', 'Paket langganan dan billing SaaS (Post-MVP).',       'PLATFORM', 0, 0, 310),
    ('PLATFORM_ADMIN', 'Platform Admin',       'Administrasi tenant tingkat platform.',              'PLATFORM', 0, 1, 320)
AS new_row
ON DUPLICATE KEY UPDATE
    name         = new_row.name,
    description  = new_row.description,
    scope        = new_row.scope,
    is_core      = new_row.is_core,
    is_available = new_row.is_available,
    sort_order   = new_row.sort_order;

-- Explicit module dependency graph (4 required edges, idempotent via uq_module_deps)
INSERT INTO module_dependencies (module_id, depends_on_module_id, is_required)
SELECT m.id, d.id, 1
FROM modules m
JOIN modules d ON (
    (m.code = 'INVENTORY' AND d.code = 'CATALOG') OR
    (m.code = 'INVENTORY' AND d.code = 'WAREHOUSES') OR
    (m.code = 'SALES'     AND d.code = 'CATALOG') OR
    (m.code = 'FINANCE'   AND d.code = 'SALES')
)
ON DUPLICATE KEY UPDATE
    is_required = 1;

-- Business type presets (using derived source alias for zero deprecation warnings in MySQL 8.4)
INSERT INTO business_type_module_presets (business_type_id, module_id, default_enabled, sort_order)
SELECT src.business_type_id, src.module_id, src.default_enabled, src.sort_order
FROM (
    SELECT bt.id AS business_type_id, m.id AS module_id, 1 AS default_enabled, m.sort_order
    FROM business_types bt
    JOIN modules m ON (
        (bt.code = 'RETAIL'        AND m.code IN ('CATALOG','SALES','CUSTOMERS','WAREHOUSES','INVENTORY','REPORTS')) OR
        (bt.code = 'FNB'           AND m.code IN ('CATALOG','SALES','CUSTOMERS','SUPPLIERS','WAREHOUSES','INVENTORY','REPORTS')) OR
        (bt.code = 'DISTRIBUTOR'   AND m.code IN ('CATALOG','SALES','CUSTOMERS','SUPPLIERS','WAREHOUSES','INVENTORY','REPORTS')) OR
        (bt.code = 'SERVICES'      AND m.code IN ('CATALOG','SALES','CUSTOMERS','FINANCE','REPORTS')) OR
        (bt.code = 'MANUFACTURING' AND m.code IN ('CATALOG','SALES','CUSTOMERS','SUPPLIERS','WAREHOUSES','INVENTORY','REPORTS')) OR
        (bt.code = 'OTHER'         AND m.code IN ('CATALOG'))
    )
) AS src
ON DUPLICATE KEY UPDATE
    default_enabled = src.default_enabled,
    sort_order      = src.sort_order;
