# 📘 CATATAN TEKNIS & SPESIFIKASI REKAYASA SISTEM (MODUL 1 - 6)
> **Sistem**: Aplikasi Dashboard Management Aurora  
> **Pemilik Proyek (Project Manager)**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Status Dokumen**: `FINAL - APPROVED BY PM (READY FOR PARTNER TEAM EVALUATION)`  
> **Tanggal Pembaruan**: 16 November 2026  
> **Arsitektur**: Aurora Fast-Track Multi-Agent Architecture (Solution Architect ➔ Programmer ➔ QA/Release Specialist)

---

## 📌 1. Ringkasan Eksekutif & Matriks Cabang Git (Feature Branches)

Dokumen ini merupakan spesifikasi teknis dan operasional komprehensif untuk **6 modul inti penganggaran tahap pertama** yang telah melalui proses wawancara mendalam dan persetujuan resmi oleh Project Manager Perumda Air Minum Tirta Patriot Kota Bekasi.

Seluruh modul dikembangkan secara terisolasi pada branch mandiri berbasis branch `core` dengan format penamaan kanonik `feat/*`:

| No | Modul Sistem | Target Branch Git | URL Routing Kanonik | Tabel Basis Data Utama | Karakteristik Kunci & Inovasi Rekayasa |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Master Data Satuan Kerja** | `feat/master-satuan-kerja` | `/master/satuan-kerja` | `master_satuan_kerja` | Struktur berjenjang fleksibel (1 s/d 4+ level), cascade deactivation rekursif, proteksi hapus child, data penanggung jawab cetakan laporan, query CTE scoping. |
| **2** | **Master Data Kode Akun (COA)** | `feat/master-kode-akun` | `/master/kode-akun` | `master_akun_golongan`<br>`master_akun_kelompok`<br>`master_akun_perkiraan` | Normalisasi 3 tabel decoupled (siap integrasi API ERP eksternal), mode standalone vs integrated, UX smart auto-prefix locking, UI 3-Tab terpadu, ekspor pohon terindentasi. |
| **3** | **Pemetaan Akun Satker** | `feat/pemetaan-akun-satker` | `/setting/pemetaan-akun-satker` | `mapping_satker_akun` | Whitelisting akun transaksi universal, alur setup top-down, inisialisasi default warisan parent (*Initial Inheritance*), pembatasan subset ketat, UI Dual-Panel Master-Detail. |
| **4** | **Master Data Arus Kas** | `feat/master-arus-kas` | `/master/arus-kas` | `master_arus_kas`<br>`master_arus_kas_akun` | Taksonomi aliran kas baku, sumber nilai (manual, otomatis, kalkulasi), aturan mutlak 1 akun = 1 pos (anti-double counting & collision alert UX), formula kas bergulir KaTeX. |
| **5** | **Proyeksi Arus Kas Murni (RKA)** | `feat/proyeksi-arus-kas-murni` | `/anggaran/proyeksi-arus-kas-murni` | `proyeksi_arus_kas_murni`<br>`proyeksi_arus_kas_murni_detail`<br>`proyeksi_arus_kas_murni_penandatangan` | Dikelola terpusat Bagian Keuangan, grid spreadsheet 12 bulan (Jan-Des), saldo kas bulanan bergulir otomatis, status locking & superadmin unlock override, penandatangan dinamis 1-6 pejabat. |
| **6** | **Proyeksi Arus Kas Perubahan (RKAP)** | `feat/proyeksi-arus-kas-perubahan` | `/anggaran/proyeksi-arus-kas-perubahan` | `proyeksi_arus_kas_perubahan`<br>`proyeksi_arus_kas_perubahan_detail`<br>`proyeksi_arus_kas_perubahan_penandatangan` | Tabel fisik terpisah, arsitektur hybrid 2-zona (realisasi s/d cut-off vs target sisa tahun), tarik realisasi + opsi koreksi manual, 1-klik kloning dari RKA Murni, analisis komparasi 3-sisi. |

---

## 🏛️ 2. Standar Rekayasa Mutlak Seluruh Modul (Global Standards)

1. **Jejak Audit Trail & Mesin Pemulihan Data (*Rollback Engine*)**:
   - Seluruh model PHQL wajib menyematkan `use LoggableModelTrait;`.
   - Merekam mutasi data (*dirty delta* / perubahan per kolom) ke tabel `system_log_akses`.
   - Mendukung pemulihan data 1-klik (*rollback*) jika terjadi kekeliruan operator, terintegrasi pada menu `/setting/log-akses`.
