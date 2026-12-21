# Laporan Cacat Perangkat Lunak (Defect / Bug Report Template)

Dokumen ini merupakan template standar untuk melaporkan cacat perangkat lunak (*bug*), peringatan konsol Playwright, kegagalan fungsional, atau penyimpangan spesifikasi PRD pada aplikasi **PHP Phalcon**.

---

## 1. Metadata Laporan Cacat

| Atribut | Nilai / Keterangan |
| :--- | :--- |
| **ID Cacat (Bug ID)** | `[BUG-XXXX]` |
| **Judul Singkat** | `[Komponen] Ringkasan masalah secara singkat dan jelas` |
| **Tingkat Keparahan (Severity)** | `[ P0-Blocker / P1-Critical / P2-Major / P3-Minor ]` |
| **Prioritas Eksekusi** | `[ Urgent / High / Medium / Low ]` |
| **Komponen Terdampak** | `[ Phalcon Model / PHQL / Service / Controller / DI Container / Playwright E2E / UI / Database DDL ]` |
| **Pelapor (Reporter)** | `[Nama Pelapor - QA / PM / Dev]` |
| **Penanggung Jawab (Assignee)**| `[Nama Programmer / Architect]` |
| **Lingkungan Pengujian** | `[ QA Staging / Dev Local / Preview ]` |
| **Versi / Commit SHA** | `[Commit Hash atau Tag Rilis]` |
| **URL Lingkungan** | `https://staging.aurora.internal/...` |
| **Tanggal Dilaporkan** | `[YYYY-MM-DD HH:MM WIB]` |
| **Target SLA Perbaikan** | `[ < 4 Jam (P0) / < 8 Jam (P1) / < 2 Hari (P2) / Backlog (P3) ]` |

---

## 2. Deskripsi Masalah & Prasyarat (Problem Summary & Preconditions)

### 2.1 Ringkasan Masalah:
Jelaskan secara ringkas anomali atau kegagalan yang terjadi pada sistem.

### 2.2 Prasyarat & Akun Pengujian:
- Akun / Persona Pengguna: `[Misal: user_test@aurora.internal]`
- Data Seeder / State Database Awal: `[Misal: User telah melakukan verifikasi email namun belum mengisi profil]`
- Peramban Web / Perangkat: `[Misal: Google Chrome v120 / Playwright Chromium Headless]`

---

## 3. Langkah-Langkah Mereproduksi Masalah (Steps to Reproduce)

Tuliskan langkah reproduksi secara deterministik langkah demi langkah:
1. Akses halaman `https://staging.aurora.internal/login`
2. Masukkan kredensial: email `user_test@aurora.internal` dan kata sandi `Password123!`
3. Klik tombol **Masuk**
4. Arahkan kursor ke menu **Pengaturan Profil** (`/profile/edit`)
5. Ubah nomor telepon menjadi format `+6281234567890` lalu klik **Simpan Perubahan**
6. Amati perilaku sistem dan konsol peramban web.

---

## 4. Perilaku yang Diharapkan vs Perilaku Aktual

### 4.1 Perilaku yang Diharapkan (Expected Behavior):
Profil pengguna berhasil diperbarui, muncul notifikasi sukses berwarna hijau, endpoint API mengembalikan status `HTTP 200 OK`, dan konsol peramban tetap bersih tanpa error maupun warning.

### 4.2 Perilaku Aktual (Actual Behavior):
Aplikasi menampilkan pesan error umum, API mengembalikan `HTTP 500 Internal Server Error`, dan konsol browser mencatat pesan kesalahan.

---

## 5. Bukti Pendukung, Log & Pelacakan Eror (Evidence & Logs)

### 5.1 Permintaan & Tanggapan API (cURL Command):
```bash
curl -X POST "https://staging.aurora.internal/api/v1/profile/update" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "phone": "+6281234567890"
  }'
```

**Tanggapan API Aktual (Response Envelope Phalcon)**:
```json
{
  "status": "error",
  "code": 500,
  "message": "Phalcon\\Mvc\\Model\\Exception: Column 'phone_number' doesn't have a default value",
  "errors": []
}
```

### 5.2 Log Konsol Peramban / Playwright Capture (Khusus Pelanggaran Konsol):
*(Wajib diisi jika ditemukan `console.error` atau `console.warn`)*:
```text
[Browser Console Error] uncaught exception: Error: Request failed with status code 500 at app.js:142:15
[Browser Console Warning] [DOM] Input elements should have autocomplete attributes: (More info: https://goo.gl/9p2vKq) <input id="phone">
```

### 5.3 Log Server Phalcon & Stack Trace:
```text
[2026-11-05 14:22:10] [ERROR] Phalcon\Mvc\Model\Exception: Column 'phone_number' doesn't have a default value
#0 [internal function]: Phalcon\Mvc\Model->save()
#1 /var/www/aurora/app/services/UserProfileService.php(84): App\Models\Users->updateProfile(...)
#2 /var/www/aurora/app/controllers/ProfileController.php(42): App\Services\UserProfileService->handleUpdate(...)
#3 [internal function]: App\Controllers\ProfileController->updateAction()
```

### 5.4 Tangkapan Layar / Rekaman Video:
- Tautan / Lampiran Screenshot: `[lampiran-screenshot-01.png]`

---

## 6. Analisis Akar Masalah (Root Cause Analysis - Diisi oleh Programmer)

*Programmer wajib menggunakan metodologi `systematic-debugging` untuk mengisi bagian ini*:

1. **Akar Masalah (Root Cause)**:
   - `[Jelaskan mengapa bug terjadi di level kode atau konfigurasi]`
2. **Komponen yang Harus Diperbaiki**:
   - Berkas: `app/services/UserProfileService.php` dan `app/models/Users.php`
3. **Mengapa Cacat Lolos dari Unit Test Sebelumnya?**:
   - `[Jelaskan celah pengujian sebelumnya, misal: mock repository tidak memvalidasi non-null constraint pada kolom database]`

---

## 7. Remediasi & Verifikasi TDD (Remediation & TDD Verification)

### 7.1 Pembuktian TDD (Red-Green-Refactor):
- [ ] Kasus uji baru ditambahkan untuk mereproduksi kegagalan (Kondisi *Red*).
- [ ] Berkas Test: `tests/Unit/Services/UserProfileServiceTest.php` pada baris ke-`105`.
- [ ] Perbaikan logika diimplementasikan hingga test lulus (Kondisi *Green*).
- [ ] Seluruh suite PHPUnit lokal lulus 100% dengan coverage tetap >= 80%.

### 7.2 Pull Request Perbaikan:
- **Tautan PR Perbaikan**: `https://github.com/.../pull/XXX`
- **Commit Hash Perbaikan**: `[commit-sha-fix]`
- **Status CI**: [ HIJAU / PASSING ]

---

## 8. Verifikasi Ulang QA & Penutupan Tiket (QA Verification & Sign-Off)

### 8.1 Hasil Pengujian Ulang oleh QA di Staging:
- Tanggal Verifikasi: `[YYYY-MM-DD HH:MM WIB]`
- Nama Penguji (QA): `[Nama Penguji]`
- Hasil Pengujian Fungsional: [ LULUS / GAGAL ]
- Hasil Eksekusi Ulang Playwright E2E: [ **0 Error, 0 Warning Terverifikasi** ]

### 8.2 Keputusan Status Akhir:
- [ ] **VERIFIED & CLOSED**: Cacat telah diperbaiki secara sempurna dan tidak ada regresi.
- [ ] **REOPENED**: Masalah masih muncul atau timbul efek samping (*side effect*) baru.
