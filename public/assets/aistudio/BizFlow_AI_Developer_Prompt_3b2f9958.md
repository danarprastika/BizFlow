# BizFlow - Master Prompt for AI Developer

**Use this prompt together with the attached file `BizFlow_Master_Project_Specification.docx` or `BizFlow_Master_Project_Specification.md`.** The specification is the source of truth for requirements, architecture, schema, security, roadmap, and acceptance criteria.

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