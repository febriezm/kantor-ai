# Standar Baku Modul Indeks: DataTables Server-Side, Filter Seluruh Kolom, & Ekspor Minimalis (Excel & PDF)

> **Status**: Standar Resmi & Wajib (Mandat Mutlak Project Manager - Perumda Air Minum Tirta Patriot)  
> **Versi**: 1.0 (November 2026)  
> **Target Pengguna**: Solution Architect, Programmer (Full-Stack Engineer), QA Tester (Release Specialist)  
> **Ruang Lingkup**: Seluruh modul berbasis tabel / data master / transaksi di lingkungan aplikasi Aurora

---

## 1. Ikhtisar & Mandat Project Manager

Sesuai instruksi resmi Project Manager (PM), setiap modul di aplikasi Aurora yang menyajikan data indeks berbasis tabel **WAJIB SECARA DEFAULT** menerapkan standar 4 pilar:

1. **Pilar 1: DataTables Server-Side Paginator**:
   - Wajib berjalan secara server-side melalui query builder Phalcon untuk performa tinggi pada volume data besar.
   - Wajib mematuhi standar *Zero Horizontal Scroll* (lebar 100%, text-wrapping, tanpa scrollbar horizontal).
2. **Pilar 2: Filter Pencarian Komprehensif Seluruh Kolom**:
   - Modal filter wajib menyediakan opsi pencarian untuk **seluruh kolom data yang relevan di database** (kode, nama, kategori/satuan, rentang nominal/harga, tanggal, dan status).
   - Dilengkapi *autocomplete / datalist* dinamis dari database untuk kolom kategori/satuan.
   - Wajib menyediakan tombol **Reset Filter** untuk mengosongkan seluruh kriteria pencarian dalam satu klik.
3. **Pilar 3: Fitur Cetak Dokumen Minimalis Eksekutif (Excel & PDF)**:
   - Wajib menyediakan 2 format ekspor: **Excel (`.xlsx`)** dan **PDF (`.pdf`)**.
   - Desain wajib bernuansa **Minimalis Eksekutif Modern** mencerminkan identitas resmi Perumda Air Minum Tirta Patriot Kota Bekasi.
   - **Syarat Mutlak Sinkronisasi**: Data yang dicetak ke Excel maupun PDF **100% wajib menghormati filter pencarian yang sedang aktif**. Bila filter sedang menyaring nama "Pipa", maka dokumen yang diunduh hanya berisi data pipa dan mencantumkan keterangan kriteria filter tersebut.
   - **Standar Default Tanpa Tanda Tangan**: Seluruh cetakan dokumen (baik PDF maupun Excel) **WAJIB TERCETAK DEFAULT TANPA BLOK TANDA TANGAN**. Format tanda tangan pengesahan HANYA dibuat jika PM secara eksplisit memintanya untuk modul tersebut.
4. **Pilar 4: Toggle Switch Status Aktif/Nonaktif Langsung di DataTables (Wajib di Kolom Paling Kanan)**:
   - Untuk data yang memiliki kolom status aktif dan nonaktif, proses pengubahan status **dilakukan langsung di DataTables** menggunakan toggle switch interaktif tanpa perlu membuka modal edit.
   - Kolom status dengan toggle ini **WAJIB SELALU DIPOSISIKAN DI PALING KANAN TABEL**.
   - Dilindungi izin hak akses `hak_ubah` (`is_can_update == '1'`). Jika user tidak berhak, switch otomatis berstatus `disabled`.
   - Menggunakan optimasi interaksi (*stop propagation* anti-row select, proteksi race condition, dan auto-rollback saat gagal).

---

## 2. Pilar 1: Standar Arsitektur DataTables Server-Side

### 2.1 Pola Response JSON DataTables
Setiap Controller modul wajib menyediakan endpoint `POST /datatable` dengan payload kembalian standar:
```json
{
  "draw": 1,
  "recordsTotal": 120,
  "recordsFiltered": 15,
  "data": [
    {
      "id": 1,
      "kode_barang": "BRG-001",
      "nama_barang": "Pipa HDPE OD 63mm",
      "satuan": "Meter",
      "harga": "48500.00",
      "status": 1,
      "DT_RowId": 1
    }
  ]
}
```

