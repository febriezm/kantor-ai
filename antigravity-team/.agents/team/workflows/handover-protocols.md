# Protokol Serah Terima Tugas Bilateral (7 Bilateral Handover Contracts)

Dokumen ini mendefinisikan **7 Kontrak Serah Terima Bilateral (Bilateral Handover Contracts)** yang mengikat seluruh transisi kerja antar peran dalam tim pengembangan PHP Phalcon. Setiap serah terima diperlakukan sebagai transaksi formal: memiliki pemicu resmi, paket masukan (*inputs*), kriteria gerbang masuk (*DoR*), proses verifikasi, kriteria gerbang keluar (*DoD*), Service Level Agreement (SLA), mekanisme pengecualian/remediasi, serta bukti persetujuan tertulis (*sign-off artifact*).

---

## 1. Peta Kontrak Serah Terima Bilateral

```
┌────────────────────────────────────────────────────────────────────────┐
│                        ALUR KONTRAK BILATERAL                          │
└────────────────────────────────────────────────────────────────────────┘

[Handover 1] PM ───────────────────────────────► Technical BA
             (Feature Brief)
                                                       │
                                                       ▼
[Handover 2] Technical BA ─────────────────────► Architect & Engineering
             (PRD, User Stories, Gherkin, WBS)
                                                       │
                                                       ▼
[Handover 3] Architect ────────────────────────► Programmer
             (Architecture Spec, DDL, OpenAPI, ADR)
                                                       │
                                                       ▼
[Handover 4] Programmer ───────────────────────► QA / Tester
             (Branch, PHPUnit >=80%, Staging Deploy, PR)
                                                       │
                                                       ▼
[Handover 5] QA / Tester ──────────────────────► Project Manager
             (Automated Report, Playwright E2E Clean Console, QA Sign-Off)
                                                       │
                                                       ▼
[Handover 6] Project Manager ──────────────────► Technical Writer
             (PM Manual Browser UAT Sign-Off [Scenario B Trigger])
                                                       │
                                                       ▼
[Handover 7] Technical Writer ─────────────────► Project Manager
             (Final Docs Package, Manual Guide, SDD, Go/No-Go Decision)
```

---

## 2. Rincian 7 Kontrak Serah Terima Bilateral

---

### Kontrak Serah Terima 1 (H1): Project Manager ➔ Technical BA
**Judul Kontrak**: Serah Terima Inisiasi Fitur & Sasaran Bisnis  
**Pengirim**: Project Manager (PM)  
**Penerima**: Technical BA / Task Breakdown & Interviewer  
**SLA Respon & Proses**: Maksimal **1 Hari Kerja (8 Jam Kerja)**  
**Superpowers Skill Terkait**: `brainstorming`, `writing-plans`

#### 1. Tujuan & Konteks
Mentransformasikan ide bisnis atau kebutuhan strategis dari PM ke Technical BA untuk dianalisis lebih lanjut melalui wawancara mendalam, identifikasi batasan, dan penajaman ruang lingkup.

#### 2. Pemicu Resmi (Trigger)
Inisiatif baru atau tiket fitur disetujui dalam perencanaan backlog produk oleh sponsor bisnis atau PM, dan dimasukkan ke kolom *Backlog*.

#### 3. Paket Artefak Serah Terima (Input Package)
1. `feature-brief.md` yang mencakup:
   - Latar belakang masalah bisnis dan tujuan utama.
   - Persona target pengguna dan nilai tambah (*value proposition*).
   - Metrik keberhasilan bisnis (misal: target retensi, peningkatan konversi pendaftaran).
   - Batasan waktu (*hard deadlines*) dan anggaran jika ada.
2. Lampiran materi pendukung (jika tersedia): sketsa kasar UI, referensi regulasi, atau hasil riset kompetitor.

#### 4. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - Dokumen *Feature Brief* tersedia dan tidak ambigu pada level sasaran bisnis.
  - PM bersedia menyediakan slot waktu wawancara mendalam berdurasi 45–60 menit.
- **DoD (Exit Criteria)**:
  - Technical BA mengonfirmasi pemahaman terhadap konteks masalah.
  - Sesi wawancara mendalam dijadwalkan secara resmi di kalender tim.

#### 5. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *Feature Briefing Kickoff Sync* (15–30 menit via video call / async chat terstruktur).
- **Agenda**: PM memaparkan motivasi bisnis; Technical BA memberikan pertanyaan awal dan menyepakati jadwal wawancara terperinci.

