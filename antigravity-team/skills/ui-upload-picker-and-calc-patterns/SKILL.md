---
name: ui-upload-picker-and-calc-patterns
description: Standar UI/UX Aurora untuk komponen non-indeks: upload lampiran (loader, preview, batas tipe aman), dual-table DataTables picker, dropdown aksi simetris, konsolidasi form pengajuan, serta live summary & mode manual perhitungan.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-16 13:12:00"
---

# Standar UI/UX: Upload Lampiran, DataTables Picker, Dropdown Aksi, & Kalkulasi Live

Skill ini melengkapi `AGENTS.md` (tabel indeks utama) dan `ajax-preloader-loading-state` (mutasi AJAX standar) untuk pola antarmuka interaktif lainnya di ekosistem Aurora.

---

## 1. Upload Lampiran Pengguna & Fetch Referensi/Kuota Asinkron
Setiap form yang memiliki unggahan file (misalnya surat izin/sakit/cuti atau dokumen pendukung) atau mengambil data kuota/referensi via AJAX **WAJIB** memenuhi:
1. **Loader Upload Mulai hingga Selesai**: Tampilkan global preloader (`toggleGlobalLoader(true)`) atau spinner proses unggah + disable tombol submit saat upload berjalan, dan tutup selalu di callback `complete`.
2. **Pembatasan Tipe Berkas Aman**: Batasi jenis file secara ketat pada atribut HTML (`accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"`), validasi ukuran/ekstensi di JS sebelum kirim, dan validasi ulang MIME/ekstensi di backend Controller.
3. **Preview Berkas Langsung**: Sediakan pratinjau langsung (`<img>` untuk foto atau modal/embed PDF/tautan aman) baik saat pengguna memilih file sebelum disimpan maupun saat membuka detail/edit pengajuan yang sudah memiliki lampiran.
4. **Loader Saat Fetch Kuota / Data Dinamis**: Ketika perubahan dropdown alasan/pegawai memicu `$.ajax()` untuk mengambil kuota (misal sisa kuota cuti), tampilkan indikator loading (spinner/teks *"Memuat kuota..."*) hingga respons diterima dan bersihkan/sembunyikan panel kuota saat alasan selain cuti dipilih.

---

## 2. Header DataTables pada Dual-Table / Split-Panel Picker
Aturan global `word-break: break-word !important;` pada `AGENTS.md` bekerja baik untuk tabel indeks penuh, tetapi pada layar 2-panel berdampingan (*daftar sumber* vs *daftar terpilih*, seperti Tambah Kuota Cuti), kolom sempit (`NUP`, `NO`, `AKSI`) dapat terpotong per huruf (`N U / P`, `A K S / I`), atau bertumpuk dengan baris data jika CSS tema memakai sticky header + `scrollX`.

**Pola wajib pada DataTables picker / dual-panel**:
- Isolasi CSS khusus wrapper picker agar lebar tetap 100% tanpa horizontal scroll dan header tidak tumpang tindih:
  ```css
  #wrapper-picker .table-responsive {
      overflow-x: hidden !important;
      width: 100% !important;
  }
  #datatable-picker {
      width: 100% !important;
      max-width: 100% !important;
  }
  #datatable-picker thead th {
      position: relative !important;
      top: auto !important;
      white-space: normal !important;
      word-break: normal !important;
      overflow-wrap: normal !important;
      vertical-align: middle !important;
      text-align: center !important;
  }
  ```
- Pastikan pencarian DataTables sumber mengambil seluruh master aktif (bukan sebagian atau terpotong filter tersembunyi).

---

## 3. Simetri Dropdown Child Aksi
Saat tombol dropdown aksi seperti `Kelola Data` atau `Laporan` berada di dalam toolbar/baris tombol sejajar:
- Pastikan posisi `.dropdown-menu` simetris (`dropdown-menu-end` bila dekat tepi kanan, atau penyesuaian kontainer `overflow: visible`) agar menu child tidak melayang asimetris atau terpotong batas card/kolom.

---

## 4. Konsolidasi Form Pengajuan Umum & Live Summary Perhitungan
1. **Konsolidasi Modul Pengajuan Seragam**: Apabila Izin, Sakit, Cuti, dan Dinas memakai alur yang sama, jadikan **1 menu/form umum** dengan pilihan alasan default kosong (memaksa pengguna memilih secara sadar) alih-alih memecah beberapa menu duplikat.
2. **Sinkronisasi Live Label Ringkasan Finansial**: Pada halaman edit/rincian gaji atau tunjangan (misal `Inputtukin`, `Kesejahteraanlainnya`), setiap perubahan komponen tunjangan atau potongan oleh user **WAJIB** langsung memperbarui total tunjangan, total potongan, **Gaji Kotor**, dan **Gaji Diterima** di UI secara *real-time* sekaligus memastikan nama parameter `POST` sinkron antara JS (`index.js`/`edit.js`) dan Controller.
3. **Toggle Hitung Otomatis vs Manual**: Berikan checkbox/switch mode manual agar operator dapat mengunci nilai hasil suntingan manual terhadap proses generate/hitung ulang otomatis.