### 2.2 Keamanan & Proteksi CSRF
- Request DataTables AJAX wajib menyertakan header keamanan `X-CSRF-Token`:
  ```javascript
  $.ajaxSetup({
      beforeSend: function (xhr) {
          var meta = document.querySelector('meta[name="csrf-token"]');
          if (meta) {
              xhr.setRequestHeader('X-CSRF-Token', meta.getAttribute('content'));
          }
      }
  });
  ```

### 2.3 Standar Baku Penanda Visual Baris Terpilih (Row Selection Standard)
Sesuai arahan resmi PM, setiap baris tabel yang dipilih/diklik oleh user **WAJIB SECARA DEFAULT** memiliki 5 atribut dan penanda visual tegas:
1. **Pita Batas Kiri Solid (*Left Accent Stripe*)**: Sel pertama (`td:first-child`) pada baris terpilih memiliki garis batas kiri solid setebal `5px` dengan warna biru primer (`#2563eb` pada mode terang, `#3874ff` pada mode gelap).
2. **Kontras Latar Belakang Tegas (*Sapphire Tint*)**: Baris terpilih menggunakan latar belakang sapphire lembut berbobot kontras tinggi (`#e0edff` pada mode terang, `#1e3a5f` pada mode gelap) dengan `--bs-table-accent-bg: transparent !important` agar warna stabil di atas efek zebra striping Bootstrap.
3. **Penanda Pin Aktif pada Kolom Nomor**: Kolom nomor urut menampilkan simbol pin aktif (`● `) berwarna biru di samping angka urut.
4. **Pembatas Garis Halus (*Row Outline Framing*)**: Seluruh sel baris terpilih diberi garis tepi atas dan bawah halus (`1px solid #bfdbfe` / `#1e40af`) untuk membingkai baris secara utuh.
5. **Sinkronisasi Atribut Aksesibilitas**: Setiap baris yang terpilih otomatis disematkan atribut DOM semantik `aria-selected="true"` dan `data-selected="true"`.

### 2.4 Header Kolom Indeks Tanpa Sort & Jarak Bawah Card Aksi
1. **Header DataTables Indeks Tanpa Sort**: Seluruh DataTables pada halaman indeks wajib menonaktifkan fitur pengurutan kolom (`ordering: false` sebagai bawaan pada `AuroraCrud.create()` maupun inisialisasi `.DataTable()` kustom), serta **dilarang** memakai `data-multi-sort="true"` ataupun kelas `sort` pada tag `<th>`.
2. **Margin Bawah Card Tombol Simpan & Batal**: Pada halaman form/pengaturan, kontainer card action bar tombol **Simpan / Batal** maupun card paling bawah wajib memiliki kelas margin bawah minimal `mb-5` (`mt-4 mb-5`) agar memiliki ruang aman di atas garis batas `.footer`.

---

## 3. Pilar 2: Filter Pencarian Komprehensif Seluruh Kolom

### 3.1 Pola Helper Terpusat `buildFilterConditions()` (Single Source of Truth)
Untuk mencegah duplikasi logika dan menjamin konsistensi 100% antara DataTables, Excel, dan PDF, setiap Controller **WAJIB** memiliki helper filter privat:

