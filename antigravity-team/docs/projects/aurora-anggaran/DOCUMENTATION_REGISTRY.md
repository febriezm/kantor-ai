# 📚 REGISTRI DOKUMENTASI MODUL (DOCUMENTATION LEDGER)
> **Sistem**: Aplikasi Dashboard Management Aurora (Sub-Sistem: Perencanaan & Anggaran)  
> **Pemilik Proyek (PM)**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Penanggung Jawab Pelacak**: `technical_writer` / `qa_release_specialist`  
> **Kebijakan Operasional**: Penyusunan SDD & Manual Guide bersifat **On-Demand (Hanya Saat Diperintahkan PM)** untuk mempercepat pengerjaan fitur. Dokumen disimpan terpusat di `docs/projects/aurora-anggaran/`.

---

## 1. Matriks Status Dokumentasi per Modul

| No | Modul / Fitur | Target Branch | Status UAT PM | Manual Guide | Software Design Document (SDD) | Perintah PM | Tanggal Update | Keterangan / Tautan |
| :-: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | **Master Data Satuan Kerja** | `feat/master-satuan-kerja` | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | Spesifikasi awal selesai di [technical-notes-module-1-to-6.md](technical-notes-module-1-to-6.md) |
| **2** | **Master Data Kode Akun (COA)** | `feat/master-kode-akun` | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | 3 Tabel terpisah, form auto-prefix digit ujung |
| **3** | **Pemetaan Akun Satker** | `feat/pemetaan-akun-satker` | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | Inisialisasi default parent inheritance |
| **4** | **Master Data Arus Kas** | `feat/master-arus-kas` | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | 1 Akun = 1 Pos Arus Kas (Anti Double-Counting) |
| **5** | **Proyeksi Arus Kas Murni (RKA)** | `feat/proyeksi-arus-kas-murni` | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | Grid 12 bulan, rolling cash balance, penandatangan dinamis |
| **6** | **Proyeksi Arus Kas Perubahan (RKAP)** | `feat/proyeksi-arus-kas-perubahan` | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | Tabel fisik terpisah, hybrid realisasi s/d cut-off & komparasi RKA vs RKAP |

---

## 2. Keterangan Status Dokumen
- **Status UAT PM**: `QUEUED` (Antrean Backlog), `IN_PROGRESS` (Development/Testing), `PASSED` (Lolos UAT Manual Browser oleh PM).
- **Manual Guide & SDD**: `PENDING` (Ditangguhkan menunggu perintah PM), `IN_PROGRESS` (Sedang disusun), `COMPLETED` (Resmi diterbitkan).
- **Perintah PM**: `AWAITING PM ORDER` (Menunggu instruksi), `ORDERED` (Instruksi resmi diberikan).
