---
name: auth-security-and-legacy-schema
description: Standar keamanan autentikasi bcrypt (cost 12), sanitasi data kredensial di session, dan larangan menghapus kolom legacy saat migrasi skema kecuali atas perintah PM.
author: "valdo <rivaldo.dodo2306@gmail.com>"
created_at: "2026-12-16 13:12:00"
---

# Standar Autentikasi Kredensial & Proteksi Kolom Legacy

1. **Standar Hashing Password (`bcrypt` Cost 12)**:
   - Seluruh akun pengguna (`user` admin maupun `pegawai`/`employee`) **WAJIB** menggunakan hashing `password_hash($plain, PASSWORD_BCRYPT, ['cost' => 12])` dan verifikasi `password_verify($plain, $hash)`.
   - Dilarang melakukan perbandingan password telanjang (*plaintext*) sebagai jalur autentikasi utama.

2. **Sanitasi Session & Payload Respons**:
   - Properti kredensial (`password`, `password_hash`) **WAJIB** dikosongkan (`''`) atau di-unset sebelum array profil disimpan ke `session` maupun dikirim dalam respons API/JSON.

3. **Zero Breaking Schema (Proteksi Kolom Legacy)**:
   - Saat memigrasikan sistem autentikasi atau fitur lain ke kolom/struktur baru (misalnya menambah kolom `password_hash`, `username_mobile`), **DILARANG KERAS** menghapus kolom legacy sebelumnya (seperti kolom `password` lama) tanpa instruksi eksplisit dari PM/Pemilik Proyek.
   - Kolom legacy tetap dipertahankan agar aplikasi pendamping/mobile atau integrasi versi lama tetap kompatibel selama masa transisi.
