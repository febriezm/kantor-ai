---
name: module-specification-standards
description: Standar Mutlak Spesifikasi Modul (MODULE.md) dan Log Riwayat Perubahan Berkelanjutan (Living In-Module Architecture & Changelog)
author: "Fayzal Febriansyah <zalfeb82@gmail.com>"
created_at: "2026-11-25 10:30:00"
---

# Standar Rekayasa: Spesifikasi Modul (MODULE.md) & Log Riwayat Perubahan Berkelanjutan

## 1. Ikhtisar & Filosofi Rekayasa
Setiap modul di dalam sistem aplikasi Aurora **WAJIB** memiliki satu berkas dokumentasi hidup terpusat bernama `MODULE.md` yang diletakkan langsung di dalam direktori modul yang bersangkutan (*Docs-next-to-Code*).

Tujuan fundamental standar ini:
1. **Single Source of Truth Tingkat Modul**: Menjelaskan seluruh tujuan bisnis, batasan aturan (*business rules*), kontrak basis data, dan antarmuka API modul tanpa perlu menerka-nerka baris kode.
2. **Kewajiban Membaca Sebelum Koding (*Read-First Protocol*)**: Setiap AI Agent atau pengembang yang hendak memodifikasi kode modul **WAJIB** membaca `MODULE.md` terlebih dahulu agar memahami *rules* yang berlaku dan tidak merusak fungsionalitas yang ada (*zero regression*).
3. **Audit Trail Perubahan Abadi (*Living Changelog*)**: Setiap perubahan (fitur baru, bugfix, refaktorisasi, migrasi skema) wajib dicatatkan pada tabel riwayat perubahan berkas tersebut sebelum *checkpoint commit* dilakukan.

---

## 2. Lokasi Berkas & Tata Letak Baku
Berkas spesifikasi modul wajib bernama `MODULE.md` (huruf kapital) dan diletakkan pada direktori akar modul:
```text
app/Modules/<NamaModul>/MODULE.md
atau
app/Modules/<Domain>/<NamaModul>/MODULE.md
```

Contoh:
- `app/Modules/Master/Barang/MODULE.md`
- `app/Modules/Master/SatuanKerja/MODULE.md`
- `app/Modules/Master/KodeAkun/MODULE.md`
- `app/Modules/ArusKasMurni/MODULE.md`
- `app/Modules/Setting/User/MODULE.md`
- `app/Modules/Setting/OtoritasMenu/MODULE.md`

---

## 3. Struktur Baku 5-Pilar `MODULE.md`

Setiap berkas `MODULE.md` wajib memuat template standar berikut:

