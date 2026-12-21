# Standar Rekayasa UI: Zero Horizontal Scroll pada Halaman Indeks Berbasis Tabel
> **Sistem**: Dashboard Management Aurora  
> **Pemilik Proyek**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Kategori**: Standar Antarmuka Pengguna & Frontend Engineering  
> **Status**: Standar Resmi & Mutlak Tim Aurora (@aurora-team)  
> **Tanggal Rilis**: November 2026  

---

## 1. Ikhtisar & Prinsip Mutlak (Non-Negotiable Baseline)

Sesuai arahan resmi Project Manager (PM), seluruh halaman indeks (*index views*) yang menggunakan komponen tabel (baik DataTables maupun HTML Table standar) **DILARANG KERAS** memunculkan bilah gulir horizontal (*horizontal scrollbar*), baik pada level dokumen (`window` / `body`) maupun pada level kontainer tabel (`.table-responsive` / `.dataTables_wrapper`).

### Nilai Bisnis & Pengalaman Pengguna (UX)
1. **Kenyamanan Eksekutif & Operasional**: Pengguna tidak boleh dipaksa menggeser tabel ke kiri dan ke kanan hanya untuk melihat data atau tombol aksi.
2. **Kerapian Estetika Visual**: Tabel harus 100% mengisi lebar kontainer card/grid secara proporsional (*pixel-perfect fit*).
3. **Resiliensi Responsif**: Tampilan tetap utuh dan bebas overflow pada resolusi layar kerja standar (Laptop 1366×768, Desktop 1920×1080, maupun Tablet/iPad 1024×768).

---

## 2. Arsitektur Tiga Lapis (Three-Layer Architecture)

Untuk menjamin ketiadaan scroll horizontal secara berkelanjutan, tim menerapkan arsitektur tiga lapis:

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Lapisan Global CSS (app/views/template/base.volt)        │
│    - Menutup overflow-x pada wrapper tabel                  │
│    - Memastikan width: 100% !important & max-width: 100%    │
│    - Menormalisasi margin negatif Bootstrap 5 DataTables   │
│    - Membuka pembungkus teks (white-space: normal)          │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. Lapisan Konfigurasi DataTables Defaults (base.volt)      │
│    - autoWidth: false (mencegah kalkulasi pixel kaku)       │
│    - scrollX: false (mematikan dual-table scroll container) │
│    - responsive: false (menghindari child-row collapse liar)│
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. Lapisan Spesifik Modul (views/index.volt & index.js)     │
│    - Struktur kontainer bersih (tanpa scrollbar-overlay)    │
│    - Alokasi class kolom statis (.col-no, .col-status, dll) │
│    - Truncate cerdas + tooltip untuk teks parameter panjang │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Rincian Teknis Implementasi

### 3.1 Lapisan Global CSS (`base.volt`)
Kode standar yang terpasang di template dasar `base.volt`:
```css
/* ==========================================================================
   STANDAR REKAYASA UI AURORA: ZERO HORIZONTAL SCROLL PADA TABEL INDEX
   Memastikan seluruh tabel pada halaman index pas 100% tanpa scrollbar horizontal
   ========================================================================== */
.table-responsive {
    overflow-x: hidden !important; /* Mencegah munculnya scrollbar horizontal */
    width: 100% !important;
}

table.dataTable,
table.table {
    width: 100% !important;
    max-width: 100% !important;
    table-layout: auto;
    margin-left: 0 !important;
    margin-right: 0 !important;
}

/* Normalisasi margin negatif dataTables_wrapper di Bootstrap 5 */
.dataTables_wrapper {
    width: 100% !important;
    max-width: 100% !important;
    overflow-x: hidden !important;
}
.dataTables_wrapper .row {
    margin-left: 0 !important;
    margin-right: 0 !important;
}
.dataTables_wrapper .row > [class*="col-"] {
    padding-left: 0 !important;
    padding-right: 0 !important;
}

/* Wrap teks cell secara rapi agar tidak memaksa kolom melebar melampaui viewport */
table.dataTable th,
table.dataTable td,
table.table th,
table.table td {
    white-space: normal !important;
    word-wrap: break-word !important;
    word-break: break-word !important;
    vertical-align: middle;
}

/* Standar lebar kolom statis (kompak dan proporsional) */
.col-no {
    width: 50px !important;
    max-width: 55px !important;
    text-align: center !important;
    white-space: nowrap !important;
}
.col-status {
    width: 75px !important;
    max-width: 90px !important;
    text-align: center !important;
    white-space: nowrap !important;
}
/* MANDAT MUTLAK: Kolom Status Aktif/Non-Aktif berisikan MURNI INTERACTIVE TOGGLE SWITCH
   (tanpa label teks aktif/nonaktif) dan WAJIB SELALU berada di posisi PALING KANAN tabel. */
.col-action {
    width: 140px !important;
    max-width: 170px !important;
    text-align: center !important;
    white-space: nowrap !important;
}
```