#### 6. Mekanisme Pengecualian & Kickback
- Jika *Feature Brief* terlalu abstrak (misal: "Buat fitur user yang canggih"), Technical BA berhak melakukan **Kickback** dengan status `BRIEF_INSUFFICIENT`, meminta PM melengkapi poin masalah minimal 3 paragraf sebelum wawancara dijadwalkan.

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 1**, diverifikasi oleh Technical BA.

---

### Kontrak Serah Terima 2 (H2): Technical BA ➔ System & Database Architect
**Judul Kontrak**: Serah Terima Spesifikasi Kebutuhan Produk (PRD) & Rincian Tugas (WBS)  
**Pengirim**: Technical BA / Task Breakdown & Interviewer  
**Penerima**: System & Database Architect (dan Lead Engineering)  
**SLA Respon & Proses**: Maksimal **2 Hari Kerja (16 Jam Kerja)**  
**Superpowers Skill Terkait**: `brainstorming`, `writing-plans`

#### 1. Tujuan & Konteks
Menyediakan spesifikasi produk yang komprehensif, berbasis skenario pengguna, berstandar Gherkin, dan terstruktur dalam WBS sehingga arsitek dapat merancang model data dan arsitektur sistem tanpa asumsi sepihak.

#### 2. Pemicu Resmi (Trigger)
Technical BA telah menyelesaikan wawancara mendalam dengan PM, menyusun PRD dan WBS, serta mendapatkan persetujuan awal dari PM.

#### 3. Paket Artefak Serah Terima (Input Package)
1. `interview-notes-pm.md`: Transkrip dan catatan inti hasil wawancara mendalam dengan PM.
2. `prd-[feature-name].md`:
   - Ringkasan eksekutif, persona, user journey map.
   - Definisi ruang lingkup eksplisit: *In-Scope* vs *Out-of-Scope*.
   - Daftar *User Stories* terstruktur (`US-001`, `US-002`, dst.).
   - Kriteria penerimaan berbasis perilaku (*Acceptance Criteria*) berformat Gherkin (`Given... When... Then...`).
   - Kebutuhan Non-Fungsional (NFRs): target latensi API, kapasitas throughput, persyaratan keamanan autentikasi.
3. `task-breakdown-wbs.md`: Struktur rincian tugas teknis dengan bobot estimasi awal.

#### 4. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - Seluruh user stories memiliki kriteria penerimaan Gherkin yang dapat diuji (*testable*).
  - Batasan *In-Scope* dan *Out-of-Scope* disepakati tanpa klausul "mengambang".
- **DoD (Exit Criteria)**:
  - Architect memvalidasi bahwa tidak ada kontradiksi teknis atau ketergantungan mustahil dalam PRD.
  - Tiket berpindah ke status `ARCH_DESIGN`.

#### 5. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *PRD Technical Walkthrough* (45 menit).
- **Agenda**: Technical BA membedah setiap *User Story* dan skenario Gherkin; Architect menanyakan dependensi model data dan batasan konkurensi.

#### 6. Mekanisme Pengecualian & Klarifikasi
- Jika Architect menemukan celah spesifikasi (misal: "Bagaimana jika email yang didaftarkan sudah ada namun statusnya unverified?"), Architect mengajukan permintaan klarifikasi via komentar tiket atau form klarifikasi. Technical BA wajib merespons dalam waktu **4 jam kerja**.

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 2** oleh Technical BA dan Architect.

---

### Kontrak Serah Terima 3 (H3): System & Database Architect ➔ Programmer
**Judul Kontrak**: Serah Terima Desain Arsitektur Sistem, Skema Database & Kontrak API  
**Pengirim**: System & Database Architect  
**Penerima**: Programmer / Software Engineer  
**SLA Respon & Proses**: Maksimal **1 Hari Kerja (8 Jam Kerja)**  
**Superpowers Skill Terkait**: `writing-plans`, `test-driven-development`

#### 1. Tujuan & Konteks
Membekali tim pemrogram dengan spesifikasi arsitektur teknis yang deterministik, skrip DDL basis data yang valid, kontrak API OpenAPI 3.0 kanonikal, dan pemetaan ORM Phalcon agar fase pengkodean berjalan terarah dan bebas interpretasi bebas.

#### 2. Pemicu Resmi (Trigger)
System Design Document (SDD), skema basis data, dan kontrak OpenAPI selesai dibuat oleh Architect dan lolos peninjauan internal tim arsitektur.