```markdown
# SPESIFIKASI MODUL: [Nama Modul]
> **Domain**: [Master / Anggaran / Pengaturan / dll]  
> **Kanonikal Route**: `/domain/nama-modul`  
> **ID Menu Terdaftar**: `system_menu.id_menu = XX` (atau `NULL` jika non-menu)  
> **Terakhir Diperbarui**: YYYY-MM-DD HH:mm:ss  

---

## 1. Ikhtisar & Nilai Bisnis
Penjelasan ringkas mengenai tujuan modul, pengguna sasaran, serta fungsi operasionalnya dalam proses bisnis institusi.

## 2. Matriks Aturan Bisnis (Business Rules)
Daftar seluruh aturan dan batasan modul dengan kode referensi terstruktur `BR-xx`:
- **BR-01 (Validasi & Integritas Nilai)**: Batasan field wajib, format nilai angka/mata uang, sanitasi input, pencegahan duplikasi data.
- **BR-02 (Otorisasi & Hak Akses)**: Otorisasi menu pada `system_menu_otorisasi`, izin aksi granular (`hak_input`, `hak_ubah`, `hak_hapus`, `hak_cetak`, `hak_verifikasi`), serta penanganan user override.
- **BR-03 (Integritas Relasi Basis Data)**: Dependensi foreign keys, relasi parent-child, aturan penghapusan (RESTRICT vs CASCADE).
- **BR-04 (Standar Tampilan & Ekspor)**: Kepatuhan Zero Horizontal Scroll, format AutoNumeric.js v4, ekspor PDF/Excel default tanpa tanda tangan dan sinkron 100% dengan filter aktif.
- **BR-05 (Audit Trail & Rollback)**: Perekaman mutasi dirty delta pada `system_log_akses` via `LoggableModelTrait` dan kesiapan rollback.

## 3. Struktur Berkas & Komponen
- **Controller**: `Controllers/Controller.php` (daftar seluruh aksi publik: index, datatable, saveData, updateData, deleteData, export, dll).
- **Model / DTO**: `Models/*Model.php` (tabel fisik) dan `Models/*ViewModel.php` (view proyeksi DataTables).
- **View Template**: `Views/index.volt` (beserta modal form, modal filter, dan tab).
- **Frontend Client**: `public/assets/js/modules/.../index.js` (manajemen DataTables, event listener, filter persistence).
- **Aset Basis Data**: Skema DDL awal (`database/init/`), Migrasi (`database/migrations/`), dan Seeder (`database/seeds/`).

## 4. Kontrak Basis Data & API DTO
- **Tabel Fisik Utama**: Nama tabel, primary key, indeks unik/pencarian, charset & collation (`utf8mb4_general_ci`).
- **View DataTables**: Nama SQL view server-side yang menyajikan proyeksi data.
- **Format Respons API**: Mengikuti format JSON universal `{success: bool, error: int, code: int, message: str, data: any}`.

## 5. Log Riwayat Perubahan (Changelog & Audit Modul)
Tabel riwayat perubahan teknis berurutan secara kronologis mundur (terbaru di atas):
| Tanggal | Versi / Commit | Peran / Pengembang | Deskripsi Perubahan Teknis |
|---|---|---|---|
| YYYY-MM-DD | `hash` | [Peran] | [Rincian perubahan fitur, bugfix, atau skema] |
```

---

## 4. Protokol Operasional Wajib Tim & AI Agent

1. **Protokol Baca Sebelum Aksi (*Read-Before-Action Mandate*)**:
   Sebelum agen memulai modifikasi, refaktorisasi, penambahan kolom, maupun perbaikan bug pada modul apa pun, agen **WAJIB MEMBACA** berkas `MODULE.md` modul tersebut untuk memahami aturan bisnis yang telah ditetapkan sebelumnya.
2. **Protokol Pemutakhiran Otomatis (*Changelog Auto-Update Mandate*)**:
   Setiap kali agen selesai melakukan modifikasi kode atau skema pada modul tersebut, agen **WAJIB** menambahkan baris baru pada seksi **## 5. Log Riwayat Perubahan (Changelog)** lengkap dengan tanggal, hash commit / checkpoint, peran, dan ringkasan perubahan teknis.
3. **Protokol Modul Baru (*New Module Provisioning Mandate*)**:
   Generator modul otomatis (`scripts/make-module.php`) dan perancangan modul baru oleh Solution Architect wajib menyertakan berkas `MODULE.md` sejak inisialisasi awal.
4. **Kepatuhan Terhadap Standar Lain**:
   Isi `MODULE.md` wajib menyelaraskan diri dengan standar tata kelola tim yang sudah disahkan:
   - Charset & Collation `utf8mb4_general_ci` (Pasal 19)
   - Zero Horizontal Scroll & Server-Side DataTables (Pasal 7 & 8)
   - Routing Kebab-Case (Pasal 9)
   - The Aurora Code Naming Matrix (Pasal 10)
   - Format Amplop JSON Universal (Pasal 11)
   - Audit Trail Dirty Delta (Pasal 13)
   - Ekspor Laporan Default Tanpa Tanda Tangan (Pasal 8)

