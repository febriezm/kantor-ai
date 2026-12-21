# Engineering Standards: Standar Mutlak Aset Lokal, Zero External Source, & Performa Ringan (Asset Performance & Zero-External Standards)

> **Status**: RATIFIED & DEFAULT STANDARD  
> **Target Ekosistem**: Aplikasi Dashboard Management Aurora  
> **Otoritas Penegakan**: Aurora Multi-Agent Development Team (@aurora-team)  
> **Terakhir Diperbarui**: November 2026  

---

## 1. Ikhtisar & Filosofi Utama
Standar ini menetapkan aturan baku dan non-negotiable mengenai manajemen aset statis (CSS, JavaScript, Webfonts, Gambar, Favicon) dan optimalisasi performa aplikasi di lingkungan **Aurora Dashboard Management**.

Aplikasi dituntut beroperasi dengan performa **sangat ringan, cepat, dan 100% mandiri (self-contained)**. Filosofi intinya adalah:
1. **Zero External Assets (Air-Gapped & Offline Ready)**: Seluruh berkas aset statis **DILARANG KERAS** memuat atau bergantung pada sumber eksternal (CDN seperti Google Fonts, cdnjs, jsDelivr, unpkg, iconscout, dsb.). Seluruh aset wajib disajikan dari direktori lokal repositori proyek (`public/`).
2. **Native System UI Font Stack**: Menghilangkan seluruh unduhan webfont eksternal berukuran ratusan kilobyte dengan memanfaatkan tipografi native sistem operasi modern (0 KB payload, 0 ms network latency, Cumulative Layout Shift / CLS = 0).
3. **Penyisiran Bobot Berlebih (Asset Bloat Pruning)**: Menghapus duplikasi berkas gaya RTL (*Right-to-Left*) yang tidak digunakan, serta memangkas pemuatan library berat (DataTables, Summernote, Moment.js) pada halaman-halaman yang tidak membutuhkannya (seperti halaman Login).
4. **Kompresi Web Server GZIP & Cache Browser Agresif**: Mengaktifkan modul Apache `deflate`, `headers`, dan `expires` untuk memangkas ukuran transfer berkas hingga lebih dari 65–80% serta memanfaatkan browser cache klien hingga 30 hari.
5. **Perlindungan Memori Backend**: Mematikan query logging akumulatif in-memory secara default agar eksekusi backend PHP tetap hemat memori dan berkecepatan tinggi.

---

## 2. Aturan 1: Zero External Assets (100% Repositori Lokal)

### 2.1 Larangan Mutlak CDN & Sumber Eksternal
Setiap template view (`.volt`), berkas HTML, stylesheet (`.css`), maupun script (`.js`) **DILARANG MEMILIKI TAUTAN KE HOST EKSTERNAL**:
- ❌ Dilarang: `<link rel="preconnect" href="https://fonts.googleapis.com">`
- ❌ Dilarang: `<link href="https://fonts.googleapis.com/css2?..." rel="stylesheet">`
- ❌ Dilarang: `<link href="https://unicons.iconscout.com/..." rel="stylesheet">`
- ❌ Dilarang: `<link href="https://cdnjs.cloudflare.com/..." rel="stylesheet">`
- ❌ Dilarang: `<script src="https://cdn.jsdelivr.net/..."></script>`

### 2.2 Resolusi Aset Lokal
Seluruh kebutuhan aset wajib menggunakan helper URL internal aplikasi yang mengarah ke `public/`:
```volt
{# CSS Lokal #}
<link rel="stylesheet" href="{{ url('lib_independent') }}/css/line.css">
<link href="{{ url('assets') }}/css/theme.min.css" type="text/css" rel="stylesheet" id="style-default">
<link href="{{ url('assets') }}/css/user.min.css" type="text/css" rel="stylesheet" id="user-style-default">

{# JavaScript Lokal #}
<script src="{{ url('lib_independent') }}/jquery-3.7.1.min.js"></script>
<script src="{{ url('assets') }}/js/phoenix.js"></script>
```

### 2.3 Nilai Manfaat Kepatuhan Aset Lokal
1. **Keamanan & Kepatuhan Air-Gapped**: Sistem tetap dapat berjalan sempurna di lingkungan intranet tertutup (LAN PDAM/kantor dinas) tanpa koneksi internet publik.
2. **Kekebalan dari Kegagalan Pihak Ketiga**: Tidak ada risiko halaman rusak saat CDN eksternal down, diblokir ISP, atau mengalami gangguan routing global.
3. **Privasi & Kecepatan**: Menghilangkan DNS lookup eksternal, TLS handshake tambahan, dan pelacakan pihak ketiga.