```php
private function buildFilterConditions(): array
{
    $getVal = function (string $key) {
        $val = $this->request->getQuery($key) ?? $this->request->getPost($key) ?? $this->request->get($key);
        return $val !== null ? trim((string) escape_xss($val)) : '';
    };

    $search_kode   = $getVal('search_kode');
    $search_nama   = $getVal('search_nama');
    $search_satuan = $getVal('search_satuan');
    $harga_min_raw = $getVal('harga_min');
    $harga_max_raw = $getVal('harga_max');
    $search_status = $getVal('search_status');

    $conditions   = [];
    $bind         = [];
    $filterLabels = [];

    if ($search_kode !== '') {
        $conditions[] = 'kode_barang LIKE :kode:';
        $bind['kode'] = '%' . $search_kode . '%';
        $filterLabels[] = 'Kode: "' . $search_kode . '"';
    }

    if ($search_nama !== '') {
        $conditions[] = 'nama_barang LIKE :nama:';
        $bind['nama'] = '%' . $search_nama . '%';
        $filterLabels[] = 'Nama: "' . $search_nama . '"';
    }

    if ($search_satuan !== '') {
        $conditions[] = 'satuan LIKE :satuan:';
        $bind['satuan'] = '%' . $search_satuan . '%';
        $filterLabels[] = 'Satuan: "' . $search_satuan . '"';
    }

    if ($harga_min_raw !== '') {
        $hMin = (float) str_replace(['.', ','], ['', '.'], $harga_min_raw);
        $conditions[] = 'harga >= :harga_min:';
        $bind['harga_min'] = $hMin;
        $filterLabels[] = 'Harga Min: Rp ' . number_format($hMin, 0, ',', '.');
    }

    if ($harga_max_raw !== '') {
        $hMax = (float) str_replace(['.', ','], ['', '.'], $harga_max_raw);
        $conditions[] = 'harga <= :harga_max:';
        $bind['harga_max'] = $hMax;
        $filterLabels[] = 'Harga Max: Rp ' . number_format($hMax, 0, ',', '.');
    }

    if ($search_status !== '' && in_array($search_status, ['0', '1', 0, 1], true)) {
        $conditions[] = 'status = :status:';
        $bind['status'] = (int) $search_status;
        $filterLabels[] = 'Status: ' . ((int) $search_status === 1 ? 'Aktif' : 'Non-Aktif');
    }

    return [
        'conditions'    => $conditions,
        'bind'          => $bind,
        'filterSummary' => !empty($filterLabels) ? implode(' | ', $filterLabels) : 'Semua Data (Tanpa Filter)',
        'rawFilters'    => [
            'kode'   => $search_kode,
            'nama'   => $search_nama,
            'satuan' => $search_satuan,
            'h_min'  => $harga_min_raw,
            'h_max'  => $harga_max_raw,
            'status' => $search_status,
        ]
    ];
}
```

### 3.2 Antarmuka Modal Filter Standar Baku (Volt & JavaScript)
Sesuai instruksi Project Manager (PM), format modal filter diseragamkan 100% mengikuti standar referensi **Master Barang**:

1. **Struktur HTML Modal Filter Baku (`index.volt`)**:
   - Modal ID wajib `#filterModal` bertipe `modal-md` dan `modal-dialog-centered`.
   - Judul modal menggunakan `<h4 class="mb-0"><span class="fas fa-filter text-primary me-2"></span>Filter [Nama Modul]</h4>`.
   - Setiap baris filter dibungkus dalam `.input-group.input-group-sm` dengan susunan 3 elemen:
     1. Checkbox toggle `.form-check-input.toggle-input` (misal `chk_kode`, `chk_nama`, `chk_status`).
     2. Label span `.input-group-text.fw-bold` dengan lebar seragam (contoh: `style="width: 100px;"`).
     3. Kontrol input / select (`.form-control.form-control-sm` atau `.form-select.form-select-sm`).
   - Bagian footer modal:
     - Sisi Kiri: Tombol `#btn-reset-filter` (`btn-outline-secondary`) dengan ikon `<span class="fas fa-undo me-1"></span>Reset Filter`.
     - Sisi Kanan: Tombol Batal (`btn-lighter-grey` dengan `data-bs-dismiss="modal"`) dan Tombol `#btn-search` (`btn-primary`) dengan ikon `<span class="fas fa-search me-1"></span>Terapkan Filter`.

   ```html
   <!-- Modal Filter Lengkap Standar Baku -->
   <div class="modal fade" id="filterModal" data-bs-backdrop="static" data-bs-keyboard="false" tabindex="-1" aria-hidden="true">
       <div class="modal-dialog modal-md modal-dialog-centered">
           <div class="modal-content bg-body-highlight p-4">
               <div class="modal-header justify-content-between border-0 p-0 mb-3">
                   <h4 class="mb-0">
                       <span class="fas fa-filter text-primary me-2"></span>Filter Data [Nama Modul]
                   </h4>
                   <button class="btn btn-sm btn-phoenix-secondary" data-bs-dismiss="modal" aria-label="Close">
                       <span class="fas fa-times text-danger"></span>
                   </button>
               </div>
               <div class="modal-body px-0 py-2">
                   <form id="form-filter">
                       <!-- Filter Berbasis Checkbox Toggle -->
                       <div class="mb-3">
                           <div class="input-group input-group-sm">
                               <span class="input-group-text">
                                   <input class="form-check-input toggle-input" name="chk_kode" id="chk_kode" type="checkbox"/>
                               </span>
                               <span class="input-group-text fw-bold" style="width: 100px;">Kode</span>
                               <input class="form-control form-control-sm" type="text" id="search_kode" name="search_kode" placeholder="Cari Kode..."/>
                           </div>
                       </div>

                       <div class="mb-3">
                           <div class="input-group input-group-sm">
                               <span class="input-group-text">
                                   <input class="form-check-input toggle-input" name="chk_status" id="chk_status" type="checkbox"/>
                               </span>
                               <span class="input-group-text fw-bold" style="width: 100px;">Status</span>
                               <select class="form-select form-select-sm" id="search_status" name="search_status">
                                   <option value="">Semua Status</option>
                                   <option value="1">Aktif</option>
                                   <option value="0">Non-Aktif</option>
                               </select>
                           </div>
                       </div>
                   </form>
               </div>
               <div class="modal-footer border-0 pt-4 px-0 pb-0 justify-content-between">
                   <button class="btn btn-sm btn-outline-secondary px-3 my-0" id="btn-reset-filter" title="Kosongkan seluruh filter">
                       <span class="fas fa-undo me-1"></span>Reset Filter
                   </button>
                   <div>
                       <button class="btn btn-sm btn-lighter-grey px-3 my-0 me-1" data-bs-dismiss="modal">Batal</button>
                       <button class="btn btn-sm btn-primary my-0" id="btn-search">
                           <span class="fas fa-search me-1"></span>Terapkan Filter
                       </button>
                   </div>
               </div>
           </div>
       </div>
   </div>
   ```

