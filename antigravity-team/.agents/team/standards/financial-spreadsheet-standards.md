# Standar Rekayasa UI: Lembar Kerja Keuangan Matriks Multi-Periode & Tema Putih Bersih (The Financial Spreadsheet & Crisp White Workspace Standard)
> **Sistem**: Dashboard Management Aurora  
> **Pemilik Proyek**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Kategori**: Standar Antarmuka Pengguna & Frontend Engineering  
> **Status**: Standar Resmi & Mutlak Tim Aurora (@aurora-team)  
> **Tanggal Rilis**: November 2026 (Disahkan Resmi oleh Project Manager)  

---

## 1. Ikhtisar & Prinsip Mutlak (Non-Negotiable Baseline)

Sesuai arahan dan pengesahan resmi Project Manager (PM), seluruh modul berbasis lembar kerja keuangan, formulir matriks multi-periode, proyeksi tahunan (12 bulan), maupun lembar perencanaan anggaran (seperti *Proyeksi Arus Kas Murni*, *Proyeksi Arus Kas Perubahan*, *RKA*, dsb) **WAJIB SECARA DEFAULT MENERAPKAN STANDAR ARUS KAS**:

1. **The Executive Quarterly Folder Tabs Navigation**: Pemecahan kolom matriks tahunan menjadi tampilan kuartal terfokus menggunakan *The Executive Folder Tabs* (Standar Bab 15) untuk mengeliminasi kelelahan visual dan bilah gulir horizontal yang berlebihan.
2. **The Crisp White Workspace Theme**: Pembungkusan seluruh ruang kerja dalam kontainer kartu putih murni (`#ffffff`) untuk mengeliminasi warna abu-abu kusam dan menghadirkan estetika lembar kerja eksekutif yang bersih, terang, dan kontras tinggi.
3. **Zero Horizontal Scroll Guarantee pada Tampilan Kuartal**: Pada mode Triwulan (Q1, Q2, Q3, Q4) dan Ringkasan 4 Triwulan, tabel **DILARANG KERAS** memunculkan bilah gulir horizontal pada resolusi laptop/desktop standar (lebar tabel terkendali ~1.095 px s/d 1.140 px). Bilah gulir horizontal hanya diperkenankan secara terkendali pada tab khusus *"Semua Bulan (12 Bulan)"*.
4. **Dual-Layer Fail-Safe Styling**: Aturan CSS lembar kerja wajib didaftarkan pada blok `inject_style` (`<head>`) DAN disertakan langsung sebagai fail-safe inline `<style>` di awal blok konten view untuk menjamin kebal terhadap *cache view* atau perubahan layout dasar template.

---

