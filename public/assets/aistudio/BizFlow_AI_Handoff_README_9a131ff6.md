# BizFlow AI Handoff Package

Paket ini berisi dokumen acuan untuk meminta AI coding agent membangun BizFlow.

## File dalam paket

1. `BizFlow_Master_Project_Specification.docx` - dokumen spesifikasi lengkap yang dapat diedit.
2. `BizFlow_Master_Project_Specification.pdf` - salinan baca/berbagi.
3. `BizFlow_Master_Project_Specification.md` - sumber teks/Markdown lengkap, termasuk ERD Mermaid yang dapat diedit.
4. `BizFlow_AI_Developer_Prompt.md` - prompt implementasi bertahap untuk AI coding agent.
5. `BizFlow_ERD_Overview.png` - diagram ringkas data model multi-tenant.

## Cara menggunakan

1. Berikan `BizFlow_Master_Project_Specification.docx` atau `.md` kepada AI coding agent sebagai spesifikasi utama.
2. Berikan `BizFlow_AI_Developer_Prompt.md` sebagai instruksi kerja.
3. Minta AI memulai dari Tahap 1 (repository dan environment), bukan langsung menghasilkan seluruh aplikasi sekaligus.
4. Setelah setiap tahap, minta AI menunjukkan file yang berubah, migration, hasil test, dan risiko yang tersisa.
5. Jangan menerima klaim bahwa fitur selesai sebelum UI, backend, database, authorization, dan test terkait benar-benar berfungsi.

## Catatan ruang lingkup

Target MVP ditetapkan 31 Desember 2026. Dokumen membedakan P0 (MVP), P1 (jika waktu memungkinkan), dan P2 (pasca-MVP). Keamanan multi-tenant, permission checks, transaksi stok yang atomic, dan backup/restore tidak boleh dikorbankan untuk mengejar deadline.
