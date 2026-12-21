# Rencana Pengujian Komprehensif (QA Test Plan)

**Dokumen ID:** TP-AUTH-001  
**Fitur:** User Authentication & Profile API (PHP Phalcon Stack)  
**Lead QA:** Dian Kusuma, Senior QA Engineer  
**Tanggal:** 2026-11-05  
**Metodologi Superpowers Digunakan:** `verification-before-completion`, `systematic-debugging`  
**Status:** DISETUJUI & SIAP DIEKSEKUSI  

---

## 1. Ruang Lingkup Pengujian (Scope)

Pengujian mencakup seluruh antarmuka dan logika domain dari layanan autentikasi:
- **In-Scope**:
  1. Pengujian fungsional 4 endpoint REST API (`register`, `login`, `getProfile`, `updateProfile`).
  2. Pengujian batas (*boundary value analysis*) dan kasus negatif (*negative testing*).
  3. Pengujian keamanan data (hashing kata sandi, proteksi injeksi SQL, anti-enumerasi pengguna).
  4. Pengujian sesi token (masa berlaku TTL 3600 detik, penolakan token kedaluwarsa/palsu).
  5. Pengujian E2E antarmuka peramban dengan Playwright menerapkan **Zero Console Error/Warning Policy**.
- **Out-of-Scope**:
  - Pengujian beban (*load testing*) skala enterprise > 10.000 RPS.
  - Alur reset kata sandi via email pihak ketiga (SMTP).

---

## 2. Strategi & Tingkatan Pengujian (Test Strategy)

1. **Unit Testing**: Menguji class domain `AuthService` dan `UserService` secara terisolasi dengan basis data in-memory SQLite.
2. **API Functional Integration Testing**: Menguji seluruh skenario HTTP status code (200, 201, 400, 401, 409) dan kepatuhan skema envelope JSON.
3. **Playwright Browser E2E Testing**:
   - Menjalankan alur antarmuka web dari registrasi, login, hingga pembaruan profil di browser.
   - Memonitor event console peramban secara real-time (`page.on('console', ...)`).
   - Memverifikasi bahwa tidak ada satupun pesan `console.error` maupun `console.warn`.
   - **Gerbang Izin PM**: Eksekusi Playwright hanya dijalankan setelah mendapatkan konfirmasi izin resmi dari Project Manager.

---

## 3. Ambang Kelulusan Kualitas (Pass/Fail Criteria)

- **Tingkat Kelulusan Test Suite**: **100% Lulus (15 dari 15 Kasus Uji Berhasil)**.
- **Defek Terbuka**: **0 P0 (Blocker) / 0 P1 (Critical)**.
- **Konsol Browser**: **0 Error, 0 Warning**.
- **Sertifikasi**: Rilis formal QA Sign-Off Certificate diserahkan ke PM untuk gerbang UAT Manual.
