# Standar Rekayasa UI: Desain Tab Navigation Eksekutif (The Executive Folder Tabs Standard)
> **Sistem**: Dashboard Management Aurora  
> **Pemilik Proyek**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Kategori**: Standar Antarmuka Pengguna & Frontend Engineering  
> **Status**: Standar Resmi & Mutlak Tim Aurora (@aurora-team)  
> **Tanggal Rilis**: November 2026  

---

## 1. Ikhtisar & Prinsip Mutlak (Non-Negotiable Baseline)

Sesuai arahan resmi Project Manager (PM), seluruh komponen navigasi berbasis tab (baik `.nav-tabs` Bootstrap standar maupun tab berjenjang khusus) **DILARANG KERAS** tampil hanya sebagai tautan teks datar bergaris bawah (*flat underlined text links*). 

Tab navigation **WAJIB SECARA DEFAULT** menerapkan gaya visual **Executive Folder / Card Tabs**, yaitu tab yang memiliki wujud fisik kartu/map dokumen nyata dengan pemisahan status aktif dan non-aktif yang tegas, batas kartu yang rapi, dan sambungan mulus (*seamless merge*) ke area konten di bawahnya.

### Nilai Bisnis & Pengalaman Pengguna (UX)
1. **Kejelasan Hierarki & Status Aktif**: Pengguna dapat langsung mengetahui secara intuitif tab mana yang sedang aktif tanpa perlu mencari garis bawah tipis.
2. **Karakteristik Fisik Tab**: Tampilan menyerupai map/folder dokumen fisik eksekutif dengan sudut atas melengkung dan garis pemisah antar tab.
3. **Koneksi Mulus ke Konten (*The Seamless Bottom Merge*)**: Tab yang aktif menutupi garis rel bawah, menyatu langsung dengan area konten di bawahnya layaknya folder dokumen yang sedang terbuka.
4. **Dukungan Penuh Dark Mode & Light Mode**: Desain kontras tinggi yang nyaman di mata pada seluruh kondisi tema tampilan sistem.

---

## 2. Anatomi & Aturan Desain 5-Elemen (The 5-Element Design Matrix)

Setiap implementasi tab navigasi di Aurora wajib mematuhi 5 elemen desain berikut:

```
    ┌───────────────────────────┐  <--- 1. Pita Atas Solid 3px Biru Tirta Patriot (#2563eb)
    │  ● 1. Golongan (Level 1)  │  <--- 2. Latar Putih (#ffffff) & Teks Kontras Tinggi (#0f172a, font-weight: 700)
┌───┴                           ┴───┐
│ Konten Panel Tab Terbuka          │  <--- 3. Garis Bawah Menyatu Mulus (border-bottom: 2px solid #ffffff)
│                                   │       menimpa rel pembatas bawah (#e2e8f0)
```

| No | Elemen Desain | Tab Tidak Aktif (Inactive State) | Tab Aktif (Active State - Folder In Front) |
| :--- | :--- | :--- | :--- |
| **1** | **Bentuk Fisik & Sudut** | `border-radius: 8px 8px 0 0` | `border-radius: 8px 8px 0 0` |
| **2** | **Latar Belakang (Background)** | Abu-abu lembut terstruktur (`#f1f5f9` / `#f8fafc`) | Putih bersih (`#ffffff` / `var(--phoenix-body-bg)`) |
| **3** | **Batas Sisi & Atas (Borders)** | Border halus keliling `1px solid #e2e8f0`, border bawah transparan/none | **Pita Atas Solid 3px Biru Tirta Patriot (`border-top: 3px solid #2563eb !important;`)**, sisi kiri & kanan `1px solid #cbd5e1 !important;` |
| **4** | **Garis Bawah (Bottom Rail)** | Berada di atas rel bawah kontainer (`border-bottom: 2px solid transparent`) | **Menyatu mulus ke konten (`border-bottom: 2px solid #ffffff !important;`)**, menimpa garis rel bawah kontainer |
| **5** | **Tipografi & Ikon** | Teks slate semi-bold (`#64748b`, 600), ikon abu-abu cerah (`#94a3b8`) | Teks gelap kontras tinggi (`#0f172a`, 700), ikon warna brand Tirta Patriot (`#2563eb`) |
| **6** | **Efek Elevasi (Shadow)** | Tanpa shadow (datar di latar belakang) | Shadow halus ke atas (`box-shadow: 0 -3px 8px rgba(37, 99, 235, 0.08);`) |

