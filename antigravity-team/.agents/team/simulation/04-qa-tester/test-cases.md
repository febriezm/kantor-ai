# Matriks Kasus Uji Lengkap (15 Test Cases: TC-AUTH-001 - TC-AUTH-015)

**Modul:** User Authentication & Profile API  
**Penyusun:** QA / Tester  
**Tanggal:** 2026-11-05  

---

| ID Kasus Uji | Kategori | Skenario Pengujian | Input Payload / Header | Status Harapan | Kriteria Verifikasi |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **TC-AUTH-001** | Happy Path | Pendaftaran akun baru dengan data valid | `POST /register`: `username: "johndoe"`, `email: "john@example.com"`, `password: "Password123!"` | **201 Created** | Response memuat user ID dan tidak ada password hash / salt. |
| **TC-AUTH-002** | Validation | Pendaftaran gagal dengan email duplikat | `POST /register`: email yang sudah terdaftar sebelumnya | **409 Conflict** | Error envelope menyatakan email sudah terdaftar. |
| **TC-AUTH-003** | Validation | Pendaftaran gagal dengan username duplikat | `POST /register`: username yang sudah terpakai | **409 Conflict** | Error envelope menyatakan username sudah digunakan. |
| **TC-AUTH-004** | Security | Pendaftaran gagal dengan kata sandi lemah (<8 karakter / tanpa simbol) | `POST /register`: `password: "weakpass"` | **400 Bad Request** | Validasi kompleksitas menolak kata sandi. |
| **TC-AUTH-005** | Validation | Pendaftaran gagal dengan format email tidak valid | `POST /register`: `email: "bukan-email-valid"` | **400 Bad Request** | Filter email RFC 5322 menolak input. |
| **TC-AUTH-006** | Happy Path | Login berhasil dengan kredensial benar | `POST /login`: `email: "john@example.com"`, `password: "Password123!"` | **200 OK** | Mengembalikan Bearer token hex 64-karakter dengan TTL 3600 detik. |
| **TC-AUTH-007** | Security | Login gagal dengan password salah | `POST /login`: email benar, `password: "SalahPass99!"` | **401 Unauthorized** | Pesan kesalahan generik "Invalid email or password". |
| **TC-AUTH-008** | Security | Login gagal dengan email tidak terdaftar (Anti-Enumeration) | `POST /login`: `email: "tidak-ada@example.com"`, `password: "Password123!"` | **401 Unauthorized** | Pesan kesalahan generik "Invalid email or password", tidak membocorkan keberadaan email. |
| **TC-AUTH-009** | Happy Path | Pengambilan profil dengan Bearer token aktif | `GET /profile`: `Authorization: Bearer <valid_token>` | **200 OK** | Mengembalikan data username, email, profil lengkap. |
| **TC-AUTH-010** | Security | Akses profil ditolak tanpa header Authorization | `GET /profile`: tanpa header Authorization | **401 Unauthorized** | Pesan "Missing, invalid or expired authorization token". |
| **TC-AUTH-011** | Security | Akses profil ditolak dengan token palsu / acak | `GET /profile`: `Authorization: Bearer fake_token_abc` | **401 Unauthorized** | Sesi tidak ditemukan di tabel `auth_tokens`. |
| **TC-AUTH-012** | Boundary | Akses profil ditolak dengan token yang telah kedaluwarsa (>3600s) | `GET /profile`: token dengan timestamp `expires_at` masa lalu | **401 Unauthorized** | Validasi token mendeteksi kedaluwarsa dan menolak akses. |
| **TC-AUTH-013** | Happy Path | Pembaruan profil pengguna (nama, bio, avatar) | `PUT /profile`: `full_name: "John Updated"`, `bio: "Senior Dev"`, `avatar_url: "https://example.com/a.png"` | **200 OK** | Profil terupdate dan timestamp `updated_at` diperbarui. |
| **TC-AUTH-014** | Boundary | Pembaruan profil gagal dengan bio > 500 karakter | `PUT /profile`: `bio` berisi string 501 karakter | **400 Bad Request** | Validasi membatasi panjang bio maksimal 500 karakter. |
| **TC-AUTH-015** | Security | Uji ketahanan terhadap injeksi SQL pada input login/register | `POST /login`: `email: "' OR '1'='1"` | **401 / 400** | Prepared statements PHQL mencegah eksekusi injeksi SQL. |
