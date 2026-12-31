---
title: "BIZFLOW"
subtitle: "Master Product & Technical Specification\nAdaptive Multi-Tenant Business Management SaaS"
author: "Product & Engineering Blueprint"
date: "21 Desember 2026"
lang: id-ID
---

**Dokumen:** Product Requirements Document (PRD), System Architecture, Database Design, Security Requirements, Delivery Plan, dan Master Prompt untuk AI Developer  
**Versi:** 1.0  
**Tanggal:** 21 Desember 2026  
**Target MVP:** 31 Desember 2026  
**Status:** Baseline spesifikasi untuk implementasi  
**Nama proyek:** BizFlow SaaS  
**Repository yang disarankan:** `bizflow-saas`

> **Visi produk:** One platform. Multiple businesses. Configured around the way each business works.

---

# Daftar Isi

1. Panduan Menggunakan Dokumen Ini
2. Executive Summary
3. Product Principles
4. Target Users, Personas, dan Business Types
5. Business Setup Wizard dan Adaptive Workspace
6. Functional Requirements
7. Architecture and Technology Decisions
8. Database Design
9. API and Route Design
10. Frontend and Navigation Requirements
11. Security Requirements
12. Non-Functional Requirements
13. Backup, Monitoring, and Operations
14. Testing Strategy and Acceptance Criteria
15. Scope Prioritization
16. Implementation Roadmap: 22-31 December 2026
17. Repository Structure
18. Environment and Deployment
19. Demo Scenario
20. Risks and Mitigations
21. Master Prompt untuk AI Developer
22. Final Definition of Success
23. Appendix A - Seed Module Catalogue
24. Appendix B - Suggested Default Role Matrix
25. Appendix C - Official Technical References

---

# Panduan Menggunakan Dokumen Ini

Dokumen ini adalah sumber acuan utama untuk AI coding agent atau tim developer yang membangun BizFlow. Jangan menganggap seluruh fitur yang tercantum harus selesai dalam MVP. Dokumen membedakan kebutuhan inti, kebutuhan operasional minimum, dan backlog pasca-MVP.

**Aturan untuk AI developer:**
1. Baca seluruh dokumen sebelum mengubah atau membuat kode.
2. Pertahankan keputusan arsitektur dan batasan multi-tenant yang ditetapkan di sini.
3. Implementasikan secara bertahap berdasarkan roadmap dan acceptance criteria.
4. Jangan membuat tombol atau halaman yang terlihat berfungsi tetapi belum terhubung ke backend.
5. Jangan menambahkan fitur di luar scope tanpa menjelaskan dampaknya terhadap jadwal dan arsitektur.
6. Jangan pernah mengorbankan tenant isolation, authorization, integritas transaksi, atau keamanan rahasia demi kecepatan.
7. Setelah setiap tahap, jalankan pengujian dan laporkan file yang dibuat/diubah, hasil tes, serta pekerjaan yang belum selesai.
8. Jika lingkungan hosting tidak diketahui, buat aplikasi yang berjalan secara lokal terlebih dahulu dan dokumentasikan kebutuhan deployment. Jangan mengklaim kompatibilitas hosting sebelum diverifikasi.

## Prioritas waktu

Tanggal acuan dokumen adalah **21 Desember 2026**. Target MVP adalah **31 Desember 2026**. Rentang implementasi realistis yang direncanakan adalah 22-31 Desember 2026. Karena target sangat agresif, fitur MVP harus dibatasi pada alur bisnis inti yang dapat diuji dari ujung ke ujung. Fitur lanjutan tetap dicatat sebagai backlog, bukan dipaksakan masuk rilis pertama.

---

# 1. Executive Summary

BizFlow adalah platform Business Management System (BMS) berbasis SaaS yang memungkinkan banyak perusahaan menggunakan satu aplikasi dengan workspace, data, pengguna, konfigurasi modul, dan aturan akses yang terpisah.

Perusahaan yang mendaftar tidak langsung diarahkan ke dashboard generik. Mereka melewati **Business Setup Wizard** untuk memilih jenis usaha, skala operasional, cabang awal, dan modul yang dibutuhkan. Sistem memberikan rekomendasi modul berdasarkan jenis usaha. Owner dapat menerima atau mengubah rekomendasi sebelum workspace dibuat.

Setelah workspace aktif, Owner dapat mengundang karyawan atau pihak eksternal, menetapkan role, membatasi akses cabang, memantau aktivitas bisnis, dan melihat laporan operasional. Menu dan endpoint hanya tersedia jika modul aktif serta pengguna memiliki permission yang sesuai.

BizFlow harus dapat melayani berbagai jenis usaha melalui fondasi generik yang dapat dikonfigurasi, tanpa memaksa seluruh perusahaan menggunakan fitur yang sama.

## 1.1 Tujuan produk

- Menyediakan satu platform untuk berbagai perusahaan dan jenis usaha.
- Memisahkan data perusahaan secara ketat dalam satu aplikasi multi-tenant.
- Mengurangi kompleksitas penggunaan melalui onboarding dan modul adaptif.
- Memungkinkan Owner mengelola karyawan, role, cabang, dan aktivitas.
- Menyediakan operasi bisnis dasar: katalog barang/layanan, pelanggan, pemasok, inventaris, penjualan, pembayaran, dan laporan.
- Menjadi fondasi yang dapat dikembangkan menuju SaaS komersial.
- Menyediakan lingkungan belajar web development, database, server, dan web security yang dapat diuji secara legal.

## 1.2 Bukan tujuan MVP

MVP bukan ERP enterprise lengkap. Versi pertama tidak wajib memiliki payroll, akuntansi double-entry penuh, manufaktur/MRP, POS offline, payment gateway, marketplace, aplikasi mobile native, microservices, Kubernetes, AI analytics, SSO, atau billing berulang otomatis.

---

# 2. Product Principles

1. **Adaptive by business:** jenis usaha memengaruhi rekomendasi modul dan konfigurasi awal.
2. **Modular by design:** modul dapat diaktifkan atau dinonaktifkan per organisasi.
3. **Multi-tenant by default:** setiap data bisnis dimiliki oleh organisasi tertentu.
4. **Secure by design:** autentikasi, otorisasi, tenant isolation, audit, dan validasi dibangun sejak awal.
5. **Role and scope aware:** akses ditentukan oleh organisasi, modul, permission, cabang, dan resource.
6. **One identity, multiple workspaces:** satu akun pengguna dapat tergabung dalam beberapa organisasi dengan role berbeda.
7. **Operationally responsible:** backup, restore, logging, dan pengelolaan error merupakan bagian dari produk.
8. **Incremental delivery:** fitur hanya dinyatakan selesai jika backend, UI, database, dan tesnya bekerja.
9. **Data ownership:** organisasi dapat mengakses dan mengekspor data bisnisnya sesuai hak dan kebijakan.
10. **No false functionality:** jangan menampilkan fungsi aktif yang belum diimplementasikan.

---

# 3. Target Users, Personas, dan Business Types

## 3.1 Persona utama

| Persona | Kebutuhan | Kemampuan umum |
|---|---|---|
| Platform Super Admin | Mengelola tenant, status platform, dukungan, dan kesehatan sistem | Platform-level access |
| Organization Owner | Mengelola seluruh workspace, anggota, modul, cabang, dan data perusahaan | Full organization control |
| Organization Admin | Mengelola konfigurasi dan anggota sesuai delegasi | Administrative permissions |
| Manager | Mengelola operasional tim/cabang | Operational permissions |
| Supervisor | Memantau tim dan menyetujui tindakan tertentu | Limited management permissions |
| Staff | Melakukan pekerjaan operasional | Task-specific permissions |
| Accountant | Melihat dan mengelola data pembayaran/laporan keuangan yang diizinkan | Finance permissions |
| Auditor | Memeriksa data dan histori tanpa mengubahnya | Read-only permissions |
| Viewer / External Observer | Memantau informasi tertentu | Restricted read-only access |

Jabatan organisasi dan role sistem harus dipisahkan. Contoh: `job_title = Head of Operations`, sedangkan `role = MANAGER`.

## 3.2 Jenis usaha yang didukung

MVP menyediakan pilihan awal:

1. Retail
2. Food & Beverage (F&B)
3. Distributor / Wholesale
4. Professional Services
5. Manufacturing
6. Other Business

Satu organisasi memilih satu **primary business type** untuk rekomendasi awal. Dukungan kebutuhan lintas sektor dilakukan dengan mengaktifkan modul tambahan. Tahap berikutnya dapat menambahkan multiple business profiles atau business units jika benar-benar dibutuhkan.

## 3.3 Skala usaha

Pilihan skala:

- Micro
- Small
- Medium
- Enterprise

Nilai skala digunakan untuk personalisasi onboarding, rekomendasi, dan analitik. Pada MVP, skala tidak boleh menjadi pembatas teknis tersembunyi. Batas pengguna/cabang berdasarkan paket langganan masuk fitur subscription pada tahap berikutnya.

---

# 4. Business Setup Wizard dan Adaptive Workspace

## 4.1 Alur onboarding

