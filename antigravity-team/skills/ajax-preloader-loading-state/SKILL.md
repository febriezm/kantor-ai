---
name: ajax-preloader-loading-state
description: Standar wajib Aurora untuk menampilkan global preloader dan status loading spinner pada tombol setiap proses mutasi AJAX (insert, update, delete, dan batch action), serta pencegahan double-binding AutoNumeric pada .input-currency.
author: "Fayzal Febriansyah <zalfeb82@gmail.com>"
created_at: "2026-12-04 17:00:00"
---

# Standar Wajib Preloader & Loading State Mutasi AJAX (Aurora)

Setiap modul Aurora yang memiliki aksi **Submit / Simpan (`INSERT`)**, **Ubah (`UPDATE`)**, **Hapus (`DELETE`)**, maupun **Aksi Massal / Tarik Data** melalui `$.ajax()` **WAJIB** menerapkan standar *loading feedback* berikut agar pengguna selalu mendapat indikasi proses berjalan dan terhindar dari *double-submit*:

## 1. Global Preloader Overlay (`AuroraCrud.loading`)
1. Gunakan hook `beforeSend` untuk mengaktifkan preloader global sebelum permintaan dikirim:
   ```js
   function toggleGlobalLoader(show) {
       if (window.AuroraCrud && typeof window.AuroraCrud.loading === 'function') {
           window.AuroraCrud.loading(!!show);
           return;
       }
       $('.loading').toggleClass('hide', !show);
   }
   ```
2. **Wajib ditutup di `complete`**, BUKAN hanya di `success`/`error`, agar layar tidak pernah terkunci bila terjadi galat jaringan, validasi HTTP 422, atau timeout.
3. Overlay global `.loading` di `template/base.volt` memiliki `z-index: 9999999`, sehingga otomatis tampil di atas dialog/modal Bootstrap.

## 2. Indikator Loading & Disable pada Tombol Aksi
Setiap tombol aksi/submit wajib menonaktifkan klik ulang dan menampilkan *spinner* selama *request* aktif melalui helper serupa:
```js
function setButtonBusy($btn, isBusy, busyText) {
    if (!$btn || !$btn.length) return;
    if (isBusy) {
        if ($btn.data('origHtml') === undefined) {
            $btn.data('origHtml', $btn.html());
        }
        $btn.prop('disabled', true).html(
            '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>' + (busyText || 'Memproses...')
        );
    } else {
        var orig = $btn.data('origHtml');
        $btn.prop('disabled', false);
        if (orig !== undefined) {
            $btn.html(orig);
        }
    }
}
```
- Panggil `setButtonBusy($btn, true, 'Menyimpan...')` / `'Memperbarui...'` di `beforeSend`.
- Panggil `setButtonBusy($btn, false)` di `complete`.

## 3. Pencegahan Double-Binding AutoNumeric pada `.input-currency`
- File global `public/assets/js/crud-helper.js` otomatis memasang `AutoNumeric` ke semua elemen `.input-currency` saat `$(document).ready()` dan saat `.modal` dibuka.
- Di skrip modul lokal, **selalu periksa `AutoNumeric.getAutoNumericElement(el)` terlebih dahulu** sebelum memanggil `new AutoNumeric(...)` agar tidak terjadi inisialisasi ganda yang menyebabkan angka terasa terinput dua kali.