2. **Inisialisasi JavaScript (`index.js`)**:
   - Diinisialisasi melalui `AuroraCrud.initFilterPersistence`:
     ```javascript
     var filterManager = AuroraCrud.initFilterPersistence({
         form: '#form-filter',
         modal: '#filterModal',
         btnFilter: '#btn-filter',
         btnSearch: '#btn-search',
         btnReset: '#btn-reset-filter',
         bar: '#active-filters-bar',
         chipsContainer: '#active-filter-chips',
         btnResetBar: '#btn-reset-filter-bar',
         tableSelector: '#datatables-[nama-modul]',
         onFilterChange: function () {
             refreshData();
         }
     });
     ```
   - Helper serialisasi parameter aktif untuk DataTables dan tombol ekspor (PDF/Excel):
     ```javascript
     function getActiveFilterParams() {
         if (filterManager && typeof filterManager.getActiveQueryString === 'function') {
             return filterManager.getActiveQueryString();
         }
         var params = {};
         if ($("#chk_kode").is(":checked") && $("#search_kode").val()) params.search_kode = $("#search_kode").val();
         if ($("#chk_status").is(":checked") && $("#search_status").val() !== "") params.search_status = $("#search_status").val();
         return $.param(params);
     }
     ```

### 3.3 Standar Mutlak Persistensi Filter & Bilah Informasi Filter Aktif (The Active Filter Guarantee)
Sesuai instruksi baku Project Manager (PM), seluruh modul yang memiliki filter **WAJIB MENYIMPAN KONDISI FILTER TERAKHIR KE `localStorage` DAN MENYEDIAKAN BILAH INFORMASI FILTER AKTIF**:

1. **Penyimpanan State Terisolasi (*Namespace LocalStorage*)**:
   - Disimpan pada kunci terisolasi per URL modul:  
     `const storageKey = 'aurora_filter_' + window.location.pathname.replace(/\/+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');`
   - Menyimpan seluruh nilai input form filter, status checkbox toggle, dan nilai AutoNumeric.
2. **Auto-Restore saat Refresh / Navigasi Halaman**:
   - Saat halaman dibuka atau di-refresh (F5), `FilterManager` otomatis membaca `localStorage`, mengaktifkan toggle checkbox, mengisi kembali input/select/AutoNumeric, dan langsung menyajikan data tersaring pada request DataTables pertama tanpa mengharuskan pengguna mengulang pengisian filter.
3. **Bilah Informasi Filter Aktif (`#active-filters-bar`)**:
   - Ditempatkan tepat di atas kontainer tabel (`.table-responsive`).
   - Menyajikan kriteria filter yang sedang aktif dalam format badge/chips interaktif yang jelas dan elegan:  
     `Filter Aktif: [Kode: BRG-001 ×] [Nama: Pipa ×] [Harga: Rp 1.000.000,00 s/d Rp 3.000.000,00 ×] [Reset Semua Filter]`
   - Tombol silang (`×`) pada masing-masing chip langsung menghapus filter spesifik tersebut, memperbarui storage, dan me-reload DataTables.
   - Tombol **"Reset Semua Filter"** langsung membersihkan seluruh kriteria filter dalam satu klik tanpa perlu membuka modal filter.
   - Jika tidak ada filter aktif, bilah ini otomatis tersembunyi (`d-none`).