2. **Jaminan Zero Horizontal Scroll pada Tabel Indeks**:
   - Kontainer tabel `.table-responsive` disetel `overflow-x: hidden !important; width: 100% !important;`.
   - Pembungkusan teks sel otomatis (`th, td { white-space: normal !important; word-break: break-word !important; }`).
   - Penanda baris terpilih (`tr.selected`) memiliki border solid biru 5px (`#2563eb`), background sapphire lembut (`#e0edff`), dan pin aktif `●` pada nomor urut.
3. **Persistensi Filter & Active Filters Bar**:
   - Kondisi filter tersimpan di `localStorage` per URL modul.
   - Bilah chip filter aktif di atas tabel (`#active-filters-bar`) dengan tombol reset 1-klik.
4. **Format Dokumen Ekspor Resmi (Excel & PDF)**:
   - Ekspor Excel (`PhpSpreadsheet`) header navy Tirta Patriot (`#1E293B`), teks putih tebal, zebra striping `#F8FAFC`, auto-width kolom.
   - Ekspor PDF (`Fpdf`) A4 Portrait, lebar 190 mm, menggunakan **Logo Resmi PDAM** (`report.logo`), baris alamat kantor murni di baris 3, kontak telepon/email terpisah di baris 4.
   - **Standar Mutlak Baku**: **Default Tanpa Blok Tanda Tangan** (kecuali Modul 5 & 6 yang memiliki setting penandatangan dinamis resmi 1 s/d 6 pejabat).
5. **Standar Routing & URL Kanonik**: Kebab-case murni tanpa underscore (`-`), dilarang menggunakan awalan `/panel/`.
6. **Standar Envelope JSON API**: Wajib format `{ "status": "success", "message": "...", "data": [...], "meta": {...} }`.

---

## 📦 3. SPESIFIKASI RINCI MODUL 1: MASTER DATA SATUAN KERJA
> **Branch**: `feat/master-satuan-kerja` | **URL**: `/master/satuan-kerja` | **Tabel**: `master_satuan_kerja`

### 3.1 Aturan Bisnis Rinci (Business Rules)
* **BR-01 (Keunikan Kode)**: Kolom `kode_satuan_kerja` wajib unik global, tidak sensitif huruf besar/kecil (*case-insensitive*), bebas format alfanumerik (misal: `DIR`, `BAG-KEU`, `01.02`).
* **BR-02 (Hierarki Dinamis Adjacency List)**: Mendukung struktur berjenjang (1 s/d 4+ level). Unit puncak (Direksi) bernilai `parent_id = NULL` (Level 1). Kolom `level` dihitung otomatis oleh sistem (`parent.level + 1`).
* **BR-03 (Anti-Siklik)**: Satuan kerja dilarang memilih dirinya sendiri atau unit turunannya sebagai induk.
* **BR-04 (Proteksi Penghapusan)**: Dilarang dihapus jika masih memiliki unit bawahan (*child*) atau terikat relasi pemetaan akun dan transaksi.
* **BR-05 (Cascade Deactivation)**: Menonaktifkan induk (`is_active = '0'`) secara rekursif menonaktifkan seluruh unit turunan di bawahnya.
* **BR-06 (Pejabat Penanggung Jawab)**: `nama_pejabat`, `nomor_induk` (NIP), dan `jabatan` diinput secara manual (*free text*), dengan field cadangan `id_pegawai_eksternal`.
* **BR-07 (Cetak Laporan)**: Default tanpa format tanda tangan, kop logo resmi PDAM.

