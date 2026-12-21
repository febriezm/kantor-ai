# Alur Umpan Balik Tertutup & Remediasi Cacat (Closed-Loop Feedback & Defect Remediation)

Dokumen ini menetapkan prosedur operasional standar untuk mengelola kegagalan, cacat perangkat lunak (*bugs*), ambiguitas spesifikasi, serta penolakan gerbang kualitas secara terstruktur dan terukur. Prinsip utamanya adalah **Siklus Umpan Balik Tertutup (Closed-Loop Feedback)**: setiap cacat yang dilaporkan wajib memiliki akar masalah yang teridentifikasi, solusi yang terverifikasi melalui pengujian, serta pencegahan regresi sebelum statusnya ditutup.

---

## 1. Taksonomi Keparahan Cacat (Defect Severity Matrix & SLAs)

Setiap cacat yang ditemukan oleh QA, pengembang, atau PM diklasifikasikan ke dalam 4 tingkat keparahan (*Severity*) yang menentukan prioritas penanganan dan Service Level Agreement (SLA) perbaikan:

| Severitas | Definisi & Dampak Sistem | Contoh Kasus Nyata (PHP Phalcon) | SLA Respon Awal | SLA Solusi Tuntas (Fix SLA) | Pemblokir Rilis? (*Release Blocker*) |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **P0 - Blocker** | Sistem crash total, data hilang/korup, celah keamanan kritikal (eksploitasi autentikasi), alur bisnis utama (*core journey*) lumpuh total tanpa alternatif. | Endpoint `/api/v1/auth/login` menghasilkan HTTP 500 fatal error untuk seluruh pengguna; migrasi DDL merusak tabel pengguna; kebocoran password hash. | **< 15 Menit** | **< 4 Jam Kerja** | **YA (Wajib Stop-Ship)** |
| **P1 - Critical** | Fungsi bisnis utama gagal bekerja dan tidak ada jalan pintas (*workaround*); atau terdapat `console.error` / `console.warn` pada pengujian Playwright. | Tombol submit profil tidak merespons; Playwright mendeteksi `console.warn: Unhandled promise rejection`; email reset password tidak terkirim. | **< 30 Menit** | **< 8 Jam Kerja (1 Hari)** | **YA (Wajib Diselesaikan Sebelum UAT)** |
| **P2 - Major** | Fitur sekunder tidak berjalan sesuai spesifikasi PRD, namun terdapat jalan pintas operasional yang masuk akal; atau degradasi performa di atas ambang batas. | Fitur pencarian filter berdasarkan tanggal mengembalikan data tidak berurutan; unggah avatar berukuran 2MB lambat (>5 detik). | **< 2 Jam** | **< 2 Hari Kerja** | **Kondisional (Butuh Dispensasi PM)** |
| **P3 - Minor** | Masalah kosmetik pada antarmuka web, ketidaksempurnaan tata letak visual, kesalahan ketik (*typo*) pada label/pesan error yang tidak mengganggu alur. | Teks tooltip tombol logout terpotong 2 karakter; margin antar form input tidak konsisten 4px; format tanggal belum disesuaikan ke format lokal. | **< 4 Jam** | **Sprint Berikutnya / Backlog** | **TIDAK** |

---

## 2. Siklus Hidup Triase & Perbaikan Cacat QA (QA Defect Lifecycle)

Proses remediasi cacat dikelola sebagai mesin status (*state machine*) yang ketat:

```mermaid
stateDiagram-v2
    [*] --> NEW: QA Temukan Bug (Log Ticket)
    NEW --> TRIAGED: Review oleh QA Lead / PM (Tetapkan P0-P3)
    
    TRIAGED --> IN_PROGRESS: Programmer Ambil Tiket
    TRIAGED --> REJECTED_INVALID: Bukan Bug / Sesuai Spec
    TRIAGED --> DEFERRED: Ditunda ke Rilis Berikutnya (Disetujui PM)
    
    IN_PROGRESS --> FIXED_IN_DEV: TDD Fix Selesai (Unit Test Hijau)
    FIXED_IN_DEV --> DEPLOYED_TO_QA: Terdeploy di Staging Server
    
    DEPLOYED_TO_QA --> RE_TESTING: QA Verifikasi Ulang di Staging
    
    RE_TESTING --> VERIFIED_CLOSED: Lulus Pengujian (Termasuk Playwright)
    RE_TESTING --> REOPENED: Masalah Masih Muncul
    
    REOPENED --> IN_PROGRESS: Programmer Perbaiki Lagi
    VERIFIED_CLOSED --> [*]
```