4. **Implementasi Terpusat di `crud-helper.js`**:
   - Fungsionalitas ini ditangani secara universal oleh `AuroraCrud.initFilterPersistence(options)` / `AuroraCrud.FilterManager`.
   - Modul yang dibangun dengan `AuroraCrud.create()` mendapatkan fungsionalitas ini secara otomatis 100%.

---

## 4. Pilar 3: Standar Cetak & Ekspor Dokumen Minimalis Eksekutif

### 4.1 Proteksi Otorisasi RBAC (`hak_cetak`)
- Aksi `exportExcelAction` dan `exportPdfAction` wajib dilindungi oleh otorisasi `hak_cetak` (secara otomatis ditangani oleh `BaseController`).
- Tombol cetak di antarmuka Volt disyaratkan tampil **hanya jika** pengguna memiliki izin:
  ```jinja2
  {% if is_can_print is defined and is_can_print == '1' %}
      <button class="btn btn-sm btn-outline-danger" id="btn-export-pdf" title="Cetak Dokumen PDF sesuai filter aktif">
          <span class="fas fa-file-pdf me-1"></span>Cetak PDF
      </button>
      <button class="btn btn-sm btn-outline-success" id="btn-export-excel" title="Cetak Dokumen Excel sesuai filter aktif">
          <span class="fas fa-file-excel me-1"></span>Cetak Excel
      </button>
  {% endif %}
  ```

---

### 4.2 Spesifikasi Format Excel Minimalis Eksekutif
- **Library**: `PhpOffice\PhpSpreadsheet`
- **Aturan Tipografi & Warna**:
  - Font utama: `Segoe UI` atau `Calibri`, ukuran 10 pt (data) dan 11 pt (header).
  - Judul Instansi: Baris 1 `PERUMDA AIR MINUM TIRTA PATRIOT KOTA BEKASI`, Baris 2 `LAPORAN DATA [NAMA MODUL]`.
  - Metadata Header: Tanggal cetak (WIB), nama user pencetak, dan ringkasan filter aktif (`Kriteria Filter: ...`).
  - Baris Header Tabel: Background Navy Slate (`#1E293B`), teks warna putih tebal (`#FFFFFF`), alignment center, tinggi baris 26 pt.
  - Border: Garis tipis halus (*thin border* `#E2E8F0`).
  - Baris Data Bergantian (*Zebra Striping*): Baris genap putih (`#FFFFFF`), baris ganjil soft grey (`#F8FAFC`).
  - Format Kolom Numerik / Uang: `"Rp "#,##0` atau `#,##0.00` dengan alignment kanan (*right-aligned*).
  - Kolom Status: Teks tebal hijau untuk Aktif dan merah untuk Non-Aktif.
  - Baris Total / Ringkasan: Background slate terang (`#F1F5F9`), teks tebal, formula `SUM()` dinamis.
  - Auto-fit Column Width: Seluruh kolom disesuaikan lebarnya secara otomatis (`setAutoSize(true)`).

---

### 4.3 Spesifikasi Format PDF Minimalis Eksekutif
- **Library**: `Fpdf\Fpdf`
- **Aturan Tata Letak & Geometri**:
  - Ukuran Kertas: **A4 Portrait** (210 mm x 297 mm) atau **A4 Landscape** untuk tabel lebih dari 7 kolom.
  - Margin: Kiri 10 mm, Kanan 10 mm, Atas 12 mm, Bawah 12 mm.
  - **Zero Horizontal Overflow**: Total lebar seluruh kolom tabel wajib **TEPAT SAMA DENGAN AREA CETAK BERSIH** (A4 Portrait = 190 mm, Landscape = 277 mm).
