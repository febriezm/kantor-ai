---
name: approval-and-transaction-safety
description: Standar integritas alur pengajuan dan persetujuan bertingkat: kunci edit/hapus pasca-verifikasi, sinkronisasi sumber tunggal Web-Mobile-SDM, auto-skip hierarki kosong, dan opsi override manual perhitungan.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-16 13:12:00"
---

# Standar Keamanan Transaksi & Alur Persetujuan Bertingkat

1. **Kunci Edit & Hapus Setelah Verifikasi**:
   - Transaksi pengajuan pengguna (seperti izin, sakit, cuti, dinas luar, maupun lembur) **HANYA** diperbolehkan diedit atau dihapus selama statusnya belum diverifikasi (*pending*).
   - Begitu disetujui atau ditolak oleh salah satu jenjang atasan/SDM, aksi edit dan hapus dari sisi pemohon wajib dikunci baik di UI maupun validasi backend (`HTTP 422` / `403`).

2. **Single Source of Truth Lintas Kanal (`Portal Pegawai ↔ Mobile ↔ Admin SDM`)**:
   - Modul pengajuan yang diakses dari beberapa kanal (Web Pegawai, Aplikasi Mobile, dan Web Admin/SDM) **WAJIB** membaca serta memutasi sumber tabel/view/service tunggal yang tersinkron penuh, bukan menulis ke tabel atau kolom status yang terpisah.

3. **Approval Berjenjang & Auto-Skip Unit Kosong**:
   - Pada hierarki verifikasi bertingkat (contoh: `Asmen ➔ Manajer ➔ SDM`), apabila pejabat pada jenjang tertentu tidak tersedia pada struktur unit/cabang pemohon, tahap tersebut **WAJIB** di-skip otomatis dan alur diteruskan ke jenjang aktif berikutnya agar pengajuan tidak pernah macet.

4. **Opsi Mode Manual (`is_hitungulang`) pada Perhitungan Otomatis**:
   - Setiap modul perhitungan nominal berbasis rumus master (persentase × referensi jabatan/tunjangan) **WAJIB** menyediakan opsi menonaktifkan hitung ulang otomatis (mode manual), sehingga angka yang disesuaikan manual oleh operator tidak tertimpa saat proses generate ulang atau pembaruan data lainnya.