1. Pengunjung memilih Sign Up.
2. Pengguna memasukkan email, password, dan nama.
3. Sistem memverifikasi email jika layanan email telah dikonfigurasi. Untuk development, gunakan mail catcher atau mode lokal; jangan menampilkan undangan/tautan publik yang tidak aman.
4. Pengguna membuat organisasi: nama, slug, negara, zona waktu, dan deskripsi opsional.
5. Pengguna memilih primary business type.
6. Pengguna memilih business scale.
7. Sistem mengambil preset modul untuk jenis usaha tersebut.
8. Owner meninjau rekomendasi, mengaktifkan/menonaktifkan modul opsional, dan membaca modul yang saling bergantung.
9. Owner membuat cabang utama. Gudang dibuat jika modul Inventory/Warehouse digunakan.
10. Sistem membuat Organization Owner, role default, module configuration, branch, dan onboarding completion dalam satu transaction atau rangkaian transaction yang dapat dipulihkan.
11. Pengguna masuk ke dashboard adaptif.

## 4.2 Persyaratan onboarding

- Wizard memiliki indikator langkah dan dapat menyimpan progres.
- Jika pengguna keluar sebelum selesai, status onboarding disimpan dan pengguna dapat melanjutkan.
- Core modules tidak dapat dinonaktifkan.
- Modul yang belum tersedia untuk MVP harus ditandai Coming Soon atau tidak ditawarkan sebagai modul yang bisa diaktifkan.
- Rekomendasi bukan batasan permanen. Owner dapat mengubah konfigurasi melalui Settings.
- Perubahan business type di kemudian hari tidak boleh menghapus data atau mematikan modul secara otomatis tanpa konfirmasi.
- Jika modul A bergantung pada modul B, sistem harus mencegah aktivasi A tanpa B atau menawarkan aktivasi dependensi.

## 4.3 Modul inti dan opsional

**Core modules (selalu aktif):**
- Dashboard
- Organization Profile
- Team & Access Management
- Notifications (minimal in-app)
- Audit & Security Basics
- Settings

**Business modules:**
- Catalog (Products & Services)
- Sales
- Customers
- Suppliers
- Inventory
- Warehouses
- Purchasing
- Finance
- Projects & Tasks
- Production
- Reporting & Analytics

**Platform modules:**
- Platform Administration
- Subscription & Plan Management
- Support Management
- System Monitoring

## 4.4 Rekomendasi modul per jenis usaha

| Jenis usaha | Rekomendasi awal (modul MVP) | Rekomendasi lanjutan (belum aktif di MVP) |
|---|---|---|
| Retail | Dashboard, Team, Catalog, Sales, Customers, Inventory, Reports | Warehouses lanjutan, Purchasing, Projects & Tasks |
| Food & Beverage | Dashboard, Team, Catalog, Sales, Customers, Inventory, Suppliers, Reports | Purchasing, recipe/ingredient management, kitchen operations |
| Distributor / Wholesale | Dashboard, Team, Catalog, Sales, Customers, Suppliers, Inventory, Warehouses, Reports | Purchasing, delivery/logistics, multi-warehouse transfer |
| Professional Services | Dashboard, Team, Catalog (services), Sales, Customers, Finance basic, Reports | Projects & Tasks, time tracking, contracts |
| Manufacturing | Dashboard, Team, Catalog, Sales, Customers, Suppliers, Inventory, Warehouses, Reports | Purchasing, production, BOM/MRP, quality control |
| Other Business | Dashboard, Team, Catalog, konfigurasi Sales/Customers sesuai kebutuhan | Modul tambahan dipilih Owner; rekomendasi dapat diperluas kemudian |

Semua rekomendasi hanya berupa preset awal. Modul yang belum tersedia untuk MVP harus ditandai Coming Soon atau disembunyikan dari pilihan aktivasi. Owner tetap dapat menyesuaikan modul yang tersedia sesuai kebutuhan bisnis.

## 4.5 Module configuration behavior

- `modules` menyimpan katalog modul platform.
- `business_type_module_presets` menyimpan rekomendasi default.
- `organization_modules` menyimpan status aktivasi aktual milik organisasi.
- Modul tidak aktif harus hilang dari navigasi dan endpoint bisnisnya harus menolak akses.
- Menonaktifkan modul tidak menghapus data historis.
- Mengaktifkan kembali modul mengembalikan akses terhadap data yang ada, sesuai permission.
- Modul core selalu aktif.
- Subscription entitlements kelak dapat membatasi aktivasi, tetapi bukan bagian billing MVP.

**Penting:** menyembunyikan menu bukan kontrol keamanan. Setiap endpoint tetap memeriksa status modul pada server.

---

# 5. Functional Requirements

## 5.1 Authentication and Account Management

### MVP
- Registrasi akun pengguna.
- Login dan logout.
- Password hashing yang kuat.
- Session management.
- Verifikasi email jika SMTP tersedia.
- Lupa password/reset password dengan token acak, hashed at rest, sekali pakai, dan memiliki expiry.
- Logout/revoke session saat akun dinonaktifkan atau password direset.
- Cookie produksi: Secure, HttpOnly, dan SameSite yang sesuai.

### Post-MVP
- Multi-factor authentication (MFA).
- SSO/OAuth perusahaan.
- Device/session management lebih lengkap.
- Login risk detection dan account recovery lanjutan.

## 5.2 Organization and Multi-Workspace Management

### MVP
- Membuat organisasi.
- Mengelola profil organisasi.
- Mengatur primary business type, scale, negara, dan timezone.
- Menampilkan organisasi yang diikuti pengguna.
- Berpindah workspace tanpa logout.
- Memverifikasi membership setiap kali workspace dipilih.
- Mengatur status organisasi: active, suspended, archived.

### Post-MVP
- Organisasi induk dan anak.
- Konsolidasi beberapa perusahaan.
- Pengelolaan legal entity yang lebih kompleks.

## 5.3 Team & Workforce Management

### MVP
- Owner/Admin berizin dapat mengundang anggota melalui email.
- Data anggota: nama, email, member type, job title, department, employee code (opsional), role, dan cabang.
- Status keanggotaan: invited, active, suspended, removed.
- Daftar anggota dan pencarian/filter dasar.
- Mengubah role dan cakupan cabang.
- Menonaktifkan anggota dan mencabut akses.
- Pengguna dapat bergabung ke beberapa organisasi dengan role berbeda.
- Undangan harus kedaluwarsa, hanya dapat digunakan sekali, dan dapat dicabut.
- Token undangan disimpan dalam bentuk hash.

Jenis anggota:
- Employee
- Contractor / Freelancer
- External Observer

### Post-MVP
- Departemen dan struktur reporting line yang lebih lengkap.
- Custom role builder.
- Approval untuk perubahan role sensitif.
- Employee lifecycle dan HRIS.

## 5.4 Roles, Permissions, and Access Scope

MVP menyediakan role default:
- OWNER
- ADMIN
- MANAGER
- SUPERVISOR
- STAFF
- ACCOUNTANT
- AUDITOR
- VIEWER

Owner tidak boleh dihapus atau diturunkan role-nya oleh anggota biasa. Kepemilikan organisasi harus memiliki proses transfer yang aman.

Permission disimpan sebagai kode yang terstruktur, misalnya:
- `catalog.view`
- `catalog.create`
- `catalog.update`
- `catalog.archive`
- `sales.view`
- `sales.create`
- `sales.void`
- `inventory.view`
- `inventory.adjust`
- `team.invite`
- `team.update_role`
- `reports.finance.view`
- `audit.view`
- `organization.update`

Pemeriksaan akses wajib memvalidasi empat hal:
1. User terautentikasi.
2. User memiliki membership aktif pada organization yang diminta.
3. Modul terkait aktif untuk organization tersebut.
4. Membership memiliki permission dan resource scope yang sesuai.

### Post-MVP
- Role custom per organisasi.
- Permission matrix visual.
- Approval untuk role dengan hak sensitif.

## 5.5 Branch and Warehouse Management

### MVP
- CRUD cabang.
- Setiap cabang milik tepat satu organisasi.
- Cabang memiliki kode unik dalam organisasi.
- Membership dapat memiliki akses semua cabang atau hanya cabang yang ditugaskan.
- Warehouse dapat dikaitkan dengan cabang.
- User hanya boleh mengakses data dari cabang yang termasuk dalam scope-nya.

### Post-MVP
- Hierarki area/wilayah.
- Transfer stok antargudang.
- Konsolidasi laporan cabang.
- Approval lintas cabang.

## 5.6 Catalog: Physical Products and Services

Gunakan konsep generik `catalog_items`, bukan tabel `products` saja.

Field minimum:
- id
- organization_id
- category_id (nullable)
- code / sku (unik per organisasi jika diisi)
- name
- description
- item_type: PHYSICAL_PRODUCT atau SERVICE
- unit_of_measure
- unit_price
- track_inventory
- status
- created_at / updated_at

Aturan:
- Service tidak boleh memiliki inventory tracking.
- Physical product dapat menggunakan inventory tracking.
- Harga transaksi harus disalin sebagai snapshot ke detail transaksi sehingga perubahan harga katalog tidak mengubah transaksi lama.
- Item yang telah digunakan dalam transaksi tidak dihapus permanen; gunakan archive/inactive.

### MVP
CRUD kategori dan catalog items, pencarian, filter, status aktif/nonaktif.

### Post-MVP
Variasi produk, barcode, bundle, pricing tiers, multi-currency, service packages.

## 5.7 Customer and Supplier Management

### MVP
- CRUD pelanggan.
- CRUD pemasok.
- Informasi kontak dasar.
- Data dimiliki organisasi.
- Search/filter.
- Soft archive.

