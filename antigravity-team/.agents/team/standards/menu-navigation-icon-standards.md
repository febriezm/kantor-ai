# Standar Rekayasa UI: Standarisasi Ikon Navigasi Menu Aurora
> **Sistem**: Dashboard Management Aurora  
> **Pemilik Proyek**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Kategori**: Standar Antarmuka Pengguna & Frontend Engineering  
> **Status**: Standar Resmi & Mutlak Tim Aurora (@aurora-team)  
> **Tanggal Rilis**: November 2026  

---

## 1. Ikhtisar & Mandat Mutlak Project Manager (PM)

Sesuai arahan resmi Project Manager (PM), seluruh ikon pada navigasi menu sistem Aurora (baik navbar vertikal maupun horizontal) **WAJIB 100% MUNCUL SECARA VISUAL** dan **BEBAS DARI ERROR/WARNING KONSOL BROWSER**.

### Akar Masalah yang Dilarang (The Broken Icon Trap)
1. **Pustaka Ikon Utama Navbar**:
   - Tema Phoenix pada Aurora menggunakan **Feather Icons** (`vendors/feather-icons/feather.min.js`) pada navbar vertikal, di-render via tag `<span data-feather="{{ menu.icon }}"></span>` dan diaktifkan melalui JavaScript `window.feather.replace()`.
   - Navbar horizontal menggunakan **Unicons** (`uil uil-{{ menu.icon_uil }}`).
2. **Larangan Keras Memasukkan Kelas FontAwesome**:
   - Dilarang keras memasukkan nama kelas FontAwesome (contoh: `'money-bill-wave'`, `'fa-money-bill-wave'`, `'fas fa-...'`) ke kolom `system_menu.icon`.
   - Jika Feather Icons diberikan nama ikon yang tidak ada di dalam daftar 287 ikon resminya, Feather Icons akan gagal me-replace elemen tersebut dan membiarkannya kosong (*blank icon*), sehingga ikon tidak muncul sama sekali di antarmuka pengguna.

---

## 2. Matriks Standar Kolom Basis Data `system_menu`

Setiap entri menu baru yang ditambahkan ke tabel `system_menu` **WAJIB** mengisi 2 kolom ikon berikut:

| Kolom Database | Pustaka Ikon | Format Penulisan | Contoh Valid | Catatan Khusus |
| :--- | :--- | :--- | :--- | :--- |
| `icon` | **Feather Icons** | Kebab-case murni tanpa awalan | `dollar-sign`, `box`, `tag`, `database`, `pie-chart`, `settings`, `user`, `lock`, `clipboard`, `key`, `file-text`, `sliders` | Digunakan oleh navbar vertikal (`data-feather`) |
| `icon_uil` | **Unicons** | Kebab-case murni tanpa `uil-` | `bill`, `box`, `tag`, `database`, `chart-pie`, `cog`, `user`, `lock`, `clipboard-alt`, `key-skeleton`, `building`, `sliders-v` | Digunakan oleh navbar horizontal (`uil uil-...`) |

---

## 3. Kamus Referensi Ikon Feather Sesuai Kategori Modul

Berikut daftar resmi nama ikon Feather Icons yang disetujui untuk modul-modul sistem Aurora:

### 3.1 Finansial, Anggaran, & Kas
- **Arus Kas / Kas Masuk-Keluar**: `'dollar-sign'` (Rekomendasi Utama) atau `'repeat'` (Perputaran Arus)
- **Anggaran / Rencana Finansial**: `'briefcase'`, `'pie-chart'`, atau `'bar-chart-2'`
- **Pembayaran / Transaksi Kas**: `'credit-card'`
- **Tren Finansial / Realisasi**: `'trending-up'`

### 3.2 Master Data & Inventaris
- **Data Master Umum / Gudang Data**: `'database'`
- **Data Barang / Material / Fisik**: `'box'` atau `'package'`
- **Kode Akun / COA / Klasifikasi**: `'tag'` atau `'layers'`
- **Pelanggan / Satuan Kerja / Pegawai**: `'users'` atau `'user'`

### 3.3 Pengaturan, Keamanan, & Sistem
- **Pengaturan Umum**: `'settings'`
- **Hak Akses / Otoritas Menu**: `'sliders'`
- **Keamanan / Otoritas Aksi / Kunci**: `'lock'`
- **Log / Riwayat Aktivitas**: `'clipboard'`
- **Kata Sandi / Akun**: `'key'`
- **Laporan / Profil Organisasi**: `'file-text'`

---

## 4. Format SQL Seeding Baku

Saat membuat migrasi atau seed menu baru di `database/seeds/menu/`, wajib mengikuti pola berikut:

```sql
-- 1. Tambahkan menu dengan ikon Feather dan Unicons yang valid
INSERT INTO `system_menu` (`nama_menu`, `jenis`, `parent_menu`, `link_menu`, `icon`, `icon_uil`, `urutan`, `is_aktif`, `is_tampil`)
SELECT 
  'Nama Menu', 
  1, 
  (SELECT id_menu FROM `system_menu` WHERE `parent_menu` = 0 AND `nama_menu` = 'Master' LIMIT 1), 
  'master/nama-menu', 
  'dollar-sign', -- Wajib nama resmi Feather Icons
  'bill',        -- Wajib nama resmi Unicons
  3, 1, 1
WHERE NOT EXISTS (
  SELECT 1 FROM `system_menu` WHERE `link_menu` = 'master/nama-menu'
);

-- 2. Pastikan ikon selalu sinkron dan terhindar dari nilai usang
UPDATE `system_menu` 
SET `icon` = 'dollar-sign', `icon_uil` = 'bill' 
WHERE `link_menu` = 'master/nama-menu';
```

---

## 5. Prosedur Verifikasi QA (Checklist Wajib Lolos)

Sebelum rilis atau penyelesaian tiket modul, QA Tester wajib memverifikasi:
1. `GET` halaman terkait menghasilkan HTML navbar dengan atribut `data-feather="[nama-ikon]"` yang valid.
2. Buka browser: Ikon SVG Feather ter-render dengan dimensi proporsional (16×16 px) tepat di samping nama menu.
3. Konsol browser bersih 100% tanpa pesan peringatan: `feather: '[nama]' is not a valid icon`.
