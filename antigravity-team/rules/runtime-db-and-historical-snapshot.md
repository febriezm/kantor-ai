---
name: runtime-db-and-historical-snapshot
description: Standar koneksi DB runtime utf8mb4_general_ci (anti error collation 1267 di MySQL 8), urutan argumen bind Phalcon 5, pembaruan model ORM, snapshot periode historis, dan serah terima skrip Stored Procedure.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-16 13:12:00"
---

# Standar Runtime Database Phalcon 5 & Data Snapshot Historis

1. **Collation Koneksi Runtime (`utf8mb4_general_ci`)**:
   - Selain skema DDL/migrasi, koneksi database runtime PHP/PDO (khususnya sebelum query View/PHQL dengan operator `LIKE` di MySQL 8) **WAJIB** menjamin `SET NAMES utf8mb4 COLLATE utf8mb4_general_ci` agar tidak memicu `SQLSTATE[HY000]: 1267 Illegal mix of collations (utf8mb4_0900_ai_ci,COERCIBLE) and (utf8mb4_general_ci,COERCIBLE)`.

2. **Urutan Argumen `fetchOne()` / `fetchAll()` pada Phalcon 5**:
   - Saat menggunakan parameter terikat (*named/positional bind*) pada `$this->db->fetchOne()` atau `$this->db->fetchAll()`, argumen ke-2 **WAJIB** diisi mode fetch secara eksplisit (misal `\Phalcon\Db\Enum::FETCH_ASSOC`) sebelum `$bindParams` di argumen ke-3.
   - Dilarang melompati `$fetchMode` (`fetchOne($sql, ['id' => ...])`) karena Phalcon 5 akan menganggap array tersebut sebagai `$fetchMode` sehingga parameter SQL tidak terikat dan memicu error sintaks SQL (`1064`).

3. **Pembaruan Model Phalcon 5 (`assign()` + `save()`)**:
   - Dilarang mengandalkan `$model->update($data)` atau `save($data)` tanpa evaluasi pesan; gunakan `$model->assign($data)` dilanjutkan pengecekan `if (!$model->save())` untuk mencegah nilai tersimpan diam-diam terabaikan.

4. **Sumber Data Snapshot Historis (`employee_per_periode`)**:
   - Pada proses generate atau pelaporan kompensasi berbasis periode (gaji bulanan, TPP, kesejahteraan/lainnya), atribut historis pegawai (`dept_id`, `subdept_id`, penempatan, jabatan, golongan) **WAJIB** mengacu ke tabel snapshot periode terkait (`employee_per_periode`), bukan tabel master `employee` aktif yang dapat berubah karena mutasi berjalan, kecuali ditentukan lain oleh PM.

5. **Kebijakan Serah Terima Skrip Stored Procedure (SP)**:
   - Apabila koneksi runtime atau pembatasan `database-write-guard` tidak memungkinkan manipulasi langsung DDL/Stored Procedure di DB target, agen wajib menyerahkan skrip SQL `CREATE PROCEDURE` / `ALTER` revisi yang bersih dan siap dieksekusi langsung kepada PM.
