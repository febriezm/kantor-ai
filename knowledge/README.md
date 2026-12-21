# Standar Knowledge Wajib Semua Role (Git + MCP Server HTTP)

Dokumen ini menjadi acuan bersama seluruh role (**PM**, **Developer**, **Tester**, **Technical Writer**, dan **Anomali**) di **PT Aurora Tekno Global** untuk fokus implementasi saat ini: **PDAM Tirta Sukapura — Aplikasi Inventori**.

## 1. Sumber Knowledge Wajib
- **Codebase & Git Aplikasi Inventori**: `c:\laragon\www\dev-inventori-sukapura` (`https://git.aurorasystem.co.id/tirta-sukapura/inventori.git`), dirangkum lengkap di `knowledge/inventori.md` (dan `knowledge/akuntansi.md` untuk Lantai 2).
- **MCP Server HTTP Database (Read-Only)**: `db_inventori_sukapura` (Lt. 1) & `db_akuntansi_sukapura` (Lt. 2) untuk pengecekan struktur tabel, validasi QA, dan audit anomali harian pukul `09:00`.
- **Aturan & Standar Tim Aurora (`antigravity-team/`)**: seluruh rules (`rules/*.md`), skills (`skills/*/SKILL.md`), peran (`.agents/team/roles/`), dan standar rekayasa (`.agents/team/standards/`) di folder `antigravity-team/` wajib dipatuhi dan otomatis dimuat ke dalam prompt eksekusi agen.

## 2. Tata Kelola Eksekusi & Perubahan
1. **Validasi Pemahaman PM**: sebelum memetakan task ke Developer, PM menganalisis kejelasan task. Jika belum jelas/dipahami, task dikembalikan ke tahap klarifikasi (`pm_clarify`) sampai PM benar-benar paham.
2. **Hak Akses Database (Developer Read-Only)**: Developer **hanya diperbolehkan READ database**. Setiap perbaikan yang membutuhkan perubahan struktur/data database **disesuaikan secara manual oleh kita (operator)** setelah Developer menyiapkan catatannya.
3. **Alur Branch Git**: setiap perubahan kode wajib dibuat di **branch baru** dari `development` oleh Developer (mis. `feat/amr-101-inventori`). Proses **merge ke branch `development` atau `production` hanya dilakukan oleh kita**.
4. **Eksekusi Cara 1**: ikuti panduan langkah pada `knowledge/RUNBOOK_CARA_1.md` agar eksekusi Antigravity di `dev-inventori-sukapura` tersinkron langsung ke papan 3D `dev-kantor-ai`.