---

## 3. Aturan 2: Self-Hosted Nunito Sans Webfont (100% Lokal & Offline) dengan Native System Fallback

### 3.1 Spesifikasi Font Stack & Berkas Lokal
Untuk menjaga estetika antarmuka dashboard Phoenix yang elegan, modern, dan konsisten tanpa mengorbankan performa maupun prinsip *Zero External Assets*, font **Nunito Sans** di-host secara lokal di dalam direktori repositori:
`public/lib_independent/css/fonts/nunitosans/` (berkas `.woff2` variable font v19 ~31 KB).

Pemuatan dilakukan melalui stylesheet lokal `lib_independent/css/nunitosans.css` dengan fallback ke Native System UI:
```css
/* Self-Hosted Local Nunito Sans Font (100% Offline & Air-Gapped Safe) */
body, .font-sans-serif, .phoenix-body, button, input, optgroup, select, textarea {
    font-family: "Nunito Sans", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
}
```

### 3.2 Keunggulan Komparatif
| Karakteristik | Webfont Eksternal (Google Fonts CDN) | Self-Hosted Nunito Sans Lokal | Native System UI Font (Fallback) |
| :--- | :--- | :--- | :--- |
| **Ketergantungan Eksternal** | Ya (fonts.googleapis.com / fonts.gstatic.com) | **NOL (100% Berkas Repositori Proyek)** | **NOL (Tersedia langsung di OS)** |
| **Dukungan Intranet / Air-Gapped** | ❌ Gagal bila tanpa internet | **✅ 100% Berjalan Sempurna Tanpa Internet** | **✅ 100% Berjalan Sempurna Tanpa Internet** |
| **Ukuran Unduhan (Latin)** | 150 KB – 500 KB (banyak varian woff2) | **Hanya ~31 KB (Variable font woff2)** | 0 KB |
| **Cache Browser** | Tergantung batas CDN eksternal | **30 Hari / 1 Tahun via Apache mod_expires** | Tak Terbatas (OS level) |
| **Estetika Tampilan** | Sesuai desain asli | **100% Identik & Elegan Sesuai Desain Asli** | Standard OS UI |

---

## 4. Aturan 3: Pemangkasan Bobot Berlebih (Asset Bloat Pruning)

### 4.1 Eliminasi Stylesheet RTL yang Tidak Digunakan
Karena sistem Aurora secara default beroperasi dalam orientasi **LTR (Left-to-Right)**:
1. Berkas duplikasi `theme-rtl.min.css` (berukuran ~1.11 MB) dan `user-rtl.min.css` **wajib dihilangkan** dari template utama (`base.volt`, `auth.volt`, dsb.).
2. Skrip inisialisasi header (`base_header.js` dan `auth_header.js`) wajib memiliki **null-guard defensif** agar tidak memicu JavaScript TypeError saat elemen RTL tidak ada:
```javascript
var phoenixIsRTL = window.config && window.config.config ? window.config.config.phoenixIsRTL : false;
if (phoenixIsRTL) {
    var linkDefault = document.getElementById('style-default');
    var userLinkDefault = document.getElementById('user-style-default');
    if (linkDefault) linkDefault.setAttribute('disabled', true);
    if (userLinkDefault) userLinkDefault.setAttribute('disabled', true);
    var htmlEl = document.querySelector('html');
    if (htmlEl) htmlEl.setAttribute('dir', 'rtl');
} else {
    var linkRTL = document.getElementById('style-rtl');
    var userLinkRTL = document.getElementById('user-style-rtl');
    if (linkRTL) linkRTL.setAttribute('disabled', true);
    if (userLinkRTL) userLinkRTL.setAttribute('disabled', true);
}
```

### 4.2 Minimalisasi Pustaka Berdasarkan Kebutuhan Halaman
Pustaka JavaScript berat hanya boleh dimuat pada modul yang benar-benar menggunakannya:
- **Halaman Login (`auth.volt`)**: Dilarang memuat DataTables, Summernote WYSIWYG, dan Moment.js locales. Hanya memuat pustaka otentikasi minimal: jQuery, Bootstrap, Notyf, jQuery Validate, dan Datepicker.
- **Halaman Error (`Redirect/index.volt`, `lost.volt`)**: Bersifat mandiri 100% tanpa memuat pustaka form, plugin select2, atau WYSIWYG.

---