### Post-MVP
- Segmentasi pelanggan.
- Riwayat komunikasi/CRM.
- Evaluasi supplier.
- Credit limits dan payment terms.

## 5.8 Inventory Management

### MVP
- Inventory hanya berlaku untuk catalog item dengan `track_inventory = true`.
- Stok per warehouse.
- Opening balance, stock in, stock out, adjustment, dan sale deduction.
- Inventory balance menyimpan stok terkini.
- Stock movement menyimpan histori perubahan.
- Stok tidak boleh negatif kecuali kebijakan khusus kelak ditambahkan.
- Update balance dan movement harus berada dalam satu database transaction.
- Gunakan row locking atau strategi concurrency yang setara saat mengurangi stok.

### Post-MVP
- Stock opname.
- Transfer antar-gudang.
- Batch/lot/serial number.
- Expiry date.
- Reorder automation.
- BOM dan production inventory.

## 5.9 Sales and Payment Management

### MVP
- Membuat transaksi penjualan.
- Menambahkan beberapa catalog items dalam transaksi.
- Menghitung subtotal, diskon, pajak jika konfigurasi dasar tersedia, dan grand total.
- Memilih customer (opsional).
- Menetapkan branch dan warehouse bila inventory item terlibat.
- Status transaksi minimal: DRAFT, CONFIRMED, VOID.
- Status pembayaran minimal: UNPAID, PARTIALLY_PAID, PAID.
- Mencatat pembayaran manual: cash, bank transfer, atau metode yang dikonfigurasi.
- Mengurangi stok hanya saat transaksi dikonfirmasi, bukan saat draft.
- Void/retur harus memiliki aturan pembalikan stok dan pencatatan historis.
- Gunakan database transaction dan idempotency protection untuk mencegah transaksi ganda.

### Post-MVP
- Payment gateway.
- Invoice PDF lengkap.
- Sales returns/refunds workflow penuh.
- Recurring invoices.
- Multi-currency dan multi-tax jurisdiction.

## 5.10 Finance (Basic)

### MVP
- Payment records yang terkait transaksi.
- Catatan status pembayaran.
- Ringkasan penjualan dan pembayaran.
- Ekspor transaksi CSV.

### Post-MVP
- Expense management lengkap.
- Accounts receivable/payable.
- Cash flow.
- Chart of accounts.
- Double-entry accounting.
- Tax reporting dan integrasi akuntansi.

Jangan mengklaim MVP sebagai software akuntansi penuh.

## 5.11 Dashboard and Reporting

### MVP
- Dashboard berdasarkan modul aktif dan permission.
- Ringkasan penjualan periode berjalan.
- Jumlah catalog items.
- Ringkasan stok jika Inventory aktif.
- Transaksi terbaru.
- Aktivitas terbaru yang boleh dilihat user.
- Filter periode dan cabang dasar.
- Ekspor CSV untuk data yang diizinkan.

### Post-MVP
- Excel/PDF export lanjutan.
- Custom report builder.
- Scheduled reports.
- KPI lintas perusahaan.
- Advanced analytics.

## 5.12 Activity Monitoring and Audit Logs

### MVP
Catat aktivitas bisnis dan keamanan penting, misalnya:
- Login berhasil/gagal.
- Undangan anggota dibuat/diterima/dicabut.
- Role dan branch scope berubah.
- Catalog item dibuat/diubah/diarsipkan.
- Stock movement dibuat.
- Sale dibuat/dikonfirmasi/void.
- Akses endpoint ditolak karena permission atau tenant scope.
- Organization settings berubah.

Owner dan role yang diizinkan dapat melihat activity log sesuai cakupan organisasi/cabang.

Audit logs bersifat append-only dari aplikasi. Jangan mencatat password, token, session cookie, secret, atau data kartu pembayaran.

Monitoring hanya mencatat aktivitas dalam aplikasi BizFlow. Jangan membuat fitur spyware, keylogger, screen recording, atau pemantauan perangkat pribadi karyawan.

### Post-MVP
- Anomaly detection.
- Retention policies lanjutan.
- Export audit log.
- Tamper-evident logging.

## 5.13 Notification Center

### MVP
- Notifikasi in-app untuk undangan, perubahan role, stok minimum, transaksi, dan aktivitas penting.
- Notifikasi memiliki status read/unread.
- User hanya dapat membaca notifikasi miliknya.
- Email notification dapat diaktifkan jika SMTP dikonfigurasi.

### Post-MVP
- Preference per event.
- Digest dan scheduled notifications.
- Push notifications.
- Integrasi WhatsApp/Slack/Teams melalui provider yang sah.

## 5.14 Task and Workflow Management

### Post-MVP
- Membuat tugas dan menetapkan assignee.
- Due date, priority, status, komentar, dan lampiran.
- Manager memantau penyelesaian tugas.
- Approval workflows: request, approver, step, status, decision, audit trail.
- Modul harus dapat diaktifkan per organization.

## 5.15 Platform Administration

### MVP minimal
- Area administrasi khusus platform, terpisah dari tenant workspace.
- Daftar organisasi dan status.
- Mencari organisasi.
- Menangguhkan/mengaktifkan organisasi dengan alasan dan audit log.
- Melihat metadata penggunaan dasar tanpa membuka isi bisnis kecuali ada prosedur dukungan yang sah.
- Akses platform admin tidak boleh diberikan melalui role organisasi.

### Post-MVP
- Support tickets.
- Tenant usage analytics.
- Subscription admin.
- Feature flags.
- Impersonation hanya jika benar-benar dibutuhkan, dengan persetujuan, banner yang jelas, audit trail, dan pembatasan ketat.

## 5.16 Subscription and Plan Management

### Post-MVP
- Paket Starter, Growth, Enterprise.
- Batas jumlah member, cabang, storage, dan fitur.
- Trial, active, past_due, cancelled, expired states.
- Billing history dan payment provider.
- Webhook signature verification dan idempotency.

MVP boleh menyiapkan konsep entitlement/service interface, tetapi tidak perlu mengimplementasikan recurring billing atau payment gateway.

## 5.17 Data Governance and Privacy

### MVP
- Data tenant tidak boleh tercampur.
- User dapat melihat informasi akun dan organisasi yang diikutinya.
- Sediakan prosedur ekspor data bisnis dasar melalui CSV.
- Sediakan kebijakan privasi/penggunaan monitoring yang menjelaskan audit aktivitas bisnis.
- Sediakan proses manual terkontrol untuk permintaan penghapusan akun atau organisasi.
- Jangan menghapus catatan transaksi yang wajib dipertahankan tanpa mempertimbangkan ketentuan hukum dan kebutuhan audit.

### Post-MVP
- Self-service data export.
- Configurable retention.
- Data deletion workflow dan legal hold.
- Consent/preferences management yang lebih lengkap.

---

# 6. Architecture and Technology Decisions

## 6.1 Architecture style

Gunakan **Modular Monolith + Shared Database + Shared Schema Multi-Tenancy**.

Alasan:
- Tepat untuk MVP yang dikerjakan oleh satu developer/AI coding agent.
- Lebih sederhana untuk deployment dan transaksi database.
- Batas modul tetap jelas.
- Dapat dipisah menjadi service terpisah kelak jika ada kebutuhan terukur.

Jangan gunakan microservices, Kubernetes, event streaming infrastructure, atau distributed transactions pada MVP.

## 6.2 Technology stack

| Layer | Teknologi |
|---|---|
| Frontend | Server-rendered HTML5, Bootstrap 5, Vanilla JavaScript |
| Backend | Python + Flask |
| Application pattern | Flask Application Factory + Blueprints |
| ORM | SQLAlchemy 2.x |
| Database | MySQL 8.0+ atau versi stabil yang didukung host |
| Migration | Flask-Migrate / Alembic |
| Authentication | Flask-Login atau mekanisme session Flask yang tepat |
| Forms / CSRF | Flask-WTF atau proteksi CSRF setara |
| Password hashing | Argon2id melalui library terawat |
| Testing | pytest |
| Version control | Git + GitHub |
| Production interface | WSGI server/runtime yang didukung hosting |
| Deployment | Shared hosting kompatibel Flask atau VPS bila shared hosting tidak memadai |

AI developer wajib mengunci versi dependency setelah diuji. Jangan menggunakan dependency tanpa versi tetap dalam release produksi.

## 6.3 Architecture flow

```text
Browser
  -> HTTPS / Web Server
  -> WSGI Runtime
  -> Flask Application
      -> Authentication
      -> Active Workspace Resolution
      -> Tenant Membership Check
      -> Module Activation Check
      -> Role Permission Check
      -> Branch / Resource Scope Check
      -> Feature Blueprint / Service
      -> SQLAlchemy
  -> MySQL (InnoDB)
```

## 6.4 Server-side access decision

Setiap request yang mengakses data bisnis wajib melewati urutan:

1. Authentication: apakah user login?
2. Workspace: organisasi mana yang sedang aktif?
3. Membership: apakah user adalah anggota aktif organisasi itu?
4. Module: apakah modul terkait aktif?
5. Permission: apakah role memiliki permission yang diperlukan?
6. Resource scope: apakah cabang/warehouse/resource berada dalam cakupan user?
7. Business validation: apakah operasi valid secara bisnis?
8. Database transaction: apakah perubahan dapat dilakukan secara konsisten?

