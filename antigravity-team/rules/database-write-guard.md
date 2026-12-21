---
name: database-write-guard
description: Larangan mutlak menjalankan mutasi database (INSERT, UPDATE, DELETE, DDL) tanpa persetujuan eksplisit pemilik/PM, termasuk di skrip uji coba maupun blok transaksi rollback.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-09 16:31:00"
---

# Aturan Mutlak Perlindungan Basis Data (Zero Unapproved DB Writes)

1. **Dilarang Mutasi Database Tanpa Izin Eksplisit Pemilik / PM**:
   - Agen **DILARANG KERAS** mengeksekusi perintah atau kueri yang mengubah data maupun struktur database (`INSERT`, `UPDATE`, `DELETE`, `REPLACE`, `TRUNCATE`, `ALTER`, `DROP`, `CREATE`, maupun pemanggilan `CALL sp_*` yang memodifikasi tabel) pada database mana pun tanpa persetujuan eksplisit dari Pemilik Proyek / PM sebelum eksekusi.

2. **Berlaku Penuh untuk Skrip Testing & Transaksi Rollback**:
   - Larangan ini berlaku tanpa pengecualian di dalam skrip verifikasi, *dry-run*, ataupun blok `BEGIN TRANSACTION ... ROLLBACK`.
   - Jangan pernah berasumsi tabel mendukung transaksi/rollback (misalnya tabel lama ber-`ENGINE=MyISAM` yang mengabaikan `ROLLBACK` dan langsung menyimpan perubahan ke disk secara permanen).

3. **Prosedur Pengujian & Perubahan Database yang Aman**:
   - Untuk verifikasi dan diagnosa, agen **hanya** diperbolehkan menjalankan query baca (*read-only*) seperti `SELECT`, `SHOW CREATE TABLE`, `SHOW CREATE PROCEDURE`, `SHOW TABLE STATUS`, `DESCRIBE`, dan `EXPLAIN`.
   - Apabila suatu skenario testing atau perbaikan membutuhkan perubahan data tabel, seeder, atau migrasi skema/prosedur, agen **wajib**:
     1. Menyusun skrip SQL/rencana perubahan terlebih dahulu.
     2. Memaparkan target tabel, isi perubahan, dan dampaknya kepada Pemilik / PM.
     3. Meminta persetujuan eksplisit sebelum mengeksekusinya ke database (atau menyerahkan skrip SQL-nya agar dieksekusi sendiri oleh PM).