#### 3. Paket Artefak Serah Terima (Input Package)
1. `system-architecture-spec.md`:
   - Diagram arsitektur C4 (Context, Container, Component).
   - Pemetaan arsitektur MVC / Service-Repository Phalcon.
   - Konfigurasi Dependency Injection (`Phalcon\Di\FactoryDefault`) yang dibutuhkan.
2. `database-schema.sql`:
   - Skrip DDL SQL siap dieksekusi (*executable*) dengan primary key UUID/BigInt, foreign keys, constraints `ON DELETE/UPDATE`, dan indeks komposit.
3. `erd-diagram.md`: Visualisasi diagram relasi entitas Mermaid.
4. `openapi-spec.yaml`: Kontrak OpenAPI 3.0 valid mencakup seluruh endpoint, HTTP method, payload schema, parameter URL/Query, dan skema respons envelope Phalcon.
5. `adr-[number]-[title].md`: Architectural Decision Records yang mendasari pemilihan pola atau teknologi.

#### 4. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - Skrip DDL SQL lolos uji eksekusi pada RDBMS target tanpa syntax error.
  - Kontrak OpenAPI lolos linter schema validation (zero schema error).
- **DoD (Exit Criteria)**:
  - Programmer memahami pemetaan model PHQL dan struktur DI container.
  - Tiket berpindah ke status `IN_DEVELOPMENT`.

#### 5. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *Architecture Handover & Dev Briefing* (30–45 menit).
- **Agenda**: Architect menjelaskan alur data, batasan query, dan struktur model Phalcon; Programmer memvalidasi kemudahan mocking untuk unit testing.

#### 6. Mekanisme Pengecualian & Klarifikasi Arsitektur
- Jika saat coding Programmer menemukan kendala implementasi (misal: keterbatasan PHQL pada fungsi JSON native MySQL), Programmer membuka tiket `SPEC_CLARIFICATION`. Architect memiliki SLA respons **4 jam kerja** untuk memberikan arahan atau merevisi DDL/OpenAPI.

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 3** oleh Architect dan Lead Programmer.

---

### Kontrak Serah Terima 4 (H4): Programmer ➔ QA / Tester
**Judul Kontrak**: Serah Terima Kode Terverifikasi Unit Test & Terdeploy di Lingkungan Staging  
**Pengirim**: Programmer / Software Engineer  
**Penerima**: QA / Tester  
**SLA Respon & Proses**: Maksimal **4 Jam Kerja** untuk verifikasi awal (*Smoke Check*)  
**Superpowers Skill Terkait**: `executing-plans`, `receiving-code-review`, `verification-before-completion`

#### 1. Tujuan & Konteks
Menyerahkan kode fitur yang telah melewati uji coba mandiri lokal (TDD), memenuhi standar penulisan kode PHP PSR-12, lolos peer code review, dan terdeploy aktif di lingkungan Staging agar QA dapat melakukan pengujian fungsional dan otomatis.

#### 2. Pemicu Resmi (Trigger)
Pull Request (PR) disetujui (*approved*) oleh rekan pemrogram/arsitek, seluruh rangkaian CI (linting, static analysis, unit test) lulus, dan branch otomatis terdeploy di server Staging.

#### 3. Paket Artefak Serah Terima (Input Package)
1. URL Pull Request yang memuat daftar *commit* terstruktur.
2. Identitas lingkungan Staging: Base URL Staging dan Commit Hash/Build SHA yang aktif.
3. Laporan Eksekusi PHPUnit lokal dan CI yang membuktikan **Code Coverage >= 80%**.
4. Catatan Pengujian (*Test Notes*):
   - Daftar endpoint baru atau endpoint yang terdampak perubahan.
   - Status migrasi basis data (apakah ada migrasi DDL atau data seeder baru).
   - Kredensial akun uji coba (*test persona*) dan token autentikasi contoh.
   - Batasan atau *edge cases* yang sudah diantisipasi di level kode.
5. Konfirmasi *Smoke Test* mandiri oleh Programmer di lingkungan Staging (bukti *happy path* berjalan).

#### 4. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - Lingkungan Staging hidup (*HTTP 200* pada endpoint `/health`).
  - Unit test 100% lulus (zero failure) dengan coverage >= 80%.
  - Nol pelanggaran PSR-12 dan zero level 6 PHPStan warnings.