Active organization ID harus berasal dari membership yang diverifikasi di server. Jangan mempercayai `organization_id` yang dikirim begitu saja dari hidden field, query string, header, atau request body.

## 6.5 Multi-tenant strategy

- Satu database bersama.
- Satu schema bersama.
- Tabel bisnis tenant-scoped memiliki `organization_id`.
- Unique key untuk kode bisnis biasanya menggunakan kombinasi `(organization_id, code)`.
- Relasi tenant-scoped menggunakan composite unique keys dan composite foreign keys jika sesuai.
- Semua query tenant-scoped harus melalui repository/service yang menerapkan tenant filter.
- Jangan mengandalkan filter di UI.
- Jangan mengandalkan URL obscurity.
- Tes otomatis wajib mencoba akses silang tenant untuk read, update, delete, dan export.

---

# 7. Database Design

## 7.1 Database conventions

- Database name development: `bizflow_db`.
- Engine: InnoDB.
- Charset: `utf8mb4`.
- Primary key: BIGINT UNSIGNED auto increment atau strategi ID yang konsisten.
- Monetary fields: DECIMAL(18,2), bukan FLOAT.
- Quantity: DECIMAL(18,3) atau presisi sesuai kebutuhan unit.
- Timestamps disimpan konsisten dalam UTC; tampilkan sesuai timezone organization.
- Tabel tenant-scoped menyertakan `organization_id`.
- Gunakan `created_at`, `updated_at` jika relevan.
- Gunakan status/archive daripada hard-delete untuk data transaksi.

## 7.2 Core entity groups

**Identity and tenant:**
- users
- organizations
- organization_members
- organization_invitations

**Authorization:**
- roles
- permissions
- role_permissions
- branch_memberships
- platform_admins

**Business setup:**
- business_types
- modules
- business_type_module_presets
- organization_modules
- module_dependencies (bila dependency modul diperlukan)

**Organization structure:**
- branches
- warehouses

**Catalog and counterparties:**
- catalog_categories
- catalog_items
- customers
- suppliers

**Operations:**
- inventory_balances
- stock_movements
- sales
- sale_items
- payments

**Security and experience:**
- audit_logs
- notifications
- platform_audit_logs

**Post-MVP candidates:**
- tasks
- task_assignments
- task_comments
- approval_requests
- approval_steps
- plans
- subscriptions
- subscription_events
- expenses
- invoices
- invoice_items
- sales_returns
- files / attachments metadata

## 7.3 Core data dictionary

### users

| Column | Type | Notes |
|---|---|---|
| id | BIGINT PK | Global user identity |
| email | VARCHAR(255) UNIQUE | Normalized lowercase email |
| password_hash | VARCHAR(255) | Argon2id hash |
| full_name | VARCHAR(150) | Display name |
| status | VARCHAR(20) | active, pending, disabled |
| email_verified_at | DATETIME NULL | Verification timestamp |
| created_at | DATETIME | UTC |
| updated_at | DATETIME | UTC |

### organizations

| Column | Type | Notes |
|---|---|---|
| id | BIGINT PK | Tenant ID |
| name | VARCHAR(150) | Organization name |
| slug | VARCHAR(100) UNIQUE | Workspace slug |
| primary_business_type_id | BIGINT FK | Primary industry |
| business_scale | VARCHAR(20) | micro/small/medium/enterprise |
| country_code | CHAR(2) | ISO country code |
| timezone | VARCHAR(64) | IANA timezone |
| status | VARCHAR(20) | active/suspended/archived |
| onboarding_completed_at | DATETIME NULL | Onboarding completion |
| created_by_user_id | BIGINT FK | Initial creator |
| created_at | DATETIME | UTC |

### organization_members

| Column | Type | Notes |
|---|---|---|
| id | BIGINT PK | Membership ID |
| organization_id | BIGINT FK | Tenant |
| user_id | BIGINT FK | Global user |
| role_id | BIGINT FK | Organization role |
| member_type | VARCHAR(30) | employee/contractor/external_observer |
| employee_code | VARCHAR(50) NULL | Unique per organization if populated |
| job_title | VARCHAR(100) NULL | Human job title |
| department | VARCHAR(100) NULL | Department |
| access_scope | VARCHAR(30) | all_branches/assigned_branches |
| status | VARCHAR(20) | invited/active/suspended/removed |
| invited_by_member_id | BIGINT NULL | Inviter membership |
| joined_at | DATETIME NULL | Accepted date |
| last_login_at | DATETIME NULL | Last successful login |
| created_at | DATETIME | UTC |

Constraints: UNIQUE `(organization_id, user_id)`; provide unique `(organization_id, id)` for composite references.

### roles

Roles are organization-scoped. Create seeded default role records for each organization. This avoids mixing platform administration roles with tenant roles.

| Column | Type | Notes |
|---|---|---|
| id | BIGINT PK | Role ID |
| organization_id | BIGINT FK | Owning tenant |
| code | VARCHAR(50) | OWNER, ADMIN, MANAGER, etc. |
| name | VARCHAR(100) | Display name |
| is_system | BOOLEAN | Default protected role |
| description | TEXT NULL | Role description |

Constraint: UNIQUE `(organization_id, code)`.

### permissions and role_permissions

`permissions`: global permission catalogue with unique `code`, `module_code`, `action`, `description`.  
`role_permissions`: organization_id, role_id, permission_id, created_at; composite relation ensures role belongs to same tenant.

### organization_invitations

| Column | Type | Notes |
|---|---|---|
| id | BIGINT PK | Invitation ID |
| organization_id | BIGINT FK | Target tenant |
| email | VARCHAR(255) | Invited address |
| role_id | BIGINT FK | Assigned role |
| member_type | VARCHAR(30) | Member type |
| invitation_token_hash | VARCHAR(255) UNIQUE | Hashed one-time token |
| status | VARCHAR(20) | pending/accepted/expired/revoked |
| invited_by_member_id | BIGINT FK | Inviter |
| expires_at | DATETIME | Expiration |
| accepted_at | DATETIME NULL | Acceptance time |
| created_at | DATETIME | UTC |

The invitation acceptance flow must verify token hash, email match, status, expiry, and organization status before creating membership.

### business_types

`id`, `code` UNIQUE, `name`, `description`, `is_active`, `sort_order`.

### modules

`id`, `code` UNIQUE, `name`, `description`, `is_core`, `is_available`, `sort_order`.

### business_type_module_presets

`id`, `business_type_id`, `module_id`, `default_enabled`, `sort_order`; UNIQUE `(business_type_id, module_id)`.

### organization_modules

`id`, `organization_id`, `module_id`, `is_enabled`, `settings_json`, `enabled_at`, `disabled_at`; UNIQUE `(organization_id, module_id)`.

### branches and warehouses

`branches`: id, organization_id, code, name, address, status, timestamps; UNIQUE `(organization_id, code)`.  
`warehouses`: id, organization_id, branch_id, code, name, status; UNIQUE `(organization_id, code)`; composite FK ensures branch belongs to same tenant.

### branch_memberships

`id`, `organization_id`, `branch_id`, `member_id`, `created_at`; UNIQUE `(organization_id, branch_id, member_id)`. Composite references enforce same tenant.

### catalog_categories and catalog_items

`catalog_categories`: id, organization_id, name, description, status; UNIQUE `(organization_id, name)` where supported or application-enforced normalized uniqueness.  
`catalog_items`: id, organization_id, category_id, code, name, description, item_type, unit_of_measure, unit_price DECIMAL(18,2), track_inventory BOOLEAN, status, timestamps. UNIQUE `(organization_id, code)` where code is not null.

Rules: SERVICE must have `track_inventory = false`; PHYSICAL_PRODUCT may enable or disable inventory tracking.

### customers and suppliers

Tenant-scoped tables with id, organization_id, name, email, phone, address, notes, status, timestamps. Keep sensitive data minimal and access-controlled.

### inventory_balances

`id`, `organization_id`, `warehouse_id`, `catalog_item_id`, `quantity DECIMAL(18,3)`, `updated_at`; UNIQUE `(organization_id, warehouse_id, catalog_item_id)`. Only track_inventory items may have balances.

### stock_movements

`id`, `organization_id`, `warehouse_id`, `catalog_item_id`, `member_id`, `movement_type`, `quantity`, `reference_type`, `reference_id`, `note`, `created_at`. Movement types include OPENING, IN, OUT, ADJUSTMENT, SALE, RETURN. Do not update/delete historical movement rows through normal UI.

### sales

`id`, `organization_id`, `branch_id`, `warehouse_id NULL`, `customer_id NULL`, `created_by_member_id`, `sale_number`, `status`, `payment_status`, `subtotal`, `discount_total`, `tax_total`, `grand_total`, `idempotency_key`, `created_at`, `confirmed_at`, `voided_at`. Unique `(organization_id, sale_number)` and idempotency key per organization.

### sale_items

`id`, `organization_id`, `sale_id`, `catalog_item_id`, `item_name_snapshot`, `item_code_snapshot`, `quantity`, `unit_price`, `discount_amount`, `tax_amount`, `subtotal`. Snapshot values preserve historical transaction details.

### payments

`id`, `organization_id`, `sale_id`, `payment_method`, `amount`, `status`, `reference_number`, `recorded_by_member_id`, `paid_at`, `created_at`. MVP supports manually recorded payments; no payment gateway.