- **Struktur Dokumen**:
  1. **Kop Minimalis Resmi**:
     - **Logo Resmi PDAM / Perusahaan** di sisi kiri (tinggi 14-16 mm). Sesuai aturan baku PM, kop dokumen **wajib menggunakan Logo Resmi PDAM** (`company.image_logo_pdam` / `report.logo`), terpisah mutlak dari **Logo Aplikasi** (`app.image_logo`) yang diperuntukkan khusus bagi antarmuka sistem (navbar, login, branding aplikasi).
     - Teks Nama Perusahaan tebal 11 pt, judul modul 12 pt, alamat & kontak 8 pt.
     - Garis pemisah ganda tipis (garis tebal 0.8 pt disusul garis tipis 0.2 pt).
  2. **Info Metadata**:
     - Waktu cetak, nama operator, dan kriteria filter aktif dicetak rapi sebelum tabel.
  3. **Tabel Data Dinamis (Anti-Overlap)**:
     - Header tabel warna Navy Slate (`RGB 30, 41, 59`), teks putih tebal.
     - Menggunakan helper perhitungan tinggi baris dinamis (`GetNbLines()`) agar teks deskripsi/nama yang panjang melakukan *word-wrap* ke bawah secara proporsional tanpa terpotong atau menimpa baris berikutnya.
  4. **Baris Ringkasan Total**:
     - Akumulasi total record dan total nominal di bagian bawah tabel.
  5. **Aturan Mutlak Default Tanpa Tanda Tangan (Blok Pengesahan HANYA Jika Diminta)**:
     - Sesuai instruksi baku PM, untuk seluruh dokumen cetakan (baik PDF maupun Excel), **JIKA PM TIDAK SECARA EKSPLISIT MEMINTA DIBUATKAN FORMAT TANDA TANGAN, MAKA CETAKAN (PDF & EXCEL) TERCETAK DEFAULT TANPA BLOK TANDA TANGAN**.
     - Dokumen berakhir rapi tepat di bawah baris ringkasan total.
     - Seluruh metadata legalitas audit (waktu cetak, nama operator/user pencetak, dan penomoran halaman) cukup disajikan secara elegan pada footer dokumen (`Dicetak: [Waktu]  |  Oleh: [User]` di kiri dan `Halaman X dari Y` di kanan).
     - Format tanda tangan (lokasi, tanggal, jabatan, nama penandatangan) **HANYA disertakan jika PM secara eksplisit meminta format tanda tangan untuk modul/laporan tersebut**.

---

## 5. Pilar 4: Standar Toggle Switch Status Aktif/Nonaktif Langsung di DataTables

### 5.1 Mandat Penempatan Kolom Paling Kanan
- **Aturan Posisi Mutlak**: Setiap tabel modul data yang memiliki kolom status aktif dan nonaktif, kolom status **WAJIB SELALU BERADA DI PALING KANAN TABEL** (kolom terakhir).
- **Format Bersih (Murni Toggle Saja)**: Sesuai instruksi PM, kolom status **CUKUP MENAMPILKAN TOGGLE SWITCH SAJA TANPA LABEL TEKS AKTIF / NON-AKTIF**. Indikasi status cukup terbaca dari posisi switch (On/Off) dan atribut `title` tooltip interaktif.
- **Spesifikasi Kolom**:
  - Class header: `class="col-status px-2 text-center"` dengan `style="width: 80px;"`.
  - Class body: `class="align-middle text-center col-status"`.
  - Non-orderable: `orderable: false` pada definisi kolom DataTables.

### 5.2 Desain UI & Markup HTML Komponen Toggle
Render sel DataTables murni menggunakan Bootstrap 5 form-switch yang berpusat di tengah sel (*d-inline-flex justify-content-center*):
```javascript
{
    data: "status",
    orderable: false,
    className: "align-middle text-center col-status",
    render: function (data, type, row) {
        if (type !== 'display') {
            return data;
        }
        var isChecked = (data == "1" || data === 1) ? " checked" : "";
        var isDisabled = (typeof isCanUpdate !== "undefined" && !isCanUpdate) ? " disabled" : "";
        var tooltipText = (data == "1" || data === 1) ? "Status Aktif (Klik untuk menonaktifkan)" : "Status Non-Aktif (Klik untuk mengaktifkan)";
        var escapedName = (row && (row.nama || row.nama_barang)) ? String(row.nama || row.nama_barang).replace(/"/g, "&quot;") : "";
        var rowId = (row && row.id) ? row.id : "";

        return '<div class="form-check form-switch d-inline-flex justify-content-center m-0 p-0" style="min-height: auto;">' +
            '<input class="form-check-input switch-status-toggle" type="checkbox" role="switch" ' +
            'data-id="' + rowId + '" data-name="' + escapedName + '"' + isChecked + isDisabled + ' ' +
            'title="' + tooltipText + '" ' +
            'style="cursor: pointer; float: none; margin: 0; width: 2.2em; height: 1.15em;">' +
            '</div>';
    }
}
```