- **DoD (Exit Criteria)**:
  - QA berhasil menjalankan *Smoke Test Sanity Check* dalam 30 menit awal tanpa error fatal.
  - Tiket berpindah ke status `IN_QA_TESTING`.

#### 5. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *QA Handover Sanity Demo* (15 menit sync atau async handover PR comment).
- **Agenda**: Programmer menunjukkan demo singkat alur kerja utama di Staging; QA memastikan data uji tersedia.

#### 6. Mekanisme Pengecualian & Kickback
- Jika saat *Smoke Test* aplikasi di Staging crash (HTTP 500), migrasi database gagal, atau happy path gagal, QA berhak melakukan **Kickback Instan** (`HANDOVER_REJECTED`). Programmer wajib memperbaiki lingkungan dalam waktu **maksimal 2 jam kerja**.

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 4** oleh Programmer dan QA Tester.

---

### Kontrak Serah Terima 5 (H5): QA / Tester ➔ Project Manager
**Judul Kontrak**: Serah Terima Verifikasi Kualitas Otomatis, Laporan E2E Playwright & Sertifikat QA  
**Pengirim**: QA / Tester  
**Penerima**: Project Manager (PM)  
**SLA Respon & Proses**: Maksimal **4 Jam Kerja**  
**Superpowers Skill Terkait**: `verification-before-completion`, `systematic-debugging`

#### 1. Tujuan & Konteks
Membuktikan secara objektif dan matematis bahwa aplikasi telah melewati seluruh pengujian otomatis (API, integrasi, dan antarmuka web E2E) dengan standar kualitas absolut, sehingga PM dapat melaksanakan pengujian manual browser secara percaya diri.

#### 2. Pemicu Resmi (Trigger)
Seluruh pengujian fungsional API selesai, regresi bersih, dan pengujian Playwright E2E telah diselesaikan setelah mendapatkan izin PM.

#### 3. Kebijakan Khusus Playwright E2E & Persetujuan PM (Mandatory Policies)
1. **Approval Gate (Izin Eksekusi E2E)**:
   - Sebelum pengujian Playwright dieksekusi di Staging, QA **WAJIB** mengirimkan notifikasi permohonan eksekusi ke PM dan menunggu konfirmasi persetujuan dari PM.
2. **Syarat Mutlak Zero Console (Zero Console Policy)**:
   - Selama eksekusi pengujian Playwright pada antarmuka web, konsol browser wajib **100% BERSIH**.
   - Dilarang keras ada `console.error` (kegagalan script, resource missing, uncaught exceptions).
   - Dilarang keras ada `console.warn` (peringatan deprecation modul, DOM warning, styling warning).

#### 4. Paket Artefak Serah Terima (Input Package)
1. `test-execution-report.md`: Rekapitulasi eksekusi seluruh suite test (Unit, API, Integration).
2. Laporan Playwright HTML (`playwright-report/index.html`) beserta lampiran raw console logs yang mengesahkan **0 error dan 0 warning**.
3. Bukti konfirmasi izin eksekusi Playwright dari PM (tanggal dan jam persetujuan).
4. `qa-signoff-certificate.md`: Sertifikat formal yang menyatakan 0 bug P0 (Blocker) dan 0 bug P1 (Critical) yang terbuka.
5. Panduan Skenario Pengujian Browser untuk PM (daftar langkah dan kredensial untuk manual UAT).

#### 5. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - 100% skenario uji otomatis tereksekusi.
  - Zero P0 & Zero P1 open defects.
  - Bukti log konsol Playwright bersih tervalidasi.
- **DoD (Exit Criteria)**:
  - PM menerima sertifikat QA dan menyetujui tiket untuk masuk ke gerbang manual UAT.
  - Tiket berpindah ke status `PM_MANUAL_UAT`.

#### 6. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *QA Sign-Off Presentation & UAT Briefing* (15 menit).
- **Agenda**: QA memaparkan hasil tes, mendemonstrasikan hasil eksekusi Playwright tanpa console warning, dan menyerahkan akun uji kepada PM.

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 5** oleh QA Lead dan diterima oleh PM.

---

### Kontrak Serah Terima 6 (H6): Project Manager ➔ Technical Writer
**Judul Kontrak**: Serah Terima Persetujuan PM Manual Browser UAT & Pemicu Penulisan Dokumentasi  
**Pengirim**: Project Manager (PM)  
**Penerima**: Technical Writer  
**SLA Respon & Proses**: Maksimal **2 Jam Kerja** untuk aktivasi penulisan  
**Superpowers Skill Terkait**: `writing-plans`

