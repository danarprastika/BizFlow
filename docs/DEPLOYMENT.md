# BizFlow — Environment & Deployment Guide

## 1. Hosting Compatibility Gate (MySQL + Flask Blueprint)
Sebelum membeli hosting untuk arsitektur Flask/MySQL, pastikan provider mendukung secara tertulis:
- Python 3.11+ runtime & virtual environment (`pip`/`venv`)
- WSGI runtime (Gunicorn / Passenger)
- MySQL 8.0+ (InnoDB, `CHECK` constraints, `utf8mb4_0900_ai_ci`)
- HTTPS/TLS certificate & environment variables / secret management
- Backup scheduler (cron) ke lokasi penyimpanan terpisah

## 2. Least-Privilege MySQL User (Production)
Pisahkan user migrasi dari user runtime aplikasi. Untuk user runtime:
- Izinkan `SELECT, INSERT, UPDATE` pada tabel bisnis.
- Pada `audit_logs` dan `platform_audit_logs`, cabut `UPDATE` dan `DELETE` agar sifat append-only dijamin di tingkat DB.

## 3. Backup & Restore Verification
```bash
# Backup (jangan simpan password di command line / gunakan ~/.my.cnf)
mysqldump --single-transaction --routines --triggers bizflow_db > backup_$(date +%Y%m%d_%H%M%S).sql

# Uji restore ke database non-production terpisah
mysql -e "CREATE DATABASE bizflow_restore_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
mysql bizflow_restore_test < backup_YYYYMMDD_HHMMSS.sql
```
Jangan mengklaim backup berjalan sebelum restore test berhasil pada database terpisah.