## 2. Anatomi Ruang Kerja Putih Bersih (The Crisp White Workspace)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ .card.card-proyeksi-workspace (Latar Putih #ffffff !important, Border 200)   │
│                                                                             │
│  [Header Modul: Judul & Subtitle]         [Tahun] [Status] [Tombol Aksi]    │
│  ─────────────────────────────────────────────────────────────────────────  │
│  [Banner Info Dokumen: No Dokumen, Judul RKA, Terakhir Diperbarui]          │
│                                                                             │
│  ┌───────────┬───────────┬───────────┬───────────┬───────────┬───────────┐  │
│  │ Triwulan I│Triwulan II│Triwulan II│Triwulan IV│ Ringkasan │ Semua Bln │  │
│  │ (Jan-Mar) │ (Apr-Jun) │ (Jul-Sep) │ (Okt-Des) │4 Triwulan │ (12 Bulan)│  │
│ ┌┴───────────┴───────────┴───────────┴───────────┴───────────┴───────────┴┐ │
│ │ .spreadsheet-container (Latar Putih, Border 1px #cbd5e1, Border-Top None)│ │
│ │                                                                         │ │
│ │ KODE │ URAIAN POS ARUS KAS │  JANUARI  │ FEBRUARI  │   MARET   │TOTAL Q1│ │
│ │ 1.1  │ Saldo Awal Kas      │ 5.000.000 │ 5.000.000 │ 5.000.000 │5.000.00│ │
│ │ 2    │ PENERIMAAN          │   100.000 │   120.000 │   110.000 │ 330.000│ │
│ └─────────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 Matriks Palet Warna Lembar Kerja

| No | Elemen Antarmuka | Nilai Warna Standar | Keterangan & Karakteristik Visual |
| :--- | :--- | :--- | :--- |
| **1** | **Kartu Ruang Kerja** (`.card-proyeksi-workspace`) | `#ffffff !important; border: 1px solid #cbd5e1;` | Membungkus seluruh halaman, menghapus latar abu-abu template dasar. |
| **2** | **Folder Tabs (Aktif)** | `#ffffff !important; border-top: 3px solid #2563eb !important;` | Menyatu mulus ke garis atas tabel (`border-bottom: 2px solid #ffffff`). |
| **3** | **Folder Tabs (Inaktif)** | `#f8fafc !important; color: #64748b;` | Abu-abu lembut terstruktur yang kontras namun tidak mendominasi. |
| **4** | **Sel Data Normal & Input** | `#ffffff !important; color: #0f172a;` | Putih bersih murni, bebas dari warna abu-abu kusam. |
| **5** | **Subtotal Triwulan / Kuartal** | `background-color: #f0f7ff !important; color: #1d4ed8;` | Aksen biru es lembut dengan border pembatas solid `#93c5fd`. |
| **6** | **Total Tahunan / Final** | `background-color: #eff6ff !important; color: #1e40af;` | Aksen ice-blue dengan garis batas vertikal solid ganda. |
| **7** | **Baris Induk (Root Rows)** | `background-color: #eff6ff !important; color: #1e3a8a;` | Biru lembut berwibawa dengan teks tebal kontras tinggi. |
| **8** | **Baris Total / Ringkasan** | `background-color: #ffffff !important; color: #0f172a;` | Latar putih murni dengan penanda pita ganda solid 2px `#2563eb` atas-bawah. |

---

## 3. Spesifikasi Navigasi Tab Triwulan (Zero Horizontal Scroll)

### 3.1 Aturan Visibilitas Kolom per Mode Tampilan

| Mode Tab | Kelas Kontainer | Kolom Ditampilkan | Kolom Disembunyikan (`display: none !important`) | Estimasi Lebar |
| :--- | :--- | :--- | :--- | :--- |
| **Triwulan I** | `.view-q1` | Kode, Uraian, M1 (Jan), M2 (Feb), M3 (Mar), **Total Q1**, **Total Tahunan** | M4 s/d M12, Q2, Q3, Q4 | ~1.095 px (Zero Scroll) |
| **Triwulan II** | `.view-q2` | Kode, Uraian, M4 (Apr), M5 (Mei), M6 (Jun), **Total Q2**, **Total Tahunan** | M1 s/d M3, Q1, M7 s/d M12, Q3, Q4 | ~1.095 px (Zero Scroll) |
| **Triwulan III** | `.view-q3` | Kode, Uraian, M7 (Jul), M8 (Agu), M9 (Sep), **Total Q3**, **Total Tahunan** | M1 s/d M6, Q1, Q2, M10 s/d M12, Q4 | ~1.095 px (Zero Scroll) |
| **Triwulan IV** | `.view-q4` | Kode, Uraian, M10 (Okt), M11 (Nov), M12 (Des), **Total Q4**, **Total Tahunan** | M1 s/d M9, Q1, Q2, Q3 | ~1.095 px (Zero Scroll) |
| **Ringkasan** | `.view-ringkasan`| Kode, Uraian, **Total Q1**, **Total Q2**, **Total Q3**, **Total Q4**, **Total Tahunan** | Seluruh bulan individual (M1 s/d M12) | ~1.140 px (Zero Scroll) |
| **Semua Bulan** | `.view-12bulan` | Kode, Uraian, M1 s/d M12, **Total Tahunan** | Subtotal Kuartal (Q1, Q2, Q3, Q4) disembunyikan | ~1.950 px (Controlled Scroll) |

### 3.2 Implementasi JavaScript (Event Delegation & Persistensi)

```javascript
// 1. Helper Penerapan Mode Tampilan
function applyViewMode(mode) {
    if (!mode || ['q1', 'q2', 'q3', 'q4', 'ringkasan', '12bulan'].indexOf(mode) === -1) {
        mode = 'q1';
    }
    var $container = $('#matrix-spreadsheet-wrapper');
    if (!$container.length) $container = $('.spreadsheet-container');

    $('#matrix-folder-tabs button').removeClass('active');
    $('#matrix-folder-tabs button[data-view="' + mode + '"]').addClass('active');

    // Reset dan terapkan class mode tampilan
    $container.removeClass('view-q1 view-q2 view-q3 view-q4 view-ringkasan view-12bulan');
    $container.addClass('view-' + mode);

    try {
        localStorage.setItem('proyeksi_folder_tab', mode);
    } catch (e) {}
}

// 2. Inisialisasi Saat Dokumen Siap
$(document).ready(function () {
    var savedMode = 'q1';
    try {
        var stored = localStorage.getItem('proyeksi_folder_tab');
        if (stored && ['q1', 'q2', 'q3', 'q4', 'ringkasan', '12bulan'].indexOf(stored) !== -1) {
            savedMode = stored;
        }
    } catch (e) {}
    applyViewMode(savedMode);

    // 3. Handler Klik Tab Folder Eksekutif (Event Delegation)
    $(document).on('click', '#matrix-folder-tabs button', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var mode = $(this).attr('data-view') || $(this).data('view') || 'q1';
        applyViewMode(mode);
    });
});
```

---

## 4. Desain Sel Input Monospace Tanpa Batas (*Borderless Cells*)

1. **Tipografi Angka**: Wajib font monospace (`'Consolas', 'Monaco', 'Courier New', monospace`), ukuran `0.82rem`, `font-weight: 500`, dan rata kanan (`text-align: right`).
2. **Tanpa Border Kotak Bawaan**: Dilarang menggunakan border kotak bawaan input browser (`border: none !important; border-radius: 0 !important; outline: none !important;`).
3. **Efek Interaksi Responsif**:
   - Hover: Latar berubah lembut ke `#f0f9ff`.
   - Fokus: Inset focus ring solid biru 2px (`box-shadow: inset 0 0 0 2px #2563eb !important; background-color: #eff6ff !important; position: relative !important; z-index: 5 !important;`).
4. **Format Rupiah Indonesia**:
   - Selalu dikendalikan oleh **AutoNumeric.js v4** (pemisah ribuan titik, pemisah desimal koma).
   - Sel readonly menggunakan helper formatting Rupiah Indonesia: `new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2 }).format(val)`. Nilai `0` ditampilkan sebagai tanda strip (`-`).

---

## 5. Daftar Modul Penerap Standar

Standar ini wajib diterapkan pada modul-modul berikut:
1. **Modul 5: Proyeksi Arus Kas Murni (RKA)** (*Official Live Reference*)
2. **Modul 6: Proyeksi Arus Kas Perubahan**
3. Seluruh modul lembar kerja proyeksi keuangan, anggaran belanja, atau matriks berperiode multi-bulan yang dibangun di masa depan.

---

## 6. Standar Tata Letak Header, Banner Informasi, & Toolbar Tombol Aksi

Untuk menjamin konsistensi visual (*muscle memory* pengguna) antar modul lembar kerja keuangan (seperti *Arus Kas Murni* dan *Arus Kas Perubahan*), panel header dan toolbar tombol aksi **WAJIB** mengikuti struktur baku berikut:

### 6.1 Struktur Header Kiri & Kanan
- **Sisi Kiri**:
  - Judul Modul (`<h3 class="mb-1 text-body-emphasis">`) menggunakan ikon standar `fas fa-chart-line text-primary me-2` diikuti nama modul dan istilah dinamis dari `system_setting`.
  - Subjudul deskriptif (`<p class="text-body-secondary fs-9 mb-0">`) yang mencantumkan Tahun Anggaran aktif.
- **Sisi Kanan (`d-flex flex-wrap align-items-center gap-2`) — Urutan Baku Tombol & Badge**:
  1. **Badge Tahun Anggaran**: `Tahun {{ tahunAktif }}` (`bg-primary-subtle text-primary border border-primary-subtle py-2 px-3 fs-9 fw-bold`).
  2. **Badge Status Dokumen**: `DRAFT (DAPAT DIEDIT)` (`.badge-draft`) atau `DISAHKAN (TERKUNCI)` (`.badge-locked`).
  3. **Tombol Simpan Draf** (`#btn-save-draft`, `btn btn-sm btn-primary`, hanya saat *draft* & berhak *insert/update*).
  4. **Tombol Sahkan Anggaran** (`#btn-approve-document`, `btn btn-sm btn-success`, hanya saat *draft* & berhak *verifikasi/update*) — atau **Tombol Unlock Override** (`#btn-unlock-override`, `btn btn-sm btn-outline-danger`, hanya saat terkunci & *Superadmin*).
  5. **Dropdown Kelola Data *(Opsional — Khusus Modul dengan Utilitas Data Lanjutan)*** (`btn btn-sm btn-outline-secondary dropdown-toggle`):
     - Apabila modul memiliki aksi utilitas data (seperti *Salin dari Murni*, *Inisiasi Ulang Tarik Data*, dan *Kosongkan Data* pada *Arus Kas Perubahan*), aksi-aksi tersebut **DILARANG** berjajar di luar sehingga mendorong toolbar menjadi 2 baris, dan **DILARANG** dicampur ke dalam menu `Cetak & Ekspor`. Seluruhnya wajib dikelompokkan rapi di dalam dropdown `Kelola Data` (`fas fa-sliders-h`).
  6. **Tombol Penandatangan** (`#btn-open-penandatangan`, `btn btn-sm btn-outline-secondary`).
  7. **Dropdown Cetak & Ekspor** (`btn btn-sm btn-outline-primary dropdown-toggle`):
     - Berisi murni 4 format ekspor resmi: PDF Ringkasan Final (Portrait), PDF Matriks 12 Bulan (Landscape), Excel Ringkasan Final (`.xlsx`), dan Excel Matriks 12 Bulan (`.xlsx`).

### 6.2 Banner Informasi Dokumen (*Crisp White Card*)
Di bawah garis pembatas header (`.border-bottom.border-200`) dan sebelum *Executive Folder Tabs*, setiap lembar kerja **WAJIB** menampilkan kartu ringkas informasi dokumen (`card border border-200 mb-3 bg-white shadow-none`) yang memuat 3 kolom sejajar:
1. **Nomor Dokumen** (`header.nomor_dokumen`)
2. **Judul Dokumen** (`header.judul_dokumen`)
3. **Terakhir Diperbarui** (`updated_at / created_at` beserta `last_update_by / user_create`)