### 3.2 Lapisan Konfigurasi DataTables Defaults (`base.volt`)
Setiap inisialisasi DataTables otomatis mewarisi parameter standar ini:
```javascript
$.extend(true, $.fn.dataTable.defaults, {
    autoWidth: false,   // Mencegah DataTables menyuntikkan inline style width pixel kaku
    scrollX: false,     // Menghindari kontainer tabel horizontal terpisah
    responsive: false,  // Menghindari collapse baris yang tidak terkontrol
    language: {
        // ... konfigurasi bahasa Indonesia resmi
    }
});
```

### 3.3 Lapisan View Modul (`index.volt`)
Struktur pembungkus tabel wajib mengikuti format baku:
```html
<div class="mx-n4 px-4 mx-lg-n6 px-lg-6 bg-body-emphasis border-top border-bottom border-translucent position-relative top-1">
    <div class="table-responsive">
        <table class="table table-sm fs-9 mb-0 table-striped table-bordered w-100" id="datatables-modul">
            <thead>
                <tr class="p-2 text-center align-middle">
                    <th class="col-no px-2" scope="col">NO</th>
                    <th class="sort px-2 text-start" scope="col">NAMA DATA</th>
                    <th class="col-status px-2 text-center" scope="col">STATUS</th>
                </tr>
            </thead>
            <tbody class="list" id="modul-table-body"></tbody>
        </table>
    </div>
</div>
```
> [!IMPORTANT]
> **Larangan Wrapper**: Dilarang menambahkan class `scrollbar-overlay` atau `mx-n1 px-1` pada `.table-responsive` karena margin negatifnya memicu overflow horizontal sebesar 8px pada viewport tertentu.

### 3.4 Standar Penanda Visual Baris Terpilih (Row Selection Indicator)
Untuk mempermudah pengguna membedakan data mana yang sedang aktif dipilih pada tabel, sistem secara global menerapkan 5 lapis penanda visual:
1. **Pita Batas Kiri (Left Accent Stripe)**: Sel pertama (`td:first-child`) pada baris terpilih memiliki garis batas kiri solid setebal `5px` dengan warna biru primer (`#2563eb` pada mode terang, `#3874ff` pada mode gelap).
2. **Kontras Latar Belakang Tegas (High-Contrast Tint)**: Baris terpilih menggunakan latar belakang sapphire lembut berbobot kontras tinggi (`#e0edff` pada mode terang, `#1e3a5f` pada mode gelap) dengan `--bs-table-accent-bg: transparent !important` agar tidak terhapus oleh efek zebra striping Bootstrap.
3. **Penanda Pin Nomor (Active Pin Indicator)**: Kolom nomor urut menampilkan simbol pin aktif (`● `) berwarna biru di samping angka urut.
4. **Pembatas Garis Halus (Row Outline Framing)**: Seluruh sel baris terpilih diberi garis tepi atas dan bawah halus (`1px solid #bfdbfe` / `#1e40af`) untuk membingkai baris secara utuh.
5. **Sinkronisasi Atribut Aksesibilitas**: Setiap baris yang terpilih otomatis disematkan atribut DOM semantik `aria-selected="true"` dan `data-selected="true"`.

---

## 4. Matriks Alokasi Tipe Kolom

| Tipe Kolom | Alokasi Class | Rekomendasi Lebar | Perilaku Wrap | Alignment |
| :--- | :--- | :--- | :--- | :--- |
| **Nomor Urut** | `.col-no` | $45\text{ px} - 55\text{ px}$ | `nowrap` | Center |
| **Status / Badge** | `.col-status` | $90\text{ px} - 120\text{ px}$ | `nowrap` | Center |
| **Tombol Aksi** | `.col-action` | $130\text{ px} - 170\text{ px}$ | `nowrap` | Center |
| **Tanggal / Waktu** | `.col-date` / inline | $120\text{ px} - 140\text{ px}$ | `nowrap` | Center |
| **Mata Uang / Angka** | inline | $110\text{ px} - 140\text{ px}$ | `nowrap` | Right (`text-end`) |
| **Teks Panjang (Nama/Deskripsi)** | fluid | Fleksibel (`auto` / sisa ruang) | `normal` (`word-break`) | Left (`text-start`) |
| **Parameter JSON / Raw Data** | fluid | Max $140\text{ px}$ dengan ellipsis | Ellipsis + Tooltip | Left (`text-start`) |