### audit_logs

`id`, `organization_id`, `member_id NULL`, `branch_id NULL`, `action`, `entity_type`, `entity_id`, `result`, `request_id`, `ip_address NULL`, `metadata_json`, `created_at`. Append-only from application logic. Sanitize metadata.

### notifications

`id`, `organization_id`, `recipient_member_id`, `type`, `title`, `body`, `link_path NULL`, `read_at NULL`, `created_at`. Recipient access must be enforced.

### platform_admins and platform_audit_logs

Platform admin identities and actions are outside tenant roles. Platform-level operations require separate authentication/authorization and audit logs.

## 7.4 ERD overview

```mermaid
erDiagram
  USERS ||--o{ ORGANIZATION_MEMBERS : joins
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
  ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : sends
  ROLES ||--o{ ORGANIZATION_MEMBERS : assigned
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
  BUSINESS_TYPES ||--o{ ORGANIZATIONS : classifies
  BUSINESS_TYPES ||--o{ BUSINESS_TYPE_MODULE_PRESETS : recommends
  MODULES ||--o{ BUSINESS_TYPE_MODULE_PRESETS : preset
  ORGANIZATIONS ||--o{ ORGANIZATION_MODULES : configures
  MODULES ||--o{ ORGANIZATION_MODULES : activated
  ORGANIZATIONS ||--o{ BRANCHES : owns
  BRANCHES ||--o{ WAREHOUSES : contains
  ORGANIZATION_MEMBERS ||--o{ BRANCH_MEMBERSHIPS : assigned
  BRANCHES ||--o{ BRANCH_MEMBERSHIPS : scoped
  ORGANIZATIONS ||--o{ CATALOG_ITEMS : owns
  CATALOG_CATEGORIES ||--o{ CATALOG_ITEMS : groups
  ORGANIZATIONS ||--o{ CUSTOMERS : owns
  ORGANIZATIONS ||--o{ SUPPLIERS : owns
  WAREHOUSES ||--o{ INVENTORY_BALANCES : stores
  CATALOG_ITEMS ||--o{ INVENTORY_BALANCES : counted
  CATALOG_ITEMS ||--o{ STOCK_MOVEMENTS : moves
  SALES ||--|{ SALE_ITEMS : contains
  SALES ||--o{ PAYMENTS : receives
  ORGANIZATIONS ||--o{ AUDIT_LOGS : records
  ORGANIZATION_MEMBERS ||--o{ AUDIT_LOGS : performs
  ORGANIZATION_MEMBERS ||--o{ NOTIFICATIONS : receives
```

ERD ini adalah gambaran relasi tingkat domain. Implementasi harus menambahkan PK, unique constraints, indexes, dan composite foreign keys tenant-aware. Jangan hanya menyalin diagram tanpa menerapkan constraint.

## 7.5 Database transaction rules

Penjualan yang mengurangi stok harus atomic:
1. Begin transaction.
2. Validasi tenant, permission, branch, module, dan item.
3. Lock row inventory balance yang relevan.
4. Validasi ketersediaan stok.
5. Insert sales dan sale_items.
6. Insert payment jika dibayar.
7. Update inventory balance.
8. Insert stock movements.
9. Insert audit log.
10. Commit.

Jika salah satu langkah gagal, rollback seluruh transaksi. Gunakan idempotency key untuk mencegah permintaan ulang menghasilkan transaksi ganda.

---

# 8. API and Route Design

MVP dapat menggunakan Flask server-rendered routes. Jika JSON endpoints diperlukan untuk interaksi frontend, gunakan pola konsisten dan tenant-aware.

Contoh route inventory endpoint:

| Method | Route | Fungsi | Permission |
|---|---|---|---|
| GET | `/workspace/<slug>/dashboard` | Dashboard workspace | dashboard.view |
| GET/POST | `/workspace/<slug>/team` | Daftar/tambah undangan | team.view / team.invite |
| POST | `/workspace/<slug>/invitations` | Buat undangan | team.invite |
| POST | `/invitations/accept/<token>` | Terima undangan | Authenticated/verified |
| GET/POST | `/workspace/<slug>/catalog` | Daftar/buat item | catalog.view/create |
| POST | `/workspace/<slug>/inventory/movements` | Catat stok | inventory.adjust |
| POST | `/workspace/<slug>/sales` | Buat transaksi | sales.create |
| GET | `/workspace/<slug>/reports/sales.csv` | Ekspor laporan | reports.sales.export |
| GET | `/workspace/<slug>/settings/modules` | Konfigurasi modul | modules.manage |

Jangan menganggap slug workspace sebagai otorisasi. Setiap route tetap harus memverifikasi membership dan tenant scope.

## 8.1 Response and error conventions

- 400: input tidak valid.
- 401: belum terautentikasi.
- 403: tidak memiliki izin atau modul tidak aktif.
- 404: resource tidak ditemukan atau tidak boleh diungkap lintas tenant.
- 409: konflik state/unique key/idempotency.
- 422: business validation gagal.
- 500: error internal tanpa detail sensitif ke pengguna.

Gunakan pesan error aman untuk pengguna dan log teknis terkontrol untuk developer.

---

# 9. Frontend and Navigation Requirements

## 9.1 Public pages

- Landing page.
- Sign up.
- Login.
- Forgot/reset password.
- Invitation acceptance.
- Basic terms/privacy pages atau placeholder yang jelas untuk dilengkapi.

## 9.2 Onboarding pages

- Organization details.
- Business type selection.
- Business scale selection.
- Module recommendations and configuration.
- Initial branch/warehouse setup.
- Completion screen.

## 9.3 Workspace pages

- Dashboard.
- Workspace switcher.
- Team management.
- Branches.
- Catalog.
- Customers.
- Suppliers.
- Inventory (only if enabled).
- Sales.
- Payments.
- Reports.
- Notifications.
- Activity log.
- Settings and module configuration.

## 9.4 UI behavior

- Sidebar hanya menampilkan modul aktif dan yang diizinkan.
- Halaman langsung yang dimasukkan melalui URL tetap dilindungi backend.
- Semua tabel memiliki empty state, loading state, error state, dan pagination dasar bila relevan.
- Form memiliki server-side validation; client-side validation hanya untuk UX.
- Desain responsif untuk desktop dan mobile browser.
- Aksesibilitas dasar: label form, focus state, keyboard navigation, kontras, dan semantic HTML.
- Jangan gunakan data dummy sebagai dashboard produksi. Seed data hanya untuk development/demo dan harus diberi label.

---

# 10. Security Requirements

## 10.1 Authentication

- Password disimpan menggunakan Argon2id atau password hashing scheme kuat yang terawat.
- Jangan simpan plaintext password.
- Rate limit login dan reset password.
- Verifikasi email sebelum menerima undangan sensitif jika email service tersedia.
- Session ID harus diganti setelah login/privilege change yang relevan.
- Logout dan account suspension harus mencabut akses sesi.

## 10.2 Authorization

- Deny by default.
- Least privilege.
- Server-side permission check pada setiap request.
- Tenant isolation diuji untuk read/update/delete/export.
- Branch scope diuji pada setiap endpoint yang mengakses resource cabang.
- Modul nonaktif harus menolak endpoint server-side.
- Owner protection dan ownership transfer flow harus aman.

## 10.3 Web security

- HTTPS pada production.
- CSRF protection untuk request yang mengubah state.
- SQL parameterization/ORM; jangan merangkai SQL dari input pengguna.
- Output escaping untuk mencegah XSS.
- Validasi input di server.
- Secure cookies: Secure, HttpOnly, SameSite sesuai kebutuhan.
- Security headers dasar, misalnya Content-Security-Policy yang sesuai, X-Content-Type-Options, Referrer-Policy, dan frame protection.
- Upload file (jika ada) dibatasi tipe, ukuran, nama, dan lokasi penyimpanan; jangan jalankan file upload sebagai kode.
- Jangan tampilkan stack trace, query SQL, secret, atau path internal kepada user.

## 10.4 Secrets and configuration

- Secret key, database password, SMTP credentials, dan API keys disimpan di environment/secrets manager.
- `.env` tidak boleh masuk Git.
- Sediakan `.env.example` tanpa rahasia.
- Rotasi secret bila terekspos.
- Production dan development memakai database terpisah.

## 10.5 Audit and privacy

- Audit logs tidak merekam password, reset token, invitation token, session cookie, atau rahasia.
- Dokumentasikan data yang direkam dan tujuan monitoring.
- Monitoring hanya untuk aktivitas dalam aplikasi BizFlow.
- Terapkan akses minimum terhadap data karyawan, pelanggan, pemasok, dan keuangan.
- Sediakan kebijakan retensi dan prosedur permintaan data.

## 10.6 Authorized security testing

Semua pengujian keamanan harus dilakukan pada aplikasi milik sendiri, development environment, staging yang diotorisasi, atau target yang secara eksplisit memiliki izin. Jangan sengaja menaruh endpoint rentan pada domain publik. Latihan SQL Injection atau exploit lain menggunakan salinan lokal yang sengaja rentan dan terisolasi, bukan production.

---

# 11. Non-Functional Requirements