---

## 3. Implementasi Kode CSS Standar Universal

CSS standar berikut terpasang secara terpusat pada `app/views/template/base.volt` dan `public/assets/css/app.css` agar seluruh modul otomatis mewarisi desain ini:

```css
/* ==========================================================================
   STANDAR REKAYASA UI AURORA: EXECUTIVE FOLDER TABS NAVIGATION
   Memberikan wujud fisik tab folder eksekutif dengan kontras tinggi,
   pita biru di sisi atas tab aktif, dan sambungan mulus ke panel konten.
   ========================================================================== */
.nav-tabs,
.nav-tabs.aurora-nav-tabs {
    border-bottom: 2px solid #e2e8f0 !important;
    gap: 6px;
    padding-left: 4px;
}

.nav-tabs .nav-item {
    margin-bottom: -2px;
}

.nav-tabs .nav-link {
    font-weight: 600;
    font-size: 0.85rem;
    color: #64748b !important;
    background-color: #f8fafc;
    border: 1px solid #e2e8f0 !important;
    border-bottom: none !important;
    border-radius: 8px 8px 0 0 !important;
    padding: 8px 18px !important;
    transition: all 0.2s ease-in-out;
    position: relative;
}

.nav-tabs .nav-link .fas,
.nav-tabs .nav-link .far,
.nav-tabs .nav-link .fa {
    color: #94a3b8;
    transition: color 0.2s ease-in-out;
}

/* Hover state tab tidak aktif */
.nav-tabs .nav-link:hover:not(.active) {
    background-color: #f1f5f9 !important;
    color: #1e293b !important;
    border-color: #cbd5e1 !important;
    transform: translateY(-1px);
}

.nav-tabs .nav-link:hover:not(.active) .fas,
.nav-tabs .nav-link:hover:not(.active) .far,
.nav-tabs .nav-link:hover:not(.active) .fa {
    color: #2563eb !important;
}

/* Tab Aktif (Elevated Physical Folder State) */
.nav-tabs .nav-link.active {
    color: #0f172a !important;
    font-weight: 700 !important;
    background-color: #ffffff !important;
    border-top: 3px solid #2563eb !important;
    border-left: 1px solid #cbd5e1 !important;
    border-right: 1px solid #cbd5e1 !important;
    border-bottom: 2px solid #ffffff !important; /* Seamless merge menimpa rel bawah */
    box-shadow: 0 -3px 8px rgba(37, 99, 235, 0.08) !important;
    z-index: 2;
}

.nav-tabs .nav-link.active .fas,
.nav-tabs .nav-link.active .far,
.nav-tabs .nav-link.active .fa {
    color: #2563eb !important;
}

/* Dukungan Dark Mode (Tema Gelap) */
:root[data-bs-theme="dark"] .nav-tabs,
:root[data-bs-theme="dark"] .nav-tabs.aurora-nav-tabs {
    border-bottom: 2px solid #334155 !important;
}

:root[data-bs-theme="dark"] .nav-tabs .nav-link {
    background-color: #1e293b !important;
    border: 1px solid #334155 !important;
    border-bottom: none !important;
    color: #94a3b8 !important;
}

:root[data-bs-theme="dark"] .nav-tabs .nav-link:hover:not(.active) {
    background-color: #26334d !important;
    color: #f1f5f9 !important;
    border-color: #475569 !important;
}

:root[data-bs-theme="dark"] .nav-tabs .nav-link.active {
    background-color: #0f172a !important;
    border-top: 3px solid #3b82f6 !important;
    border-left: 1px solid #475569 !important;
    border-right: 1px solid #475569 !important;
    border-bottom: 2px solid #0f172a !important;
    color: #f8fafc !important;
    box-shadow: 0 -3px 10px rgba(0, 0, 0, 0.3) !important;
}

:root[data-bs-theme="dark"] .nav-tabs .nav-link.active .fas,
:root[data-bs-theme="dark"] .nav-tabs .nav-link.active .far,
:root[data-bs-theme="dark"] .nav-tabs .nav-link.active .fa {
    color: #60a5fa !important;
}
```

