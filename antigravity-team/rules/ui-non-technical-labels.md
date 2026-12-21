---
name: ui-non-technical-labels
description: Larangan mutlak menampilkan bahasa atau istilah teknis programmer pada tampilan antarmuka pengguna (UI), kecuali modul memang ditujukan khusus untuk programmer dan sudah dikonfirmasi terlebih dahulu kepada PM/Owner.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-16 12:50:00"
---

# Aturan Mutlak Bahasa Ramah Pengguna pada Antarmuka Aplikasi (UI)

Setiap tampilan, label, pesan, komponen, dan keluaran sistem yang berhadapan langsung dengan pengguna aplikasi (*user-facing UI*) **WAJIB** menggunakan bahasa manusia/awam yang jelas dalam Bahasa Indonesia baku, bukan bahasa internal programmer.

## 1. Larangan Bahasa Teknis pada User-Facing UI
Dilarang keras menampilkan istilah atau artefak teknis pemrograman pada:
- Label form, header kolom tabel, badge status, placeholder, dropdown option, tooltip, judul/isi modal, cetak dokumen/ekspor, serta pesan notifikasi (`success`, `warning`, `error`).

Contoh yang **DILARANG** tampil ke pengguna:
- Tipe/nilai kosong teknis: `NULL`, `null`, `(Jam Null)`, `undefined`, `NaN`, `[object Object]`, `false`/`true` mentah.
- Contoh perbaikan: ganti `"Jadwal Libur (Jam Null)"` menjadi `"Jadwal Libur"` atau `"Jadwal Libur (Belum Ada Jam)"`, dan tampilkan nilai kosong sebagai `"-"`, `"Kosong"`, atau `"Belum Diatur"`.
- Nama kolom/tabel database atau variabel internal kode: `dept_id`, `subdept_id`, `pgw_id`, `id_trans`, `status_final`, `approve_1`, `is_posting`, `is_aktif`.
- Kode/istilah teknis mentah tanpa terjemahan awam: `SQLSTATE[...]`, stack trace, `HTTP 500`, `422 Unprocessable`, atau istilah teknis internal seperti `Override`, `Payload`, `Boolean`, `Array`, `Callback` apabila tersedia padanan bahasa awam yang jelas (misalnya `"Lewati Persetujuan Atasan"`, `"Gagal menyimpan data"`, dsb.).

## 2. Pengecualian untuk Modul/Halaman Khusus Programmer
- Apabila fitur, halaman, atau modul yang sedang dikerjakan memang **secara khusus ditujukan untuk programmer/developer/sysadmin teknis** dan memang perlu menampilkan istilah teknis pada antarmukanya (misalnya inspector query, log debug sistem, skema API, atau alat konfigurasi developer):
  - Agen **WAJIB BERTANYA DAN MEMINTA KONFIRMASI** kepada PM/Pemilik Proyek terlebih dahulu sebelum menulis atau menampilkan istilah teknis tersebut di UI.
