# Sertifikat Kelulusan Jaminan Kualitas (QA Sign-Off Certificate)

Dokumen ini merupakan sertifikat formal yang diterbitkan oleh tim **QA / Tester** untuk menyatakan bahwa sebuah versi rilis atau fitur aplikasi **PHP Phalcon** telah memenuhi seluruh kriteria kelayakan mutu, lolos uji otomatis berlapis, lolos pengujian Playwright E2E dengan konsol bersih, dan resmi diserahkan kepada **Project Manager (PM)** untuk tahapan **Manual Browser UAT Gate**.

---

## 1. Metadata Sertifikasi Kualitas

| Atribut | Keterangan / Nilai |
| :--- | :--- |
| **Nomor Sertifikat** | `QA-CERT-[YYYYMMDD]-[FEATURE_CODE]` |
| **Nama Fitur / Rilis** | `[Nama Fitur / Versi Rilis]` |
| **Nomor Sprint / Milestone** | `[Sprint XX / Milestone X]` |
| **Target Lingkungan Diuji** | `[ QA Staging Server: https://staging.aurora.internal ]` |
| **Target Commit SHA / Tag** | `[Commit Hash Git 40-karakter / v1.X.X]` |
| **QA Lead Penanggung Jawab** | `[Nama Lengkap QA Lead]` |
| **Tanggal Eksekusi Pengujian** | `[YYYY-MM-DD HH:MM WIB]` |
| **Target Penyerahan (Handover)**| Handover 5 (QA ➔ Project Manager) |

---

## 2. Ringkasan Eksekusi Pengujian (Test Execution Summary)

| Kategori Pengujian | Total Skenario | Lulus (Passed) | Gagal (Failed) | Dilewati (Skipped) | Rasio Kelulusan (%) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Unit Testing (PHPUnit)** | `[Jumlah]` | `[Jumlah]` | 0 | 0 | 100% |
| **API Contract & Integration** | `[Jumlah]` | `[Jumlah]` | 0 | 0 | 100% |
| **Regression Test Suite** | `[Jumlah]` | `[Jumlah]` | 0 | 0 | 100% |
| **Playwright E2E Browser** | `[Jumlah]` | `[Jumlah]` | 0 | 0 | 100% |
| **TOTAL KESELURUHAN** | `[Total]` | `[Total]` | **0** | **0** | **100%** |

---

## 3. Matriks Status Cacat (Defect Status Matrix)

| Tingkat Keparahan (Severity) | Jumlah Terbuka (Open) | Batas Toleransi Mutlak | Status Kepatuhan |
| :--- | :---: | :---: | :---: |
| **P0 - Blocker** | **0** | **0 (Nol Mutlak)** | [ LULUS / GAGAL ] |
| **P1 - Critical** | **0** | **0 (Nol Mutlak)** | [ LULUS / GAGAL ] |
| **P2 - Major** | **0** | 0 (atau dispensasi tertulis PM) | [ LULUS / GAGAL ] |
| **P3 - Minor** | `[Jumlah]` | Maksimal 3 (tidak mengganggu alur) | [ LULUS / GAGAL ] |

> *Daftar P3 Terbuka yang Disetujui (jika ada):*
> 1. `[BUG-104]`: Spasi tooltip pada tombol logout (dijadwalkan ke sprint berikutnya).

---

## 4. Pembuktian Pengujian Otomatis PHP Phalcon (Automated Suite Verification)

- [ ] **Cakupan Pengujian Kode (PHPUnit Code Coverage)**:
  - Cakupan aktual: **`___%`** (Syarat Mutlak: **>= 80%**).
  - Laporan Coverage: `tests/_output/coverage.html` (terverifikasi hijau).
- [ ] **Validasi Kontrak OpenAPI 3.0**:
  - Seluruh endpoint merespons sesuai skema JSON OpenAPI tanpa pelanggaran struktur.
  - Envelope response Phalcon konsisten: `{ "status": "success", "code": 200, "data": { ... } }`.