| Area | Requirement MVP |
|---|---|
| Reliability | Aplikasi tidak boleh menganggap operasi database berhasil sebelum commit |
| Data integrity | Foreign key, unique constraints, transaction, validation |
| Tenant isolation | Semua operasi tenant-scoped dibatasi server-side |
| Performance | Pagination dan index untuk query utama; jangan memuat seluruh tabel tanpa batas |
| Maintainability | Modular code, service layer, migration, README |
| Compatibility | Browser modern; mobile responsive |
| Timezone | Simpan UTC, tampilkan timezone organisasi |
| Localization | Siapkan struktur string agar bahasa dapat ditambah kemudian; MVP dapat memakai Bahasa Indonesia atau English secara konsisten |
| Observability | Health endpoint, structured application logs, request ID |
| Backup | Backup database dan prosedur restore yang diuji |
| Accessibility | Label, keyboard navigation, focus, semantic structure |
| Scalability | Modular monolith; ukur sebelum optimasi/infrastruktur kompleks |

---

# 12. Backup, Monitoring, and Operations

## 12.1 Backup and restore

MVP wajib memiliki:
- Prosedur backup database yang terdokumentasi.
- Backup sebelum perubahan schema/production release.
- Salinan backup tidak disimpan hanya di server yang sama jika tersedia opsi penyimpanan terpisah.
- Prosedur restore yang diuji pada database non-production.
- Penentuan siapa yang dapat menjalankan dan mengakses backup.

Jangan mengklaim backup otomatis jika belum ada scheduler dan verifikasi hasil.

## 12.2 Monitoring and logging

MVP minimum:
- `/health` atau health check yang tidak membocorkan konfigurasi rahasia.
- Log aplikasi dan error terstruktur.
- Request/correlation ID.
- Peringatan ketika koneksi database gagal.
- Log untuk operasi kritis.

Post-MVP: error tracking provider, metrics, uptime monitor, alert routing, tracing.

## 12.3 Production readiness checklist

- Debug mode OFF.
- HTTPS aktif.
- Production secret dikonfigurasi.
- DB user memakai privilege minimum.
- Tidak ada kredensial di repository.
- Dependency versions dikunci.
- Migration diuji.
- Backup dan restore diuji.
- Smoke test berhasil.
- Error page aman.
- Admin routes tidak terbuka bagi tenant biasa.
- Sample/demo credentials tidak aktif pada production.

---

# 13. Testing Strategy and Acceptance Criteria

## 13.1 Testing layers

1. Unit tests: validators, calculation, permissions, service logic.
2. Integration tests: Flask + test database + SQLAlchemy.
3. Tenant isolation tests: dua organisasi terpisah.
4. Authorization tests: role, permission, branch scope, module state.
5. Business flow tests: onboarding sampai penjualan.
6. Regression tests: fitur lama tetap berjalan setelah perubahan.
7. Deployment smoke tests: production health, login, dashboard, transaksi demo.

## 13.2 Minimum tenant isolation test

Seed Company A dan Company B dengan user, branch, catalog item, customer, dan sales terpisah.

Tes wajib:
- User A tidak dapat membaca item B.
- User A tidak dapat mengubah item B walaupun mengetahui ID.
- User A tidak dapat menghapus item B.
- User A tidak dapat mengekspor data B.
- User A tidak dapat menggunakan customer/warehouse/branch B pada transaksi A.
- Mengganti slug atau organization ID di URL/request tidak memberikan akses.

Hasil yang diharapkan adalah 403 atau 404 yang aman sesuai kebijakan, tanpa mengungkap isi resource tenant lain.

## 13.3 MVP acceptance checklist

### Platform and onboarding
- [ ] User dapat membuat akun dan organisasi.
- [ ] User memilih business type dan business scale.
- [ ] Sistem menyajikan modul rekomendasi.
- [ ] Owner dapat menyesuaikan modul.
- [ ] Wizard dapat dilanjutkan jika belum selesai.
- [ ] Modul aktif tersimpan per organisasi.
- [ ] Dashboard hanya menampilkan modul aktif.

### Team and access
- [ ] Owner dapat mengundang anggota.
- [ ] Undangan aman, memiliki expiry, dan one-time use.
- [ ] Anggota dapat menerima undangan.
- [ ] Role default bekerja.
- [ ] Branch scope bekerja.
- [ ] Owner dapat menonaktifkan anggota.
- [ ] Pengguna dapat tergabung di lebih dari satu organisasi.

### Business operations
- [ ] Organization dapat membuat branch.
- [ ] Catalog mendukung physical product dan service.
- [ ] Customer dan supplier dapat dikelola.
- [ ] Inventory hanya digunakan untuk item yang track_inventory.
- [ ] Stock movement dan balance konsisten.
- [ ] Sales dapat dibuat dan dikonfirmasi.
- [ ] Pembayaran manual dapat dicatat.
- [ ] Sales dan stock update atomic.

### Monitoring and reporting
- [ ] Dashboard membaca data aktual.
- [ ] Aktivitas penting tercatat.
- [ ] In-app notifications berfungsi untuk event MVP.
- [ ] CSV export mematuhi tenant dan permission scope.

### Operations and security
- [ ] CSRF protection aktif.
- [ ] SQL Injection prevention menggunakan parameterized queries/ORM.
- [ ] Session cookies memiliki atribut produksi.
- [ ] Tenant isolation tests lulus.
- [ ] Role and branch authorization tests lulus.
- [ ] Health check berfungsi.
- [ ] Backup dan restore procedure diuji.
- [ ] Production deployment menggunakan HTTPS dan konfigurasi aman.

---

# 14. Scope Prioritization

## P0 - Required for MVP by 31 December 2026

- Flask modular monolith.
- MySQL database and migrations.
- Authentication: register, login, logout, password hashing.
- Organization registration and multi-tenant model.
- Business Setup Wizard: type, scale, module presets, module selection.
- Workspace switcher for accounts with multiple memberships (basic).
- Team invitation and membership management (secure flow; SMTP if available).
- Default roles and permissions.
- Branch access scope (basic).
- Catalog items for physical products/services.
- Customers and suppliers.
- Basic inventory and stock movements.
- Basic sales and manual payment recording.
- Adaptive dashboard and navigation.
- Audit log for critical activities.
- Basic in-app notifications.
- Basic CSV reports.
- Platform admin minimal tenant status management.
- Tenant/permission/security tests.
- Health check, basic logging, backup/restore documentation.
- Git repository, README, domain/hosting deployment if provider supports Flask.

## P1 - Build only if P0 is stable and deadline allows

- Email verification and password reset via SMTP.
- More complete invitation email templates.
- More dashboard filters.
- Basic finance expense records.
- More detailed notification preferences.
- Additional platform admin overview.

## P2 - Post-MVP

- Subscription plans, billing, payment gateway.
- Custom role builder.
- MFA/SSO.
- Task and project management.
- Workflow approval engine.
- Full finance/accounting and invoices/receivables/payables.
- F&B recipes and ingredient consumption.
- Distributor procurement and delivery management.
- Manufacturing production/MRP/BOM.
- Advanced branch consolidation.
- File/document management.
- Advanced analytics, scheduled reports, Excel/PDF export.
- Integrations, API keys, webhooks.
- Observability platform, advanced anomaly detection.
- Mobile native application.
- Microservices or advanced cloud orchestration only when justified.

**Release rule:** P0 must pass acceptance tests before declaring MVP complete. P1/P2 items must not block release unless they are required for a safe and honest production deployment.

---

# 15. Implementation Roadmap: 22-31 December 2026

Jadwal ini adalah target sprint yang agresif. AI developer harus melaporkan risiko keterlambatan, tidak boleh menyembunyikan fitur yang belum selesai.

| Tanggal | Fokus | Output / Gate |
|---|---|---|
| 22 Des | Repo, environment, Flask factory, MySQL, migrations, base layout | App starts and DB connection succeeds |
| 23 Des | Users, organizations, memberships, roles, permissions, tenant context | Tenant model and authorization tests pass |
| 24 Des | Business Setup Wizard, business types, module presets, organization_modules, dashboard navigation | Onboarding creates configured workspace |
| 25 Des | Team invitations, role assignment, branch management, workspace switching | Owner can add members and assign scope |
| 26 Des | Catalog items, categories, customers, suppliers | Basic business records work |
| 27 Des | Inventory balances, stock movements, sales, payments | End-to-end stock/sales transaction works atomically |
| 28 Des | Dashboard, audit logs, notifications, CSV reporting, platform admin minimum | Main operational experience integrated |
| 29 Des | Tenant isolation, permission, CSRF, session, validation, regression tests | Security and functional test gate |
| 30 Des | Hosting compatibility check, production DB, Git deploy, domain, HTTPS, backup | Production smoke test passes |
| 31 Des | Bug fixes, docs, demo data, README, handover | MVP documented and demonstrated |

Jika hosting yang tersedia tidak mendukung Flask, deployment ke shared hosting tidak boleh dipaksakan. Gunakan alternatif VPS atau hosting aplikasi yang mendukung Python WSGI dan dokumentasikan perubahan biaya serta konfigurasi.

---

# 16. Repository Structure