### 5.3 Protokol Event Handler & Ketahanan UX
Untuk menjamin pengalaman pengguna yang sempurna, skrip JavaScript wajib mematuhi 4 kaidah:
1. **Stop Event Propagation**: Mencegah klik toggle memicu seleksi/highlight baris DataTables (`createdRow`).
   ```javascript
   $(document).on("click", ".switch-status-toggle", function (e) {
       e.stopPropagation();
   });
   ```
2. **Race-Condition Lock**: Checkbox dinonaktifkan sementara (`prop("disabled", true)`) saat AJAX sedang berjalan.
3. **Auto-Rollback on Error**: Jika request gagal, ditolak server, atau mengalami error 403 Forbidden, checkbox otomatis dikembalikan ke posisi semula (`prop("checked", !isChecked)`) disertai notifikasi error informatif.
4. **Sinkronisasi Baris Aktif**: Jika baris yang statusnya diubah kebetulan sedang terpilih (`rowData`), nilai `rowData.status` langsung diperbarui secara instan.

### 5.4 Backend Controller & Proteksi RBAC Otomatis
1. **Endpoint Standar**: Controller wajib menyediakan aksi `@routePost('/updateStatus')`.
2. **Auto-Guarding RBAC**: Aksi `updatestatus` otomatis dipetakan ke otorisasi `hak_ubah` pada `BaseController::$aclActionRights`. Jika user tidak memiliki hak ubah, server mengembalikan status HTTP 403 Forbidden.
3. **Template Volt Injection**:
   > **Catatan Mutlak**: Blok `{% block inline_script %}` pada template dasar `base.volt` sudah dibungkus oleh tag `<script>...</script>`. **DILARANG KERAS** menyertakan tag `<script>` bersarang di dalam blok ini karena akan memutus eksekusi parser JavaScript browser.
   ```volt
   {% block inline_script %}
       var isCanUpdate = {{ (is_can_update is defined and is_can_update == '1') ? 'true' : 'false' }};
       {% include "index.js" %}
   {% endblock %}
   ```

---

## 6. Matriks Checklist Verifikasi QA & Pengujian

Sebelum modul baru atau perubahan modul diserahkan kepada Project Manager, QA Tester wajib memvalidasi daftar periksa berikut:

| No | Parameter Verifikasi | Kriteria Kelulusan |
| :---: | :--- | :--- |
| 1 | **DataTables HTTP Status** | Pemanggilan `POST /datatable` merespons HTTP 200 dengan format JSON terstruktur. |
| 2 | **Zero Horizontal Scroll** | Halaman indeks tidak memunculkan scrollbar horizontal pada resolusi laptop standar (1366px - 1920px). |
| 3 | **Filter Komprehensif** | Seluruh kolom utama dapat difilter secara independen maupun kombinasi. |
| 4 | **Reset Filter** | Tombol reset mengosongkan semua isian dan me-reload DataTables ke kondisi awal. |
| 5 | **Posisi Kolom Status** | Kolom Status Aktif/Non-Aktif **100% berada di paling kanan tabel** (kolom paling akhir). |
| 6 | **Toggle Switch Interaktif** | Mengklik switch langsung mengubah status di database via AJAX tanpa reload halaman. |
| 7 | **Stop Propagation Row Select** | Mengklik toggle switch tidak memicu highlight seleksi baris. |
| 8 | **Proteksi Izin Ubah (RBAC)** | Toggle switch berstatus `disabled` jika pengguna tidak memiliki izin `is_can_update == '1'`. |
| 9 | **Auto-Rollback on Error** | Jika server merespons error/403, posisi switch otomatis kembali ke nilai semula dan menampilkan pesan error. |
| 10 | **Header Ekspor Excel & PDF** | Berkas `.xlsx` dan `.pdf` terunduh dengan tipe konten yang sesuai dan styling eksekutif. |
| 11 | **Sinkronisasi Filter Ekspor** | Data yang diunduh (Excel & PDF) 100% konsisten dengan kriteria filter pencarian aktif. |
| 12 | **Estetika Dokumen** | Format cetak rapi, font sans-serif elegan, kop resmi Tirta Patriot, dan bebas dari teks bertumpuk. |