- [ ] **Injeksi Dependensi & Model Phalcon**:
  - Seluruh service terdaftar dengan benar di DI container (`Phalcon\Di\FactoryDefault`).
  - Tidak ada kebocoran memory atau query loop N+1 pada pemanggilan model PHQL.

---

## 5. Sertifikasi Khusus: Playwright E2E & Zero-Console Attestation

Bagian ini memvalidasi kepatuhan terhadap kebijakan mutlak Project Manager:

### 5.1 Otorisasi Persetujuan PM (Approval Gate):
- [ ] **Konfirmasi Izin Eksekusi E2E**:
  - QA telah mengajukan permohonan eksekusi Playwright kepada PM pada: `[Tanggal & Jam Pengajuan]`.
  - PM telah memberikan konfirmasi persetujuan tertulis pada: `[Tanggal & Jam Persetujuan]`.
  - ID Tiket / Tautan Persetujuan: `[Tautan / Ref Persetujuan PM]`.

### 5.2 Pernyataan Mutlak Konsol Bersih (Zero Console Policy):
Dengan ini tim QA menyatakan bahwa selama seluruh skenario Playwright E2E dieksekusi pada lingkungan Staging:
- [ ] **NOL `console.error` (0 Error)**: Terbukti 100% tidak ada eksepsi uncaught, kegagalan script, resource missing 404, atau network failure pada konsol peramban web.
- [ ] **NOL `console.warn` (0 Warning)**: Terbukti 100% tidak ada peringatan deprecation, CSS/DOM parsing warning, atau promise rejection warning pada konsol peramban web.
- [ ] Berkas bukti mentah (*raw console logs*) dan rekaman eksekusi terlampir:
  - Tautan Laporan Playwright: `playwright-report/index.html`
  - Hash Verifikasi Berkas Log: `SHA256: [hash-log-konsol]`

### 5.3 Matriks Peramban Web yang Diuji:
- [ ] Chromium / Google Chrome Desktop (Headless & Headed)
- [ ] Mozilla Firefox Desktop
- [ ] WebKit / Safari Desktop & Mobile Viewport Emulation

---

## 6. Verifikasi Kebutuhan Non-Fungsional (NFR Verification)

- [ ] **Keamanan (Security Smoke)**: Autentikasi JWT tervalidasi, proteksi brute-force login aktif, header CORS aman, sanitasi XSS berjalan.
- [ ] **Kinerja (Performance Smoke)**: Waktu respons rata-rata endpoint API < 150ms pada 50 permintaan simultan.
- [ ] **Responsivitas Antarmuka**: Tata letak UI adaptif pada resolusi Mobile (375px), Tablet (768px), dan Desktop (1440px).

---

## 7. Keputusan Akhir & Otorisasi Gerbang (Final Verdict & Gate Authorization)

Berdasarkan seluruh hasil pengujian faktual dan matematis di atas, diputuskan bahwa:

- [ ] **APPROVED FOR PM MANUAL UAT (LULUS UNTUK UAT PM)**  
  Fitur / rilis ini dinyatakan stabil, berkualitas tinggi, dan aman untuk diuji langsung oleh Project Manager di peramban web.
- [ ] **REJECTED / HOLD (DITAHAN)**  
  Terdapat cacat P0/P1 terbuka atau kegagalan kepatuhan konsol Playwright.

---

## 8. Lembar Pengesahan (Authorization Signatures)

```
DIREKOMENDASIKAN OLEH:                   DITERIMA & DIKONFIRMASI OLEH:
QA / Tester Lead                         Project Manager (PM)

Tanda Tangan : _______________________   Tanda Tangan : _______________________
Nama Terang  : [Nama QA Lead]            Nama Terang  : [Nama Project Manager]
Tanggal      : [YYYY-MM-DD HH:MM WIB]    Tanggal      : [YYYY-MM-DD HH:MM WIB]
Keputusan    : APPROVED                  Tindakan     : Siap untuk Manual UAT
```
