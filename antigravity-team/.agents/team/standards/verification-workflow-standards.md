# Standar Alur Verifikasi & Pembatalan Verifikasi (`One-Time Verify Lock & Unverify Gate`)

> **Status**: Standar Baku Wajib Seluruh Proyek Aurora  
> **Konteks**: Diterapkan di seluruh modul verifikasi/persetujuan dokumen agar integritas status, kuota, dan audit trail tetap terjaga serta mencegah penimpaan diam-diam (*silent overwrite*).

---

## 1. Prinsip Dasar (`One-Time Verify Lock`)
Setiap dokumen yang telah diverifikasi **TIDAK BOLEH** diverifikasi ulang secara langsung:
1. **Validasi Backend (`POST /verify`)**:
   - Controller/Service wajib mengunci baris dokumen dengan `SELECT ... FOR UPDATE` di dalam transaksi DB dan memeriksa bahwa status saat ini **HARUS** dalam status awal yang siap diverifikasi (mis. `'PENDING'` / `'BELUM_VERIFIKASI'`).
   - Jika status sudah terverifikasi (`TERVERIFIKASI`) maupun sudah diproses tahap hilir (`PROSES`, `SELESAI`), endpoint wajib menolak dengan **`HTTP 422`** dan pesan Bahasa Indonesia yang jelas (mis. *"Data sudah diverifikasi. Batalkan verifikasi terlebih dahulu jika ingin mengubah."*).
2. **Penjagaan UI (`index.js` & `view.volt`)**:
   - Tombol **Verifikasi** (`#btn-verify-selected` / `#btn-verify`) **HANYA aktif** ketika baris terpilih masih berstatus `PENDING` (belum diverifikasi). Untuk status lainnya, tombol tetap `disabled`.

---

## 2. Mekanisme Pembatalan Verifikasi (`Mandatory Unverify Gate`)
Apabila terdapat kekeliruan nilai atau tanggal pasca-verifikasi, koreksi wajib melalui aksi **Batal Verifikasi (`POST /unverify`)** terlebih dahulu:
1. **Otorisasi RBAC Eksplisit**:
   - Endpoint `unverifyAction()` wajib memeriksa `(string) $this->is_hak_unverifikasi === '1'` (`HTTP 403` jika ditolak) sejalan dengan `BaseController::$aclActionRights['unverify']`.
   - Tombol UI **Batal Verifikasi** (`#btn-unverify-selected`) dibungkus `{% if is_can_unverifikasi == '1' %}` dan **HANYA aktif** saat baris terpilih berstatus sudah terverifikasi (`TERVERIFIKASI`).
2. **Proteksi Transaksi Hilir (*Downstream Dependency Guard*)**:
   - Di dalam transaksi DB dengan penguncian `SELECT ... FOR UPDATE`, backend wajib memastikan dokumen **belum** berstatus lanjut (`PROSES`/`SELESAI`) dan **belum direferensikan** pada tabel/dokumen hilir (contoh pada Verifikasi Permintaan: tabel `pengeluaran_bpp_pusat` tidak memiliki baris dengan `id_bpp_cabang` terkait). Jika sudah ada transaksi hilir, wajib ditolak dengan **`HTTP 422`**.
3. **Rollback Nilai & Metadata Secara Atomik**:
   - Saat pembatalan lolos validasi, sistem secara atomik dalam satu transaksi:
     - Mengembalikan status utama ke kondisi awal (`status_pusat = 'PENDING'`).
     - Mengosongkan metadata verifikasi (`tanggal_verifikasi = NULL`, `verified_by = NULL`) serta mencatat `last_update_by`.
     - Mereset nilai turunan verifikasi pada tabel detail ke nilai awal (mis. `qty_verifikasi = 0.00`, `qty_sisa = 0.00`).
4. **Konfirmasi & Loading State UI**:
   - Klik tombol **Batal Verifikasi** wajib menampilkan dialog konfirmasi pengguna (`AuroraCrud.confirm(...)`), mengaktifkan preloader global (`AuroraCrud.loading(true)`), dan menampilkan spinner pada tombol aksi hingga respons AJAX selesai.

---

## 3. Daftar Periksa Kepatuhan
- [ ] `POST /verify` menolak status selain `PENDING` dengan `HTTP 422`.
- [ ] Tombol Verifikasi UI hanya aktif saat status `PENDING`.
- [ ] Tersedia endpoint `POST /unverify` dengan pengecekan `is_hak_unverifikasi === '1'`, `FOR UPDATE`, cek relasi transaksi hilir, dan rollback atomik ke `PENDING`.
- [ ] Tombol Batal Verifikasi UI hanya tampil jika `is_can_unverifikasi == '1'` dan hanya aktif saat status `TERVERIFIKASI`.
- [ ] Pengujian E2E memverifikasi alur: `PENDING` ➔ `verify` (`200`) ➔ re-verify ditolak (`422`) ➔ `unverify` (`200`) ➔ `verify` ulang (`200`) ➔ `unverify` saat ada dokumen hilir ditolak (`422`).