### Tahapan Operasional State Machine:
1. **`NEW`**: Cacat dicatat oleh QA atau PM menggunakan template `templates/bug-report.md`. Wajib menyertakan langkah reproduksi terinci, payload request/response, dan tangkapan layar/log.
2. **`TRIAGED`**: QA Lead dan Programmer Lead memeriksa validitas bug dan memvalidasi severitasnya (P0-P3).
3. **`IN_PROGRESS`**: Programmer menerapkan metodologi **`systematic-debugging`** dan **`test-driven-development`**:
   - Menemukan akar masalah (*root cause*).
   - Menulis unit test yang mereproduksi bug (kondisi *Red*).
   - Memperbaiki kode PHP Phalcon hingga test lulus (*Green*).
4. **`FIXED_IN_DEV` & `DEPLOYED_TO_QA`**: PR perbaikan digabungkan ke branch `staging` dan otomatis terdeploy.
5. **`RE_TESTING`**: QA memvalidasi ulang kasus uji asli serta menjalankan regresi terkait.
6. **`VERIFIED_CLOSED`**: Bug dinyatakan tuntas jika verifikasi berhasil dan bukti eksekusi dilampirkan.
7. **`REOPENED`**: Jika bug masih terdeteksi, tiket dikembalikan ke status `REOPENED` dengan melampirkan log kegagalan baru.

---

## 3. Protokol Khusus: Remediasi Peringatan & Eror Konsol Playwright (Zero Console Policy)

Sesuai kebijakan mutlak PM: **Pengujian Playwright E2E TIDAK BOLEH menghasilkan `console.error` maupun `console.warn`**.

Jika selama eksekusi Playwright terdeteksi pelanggaran konsol, tim wajib mengeksekusi protokol remediasi berikut:

```mermaid
flowchart TD
    FAIL["Playwright Mendeteksi Console Error / Warning"] --> LOG["QA Mengisolasi Log Mentah Konsol Peramban"]
    LOG --> TICKET["Buat Tiket P1-Critical: CONSOLE_VIOLATION"]
    TICKET --> DEBUG["Programmer Menggunakan Skill: systematic-debugging"]
    
    subgraph Debugging ["Investigasi Terstruktur"]
        DEBUG --> STEP1["1. Reproduksi: Buka DevTools pada URL & Aksi Bersangkutan"]
        STEP1 --> STEP2["2. Isolasi: Identifikasi Sumber (Script JS, Network Request, CSS, Library)"]
        STEP2 --> STEP3["3. Trace: Periksa Call Stack & Asynchronous Promises"]
    end
    
    Debugging --> FIX["Implementasikan Perbaikan Kode Frontend / Backend API"]
    FIX --> RUN["Jalankan Ulang: npx playwright test --headed"]
    RUN --> CHECK{"Konsol 100% Bersih?"}
    CHECK -->|"Tidak"| DEBUG
    CHECK -->|"Ya (0 Error, 0 Warning)"| PASS["QA Terbitkan Sertifikat Zero-Console"]
```

### Aturan Disiplin Penyelidikan Konsol:
1. **Dilarang Menekan Peringatan Secara Ilegal**:
   - Dilarang keras mematikan peringatan dengan memodifikasi objek `console.warn = function() {}` atau mengabaikan warning pada konfigurasi Playwright.
2. **Penyebab Umum & Solusi Standar**:
   - *Peringatan Unhandled Promise*: Tambahkan penanganan `.catch()` yang tepat pada pemanggilan asynchronous API.
   - *Peringatan Deprecated Feature*: Perbarui sintaks pustaka frontend ke versi modern yang didukung browser.
   - *Resource 404 (Favicon, Source Maps)*: Sediakan berkas aset yang dibutuhkan atau matikan referensi map pada berkas produksi.

---

## 4. Siklus Penolakan PM Manual Browser UAT (Skenario A)

Ketika Project Manager melakukan pengujian manual di browser dan menemukan ketidaksesuaian (*Skenario A*), alur kerja dialihkan ke siklus penolakan cepat (*rapid kickback loop*):

```mermaid
sequenceDiagram
    autonumber
    actor PM as Project Manager
    actor Dev as Programmer
    actor QA as QA / Tester
    actor TW as Technical Writer

    Note over PM: PM Menguji Manual di Browser (Staging)
    PM->>PM: Ditemukan Cacat / Alur Tidak Sesuai (Skenario A)
    PM->>Dev: Terbitkan Tiket 'UAT_REJECTED' beserta Catatan & Screenshot
    Note over TW: Technical Writer TETAP SIAGA (Dilarang Memulai)
    
    Dev->>Dev: Menerapkan TDD Fix & Perbaikan Kode
    Dev->>QA: Deploy Fix ke Staging & Serahkan Catatan Perbaikan
    
    QA->>QA: Verifikasi Ulang Kasus Uji & Jalankan Ulang Playwright
    Note over QA: Pastikan 0 Error & 0 Warning Konsol Terpenuhi
    QA->>PM: Serahkan Pembaruan QA Sign-Off
    
    PM->>PM: Verifikasi Ulang di Browser
    alt Masih Ada Cacat
        PM->>Dev: Kembali ke Siklus Perbaikan (Langkah 3)
    else Lolos Bersih (Skenario B)
        PM->>TW: Handover 6 Aktif: Trigger Penulisan Manual Guide & SDD
    end
```