### Pola Truncate Teks Parameter Panjang:
Jika terdapat data teknis panjang (misal log parameter SQL/JSON), gunakan pola pemangkasan cerdas:
```javascript
{
    data: 'data_parameter',
    className: 'align-middle font-monospace fs-10',
    render: function (data) {
        if (!data || data === 'null') return '-';
        let str = data.toString();
        let shortStr = str.length > 50 ? str.substring(0, 50) + '...' : str;
        return `<span title="${str.replace(/"/g, '&quot;')}">${shortStr}</span>`;
    }
}
```

---

## 5. Daftar Anti-Pattern (Larangan Keras)

1. ❌ **Dilarang `overflow-x: auto` atau `overflow-x: scroll` pada container tabel indeks**:  
   Penggunaan ini secara aktif mengundang kemunculan bilah scroll horizontal jika ada selisih subpixel.
2. ❌ **Dilarang `white-space: nowrap` pada kolom data dinamis**:  
   Nama user, nama barang, atau deskripsi panjang akan memanjang lurus ke samping tanpa batas, memaksa tabel meluber keluar layar.
3. ❌ **Dilarang membiarkan `margin-left: -0.75rem` pada `.dataTables_wrapper .row`**:  
   Margin negatif bawaan Bootstrap 5 harus dinormalisasi menjadi `0` agar tidak menembus batas card.
4. ❌ **Dilarang menyetel `min-width` pixel tinggi pada `<th>`**:  
   Hindari `min-width: 300px` atau sejenisnya pada banyak kolom yang jika dijumlahkan melampaui lebar layar 1024px/1366px.
5. ❌ **Dilarang menggunakan `scrollX: true` pada inisialisasi DataTables**:  
   Opsi ini membelah tabel menjadi dua elemen tabel terpisah (header table & body table) dengan sinkronisasi scroll horizontal internal yang kaku.

---

## 6. Prosedur Uji Mutu & Verifikasi QA

Sebelum menandatangani rilis modul baru (*QA Sign-Off*), Quality & Release Specialist wajib memverifikasi:

```javascript
// Jalankan verifikasi ini di konsol browser pengujian:
const hasWindowHScroll = document.documentElement.scrollWidth > document.documentElement.clientWidth;
const hasTableWrapperHScroll = Array.from(document.querySelectorAll('.table-responsive')).some(
    el => el.scrollWidth > el.clientWidth
);

console.log("Window Horizontal Scroll:", hasWindowHScroll ? "FAIL" : "PASS (Zero)");
console.log("Table Wrapper Horizontal Scroll:", hasTableWrapperHScroll ? "FAIL" : "PASS (Zero)");
```

**Kriteria Lolos Mutlak**:
- Window Horizontal Scroll: **PASS (Zero)**
- Table Wrapper Horizontal Scroll: **PASS (Zero)**
- Tidak ada teks yang terpotong secara aneh (seluruh teks panjang wrap ke bawah dengan proporsional).

---

## 7. Standar Mutlak Tipografi Header Tabel (`<thead> <th>`): Konsistensi Font Style & Font Size
> **Mandat Mutlak Project Manager (PM)**: *"Perhatikan header font pada tabel, font style dan font size harus konsisten!"*

Untuk menjamin seluruh modul di sistem Aurora memiliki tampilan estetika eksekutif yang seragam tanpa variasi acak antar developer/modul, seluruh header tabel (`thead th`) diatur secara terpusat pada `app/views/template/base.volt` dengan 6 aturan baku:

### 7.1 Matriks Karakteristik Tipografi Header Baku
| Properti CSS | Nilai Standar Baku | Tujuan & Justifikasi Desain |
| :--- | :--- | :--- |
| **`font-family`** | `"Nunito Sans", system-ui, sans-serif` | Mengikuti font tipografi resmi lokal Aurora (100% konsisten) |
| **`font-size`** | **`0.78rem !important`** (setara `fs-9` eksekutif) | Proporsional, tajam, dan tidak terlalu besar/kecil |
| **`font-weight`** | **`700 !important`** (`bold`) | Memberikan bobot hierarki tegas pembeda antara judul kolom dan isi data |
| **`font-style`** | **`normal !important`** | Dilarang miring (*italic*), wajib tegak bersih |
| **`text-transform`** | **`uppercase !important`** | Seluruh judul kolom wajib berhuruf kapital (misal: `NO`, `KODE POS`, `NAMA POS`, `STATUS`) |
| **`letter-spacing`** | **`0.03em !important`** | Jarak antar huruf rapi dan nyaman dibaca pada teks kapital |
| **`vertical-align`** | **`middle !important`** | Posisi teks vertikal berada tepat di tengah sel header |
| **Warna Teks (Light Mode)** | **`#1e293b !important`** (Slate-800) | Kontras tinggi dan jelas terbaca di atas latar belakang terang |
| **Warna Teks (Dark Mode)** | **`#f1f5f9 !important`** (Slate-100) | Terang dan kontras tinggi di atas latar belakang gelap |

