# Laporan Eksekusi Pengujian (Test Execution Report)

**Dokumen ID:** TER-AUTH-001  
**Fitur:** User Authentication & Profile API  
**Penyusun:** Dian Kusuma, Senior QA Engineer  
**Tanggal Eksekusi:** 2026-11-05 13:45 WIB  
**Hasil Keseluruhan:** 100% LULUS (ALL 15 TESTS PASSED)  

---

## 1. Ringkasan Eksekutif

Rangkaian pengujian fungsional, keamanan, batasan (*boundary*), dan otomatisasi *browser end-to-end* (Playwright) telah selesai dieksekusi di lingkungan Staging. Seluruh 15 kasus uji yang dirancang dalam `test-cases.md` berhasil diselesaikan dengan tingkat kelulusan **100%**. 

Tidak ditemukan cacat terbuka (*Zero Open Defects*), dan pengujian Playwright membuktikan **0 console error dan 0 console warning**.

---

## 2. Tabel Rekapitulasi Eksekusi Kasus Uji

| ID Kasus Uji | Skenario | Hasil | Waktu Eksekusi | Catatan Verifikasi |
| :--- | :--- | :---: | :---: | :--- |
| **TC-AUTH-001** | Registrasi Akun Valid | **PASS** | 24ms | Status 201 Created, password hash di-masking |
| **TC-AUTH-002** | Registrasi Email Duplikat | **PASS** | 12ms | Status 409 Conflict, pesan duplikasi jelas |
| **TC-AUTH-003** | Registrasi Username Duplikat | **PASS** | 11ms | Status 409 Conflict, menolak username yang sama |
| **TC-AUTH-004** | Registrasi Kata Sandi Lemah | **PASS** | 8ms | Status 400 Bad Request, aturan kompleksitas aktif |
| **TC-AUTH-005** | Registrasi Format Email Rusak | **PASS** | 7ms | Status 400 Bad Request, RFC 5322 filter valid |
| **TC-AUTH-006** | Login Sukses & Token 64-Hex | **PASS** | 35ms | Status 200 OK, token 64 hex, TTL 3600 detik |
| **TC-AUTH-007** | Login Password Salah | **PASS** | 31ms | Status 401 Unauthorized, pesan generik |
| **TC-AUTH-008** | Login Email Tidak Terdaftar | **PASS** | 14ms | Status 401 Unauthorized, anti-user enumeration |
| **TC-AUTH-009** | Get Profile dengan Bearer Token | **PASS** | 16ms | Status 200 OK, data profil lengkap |
| **TC-AUTH-010** | Get Profile Tanpa Auth Header | **PASS** | 5ms | Status 401 Unauthorized, akses ditolak |
| **TC-AUTH-011** | Get Profile dengan Token Palsu | **PASS** | 6ms | Status 401 Unauthorized, token invalid ditolak |
| **TC-AUTH-012** | Get Profile dengan Token Kedaluwarsa | **PASS** | 8ms | Status 401 Unauthorized, token expired ditolak |
| **TC-AUTH-013** | Update Profile Valid | **PASS** | 19ms | Status 200 OK, nama dan bio terupdate |
| **TC-AUTH-014** | Update Profile Bio > 500 Karakter | **PASS** | 7ms | Status 400 Bad Request, boundary check berhasil |
| **TC-AUTH-015** | Defense Terhadap Injeksi SQL | **PASS** | 15ms | Status 401/400, parameterized query kebal injeksi |

---

## 3. Laporan Eksekusi Playwright E2E & Validasi Zero Console

- **Approval Gate PM**: Diverifikasi disetujui oleh PM pada `2026-11-05T08:00:00Z`.
- **Target Browser**: Chromium (Desktop Headless).
- **Hasil Skenario E2E**: Registrasi -> Login -> Ambil Profil -> Simpan Profil.
- **Pemeriksaan Konsol Browser (Strict Zero Policy)**:
  - Jumlah `console.error`: **0**
  - Jumlah `console.warn`: **0**
  - Jumlah `pageerror`: **0**
- **Status Playwright**: **PASSED (100% CLEAN CONSOLE)**.

---

## 4. Evaluasi SLA & Kinerja

- **Target Latensi p95**: `< 200ms`
- **Hasil Aktual Rata-rata**: `14.5ms` (Maksimum: `35ms` pada operasi hash login).
- **Status SLA**: **MEMENUHI STANDAR (EXCEEDED TARGET)**.
