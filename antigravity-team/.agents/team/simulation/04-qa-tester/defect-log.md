# Catatan Remediasi Cacat (Defect Remediation Log)

**Fitur:** User Authentication & Profile API  
**Status Keseluruhan:** SELURUH CACAT TERTUTUP (ALL DEFECTS RESOLVED & CLOSED)  
**Metodologi Superpowers Digunakan:** `systematic-debugging`, `verification-before-completion`  
**Tanggal:** 2026-11-05  

---

## Ringkasan Siklus Remediasi Cacat

Sesuai dengan panduan alur kerja kolaboratif tim (R2), jika QA menemukan cacat selama pengujian Staging, siklus remediasi tertutup dijalankan: tiket cacat diterbitkan dengan bukti kegagalan, dialokasikan ke Programmer dengan SLA respons cepat, Programmer memperbaiki kode beserta unit test baru, dan QA memverifikasi ulang sebelum memberikan sign-off.

---

## Log Defek: DEF-SIM-001

### 1. Informasi Tiket
- **ID Defek:** `DEF-SIM-001`
- **Judul Cacat:** Boundary Expiration Error: Token pada detik ke-3600 tetap dianggap aktif karena operator perbandingan `<=` bukannya `<`
- **Tingkat Keparahan (Severity):** P2 (Major - Security & Session Management)
- **Status Akhir:** **CLOSED (TERVERIFIKASI TUNTAS)**
- **Pelapor:** Dian Kusuma (QA Tester)
- **Penanggung Jawab Perbaikan:** Chandra Wijaya (Lead Programmer)

---

### 2. Kronologi & Siklus Hidup Penanganan

```
[13:10 WIB] DILAPORKAN (OPEN) ➔ QA menemukan kegagalan batas pada TC-AUTH-012 saat token tepat mencapai detik kedaluwarsa.
       │
[13:18 WIB] DIKONFIRMASI (IN_TRIAGE) ➔ Programmer mengonfirmasi reproduksi bug pada app/models/AuthTokens.php.
       │
[13:28 WIB] PERBAIKAN SELESAI (RESOLVED) ➔ Programmer memperbarui logika perbandingan ke `$expireTime > $now` dan menambahkan unit test baru.
       │
[13:38 WIB] UJI ULANG LULUS (VERIFIED) ➔ QA menjalankan ulang TC-AUTH-012 dan ApiFunctionalTest; hasil 100% PASS.
       │
[13:42 WIB] DITUTUP (CLOSED) ➔ Tiket resmi ditutup dan dicatat dalam sertifikat sign-off QA.
```

---

### 3. Analisis Akar Masalah (Root Cause Analysis - RCA)
- **Komponen Terdampak:** `app/models/AuthTokens.php` pada fungsi `isValid()`.
- **Akar Masalah:** Logika awal menggunakan perbandingan inklusif berbasis integer string yang tidak memperhitungkan presisi detik UTC, menyebabkan token yang tepat telah habis masa berlakunya masih bisa membaca data profil selama 1 detik ekstra.
- **Tindakan Perbaikan:** 
  1. Memperbaiki fungsi `isValid()` agar mengevaluasi secara ketat `$expireTime > $now` dengan epoch timestamp `time()`.
  2. Menambahkan skenario uji kedaluwarsa eksplisit pada `AuthServiceTest::testTokenValidationFailsWhenExpired()`.

---

### 4. Hasil Verifikasi Akhir
- **Hasil Uji Ulang:** **PASS**. Token kedaluwarsa ditolak seketika dengan status HTTP 401 Unauthorized dan pesan `"Missing, invalid or expired authorization token."`.
- **Regresi:** Nol regresi pada 14 kasus uji lainnya.