### 7.2 Implementasi Global CSS di `base.volt`
```css
/* ==========================================================================
   STANDAR REKAYASA UI AURORA: KONSISTENSI FONT HEADER TABEL (THEAD TH)
   Sesuai mandat baku PM: Font style, font size, font weight, dan text transform
   pada seluruh header tabel (DataTables & tabel HTML) wajib 100% konsisten.
   ========================================================================== */
table.dataTable thead th,
table.table thead th,
.table thead th {
    font-size: 0.78rem !important;        /* Ukuran font seragam setara fs-9 eksekutif */
    font-weight: 700 !important;          /* Tebal konsisten (bold) */
    font-style: normal !important;        /* Gaya normal tegak bebas miring */
    text-transform: uppercase !important; /* Huruf kapital seragam */
    letter-spacing: 0.03em !important;    /* Kerapatan huruf rapi & proporsional */
    vertical-align: middle !important;
    white-space: normal !important;
    word-wrap: break-word !important;
}

:root:not([data-bs-theme="dark"]) table.dataTable thead th,
:root:not([data-bs-theme="dark"]) table.table thead th,
:root:not([data-bs-theme="dark"]) .table thead th {
    color: #1e293b !important;            /* Slate-800 kontras tinggi */
}

:root[data-bs-theme="dark"] table.dataTable thead th,
:root[data-bs-theme="dark"] table.table thead th,
:root[data-bs-theme="dark"] .table thead th {
    color: #f1f5f9 !important;            /* Slate-100 terang kontras */
}
```

### 7.3 Struktur HTML Markup Baku di File Volt Modul
Setiap pengembang modul wajib menuliskan tag tabel dan `<thead>` tanpa kelas `sort` maupun atribut `data-multi-sort`:
```html
<table class="table table-sm fs-9 mb-0 table-striped table-bordered w-100" id="datatables-[nama-modul]">
    <thead>
        <tr class="p-2 text-center align-middle">
            <th class="col-no px-2" style="width: 40px;">NO</th>
            <th class="px-2 text-center" style="width: 140px;">KODE DATA</th>
            <th class="px-2 text-start">NAMA DATA</th>
            <th class="col-status px-2 text-center" style="width: 80px;">STATUS</th>
        </tr>
    </thead>
    <tbody class="list" id="[nama-modul]-table-body"></tbody>
</table>
```

> **Catatan Mutlak (Non-Sort Header Indeks)**: Seluruh DataTables halaman indeks wajib menonaktifkan pengurutan kolom (`ordering: false` di `AuroraCrud.create()` maupun DataTables kustom), serta dilarang menyematkan atribut `data-multi-sort="true"` maupun kelas `sort` pada elemen `<th>`.

---

## 8. Standar Margin Bawah Card Tombol Simpan & Batal (Footer Clearance)
Pada halaman form atau halaman pengaturan non-modal yang memiliki card action bar tombol **Simpan / Batal** (`<div class="card-soft ...">`) atau card konten di bagian bawah halaman, **WAJIB** menyertakan margin bawah minimal `mb-5` (contoh: `class="card-soft bg-body-emphasis px-3 py-2 d-flex justify-content-end align-items-center gap-2 mt-4 mb-5"`) agar kartu tidak menempel atau bertabrakan dengan garis batas atas `.footer` (`position-absolute`).
