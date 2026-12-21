# Engineering Standards: Standar Routing & URL Kanonik (Kebab-Case & Larangan Underscore)
> **Sistem**: Seluruh Modul Aplikasi Dashboard Management Aurora  
> **Pemilik Proyek**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Status**: Standar Resmi Wajib (Mandatory Non-Negotiable Standard)  
> **Revisi**: 1.0 (November 2026)

---

## 1. Latar Belakang & Filosofi Utama
Penamaan URI / URL adalah antarmuka publik sistem yang dilihat langsung oleh pengguna, browser, bot pengindeks, dan integrator sistem. Format URL yang tidak seragam (misal bercampur antara `snake_case`, `camelCase`, dan `kebab-case`) menimbulkan kebingungan navigasi, memperbesar risiko kesalahan ketik (*typo*), serta merusak estetika arsitektur aplikasi web modern.

Standar ini menetapkan aturan baku: **Seluruh endpoint routing dan segmen URL pada aplikasi DILARANG MENGGUNAKAN UNDERSCORE (`_`) dan WAJIB MENGGUNAKAN TANDA HUBUNG / DASH (`-`) dalam format Kebab-Case**.

---

## 2. Aturan Baku Penamaan URL (Kebab-Case Guarantee)

### 2.1 Format Kanonik Segmen URL
1. **Huruf Kecil (Lowercase)**: Seluruh karakter pada segmen URL wajib menggunakan huruf kecil (`a-z`) dan angka (`0-9`).
2. **Pemisah Kata (Word Separator)**: Jika nama segmen atau modul terdiri dari lebih dari satu kata, pemisah yang sah **HANYA tanda hubung / strip / dash (`-`)**.
3. **Larangan Mutlak Underscore (`_`)**:
   - ❌ **DILARANG**: `/setting/otoritas_menu`, `/setting/otoritas_aksi`, `/setting/log_akses`, `/master/data_barang`
   - ✅ **WAJIB**: `/setting/otoritas-menu`, `/setting/otoritas-aksi`, `/setting/log-akses`, `/master/data-barang`

### 2.2 Hirarki Struktur URL
Format URL mengikuti pola semantik RESTful / HMVC:
```
/<prefix-proyek>/<kelompok-modul>/<nama-modul>/<aksi-atau-sub-resource>
```
Contoh:
- `/anggaran-v2/master/barang`
- `/anggaran-v2/setting/user`
- `/anggaran-v2/setting/role`
- `/anggaran-v2/setting/otoritas-menu`
- `/anggaran-v2/setting/otoritas-aksi`
- `/anggaran-v2/setting/profile-aplikasi`
- `/anggaran-v2/setting/log-akses`
- `/anggaran-v2/setting/ganti-password`

---

## 3. Cakupan Penerapan Teknis

Standar kebab-case ini berlaku mengikat pada 6 titik implementasi di seluruh proyek:

### 3.1 Backend Controller Route Annotations
Setiap anotasi `@routeGroup` dan `@routeGet` / `@routePost` wajib menggunakan dash:
```php
/**
 * @routeGroup('/setting/otoritas-menu')
 */
class Controller extends BaseController
{
    /**
     * @routeGet('/')
     */
    public function indexAction() {}

    /**
     * @routeGet('/menu-akses')
     * @routePost('/menu-akses')
     */
    public function menuAksesAction() {}
}
```

### 3.2 Database Menu Table (`system_menu.link_menu`)
Kolom `link_menu` pada tabel relasional `system_menu` wajib tersimpan dalam format kebab-case tanpa segmen `/panel/` dan tanpa underscore:
```sql
-- COMPLIANT:
UPDATE system_menu SET link_menu = 'setting/otoritas-menu' WHERE id_menu = 22;
UPDATE system_menu SET link_menu = 'setting/otoritas-aksi' WHERE id_menu = 23;
UPDATE system_menu SET link_menu = 'setting/log-akses' WHERE id_menu = 25;
```

### 3.3 Frontend JavaScript Client (`window.defaultUrl` & AJAX)
Konfigurasi URL dasar pada script client-side `.js` wajib menggunakan dash:
```javascript
// COMPLIANT:
window.defaultUrl = `${baseUrl}setting/otoritas-menu/`;
window.defaultUrl = `${baseUrl}setting/otoritas-aksi/`;
window.defaultUrl = `${baseUrl}setting/log-akses/`;
```

### 3.4 View Templates (`.volt`) & Breadcrumbs
Tautan navigasi pada template Volt wajib memanggil helper `url()` dengan target kebab-case:
```volt
{# COMPLIANT #}
<a href="{{ url('setting/otoritas-menu') }}">Hak Akses Menu</a>
<a href="{{ url('setting/otoritas-aksi') }}">Hak Aksi & Fitur</a>
<a href="{{ url('setting/log-akses') }}">Riwayat Aktivitas</a>
```

### 3.5 Pengalihan Controller (HTTP Redirect)
Seluruh instruksi pengalihan halaman (`Response::redirect()` atau `$this->response->redirect()`) wajib mengarahkan ke path ber-dash:
```php
// COMPLIANT:
return $this->response->redirect('/setting/otoritas-menu');
return $this->response->redirect('/setting/otoritas-aksi');
```

### 3.6 Kompatibilitas Mundur (Backward Compatibility) di Web Server
Untuk memastikan URL warisan yang mungkin sudah tersimpan di riwayat browser pengguna tidak menghasilkan 404, Apache VirtualHost (`docker/php84/vhost.conf`) menyediakan rewrite 302 otomatis dari underscore ke dash:
```apache
# Kompatibilitas URL warisan (underscore -> dash)
RedirectMatch 302 ^/anggaran-v2/setting/otoritas_menu/(.*)$ /anggaran-v2/setting/otoritas-menu/$1
RedirectMatch 302 ^/anggaran-v2/setting/otoritas_menu/?$ /anggaran-v2/setting/otoritas-menu
RedirectMatch 302 ^/anggaran-v2/setting/otoritas_aksi/(.*)$ /anggaran-v2/setting/otoritas-aksi/$1
RedirectMatch 302 ^/anggaran-v2/setting/otoritas_aksi/?$ /anggaran-v2/setting/otoritas-aksi
RedirectMatch 302 ^/anggaran-v2/setting/log_akses/(.*)$ /anggaran-v2/setting/log-akses/$1
RedirectMatch 302 ^/anggaran-v2/setting/log_akses/?$ /anggaran-v2/setting/log-akses
```

---

## 4. Matriks Validasi QA & Gatekeeper
QA Tester / Quality & Release Specialist wajib memvalidasi:
1. **Zero Underscore Inspection**: Tidak ada `@routeGroup` atau `@route*` di Controller yang mengandung karakter `_`.
2. **Database Link Audit**: Query `SELECT * FROM system_menu WHERE link_menu LIKE '%_%'` tidak menghasilkan baris apa pun.
3. **HTTP 200 OK**: Seluruh rute kebab-case dapat diakses langsung dengan status HTTP 200.
4. **Seamless Redirect 302**: Mengakses rute lama dengan underscore dialihkan seketika ke rute kebab-case tanpa loop dan tanpa galat.