## 5. Aturan 4: Akselerasi Web Server (GZIP Deflate & Browser Caching)

### 5.1 Kompresi GZIP Deflate Otomatis
Web server (Apache) wajib mengaktifkan `mod_deflate` untuk seluruh tipe konten berbasis teks dan data:
```apache
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/plain
    AddOutputFilterByType DEFLATE text/html
    AddOutputFilterByType DEFLATE text/xml
    AddOutputFilterByType DEFLATE text/css
    AddOutputFilterByType DEFLATE text/javascript
    AddOutputFilterByType DEFLATE application/xml
    AddOutputFilterByType DEFLATE application/xhtml+xml
    AddOutputFilterByType DEFLATE application/rss+xml
    AddOutputFilterByType DEFLATE application/javascript
    AddOutputFilterByType DEFLATE application/x-javascript
    AddOutputFilterByType DEFLATE application/json
    AddOutputFilterByType DEFLATE image/svg+xml

    <FilesMatch "\.(js|css|html|htm|svg|xml|json|txt)$">
        SetOutputFilter DEFLATE
    </FilesMatch>
</IfModule>
```
*Hasil*: `phoenix.js` berkurang dari 211 KB menjadi 39 KB (~81% hemat bandwidth). `jquery.min.js` berkurang dari 87 KB menjadi 30 KB (~65% hemat bandwidth).

### 5.2 Header Cache Browser Agresif (30 Hari)
Aset statis yang tidak sering berubah wajib dikonfigurasi dengan header cache jangka panjang:
```apache
<IfModule mod_expires.c>
    ExpiresActive On
    ExpiresByType text/css "access plus 30 days"
    ExpiresByType text/javascript "access plus 30 days"
    ExpiresByType application/javascript "access plus 30 days"
    ExpiresByType application/x-javascript "access plus 30 days"
    ExpiresByType image/jpeg "access plus 30 days"
    ExpiresByType image/jpg "access plus 30 days"
    ExpiresByType image/png "access plus 30 days"
    ExpiresByType image/gif "access plus 30 days"
    ExpiresByType image/svg+xml "access plus 30 days"
    ExpiresByType image/x-icon "access plus 30 days"
    ExpiresByType font/woff2 "access plus 30 days"
    ExpiresByType font/woff "access plus 30 days"
    ExpiresByType font/ttf "access plus 30 days"
</IfModule>

<IfModule mod_headers.c>
    <FilesMatch "\.(css|js|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf)$">
        Header set Cache-Control "max-age=2592000, public"
    </FilesMatch>
</IfModule>
```

---

## 6. Aturan 5: Optimalisasi Penggunaan Memori Backend (PHP)

### 6.1 Pembatasan Query Logging
Akumulasi log query (`$this->queryLog[]`) di memori PHP pada setiap permintaan dilarang beroperasi secara tanpa syarat. Logging query wajib dilindungi kondisi mode debug:
```php
// app/Modules/BaseController.php
$this->sp = SPHelper::fromPhalcon($this->db, 'mysql');
if ($this->config->path('app.debug', false)) {
    $this->sp->getDatabaseSP()->enableQueryLog();
}
```
*Dampak*: Mencegah kebocoran memori (*memory leak*) pada aplikasi berkapasitas transaksi tinggi.

---

## 7. Prosedur Audit & Gerbang Verifikasi QA

Sebelum rilis atau penyelesaian tiket fitur, Quality & Release Specialist wajib melakukan verifikasi:

### 7.1 Audit Tautan Eksternal
Jalankan pencarian URL eksternal pada direktori views:
```powershell
Get-ChildItem -Path "app\views" -Filter "*.volt" -Recurse | Select-String "https?://"
```
*Kriteria Lulus*: Nol tautan aset eksternal (hanya diperbolehkan komentar atribusi atau namespace XML svg).

### 7.2 Audit Header Kompresi & Cache HTTP
Jalankan pengujian respons header menggunakan `curl`:
```bash
curl -s -D - -o /dev/null -H "Accept-Encoding: gzip" http://localhost/anggaran-v2/lib_independent/jquery-3.7.1.min.js
```
*Kriteria Lulus*: Memuat `Content-Encoding: gzip` dan `Cache-Control: max-age=2592000, public`.

### 7.3 Audit Konsol Browser (Playwright / DevTools)
*Kriteria Lulus*: Nol galat koneksi jaringan (`net::ERR_NAME_NOT_RESOLVED` atau `net::ERR_CONNECTION_REFUSED`) dan 100% Zero Console Error & Warning.