```text
bizflow-saas/
├── app/
│   ├── __init__.py              # Application factory
│   ├── extensions.py            # SQLAlchemy, Migrate, Login, CSRF
│   ├── config.py
│   ├── core/
│   │   ├── auth.py
│   │   ├── tenant.py
│   │   ├── permissions.py
│   │   ├── module_access.py
│   │   ├── branch_scope.py
│   │   ├── audit.py
│   │   ├── security.py
│   │   ├── validators.py
│   │   └── errors.py
│   ├── models/
│   │   ├── user.py
│   │   ├── organization.py
│   │   ├── membership.py
│   │   ├── role.py
│   │   ├── permission.py
│   │   ├── invitation.py
│   │   ├── business_type.py
│   │   ├── module.py
│   │   ├── branch.py
│   │   ├── catalog.py
│   │   ├── customer.py
│   │   ├── supplier.py
│   │   ├── inventory.py
│   │   ├── sales.py
│   │   ├── payment.py
│   │   ├── audit.py
│   │   └── notification.py
│   ├── services/
│   │   ├── onboarding_service.py
│   │   ├── invitation_service.py
│   │   ├── organization_service.py
│   │   ├── inventory_service.py
│   │   ├── sales_service.py
│   │   └── report_service.py
│   ├── modules/
│   │   ├── auth/
│   │   ├── onboarding/
│   │   ├── workspace/
│   │   ├── team/
│   │   ├── branches/
│   │   ├── catalog/
│   │   ├── customers/
│   │   ├── suppliers/
│   │   ├── inventory/
│   │   ├── sales/
│   │   ├── reports/
│   │   ├── notifications/
│   │   ├── audit/
│   │   └── platform_admin/
│   ├── templates/
│   │   ├── layouts/
│   │   ├── auth/
│   │   ├── onboarding/
│   │   ├── workspace/
│   │   ├── team/
│   │   ├── catalog/
│   │   ├── inventory/
│   │   ├── sales/
│   │   └── reports/
│   └── static/
│       ├── css/
│       ├── js/
│       └── images/
├── migrations/
├── tests/
│   ├── conftest.py
│   ├── test_auth.py
│   ├── test_tenant_isolation.py
│   ├── test_permissions.py
│   ├── test_module_access.py
│   ├── test_branch_scope.py
│   ├── test_onboarding.py
│   ├── test_invitations.py
│   ├── test_inventory.py
│   └── test_sales.py
├── database/
│   ├── seed_business_types.sql
│   ├── seed_modules.sql
│   └── seed_permissions.sql
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_ERD.md
│   ├── SECURITY.md
│   ├── DEPLOYMENT.md
│   └── USER_GUIDE.md
├── scripts/
│   ├── backup_database.sh
│   └── restore_database.sh
├── .env.example
├── .gitignore
├── requirements.txt
├── run.py
└── README.md
```

Struktur ini adalah target. AI boleh menyesuaikan bila ada alasan teknis, tetapi harus mempertahankan pemisahan domain dan keamanan tenant.

---

# 17. Environment and Deployment

## 17.1 Environment variables

Contoh `.env.example` tanpa rahasia:

```env
FLASK_CONFIG=development
SECRET_KEY=replace-with-generated-secret
DATABASE_URL=mysql+pymysql://user:password@localhost/bizflow_db
SESSION_COOKIE_SECURE=False
SESSION_COOKIE_HTTPONLY=True
SESSION_COOKIE_SAMESITE=Lax
APP_TIMEZONE=Asia/Jakarta
MAIL_SERVER=
MAIL_PORT=587
MAIL_USE_TLS=True
MAIL_USERNAME=
MAIL_PASSWORD=
MAIL_DEFAULT_SENDER=
```

Pada production, `SESSION_COOKIE_SECURE=True`, debug OFF, secret key acak, dan semua kredensial diberikan melalui environment/secrets configuration.

## 17.2 Hosting compatibility gate

Sebelum membeli shared hosting, verifikasi secara tertulis:
- Python runtime yang sesuai.
- WSGI/Passenger atau runtime setara.
- Kemampuan install dependency Python.
- MySQL dan akses dari aplikasi.
- Environment variables.
- Git deployment/SSH jika diperlukan.
- SSL certificate/HTTPS.
- Cron jobs untuk backup jika ditawarkan.

Jangan mengasumsikan shared hosting PHP dapat menjalankan Flask hanya karena menyediakan MySQL.

## 17.3 Deployment steps

1. Siapkan production database dan user dengan privilege minimum.
2. Deploy source code melalui Git atau prosedur hosting.
3. Install dependency yang sudah dikunci.
4. Set environment variables.
5. Jalankan migrations.
6. Jalankan seed data yang memang dibutuhkan.
7. Konfigurasikan WSGI entry point.
8. Hubungkan domain dan HTTPS.
9. Jalankan smoke test.
10. Ambil backup pertama dan uji restore pada database terpisah.

---

# 18. Demo Scenario

Gunakan minimal dua tenant untuk membuktikan multi-tenancy.

**Company A - Retail Nusantara**
- Business type: Retail.
- Modules: Dashboard, Team, Catalog, Sales, Customers, Inventory, Suppliers.
- Branches: Jakarta, Bekasi.
- Members: Owner, Manager Jakarta, Staff Bekasi, Accountant.
- Products: laptop, keyboard, mouse.

**Company B - Konsultan Cakra**
- Business type: Professional Services.
- Modules: Dashboard, Team, Catalog, Sales, Customers, Projects/Tasks (jika kelak tersedia), Finance basic.
- Members: Owner, Consultant, Accountant, Auditor.
- Catalog: consultation, audit service, training.
- Inventory: disabled.

Demo harus membuktikan:
1. Kedua perusahaan memakai platform yang sama.
2. Dashboard dan menu berbeda sesuai modul.
3. Company A dapat mengelola stok fisik.
4. Company B dapat mengelola layanan tanpa stok.
5. Karyawan menerima role dan cabang sesuai undangan.
6. User Company A tidak dapat mengakses data Company B.
7. Auditor hanya dapat membaca data yang diizinkan.
8. Aktivitas penting masuk audit log.

---

# 19. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Hosting tidak mendukung Flask | Deployment gagal | Verifikasi dukungan sebelum membeli; siapkan VPS/host alternatif |
| Tenant filter terlewat | Kebocoran data | Shared tenant context, repository/service filters, integration tests |
| Role terlalu sederhana | Akses berlebihan | Permission catalogue dan branch scope |
| Transaksi stok race condition | Stok tidak konsisten | Database transaction, row locking, concurrency tests |
| Scope terlalu besar | MVP terlambat | Kunci P0, pindahkan P2 ke backlog |
| Email SMTP tidak tersedia | Undangan tidak terkirim | Adapter email, development mail catcher, fallback manual aman hanya untuk admin/testing |
| Backup tidak bisa dipulihkan | Kehilangan data | Uji restore berkala |
| Dashboard memakai angka statis | Informasi menyesatkan | Semua KPI berasal dari query data aktual |
| Secret masuk Git | Kompromi sistem | `.gitignore`, secret scanning, rotasi secret |
| Fitur hanya disembunyikan di UI | Unauthorized access | Server-side module and permission checks |

---

# 20. Master Prompt untuk AI Developer

Bagian ini dapat disalin dan diberikan kepada AI coding agent bersama dokumen ini.

## MASTER PROMPT

Anda bertindak sebagai Principal Software Architect, Senior Full-Stack Engineer, Database Engineer, dan Application Security Engineer. Tugas Anda adalah membangun aplikasi **BizFlow**, sebuah Adaptive Multi-Tenant Business Management SaaS, berdasarkan seluruh spesifikasi dalam dokumen ini.

### A. Misi

Bangun aplikasi yang benar-benar dapat dijalankan, bukan hanya mockup, landing page, atau kumpulan file kode yang belum terintegrasi. Aplikasi harus memungkinkan banyak organisasi menggunakan satu platform dengan pemisahan data yang ketat, onboarding berdasarkan jenis usaha, konfigurasi modul, manajemen anggota, role dan branch access, serta operasi bisnis dasar.

### B. Stack wajib

- Python + Flask.
- Flask Application Factory dan Blueprints.
- SQLAlchemy 2.x.
- MySQL dengan InnoDB.
- Flask-Migrate/Alembic.
- Server-rendered HTML, Bootstrap 5, Vanilla JavaScript.
- Password hashing menggunakan Argon2id atau pilihan terawat yang setara.
- pytest.
- Git.

Jangan mengganti stack tanpa menjelaskan alasan teknis dan meminta persetujuan. Jangan menggunakan SQLite sebagai database aplikasi utama. SQLite boleh dipakai hanya jika ada alasan khusus untuk unit test terisolasi, tetapi integration test wajib memakai MySQL-compatible test database.

### C. Keputusan arsitektur yang tidak boleh dilanggar

1. Gunakan modular monolith.
2. Gunakan shared database/shared schema multi-tenancy.
3. Setiap data bisnis tenant-scoped harus terikat pada `organization_id`.
4. User identity bersifat global; membership bersifat per organisasi.
5. Satu user dapat mempunyai beberapa workspace dan role berbeda.
6. Role perusahaan terpisah dari platform Super Admin.
7. Business Setup Wizard menentukan primary business type, scale, dan recommended modules.
8. `organization_modules` menjadi sumber status aktivasi modul aktual.
9. Sidebar dinamis tidak menggantikan pemeriksaan module access di server.
10. Setiap request memeriksa authentication, membership, module state, permission, dan resource scope.
11. Cabang dan gudang wajib berada dalam tenant yang sama.
12. Inventory dan sales transaction harus atomic.
13. Gunakan database constraints, indexes, migrations, dan parameterized queries.
14. Jangan pernah memasukkan secret ke Git.
15. Jangan membuat endpoint rentan yang dapat dieksploitasi pada production.