### Ketentuan Siklus Penolakan PM UAT:
1. **Pembekuan Status Technical Writer**:
   - Selama tiket berstatus `UAT_REJECTED`, Technical Writer **DILARANG KERAS** memulai penulisan dokumen akhir. Hal ini untuk mencegah pemborosan waktu menulis manual guide yang antarmukanya masih berubah-ubah.
2. **Prioritas Remediasi**:
   - Seluruh cacat yang berasal dari penolakan PM UAT secara otomatis mendapatkan prioritas **Urgent** dan wajib diselesaikan oleh programmer dalam batas waktu maksimal **4–8 jam kerja**.
3. **Verifikasi Ulang Berlapis**:
   - Programmer dilarang langsung menyerahkan kode perbaikan kepada PM. Kode perbaikan wajib melewati verifikasi QA terlebih dahulu, termasuk penegakan aturan konsol bersih Playwright.

---

## 5. Siklus Klarifikasi Spesifikasi Teknis (Spec Clarification Cycle)

Ketika programmer atau QA menemukan celah logika, ambiguitas skema, atau kontradiksi kebutuhan dalam PRD atau dokumen arsitektur saat pengerjaan berlangsung, alur klarifikasi dijalankan tanpa menghentikan sprint:

```mermaid
flowchart TD
    DISC["Programmer / QA Menemukan Ambiguitas Spesifikasi"] --> OPEN["Buka Tiket: SPEC_CLARIFICATION\n(Cantumkan Bagian Dokumen & Kasus Khusus)"]
    OPEN --> NOTIF["Notifikasi Otomatis ke Technical BA & Architect\n(SLA Respons: < 4 Jam Kerja)"]
    
    NOTIF --> ASSESS{"Analisis Dampak Klarifikasi"}
    
    ASSESS -->|"Kasus A: Salah Paham\n(Spesifikasi Sudah Benar)"| OPT_A["BA / Architect Jelaskan Logika di Tiket\nProgrammer Lanjutkan Koding"]
    
    ASSESS -->|"Kasus B: Celah Minor\n(Skema / Field Tambahan)"| OPT_B["Architect Perbarui SDD & DDL SQL\nBA Perbarui PRD\nNotifikasi Tim dalam 4 Jam"]
    
    ASSESS -->|"Kasus C: Perubahan Arsitektur Mayor\n(Scope Creep / Fatal Flaw)"| OPT_C["Adakan Sesi Darurat 30 Menit (PM, BA, Arch, Dev)\nPM Putuskan Revisi Scope atau Buat Spike"]
```

### Aturan Disiplin Klarifikasi:
- **SLA Tanggapan Keras**: Technical BA dan Architect wajib memberikan jawaban awal maksimal dalam waktu **4 jam kerja**.
- **Kanonikalitas Dokumen**: Dilarang menyepakati perubahan arsitektur atau bisnis hanya melalui obrolan pesan kilat (chat) pribadi. Setiap perubahan spesifikasi **WAJIB** diperbarui langsung pada dokumen kanonikal (`prd-[feature].md`, `system-architecture-spec.md`, atau `openapi-spec.yaml`) dengan nomor revisi versi.

---

## 6. Siklus Peninjauan & Remediasi Dokumentasi (Doc Review & Remediation)

Jika pada Tahap 6 atau 7 ditemukan ketidaksesuaian antara panduan dokumentasi dengan perilaku sistem nyata:
1. **Penemu Masalah (PM / QA / Dev)** memberikan catatan review pada draf dokumentasi (*Pull Request Review comment*).
2. **Klasifikasi Masalah**:
   - *Doc-Bug*: Dokumentasi salah menjelaskan alur (misal: tombol disebut 'Simpan' padahal di layar tertulis 'Kirim'). SLA perbaikan: **2 Jam Kerja**.
   - *Behavior-Bug*: Dokumentasi sudah benar sesuai PRD, namun implementasi kode yang menyimpang. Diarahkan kembali ke alur *QA Defect Lifecycle*.
3. Technical Writer melakukan pembaruan naskah, memperbarui screenshot antarmuka, dan meminta verifikasi ulang kepada QA Lead.
