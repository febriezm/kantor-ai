# 📚 REGISTRI DOKUMENTASI MODUL (DOCUMENTATION LEDGER)
> **Sistem**: Aplikasi Dashboard Management Aurora  
> **Pemilik Proyek (PM)**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Penanggung Jawab Pelacak**: `technical_writer` / `qa_release_specialist`  
> **Kebijakan Operasional**: Penyusunan SDD & Manual Guide bersifat **On-Demand (Hanya Saat Diperintahkan PM)** untuk mempercepat pengerjaan fitur. Pelacak ini wajib diperbarui setiap kali ada modul yang lulus UAT.

---

## 1. Matriks Status Dokumentasi per Modul

| No | Modul / Fitur | Status UAT PM | Manual Guide | Software Design Document (SDD) | Perintah PM | Tanggal Update | Keterangan / Tautan |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **1** | **User Authentication & Profile API** | `PASSED` | `COMPLETED` | `COMPLETED` | `ORDERED` | 2026-11-05 | Dokumen simulasi lengkap di [.agents/team/simulation/05-technical-writer/](file:///c:/Users/zal/www/antigravity-team/.agents/team/simulation/05-technical-writer/) |
| **2** | **Billing & Rekening Air (Sample Standard)** | `REFERENCE` | `PENDING` | `COMPLETED (SAMPLE)` | `SAMPLE ONLY` | 2026-11-05 | Sampel standar SDD 6-Pilar di [.agents/team/templates/documentation/sdd-sample-standard.md](file:///c:/Users/zal/www/antigravity-team/.agents/team/templates/documentation/sdd-sample-standard.md) |
| **3** | **Master Data Kode Akun (COA)** | `PASSED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | Modul 2 selesai dan telah dimerge ke branch development |
| **4** | **Master Data Arus Kas (Taxonomy & Mapping)** | `PASSED (AUTOMATED)` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | 2026-11-16 | Modul 4 selesai di branch feat/master-arus-kas, verifikasi 8 suites lulus |
| **5** | *[Modul Baru Mendatang]* | `QUEUED` | `PENDING` | `PENDING` | `AWAITING PM ORDER` | — | Menunggu inisiasi & instruksi penulisan dari PM |

---

## 2. Keterangan Status Dokumen

- **Status UAT PM**:
  - `QUEUED`: Belum mulai / antrean backlog.
  - `IN_PROGRESS`: Sedang dalam tahap development / testing.
  - `PASSED`: Lolos UAT manual browser oleh PM (Skenario B).
- **Manual Guide & SDD**:
  - `PENDING`: Modul telah selesai dikembangkan, namun dokumen ditangguhkan menunggu perintah PM.
  - `IN_PROGRESS`: Sedang disusun oleh Technical Writer / Release Specialist atas perintah PM.
  - `COMPLETED`: Dokumen telah resmi diterbitkan, divalidasi, dan diarsipkan.
- **Perintah PM**:
  - `AWAITING PM ORDER`: Menunggu perintah resmi dari PM.
  - `ORDERED`: PM telah memberikan instruksi eksplisit untuk menyusun dokumen.

---

## 3. SOP Pembaruan Registri bagi Technical Writer
1. Setiap kali PM menandatangani UAT Lolos Bersih (Skenario B), Technical Writer **WAJIB LANGSUNG** mendaftarkan nama modul ke tabel di atas dengan status `Manual Guide: PENDING` dan `SDD: PENDING`.
2. Segera setelah PM memberikan instruksi: *"Tolong susun SDD/Manual Guide untuk modul [X]"*, Technical Writer mengubah status menjadi `IN_PROGRESS` dan mulai menulis dokumen.
3. Setelah dokumen selesai dan disetujui PM, ubah status menjadi `COMPLETED` dan cantumkan tautan dokumen pada kolom Keterangan.