### D. Cara bekerja

Kerjakan secara berurutan. Jangan membuat seluruh kode dalam satu jawaban besar tanpa pengujian.

**Tahap 1 - Repository and environment**
- Periksa lingkungan kerja.
- Buat repository structure.
- Buat virtual environment dan dependency lock.
- Buat konfigurasi environment.
- Implementasikan Flask factory, extensions, health check, dan koneksi MySQL.
- Tambahkan README awal.
- Jalankan smoke test.

**Tahap 2 - Tenant and identity foundation**
- Buat model users, organizations, organization_members, roles, permissions, role_permissions.
- Buat seed roles dan permissions.
- Buat authentication dan active workspace selection.
- Implementasikan tenant context dan authorization helpers.
- Tulis tes lintas tenant sebelum melanjutkan.

**Tahap 3 - Business onboarding and module configuration**
- Buat business_types, modules, business_type_module_presets, organization_modules.
- Buat onboarding wizard.
- Buat rekomendasi modul berdasarkan jenis usaha.
- Buat module activation/deactivation.
- Pastikan backend menolak endpoint modul yang nonaktif.

**Tahap 4 - Team and branch access**
- Buat invitations dengan token hash, expiry, revocation, dan single use.
- Buat organization member management.
- Implementasikan role default dan permission.
- Implementasikan branch memberships/access scope.
- Buat workspace switcher.
- Buat audit trail perubahan akses.

**Tahap 5 - Core business operations**
- Buat catalog categories dan catalog items untuk physical product/service.
- Buat customers dan suppliers.
- Buat branches dan warehouses.
- Buat inventory balances dan stock movements.
- Buat sales, sale_items, payments.
- Pastikan stok dan sales update atomic.

**Tahap 6 - Dashboard, monitoring, and reports**
- Buat dashboard dari data aktual.
- Buat in-app notifications dasar.
- Buat audit/activity views.
- Buat CSV export dengan tenant filter dan permission checks.
- Buat platform admin minimal yang terpisah dari tenant.

**Tahap 7 - Security and quality**
- Tambahkan CSRF, secure session, validation, safe error handling, security headers.
- Jalankan tenant isolation tests, permission tests, branch scope tests, module access tests, inventory and sales tests.
- Perbaiki setiap kegagalan sebelum deployment.

**Tahap 8 - Deployment and handover**
- Verifikasi dukungan hosting.
- Siapkan production config.
- Jalankan migrations.
- Deploy dengan WSGI production runtime.
- Aktifkan domain dan HTTPS.
- Uji backup dan restore.
- Lengkapi README dan docs.
- Buat demo dua organisasi.

### E. Output pada setiap tahap

Setelah setiap tahap, laporkan:
1. Ringkasan yang selesai.
2. Daftar file baru dan file yang diubah.
3. Migration/database changes.
4. Perintah yang dapat dijalankan.
5. Hasil test (jumlah lulus/gagal).
6. Risiko atau pekerjaan yang belum selesai.
7. Langkah tahap berikutnya.

Jangan mengklaim tes lulus jika tidak benar-benar dijalankan. Jangan mengklaim deployment sukses tanpa bukti aplikasi dapat diakses dan smoke test berhasil.

### F. Standar kode

- Type hints untuk service logic yang relevan.
- Error handling eksplisit.
- Hindari giant route functions.
- Pisahkan route, service, model, dan validation.
- Gunakan database transaction pada operasi multi-tabel.
- Gunakan pagination untuk tabel data.
- Jangan membuat N+1 query yang tidak perlu.
- Gunakan UTC untuk penyimpanan waktu.
- Gunakan soft delete/archive untuk data master yang memiliki histori transaksi.
- Sertakan migration dan seed data.
- Semua fitur yang tampil di UI harus benar-benar berfungsi.

### G. Definition of Done

Sebuah fitur dianggap selesai hanya jika:
- Database/model telah dibuat melalui migration.
- Backend logic berjalan.
- Authorization dan tenant scope diterapkan.
- UI terhubung ke backend.
- Input divalidasi di server.
- Success dan error states ditangani.
- Tes relevan lulus.
- Dokumentasi diperbarui.

### H. Scope control

Prioritaskan P0 dalam Bagian 14. Jangan mulai subscription billing, full accounting, workflow engine, manufacturing, atau microservices sebelum MVP P0 selesai dan diuji. Jika waktu tidak cukup, laporkan dengan jujur dan berikan status partial; jangan menghapus tes keamanan atau membuat fitur palsu hanya demi mengejar tanggal.

### I. Security and testing ethics

Semua pengujian keamanan hanya dilakukan pada sistem BizFlow yang dimiliki atau secara eksplisit diotorisasi. Production harus tetap aman. Pengujian eksploitasi yang memerlukan aplikasi rentan dilakukan pada salinan lokal terisolasi.

**Mulai sekarang dengan Tahap 1. Sebelum menulis banyak kode, tampilkan rencana file dan langkah pertama yang akan dibuat. Setelah implementasi Tahap 1, jalankan tes dan laporkan hasilnya.**

---

# 21. Final Definition of Success

BizFlow MVP dinyatakan siap didemonstrasikan jika:

- Dua organisasi dapat mendaftar dan menggunakan platform yang sama.
- Setiap organisasi memilih jenis usaha dan mendapatkan workspace sesuai konfigurasi modul.
- Owner dapat mengundang anggota dan menetapkan role serta cakupan cabang.
- Satu user dapat bergabung ke beberapa workspace.
- Perusahaan retail dapat mengelola produk fisik dan stok.
- Perusahaan jasa dapat mengelola layanan tanpa inventory.
- Penjualan dan pembayaran dasar dapat dicatat.
- Dashboard menampilkan data aktual.
- Aktivitas penting tercatat dan dapat dipantau sesuai permission.
- Tenant isolation tests lulus.
- Aplikasi berjalan pada environment production yang kompatibel, menggunakan HTTPS.
- Backup dan restore procedure tersedia dan telah diuji.
- Source code, migration, README, dan dokumentasi lengkap tersedia di repository.

**Keberhasilan bukan diukur dari banyaknya menu, melainkan dari alur bisnis yang benar-benar berjalan, integritas data, keamanan antar-tenant, dan kemampuan aplikasi untuk dikembangkan.**

---

# Appendix A - Seed Module Catalogue

| Code | Name | Core | MVP availability |
|---|---|:---:|:---:|
| DASHBOARD | Dashboard | Yes | Yes |
| ORGANIZATION | Organization Profile | Yes | Yes |
| TEAM | Team & Access | Yes | Yes |
| NOTIFICATIONS | Notifications | Yes | Yes |
| AUDIT | Audit & Security | Yes | Yes |
| CATALOG | Products & Services | No | Yes |
| SALES | Sales | No | Yes |
| CUSTOMERS | Customers | No | Yes |
| SUPPLIERS | Suppliers | No | Yes |
| INVENTORY | Inventory | No | Yes |
| WAREHOUSES | Warehouses | No | Basic |
| REPORTS | Reporting | No | Basic CSV |
| FINANCE | Finance | No | Basic payments |
| PURCHASING | Purchasing | No | No |
| PROJECTS | Projects & Tasks | No | No |
| WORKFLOWS | Workflow Approval | No | No |
| PRODUCTION | Production | No | No |
| SUBSCRIPTIONS | Subscription | No | No |
| PLATFORM_ADMIN | Platform Administration | Platform | Minimal |

# Appendix B - Suggested Default Role Matrix

| Role | Default responsibility and permission groups |
|---|---|
| Owner | Full organization control; organization settings, modules, team, roles, branches, all enabled business modules, audit and reports. Protected ownership role. |
| Admin | User/team administration and business configuration delegated by Owner; cannot transfer ownership or access platform administration. |
| Manager | Operational management for assigned branches; catalog, sales, inventory, team activity, and operational reports according to permission. |
| Supervisor | Limited team oversight, stock/sales review, and task supervision where enabled. No organization-wide settings. |
| Staff | Operational actions explicitly granted, such as viewing catalog and creating permitted sales or stock actions. |
| Accountant | Finance/payment records and finance reports; no unnecessary inventory or team administration access. |
| Auditor | Read-only access to explicitly assigned modules, branches, and reports; no data mutation. |
| Viewer | Restricted read-only access to selected dashboard and operational information. |

This matrix is an initial preset. Actual permission codes and branch/resource scopes must be checked server-side. Owner privileges must be protected from accidental escalation or removal. Organization-specific custom roles are post-MVP.

# Appendix C - Official Technical References

Use the current official documentation when implementing and pinning dependencies:

- Flask: https://flask.palletsprojects.com/
- Flask deployment: https://flask.palletsprojects.com/en/stable/deploying/
- SQLAlchemy: https://docs.sqlalchemy.org/
- MySQL: https://dev.mysql.com/doc/
- Flask-Migrate: https://flask-migrate.readthedocs.io/
- Flask-WTF / CSRF: https://flask-wtf.readthedocs.io/
- OWASP Application Security Verification Standard: https://owasp.org/www-project-application-security-verification-standard/
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/

AI developer harus memeriksa versi dokumentasi yang sesuai dengan dependency yang benar-benar dipakai dan tidak mengarang API/library behavior.