---

## 4. Panduan Implementasi pada Berkas Tampilan (.volt)

Struktur HTML standar untuk komponen tab pada berkas `.volt`:

```html
<!-- Tab Navigasi Standar Eksekutif Aurora -->
<ul class="nav nav-tabs aurora-nav-tabs mb-3" id="modulTab" role="tablist">
    <li class="nav-item" role="presentation">
        <button class="nav-link active d-flex align-items-center" id="tab-satu-btn" data-bs-toggle="tab" data-bs-target="#tab-satu-pane" type="button" role="tab" aria-controls="tab-satu-pane" aria-selected="true">
            <span class="fas fa-folder me-2 text-primary"></span>1. Data Utama
        </button>
    </li>
    <li class="nav-item" role="presentation">
        <button class="nav-link d-flex align-items-center" id="tab-dua-btn" data-bs-toggle="tab" data-bs-target="#tab-dua-pane" type="button" role="tab" aria-controls="tab-dua-pane" aria-selected="false">
            <span class="fas fa-list me-2"></span>2. Rincian Tambahan
        </button>
    </li>
</ul>

<!-- Konten Tab -->
<div class="tab-content" id="modulTabContent">
    <div class="tab-pane fade show active" id="tab-satu-pane" role="tabpanel" aria-labelledby="tab-satu-btn" tabindex="0">
        <!-- Konten Tab 1 -->
    </div>
    <div class="tab-pane fade" id="tab-dua-pane" role="tabpanel" aria-labelledby="tab-dua-btn" tabindex="0">
        <!-- Konten Tab 2 -->
    </div>
</div>
```

---

## 5. Integrasi DataTables pada Navigasi Tab

Saat tab berpindah, kolom DataTables yang berada di dalam panel yang baru aktif berisiko mengalami kesalahan perhitungan lebar jika tidak di-adjust. Programmer dan QA wajib memastikan handler otomatis berikut terpasang di `index.js`:

```javascript
// Auto-adjust lebar kolom seluruh DataTables saat tab berpindah
$('button[data-bs-toggle="tab"], a[data-bs-toggle="tab"]').on('shown.bs.tab', function () {
    $($.fn.dataTable.tables(true)).DataTable().columns.adjust();
});
```

---

## 6. Checklist Verifikasi QA & Quality Gate

Setiap modul yang memanfaatkan tab navigasi wajib lolos checklist pengujian berikut sebelum sign-off:
- [ ] Tab tidak aktif berlatar belakang abu-abu terstruktur dengan sudut atas rounded 8px.
- [ ] Tab aktif memiliki pita atas solid 3px warna biru Tirta Patriot (`#2563eb`).
- [ ] Tab aktif menyatu mulus dengan batas bawah tanpa ada garis rel yang memotong (*seamless bottom merge*).
- [ ] Jarak horizontal antar tab rapi (`gap: 6px`).
- [ ] Hover efek pada tab tidak aktif berjalan halus (*smooth transition & subtle lift*).
- [ ] Pengujian pada Dark Mode menampilkan kontras yang proporsional dan nyaman dibaca.
- [ ] Perpindahan tab otomatis menyesuaikan lebar kolom DataTables tanpa memunculkan scrollbar horizontal.