#### 1. Tujuan & Konteks
Bertindak sebagai **Pemicu Resmi (Official Trigger)** bagi Technical Writer untuk memulai penulisan dokumen akhir sistem (Manual Guide & SDD Lengkap). Penulisan hanya boleh dimulai jika aplikasi telah diverifikasi langsung oleh PM di peramban web dan dinyatakan lolos tanpa koreksi (*Skenario B*).

#### 2. Pemicu Resmi (Trigger)
PM menyelesaikan pengujian manual di browser di lingkungan Staging dan memberikan persetujuan tanpa koreksi (**Skenario B: Clean Sign-Off**).

#### 3. Logika Percabangan UAT (Branching Logic)
- **Skenario A (Ditemukan Cacat / Ada Koreksi)**:
  - Handover 6 **TIDAK DIAKTIFKAN**.
  - PM menerbitkan tiket defek UAT ke Programmer (siklus remediasi cacat aktif).
  - QA menguji ulang; PM memverifikasi ulang.
- **Skenario B (Sign-Off Lolos Bersih)**:
  - PM menandatangani formulir kelulusan UAT.
  - **Handover 6 AKTIF (Pencatatan Registri & Penentuan Mode Dokumentasi)**:
    - Technical Writer **wajib langsung mencatat** modul ke dalam [`.agents/team/DOCUMENTATION_REGISTRY.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/DOCUMENTATION_REGISTRY.md) dengan status `Manual Guide: PENDING` dan `SDD: PENDING`.
    - **Kebijakan Akselerasi Development**: Modul langsung diizinkan melangkah ke status `READY_FOR_PRODUCTION` tanpa harus menunggu SDD & Manual Guide selesai ditulis.
    - **Pemicu On-Demand**: Naskah lengkap SDD dan Manual Guide **hanya disusun apabila PM memberikan instruksi eksplisit** (misal: *"Susun SDD & Manual Guide untuk modul X"*).

#### 4. Paket Artefak Serah Terima (Input Package)
1. `pm-uat-signoff.md`: Dokumen persetujuan UAT manual oleh PM dengan catatan "Clean Sign-Off without corrections".
2. Pembaruan status entri pada `DOCUMENTATION_REGISTRY.md`.
3. Link lingkungan Staging yang stabil dengan versi rilis beku (*feature frozen*).
4. Mandat deliverable jika di-order oleh PM:
   - **Manual Guide**: Panduan visual penggunaan aplikasi bagi pengguna akhir & administrator.
   - **Software Design Document (SDD) Lengkap**: Arsitektur menyeluruh, skema basis data, endpoint API, alur logika, dan aspek keamanan (Pola 6-Pilar).

#### 5. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - PM Manual Browser UAT Sign-Off Certificate telah ditandatangani PM.
  - Perilaku antarmuka web dan respons API berstatus beku (*zero behavioral change allowed*).
- **DoD (Exit Criteria)**:
  - Modul resmi terdaftar di `DOCUMENTATION_REGISTRY.md`.
  - Jika PM tidak memerintahkan penulisan dokumen saat ini: Tiket langsung berpindah ke `READY_FOR_PRODUCTION` (Akselerasi).
  - Jika PM memerintahkan penulisan dokumen: Tiket berpindah ke `IN_TECH_DOCS` untuk diselesaikan dokumennya.

#### 6. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *Documentation Scope Alignment* (15 menit async/sync).
- **Agenda**: PM mengarahkan fokus dokumentasi (target audiens, gaya bahasa panduan manual, terminologi penting).

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 6** oleh PM dan Technical Writer.

---

### Kontrak Serah Terima 7 (H7): Technical Writer ➔ Project Manager
**Judul Kontrak**: Serah Terima Paket Dokumentasi Final & Rekomendasi Rilis  
**Pengirim**: Technical Writer  
**Penerima**: Project Manager (PM)  
**SLA Respon & Proses**: Maksimal **1 Hari Kerja (8 Jam Kerja)**  
**Superpowers Skill Terkait**: `writing-plans`, `requesting-code-review`

#### 1. Tujuan & Konteks
Menyerahkan seluruh paket dokumentasi teknis dan panduan operasional yang telah disusun, diuji baca, dan divalidasi keakuratannya terhadap sistem nyata, guna mendukung keputusan rilis produksi (*Go/No-Go Decision*) oleh PM.

#### 2. Pemicu Resmi (Trigger)
Technical Writer telah menyelesaikan penulisan seluruh dokumen pesanan pasca-UAT, melakukan tinjauan akurasi teknis bersama Architect dan QA, serta memvalidasi kebersihan format markdown.

#### 3. Paket Artefak Serah Terima (Input Package)
1. **Panduan Pengguna (Manual Guide)** (`manual-guide.md` / `user-guide.md`):
   - Panduan langkah demi langkah disertai screenshot antarmuka web beranotasi.
   - Penjelasan penanganan pesan kesalahan (*error message guidance*).
2. **Software Design Document (SDD) Lengkap** (`software-design-document-complete.md`):
   - Diagram arsitektur sistem (C4 model), alur data, dan pemetaan komponen Phalcon.
   - Skema basis data lengkap dengan deskripsi kamus data (*data dictionary*).
   - Katalog endpoint API lengkap dengan contoh curl dan response envelope.
   - Dokumentasi aspek keamanan (proteksi CSRF, sanitasi input, autentikasi JWT, hashing Argon2id).
3. **API Reference & OpenAPI Spec**:
   - Dokumentasi interaktif (Swagger UI atau Markdown API Catalog) yang sinkron 100% dengan kode produksi.
4. **Release Notes & Changelog** (`release-notes.md`):
   - Ringkasan fitur baru, perbaikan bug, catatan kompatibilitas, dan instruksi migrasi jika ada breaking changes.

#### 4. Kriteria Gerbang Masuk & Keluar (Entry & Exit Gate)
- **DoR (Entry Criteria)**:
  - UAT PM Lolos Bersih (Skenario B) dan tercatat di `DOCUMENTATION_REGISTRY.md`.
  - Jika dokumen dipesan PM: Seluruh dokumen telah ditinjau akurasinya oleh Architect dan QA serta zero broken links.
  - Jika dokumen ditangguhkan PM: Release Notes ringkas dan changelog telah disiapkan; ketidakhadiran SDD/Manual Guide tidak memblokir rilis.
- **DoD (Exit Criteria)**:
  - PM memeriksa kesiapan rilis dan memberikan persetujuan final (*Go/No-Go Release*).
  - Tiket berpindah ke status `PRODUCTION_DEPLOYED`.

#### 5. Upacara Tinjauan (Review Ceremony)
- **Nama Sesi**: *Documentation Package Review & Release Readiness Sync* (30 menit).
- **Agenda**: Technical Writer mempresentasikan ringkasan dokumentasi dan release notes; PM mengevaluasi kesiapan rilis.

#### 6. Mekanisme Pengecualian & Ulasan
- Jika PM menemukan istilah bisnis yang kurang tepat atau langkah penggunaan yang membingungkan, PM mencatat revisi pada form ulasan. Technical Writer memiliki SLA revisi **maksimal 4 jam kerja**.

#### 7. Penandatanganan (Sign-Off)
- Ditandatangani menggunakan form `templates/handover-form.md` pada bagian **Handover 7** oleh Technical Writer dan Project Manager.

---

## 3. Matriks Ringkasan SLA Kontrak Serah Terima

| Kode Handover | Pihak Pengirim | Pihak Penerima | Artefak Kunci | SLA Review / Validasi | Dampak Jika SLA Terlampaui |
| :---: | :--- | :--- | :--- | :---: | :--- |
| **H1** | PM | Technical BA | Feature Brief | 8 Jam Kerja | Eskalasi ke PM untuk prioritas backlog. |
| **H2** | Technical BA | Architect | PRD, Gherkin AC, WBS | 16 Jam Kerja | Sesi refinement darurat 30 menit. |
| **H3** | Architect | Programmer | SDD, DDL, OpenAPI, ADR | 8 Jam Kerja | Pemblokiran jadwal sprint development. |
| **H4** | Programmer | QA / Tester | PR, Staging Deploy, PHPUnit (>=80%) | 4 Jam Kerja (Smoke) | Kickback ke developer jika Staging broken. |
| **H5** | QA / Tester | PM | Test Report, Playwright (0 Warning), QA Cert | 4 Jam Kerja | Penundaan gerbang PM Manual UAT. |
| **H6** | PM | Tech Writer | PM UAT Sign-Off (Skenario B) | 2 Jam Kerja | Technical Writer tetap siaga / tidak memulai. |
| **H7** | Tech Writer | PM | Manual Guide, Full SDD, Release Notes | 8 Jam Kerja | Penundaan jendela penggelaran produksi. |