### 3.2 Skema Basis Data DDL (`master_satuan_kerja`)
```sql
CREATE TABLE IF NOT EXISTS `master_satuan_kerja` (
  `id_satuan_kerja` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `parent_id` INT(11) UNSIGNED DEFAULT NULL COMMENT 'Relasi ke id_satuan_kerja induk (NULL untuk level 1)',
  `kode_satuan_kerja` VARCHAR(50) NOT NULL COMMENT 'Kode unik satuan kerja (alfanumerik bebas format)',
  `nama_satuan_kerja` VARCHAR(150) NOT NULL COMMENT 'Nama resmi satuan kerja / unit organisasi',
  `level` TINYINT(3) UNSIGNED NOT NULL DEFAULT 1 COMMENT 'Tingkatan hierarki (1=Direksi, 2=Bagian, 3=Subbag/Seksi, 4=UPT)',
  `nama_pejabat` VARCHAR(150) DEFAULT NULL COMMENT 'Nama lengkap penanggung jawab beserta gelar',
  `nomor_induk` VARCHAR(50) DEFAULT NULL COMMENT 'NIP / Nomor Induk Pegawai penanggung jawab',
  `jabatan` VARCHAR(150) DEFAULT NULL COMMENT 'Jabatan resmi penanggung jawab (untuk lembar cetakan)',
  `id_pegawai_eksternal` VARCHAR(100) DEFAULT NULL COMMENT 'ID referensi sistem kepegawaian luar (integrasi masa depan)',
  `urutan` INT(11) NOT NULL DEFAULT 0,
  `is_active` ENUM('0', '1') NOT NULL DEFAULT '1',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_satuan_kerja`),
  UNIQUE KEY `uq_kode_satker` (`kode_satuan_kerja`),
  KEY `idx_parent_satker` (`parent_id`),
  KEY `idx_level_satker` (`level`),
  KEY `idx_status_satker` (`is_active`),
  CONSTRAINT `fk_satker_parent` FOREIGN KEY (`parent_id`) 
    REFERENCES `master_satuan_kerja` (`id_satuan_kerja`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 📦 4. SPESIFIKASI RINCI MODUL 2: MASTER DATA KODE AKUN (COA)
> **Branch**: `feat/master-kode-akun` | **URL**: `/master/kode-akun` | **Tabel**: `master_akun_golongan`, `master_akun_kelompok`, `master_akun_perkiraan`

### 4.1 Aturan Bisnis Rinci (Business Rules)
* **BR-01 (Normalisasi 3 Tabel Decoupled)**: Pemisahan fisik menjadi `master_akun_golongan` (`XX.00.00`), `master_akun_kelompok` (`XX.XX.00`), dan `master_akun_perkiraan` (`XX.XX.XX` atau `XX.XX.XXXX`).
* **BR-02 (Atribut Akun Murni)**: Hanya menampung `kode`, `nama`, dan `is_active` (tanpa saldo debit/kredit di master table).
* **BR-03 (Smart Auto-Prefix UX)**: Saat memilih Golongan, prefix kelompok otomatis terkunci. Saat memilih Kelompok, prefix perkiraan otomatis terkunci dan user hanya menginput digit ujung.
* **BR-04 (Dual Mode Integrasi)**: Jika `coa.integration_mode == 'integrated'`, modul terkunci (*read-only*) dan sinkron dengan ERP luar. Jika `standalone`, CRUD aktif penuh.
* **BR-05 (Cascade Deactivation)**: Menonaktifkan Golongan otomatis menonaktifkan Kelompok dan Perkiraan di bawahnya.
* **BR-06 (Ekspor Runtut)**: Ekspor menyajikan pohon berjenjang terindentasi (*indented tree*), default tanpa blok tanda tangan.

### 4.2 Skema Basis Data DDL (3 Tabel Decoupled)
```sql
CREATE TABLE IF NOT EXISTS `master_akun_golongan` (
  `id_golongan` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `kode_golongan` VARCHAR(20) NOT NULL COMMENT 'Format: XX.00.00',
  `nama_golongan` VARCHAR(150) NOT NULL,
  `urutan` INT(11) NOT NULL DEFAULT 0,
  `is_active` ENUM('0', '1') NOT NULL DEFAULT '1',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_golongan`),
  UNIQUE KEY `uq_kode_golongan` (`kode_golongan`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `master_akun_kelompok` (
  `id_kelompok` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_golongan` INT(11) UNSIGNED NOT NULL,
  `kode_kelompok` VARCHAR(20) NOT NULL COMMENT 'Format: XX.XX.00',
  `nama_kelompok` VARCHAR(150) NOT NULL,
  `urutan` INT(11) NOT NULL DEFAULT 0,
  `is_active` ENUM('0', '1') NOT NULL DEFAULT '1',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_kelompok`),
  UNIQUE KEY `uq_kode_kelompok` (`kode_kelompok`),
  CONSTRAINT `fk_kelompok_golongan` FOREIGN KEY (`id_golongan`) 
    REFERENCES `master_akun_golongan` (`id_golongan`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `master_akun_perkiraan` (
  `id_perkiraan` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_kelompok` INT(11) UNSIGNED NOT NULL,
  `kode_perkiraan` VARCHAR(25) NOT NULL COMMENT 'Format: XX.XX.XX / XX.XX.XXXX',
  `nama_perkiraan` VARCHAR(150) NOT NULL,
  `urutan` INT(11) NOT NULL DEFAULT 0,
  `is_active` ENUM('0', '1') NOT NULL DEFAULT '1',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_perkiraan`),
  UNIQUE KEY `uq_kode_perkiraan` (`kode_perkiraan`),
  CONSTRAINT `fk_perkiraan_kelompok` FOREIGN KEY (`id_kelompok`) 
    REFERENCES `master_akun_kelompok` (`id_kelompok`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 📦 5. SPESIFIKASI RINCI MODUL 3: PEMETAAN AKUN SATKER
> **Branch**: `feat/pemetaan-akun-satker` | **URL**: `/setting/pemetaan-akun-satker` | **Tabel**: `mapping_satker_akun`

### 5.1 Aturan Bisnis Rinci (Business Rules)
* **BR-01 (Pemetaan Akun Tingkat Terbawah)**: HANYA kode akun perkiraan (Level 3 / leaf node) yang dipetakan ke satuan kerja.
* **BR-02 (Independensi Pemetaan)**: Disimpan murni per satuan kerja dalam relasi Many-to-Many.
* **BR-03 (Pewarisan Awal Induk / Initial Parent Inheritance)**: Alur konfigurasi top-down. Saat unit bawahan dibuka pertama kali, sistem otomatis mencentang (*pre-populate*) daftar akun yang diizinkan pada unit induknya.
* **BR-04 (Restriksi Himpunan Bagian / Subset Restriction)**: Unit bawahan dilarang memilih akun di luar izin induknya: $\text{Akun}(S_{\text{child}}) \subseteq \text{Akun}(S_{\text{parent}})$.
* **BR-05 (Whitelisting Filter Transaksi Universal)**: Seluruh modul usulan anggaran wajib menyaring akun menggunakan helper `PemetaanAkunSatkerService::getPermittedAccounts($idSatuanKerja)`.
* **BR-06 (Format Cetak Rekapitulasi)**: Rekapitulasi disajikan per bagian beserta akun yang diizinkan, default tanpa blok tanda tangan.

### 5.2 Skema Basis Data DDL (`mapping_satker_akun`)
```sql
CREATE TABLE IF NOT EXISTS `mapping_satker_akun` (
  `id_mapping` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_satuan_kerja` INT(11) UNSIGNED NOT NULL,
  `id_perkiraan` INT(11) UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_mapping`),
  UNIQUE KEY `uq_satker_perkiraan` (`id_satuan_kerja`, `id_perkiraan`),
  KEY `idx_mapping_satker` (`id_satuan_kerja`),
  KEY `idx_mapping_perkiraan` (`id_perkiraan`),
  CONSTRAINT `fk_map_satker` FOREIGN KEY (`id_satuan_kerja`) 
    REFERENCES `master_satuan_kerja` (`id_satuan_kerja`) 
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_map_perkiraan` FOREIGN KEY (`id_perkiraan`) 
    REFERENCES `master_akun_perkiraan` (`id_perkiraan`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 📦 6. SPESIFIKASI RINCI MODUL 4: MASTER DATA ARUS KAS
> **Branch**: `feat/master-arus-kas` | **URL**: `/master/arus-kas` | **Tabel**: `master_arus_kas`, `master_arus_kas_akun`

### 6.1 Aturan Bisnis Rinci (Business Rules)
* **BR-01 (Taksonomi Aliran Kas)**: `tipe_aliran`: `saldo_awal`, `penerimaan`, `pengeluaran`, `saldo_akhir`, `header`.
* **BR-02 (Taksonomi Sumber Nilai)**: `manual` (diinput di proyeksi), `otomatis` (dihitung dari pemetaan akun perkiraan usulan anggaran), `kalkulasi` (subtotal/total).
* **BR-03 (Strict 1 Akun = 1 Pos Arus Kas)**: 1 kode perkiraan HANYA BOLEH dipetakan ke 1 baris arus kas (Anti Double-Counting). Ditegakkan dengan `UNIQUE KEY uq_perkiraan_single_pos (id_perkiraan)`.
* **BR-04 (Collision Alert UX)**: Checkbox akun yang telah terpetakan di pos lain otomatis disabled dengan label merah penunjuk lokasi bentrok.
* **BR-05 (Formula Saldo Kas Bergulir)**:
  $$\text{Saldo Akhir}_n = \text{Saldo Awal}_n + \sum \text{Penerimaan}_n - \sum \text{Pengeluaran}_n$$
  $$\text{Saldo Awal}_n = \text{Saldo Akhir}_{n-1} \quad (\text{untuk } n \ge 2)$$
* **BR-06 (Format Cetak)**: Struktur bagan arus kas beserta akun perkiraan terpetakan, default tanpa blok tanda tangan.

### 6.2 Skema Basis Data DDL (`master_arus_kas` & `master_arus_kas_akun`)
```sql
CREATE TABLE IF NOT EXISTS `master_arus_kas` (
  `id_arus_kas` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `parent_id` INT(11) UNSIGNED DEFAULT NULL,
  `kode_pos` VARCHAR(50) NOT NULL,
  `nama_pos` VARCHAR(200) NOT NULL,
  `tipe_aliran` ENUM('saldo_awal', 'penerimaan', 'pengeluaran', 'saldo_akhir', 'header') NOT NULL,
  `sumber_nilai` ENUM('manual', 'otomatis', 'kalkulasi') NOT NULL DEFAULT 'manual',
  `level` TINYINT(3) UNSIGNED NOT NULL DEFAULT 1,
  `urutan` INT(11) NOT NULL DEFAULT 0,
  `is_active` ENUM('0', '1') NOT NULL DEFAULT '1',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_arus_kas`),
  UNIQUE KEY `uq_kode_pos_arus_kas` (`kode_pos`),
  CONSTRAINT `fk_arus_kas_parent` FOREIGN KEY (`parent_id`) 
    REFERENCES `master_arus_kas` (`id_arus_kas`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `master_arus_kas_akun` (
  `id_relasi` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_arus_kas` INT(11) UNSIGNED NOT NULL,
  `id_perkiraan` INT(11) UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_relasi`),
  UNIQUE KEY `uq_perkiraan_single_pos` (`id_perkiraan`),
  CONSTRAINT `fk_rel_arus_kas` FOREIGN KEY (`id_arus_kas`) 
    REFERENCES `master_arus_kas` (`id_arus_kas`) 
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_rel_perkiraan` FOREIGN KEY (`id_perkiraan`) 
    REFERENCES `master_akun_perkiraan` (`id_perkiraan`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 📦 7. SPESIFIKASI RINCI MODUL 5: PROYEKSI ARUS KAS MURNI (RKA)
> **Branch**: `feat/proyeksi-arus-kas-murni` | **URL**: `/anggaran/proyeksi-arus-kas-murni` | **Tabel**: `proyeksi_arus_kas_murni`, `detail`, `penandatangan`

### 7.1 Aturan Bisnis Rinci (Business Rules)
* **BR-01 (Sentralisasi Bagian Keuangan)**: Dikelola penuh terpusat oleh Bagian Keuangan tanpa desentralisasi input per satker.
* **BR-02 (Matriks Spreadsheet 12 Bulan)**: User HANYA menginput sel manual dan saldo awal Januari. Sel otomatis dan kalkulasi terkunci.
* **BR-03 (Komparasi Tahun Lalu)**: Kolom referensi realisasi tahun $T-1$ sebagai pembanding kelayakan angka.
* **BR-04 (Data Locking & Superadmin Override)**: Setelah disahkan (`disahkan`), dokumen terkunci total. Superadmin dapat membuka kunci (*Unlock*) dengan kewajiban mengisi alasan audit tertulis.
* **BR-05 (Penandatangan Dinamis 1 s/d 6 Pejabat)**: Dikonfigurasi dinamis per dokumen pada tabel `proyeksi_arus_kas_murni_penandatangan`.
* **BR-06 (Dual Format Ekspor)**: Pilihan ekspor Ringkasan Tahunan vs Matriks 12 Bulan Lengkap, disertai blok tanda tangan dinamis.

### 7.2 Skema Basis Data DDL (3 Tabel Resmi PM)
```sql
CREATE TABLE IF NOT EXISTS `proyeksi_arus_kas_murni` (
  `id_proyeksi` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `tahun_anggaran` YEAR NOT NULL,
  `nomor_dokumen` VARCHAR(100) NOT NULL,
  `judul_dokumen` VARCHAR(200) NOT NULL DEFAULT 'RKA Proyeksi Arus Kas',
  `status_dokumen` ENUM('draft', 'disahkan') NOT NULL DEFAULT 'draft',
  `tanggal_pengesahan` DATETIME DEFAULT NULL,
  `disahkan_oleh` INT(11) UNSIGNED DEFAULT NULL,
  `is_locked` ENUM('0', '1') NOT NULL DEFAULT '0',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_proyeksi`),
  UNIQUE KEY `uq_tahun_anggaran_murni` (`tahun_anggaran`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proyeksi_arus_kas_murni_detail` (
  `id_detail` BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_proyeksi` INT(11) UNSIGNED NOT NULL,
  `id_arus_kas` INT(11) UNSIGNED NOT NULL,
  `nominal_tahun_lalu` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_01` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_02` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_03` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_04` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_05` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_06` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_07` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_08` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_09` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_10` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_11` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_12` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `total_tahunan` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_detail`),
  UNIQUE KEY `uq_proyeksi_pos` (`id_proyeksi`, `id_arus_kas`),
  CONSTRAINT `fk_detail_murni_header` FOREIGN KEY (`id_proyeksi`) 
    REFERENCES `proyeksi_arus_kas_murni` (`id_proyeksi`) 
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_detail_murni_pos` FOREIGN KEY (`id_arus_kas`) 
    REFERENCES `master_arus_kas` (`id_arus_kas`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proyeksi_arus_kas_murni_penandatangan` (
  `id_penandatangan` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_proyeksi` INT(11) UNSIGNED NOT NULL,
  `urutan` TINYINT(3) UNSIGNED NOT NULL DEFAULT 1,
  `label_posisi` VARCHAR(100) NOT NULL,
  `jabatan` VARCHAR(150) NOT NULL,
  `nama_pejabat` VARCHAR(150) NOT NULL,
  `nomor_induk` VARCHAR(50) DEFAULT NULL,
  `posisi_kolom` ENUM('kiri', 'tengah', 'kanan') NOT NULL DEFAULT 'kanan',
  PRIMARY KEY (`id_penandatangan`),
  CONSTRAINT `fk_ttd_murni_header` FOREIGN KEY (`id_proyeksi`) 
    REFERENCES `proyeksi_arus_kas_murni` (`id_proyeksi`) 
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 📦 8. SPESIFIKASI RINCI MODUL 6: PROYEKSI ARUS KAS PERUBAHAN (RKAP)
> **Branch**: `feat/proyeksi-arus-kas-perubahan` | **URL**: `/anggaran/proyeksi-arus-kas-perubahan` | **Tabel**: `proyeksi_arus_kas_perubahan`, `detail`, `penandatangan`

### 8.1 Aturan Bisnis Rinci (Business Rules)
* **BR-01 (Tabel Fisik Terpisah)**: Disimpan mandiri pada `proyeksi_arus_kas_perubahan` agar tidak merusak data dasar RKA Murni.
* **BR-02 (Arsitektur Hybrid 2-Zona & Dropdown Cut-Off)**: Dropdown pilihan bulan cut-off (Bulan 1 s/d 11, default: Bulan 6 / Juni).
* **BR-03 (Zona 1: Sinkronisasi & Koreksi Manual)**: Bulan 1 s/d Cut-Off menarik realisasi riil via tombol `[ 🔄 Tarik Realisasi Keuangan ]`, dan **tetap menyediakan opsi koreksi manual** dengan audit log ketat.
* **BR-04 (Zona 2: Target Sisa Bulan)**: Bulan Cut-Off+1 s/d 12 diinput untuk pos berkategori manual sebagai target penyesuaian.
* **BR-05 (1-Klik Salin dari RKA Murni)**: Tombol `[ 📋 Salin dari RKA Murni ]` menginisialisasi angka dasar secara otomatis.
* **BR-06 (Analisis Komparasi 3-Sisi)**: Ekspor menyajikan perbandingan **RKA Murni vs Realisasi Aktual vs RKAP Perubahan** ($\pm\Delta$ dan $\Delta\%$) beserta blok tanda tangan dinamis (1 s/d 6 pejabat).

### 8.2 Skema Basis Data DDL (3 Tabel Resmi PM)
```sql
CREATE TABLE IF NOT EXISTS `proyeksi_arus_kas_perubahan` (
  `id_proyeksi_perubahan` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_proyeksi_murni` INT(11) UNSIGNED DEFAULT NULL,
  `tahun_anggaran` YEAR NOT NULL,
  `nomor_dokumen` VARCHAR(100) NOT NULL,
  `judul_dokumen` VARCHAR(200) NOT NULL DEFAULT 'RKAP Proyeksi Arus Kas',
  `bulan_cutoff` TINYINT(3) UNSIGNED NOT NULL DEFAULT 6,
  `status_dokumen` ENUM('draft', 'disahkan') NOT NULL DEFAULT 'draft',
  `tanggal_pengesahan` DATETIME DEFAULT NULL,
  `disahkan_oleh` INT(11) UNSIGNED DEFAULT NULL,
  `is_locked` ENUM('0', '1') NOT NULL DEFAULT '0',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_by` INT(11) UNSIGNED DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_proyeksi_perubahan`),
  UNIQUE KEY `uq_tahun_anggaran_perubahan` (`tahun_anggaran`),
  CONSTRAINT `fk_perubahan_murni_ref` FOREIGN KEY (`id_proyeksi_murni`) 
    REFERENCES `proyeksi_arus_kas_murni` (`id_proyeksi`) 
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proyeksi_arus_kas_perubahan_detail` (
  `id_detail_perubahan` BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_proyeksi_perubahan` INT(11) UNSIGNED NOT NULL,
  `id_arus_kas` INT(11) UNSIGNED NOT NULL,
  `nominal_rka_murni` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_01` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_02` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_03` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_04` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_05` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_06` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_07` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_08` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_09` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_10` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_11` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `bulan_12` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `total_realisasi_cutoff` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `total_target_sisa` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `total_tahunan_rkap` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `deviasi_nominal` DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `deviasi_persen` DECIMAL(7,2) NOT NULL DEFAULT 0.00,
  `is_manual_override` ENUM('0', '1') NOT NULL DEFAULT '0',
  `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` INT(11) UNSIGNED DEFAULT NULL,
  PRIMARY KEY (`id_detail_perubahan`),
  UNIQUE KEY `uq_perubahan_pos` (`id_proyeksi_perubahan`, `id_arus_kas`),
  CONSTRAINT `fk_detail_perubahan_header` FOREIGN KEY (`id_proyeksi_perubahan`) 
    REFERENCES `proyeksi_arus_kas_perubahan` (`id_proyeksi_perubahan`) 
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_detail_perubahan_pos` FOREIGN KEY (`id_arus_kas`) 
    REFERENCES `master_arus_kas` (`id_arus_kas`) 
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proyeksi_arus_kas_perubahan_penandatangan` (
  `id_penandatangan` INT(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  `id_proyeksi_perubahan` INT(11) UNSIGNED NOT NULL,
  `urutan` TINYINT(3) UNSIGNED NOT NULL DEFAULT 1,
  `label_posisi` VARCHAR(100) NOT NULL,
  `jabatan` VARCHAR(150) NOT NULL,
  `nama_pejabat` VARCHAR(150) NOT NULL,
  `nomor_induk` VARCHAR(50) DEFAULT NULL,
  `posisi_kolom` ENUM('kiri', 'tengah', 'kanan') NOT NULL DEFAULT 'kanan',
  PRIMARY KEY (`id_penandatangan`),
  CONSTRAINT `fk_ttd_perubahan_header` FOREIGN KEY (`id_proyeksi_perubahan`) 
    REFERENCES `proyeksi_arus_kas_perubahan` (`id_proyeksi_perubahan`) 
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 🔒 9. SOP Penggabungan Branch ke Branch Pengembangan (Merge SOP Anti-Konflik)

Agar proses *merge* dari seluruh branch fitur (`feat/*`) ke branch target (`development` atau `core`) dapat dilakukan secara otomatis tanpa konflik file dokumentasi:

```bash
# 1. Pastikan seluruh kode fitur telah di-commit di branch feat/* terkait
git add .
git commit -m "feat(modul): implementasi fitur final"

# 2. Kembalikan berkas README.md ke versi branch core sebelum membuka Merge Request
git checkout core -- README.md
git commit -m "chore: restore core README before merge [skip-ci]"

# 3. Lakukan penggabungan (Merge) ke branch tujuan secara otomatis dan bersih
git checkout development
git merge feat/nama-modul
git push origin development
```
