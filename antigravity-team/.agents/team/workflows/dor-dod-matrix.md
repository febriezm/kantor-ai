# Matriks Definition of Ready (DoR) & Definition of Done (DoD)

Dokumen ini memuat matriks lengkap dan terinci mengenai **Definition of Ready (DoR)** dan **Definition of Done (DoD)** untuk setiap tahap dalam siklus hidup SDLC 7 tahap dan seluruh gerbang serah terima tugas pada tim rekayasa **PHP Phalcon**.

Prinsip dasar tata kelola:
- **DoR (Definition of Ready)** adalah kriteria mutlak yang **WAJIB** dipenuhi sebelum sebuah peran memulai pekerjaan. Jika DoR belum lengkap, tugas tidak boleh dikerjakan (*stop-the-line principle*).
- **DoD (Definition of Done)** adalah kriteria mutlak yang **WAJIB** dipenuhi sebelum sebuah peran menyatakan pekerjaan selesai dan melakukan serah terima ke peran berikutnya.

---

## 1. Peta Ringkasan Matriks DoR & DoD Lintas Tahap

| Tahap SDLC | Pintu Masuk: Definition of Ready (DoR) | Pintu Keluar: Definition of Done (DoD) |
| :--- | :--- | :--- |
| **Stage 1: PM Ideation** | Kebutuhan bisnis teridentifikasi; pemangku kepentingan terdefinisi. | *Feature Brief* lengkap dengan metrik kesuksesan terukur (*SMART*). |
| **Stage 2: Technical BA** | *Feature Brief* tervalidasi; slot waktu wawancara PM tersedia. | PRD lengkap, User Stories berformat Gherkin, WBS terinci, DoR Architect terpenuhi. |
| **Stage 3: Architect** | PRD dan Gherkin AC disetujui; batasan NFRs dan arsitektur jelas. | SDD, skrip DDL SQL tervalidasi, kontrak OpenAPI 3.0, ERD, dan ADR disahkan. |
| **Stage 4: Programmer** | Desain arsitektur, DDL, dan OpenAPI tervalidasi; lingkungan lokal siap. | Kode PHP Phalcon PSR-12 bersih, PHPUnit lolos >=80%, PR diapprove, staging deploy aktif. |
| **Stage 5: QA / Tester** | Staging aktif dan smoke lolos; PR notes tersedia; test cases siap. | Izin PM untuk Playwright diperoleh; Playwright E2E lulus **0 error & 0 warning**; QA Certificate terbit. |
| **Stage 6: PM UAT & Docs** | QA Sign-Off Certificate resmi terbit; akun pengujian Staging siap. | **Skenario B**: PM Manual UAT Sign-Off terbit; modul dicatat di `DOCUMENTATION_REGISTRY.md` (Status: PENDING); dokumen SDD/Manual Guide disusun jika ada perintah PM. |
| **Stage 7: Release & Retro** | UAT PM lolos & modul tercatat di Registry; branch release candidate siap. | Rilis produksi sukses; smoke test produksi lolos; observasi stabil; retrospektif selesai. |

---

## 2. Checklist Rinci DoR & DoD per Tahap SDLC

---

### Tahap 1: Inisiasi Ide & Sasaran Bisnis (PM Ideation & Business Goals)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 1:
- [ ] Terdapat inisiatif produk baru, permintaan fitur dari klien/pengguna, atau mandat strategis perusahaan.
- [ ] Pemangku kepentingan utama (*product sponsor* atau *executive*) telah diidentifikasi.
- [ ] Tersedia batasan kasar terkait ekspektasi waktu rilis target dan prioritas bisnis.

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 1:
- [ ] Dokumen `feature-brief.md` telah disusun dengan isi minimal:
  - [ ] Latar belakang permasalahan dan alasan pembuatan fitur (*Why*).
  - [ ] Target pengguna dan persona penerima manfaat (*Who*).
  - [ ] Nilai bisnis yang diharapkan dan indikator kinerja (*Key Success Metrics* / KPI).
  - [ ] Estimasi batasan anggaran, waktu rilis, atau kepatuhan regulasi jika ada.
- [ ] PM telah meninjau kelayakan awal dan menyetujui penugasan ke Technical BA.
- [ ] Tiket backlog dibuat pada papan Kanban dengan label `role:pm` dan `status:ready-for-ba`.

---

### Tahap 2: Gerbang Technical BA & Formulasi PRD (Technical BA Gate & PRD Formulation)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 2:
- [ ] Dokumen `feature-brief.md` dari PM telah diterima dan dibaca oleh Technical BA.
- [ ] Informasi pada *Feature Brief* memenuhi syarat kejelasan dasar (tidak berupa satu baris ide abstrak).
- [ ] Waktu wawancara mendalam (*deep-dive interview*) telah disepakati antara Technical BA dan PM (minimal 45 menit).

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 2:
- [ ] Sesi wawancara mendalam dengan PM telah dilaksanakan dan didokumentasikan dalam `interview-notes-pm.md`.
- [ ] Dokumen `prd-[feature-name].md` telah diselesaikan dengan standar kelengkapan:
  - [ ] Latar belakang produk dan ringkasan eksekutif.
  - [ ] Batasan ruang lingkup yang tegas: daftar *In-Scope* dan daftar *Out-of-Scope*.
  - [ ] Pemetaan perjalanan pengguna (*User Journey Map*).
  - [ ] Seluruh *User Stories* (`US-001`, `US-002`, dst.) diformulasikan dengan pola baku: *"As a... I want to... So that..."*.
  - [ ] Setiap *User Story* memiliki Kriteria Penerimaan (*Acceptance Criteria*) berbasis perilaku berformat **Gherkin**:
    ```gherkin
    Scenario: Berhasil melakukan tindakan
      Given kondisi awal tertentu
      When aksi pengguna dieksekusi
      Then hasil yang diharapkan terjadi
    ```
  - [ ] Kebutuhan Non-Fungsional (NFRs) dirinci: SLA latensi response API, ekspektasi throughput, batasan audit logging, dan persyaratan keamanan data sensitif.
- [ ] Dokumen `task-breakdown-wbs.md` telah memecah pekerjaan ke dalam tugas modular dengan estimasi bobot.
- [ ] PRD dan WBS telah ditandatangani oleh Technical BA dan PM.
- [ ] Tiket berpindah ke status `ARCH_DESIGN`.

---

### Tahap 3: Arsitektur Sistem & Basis Data (System & Database Architecture)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 3:
- [ ] Dokumen PRD dan WBS dari Tahap 2 telah berstatus *Signed-off* oleh PM dan Technical BA.
- [ ] Seluruh kriteria penerimaan Gherkin telah diverifikasi tidak memiliki kontradiksi logika.
- [ ] Pertanyaan teknis atau klarifikasi awal dari arsitek telah dijawab tuntas oleh Technical BA.

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 3:
- [ ] **Spesifikasi Arsitektur Sistem (`system-architecture-spec.md`)**:
  - [ ] Diagram arsitektur C4 (Context, Container, Component) tersedia.
  - [ ] Pemetaan layer aplikasi PHP Phalcon dirinci: Model ORM (`Phalcon\Mvc\Model`), Service Layer, Controller, dan View/JSON Presenter.
  - [ ] Konfigurasi Dependency Injection (`Phalcon\Di\FactoryDefault`) didefinisikan (service database, crypt, security, response, session, logger).
- [ ] **Skema Basis Data & DDL (`database-schema.sql`)**:
  - [ ] Skrip DDL SQL valid dan *executable* tanpa sintaks error pada RDBMS target (MariaDB/MySQL).
  - [ ] Primary key terstandarisasi (UUIDv4 atau BigInt Auto-Increment).
  - [ ] Foreign key constraints didefinisikan eksplisit dengan aturan referensial `ON DELETE` dan `ON UPDATE`.
  - [ ] Indeks kolom diterapkan untuk pencarian umum dan indeks unik (*unique index*) untuk pencegahan duplikasi data.
  - [ ] Diagram relasi entitas (`erd-diagram.md`) disertakan dalam format Mermaid.
- [ ] **Spesifikasi Kontrak API (`openapi-spec.yaml`)**:
  - [ ] Kontrak OpenAPI 3.0 valid dan lolos uji sintaks.
  - [ ] Seluruh endpoint RESTful didefinisikan lengkap dengan HTTP verb, path parameters, query parameters, request body, dan format envelope response Phalcon (`status`, `code`, `data`, `errors`, `meta`).
  - [ ] Skema error response (400, 401, 403, 404, 422, 500) dirinci dengan kode error standar.
- [ ] **Architectural Decision Records (`adr-[number]-[title].md`)**:
  - [ ] Keputusan arsitektur penting dicatat dengan konteks, alternatif pertimbangan, dan konsekuensi teknis.
- [ ] Skrip DDL telah diuji coba eksekusi pada instance database pengujian dan berhasil 100%.
- [ ] Tiket berpindah ke status `IN_DEV`.

---

### Tahap 4: Implementasi & TDD (Programmer Implementation & TDD)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 4:
- [ ] Dokumen arsitektur (`system-architecture-spec.md`), DDL SQL, dan kontrak OpenAPI 3.0 telah tersedia dan disahkan oleh Architect.
- [ ] Skrip DDL SQL dapat diimpor tanpa kesalahan ke basis data lokal pengembang.
- [ ] Branch fitur Git dibuat sesuai konvensi: `feature/<ticket-id>-<short-description>`.
- [ ] Lingkungan pengembangan lokal PHP 8+ dengan ekstensi Phalcon dan dependensi Composer aktif.

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 4:
- [ ] **Kualitas Kode & Standar Phalcon**:
  - [ ] Kode memenuhi standar PSR-12, diformat menggunakan PHP CS Fixer tanpa error.
  - [ ] Analisis statis PHPStan pada level 6+ lulus tanpa laporan error.
  - [ ] Struktur direktori mengikuti pola Service-Repository: Controller hanya bertugas mem-parsing request dan mengembalikan response JSON; logika bisnis terisolasi di Service Layer.
  - [ ] Manipulasi data menggunakan model Phalcon (`Phalcon\Mvc\Model`) dan validasi input menggunakan `Phalcon\Filter\Validation`.
  - [ ] Seluruh query dinamis memanfaatkan PHQL atau parameter binding PDO untuk mencegah injeksi SQL.
- [ ] **Disiplin TDD & Cakupan Uji**:
  - [ ] Siklus TDD (Red-Green-Refactor) diterapkan untuk setiap *acceptance criteria* PRD.
  - [ ] Unit test PHPUnit untuk seluruh Model dan Service Layer lulus 100%.
  - [ ] **Cakupan Pengujian Kode (Code Coverage) >= 80%** terbukti dari laporan PHPUnit coverage.
- [ ] **Pull Request & Deployment Staging**:
  - [ ] PR dibuka ke branch `staging` dengan deskripsi perubahan lengkap.
  - [ ] Mendapatkan persetujuan review (*approval*) minimal 1 pengembang senior / arsitek.
  - [ ] Pipeline CI otomatis lulus 100% (Lint, Static Analysis, Unit Tests).
  - [ ] Terdeploy secara sukses di lingkungan QA Staging.
  - [ ] Uji coba asap mandiri (*developer smoke test*) pada lingkungan Staging berhasil.
- [ ] Tiket berpindah ke status `IN_QA_TESTING`.

---

### Tahap 5: Pengujian Kualitas & Gerbang QA (Testing & QA Quality Gate)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 5:
- [ ] Aplikasi terdeploy aktif di lingkungan Staging dan endpoint `/health` merespons HTTP 200.
- [ ] Catatan pengujian (*test notes*), kredensial akun pengujian, dan data *seeder* disediakan oleh programmer.
- [ ] Rencana pengujian (*Test Plan*) dan skenario kasus uji (*Test Cases*) telah disiapkan oleh QA.
- [ ] PR pengembang telah lolos CI dan memiliki cakupan unit test >= 80%.

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 5:
- [ ] **Pengujian Fungsional & API Otomatis**:
  - [ ] 100% kasus uji fungsional yang direncanakan telah dieksekusi.
  - [ ] Pengujian API otomatis mencakup verifikasi skema respons sesuai kontrak OpenAPI 3.0.
  - [ ] Uji regresi fitur lama lulus tanpa kerusakan (*zero regression failures*).
- [ ] **Gerbang Izin Playwright dari PM (Approval Gate)**:
  - [ ] QA telah secara resmi mengajukan izin eksekusi pengujian Playwright E2E kepada Project Manager.
  - [ ] PM telah memberikan konfirmasi persetujuan tertulis sebelum pengujian dimulai.
- [ ] **Pengujian Playwright E2E & Syarat Mutlak Konsol Bersih (Zero Console Policy)**:
  - [ ] Seluruh skenario alur pengguna utama di antarmuka web lulus tereksekusi oleh Playwright.
  - [ ] **SYARAT MUTLAK**: Laporan konsol peramban web **100% BERSIH**:
    - [ ] **0 `console.error`** (nol kegagalan script, resource 404, network error, atau uncaught exceptions).
    - [ ] **0 `console.warn`** (nol peringatan deprecation framework/library, warning invalid CSS/DOM, unhandled promise).
  - [ ] Laporan HTML Playwright dan log mentah konsol dilampirkan sebagai bukti autentik.
- [ ] **Status Cacat & Sertifikat QA**:
  - [ ] **0 Cacat Terbuka untuk Severitas P0 (Blocker) dan P1 (Critical)**.
  - [ ] Cacat P2 (Major) dan P3 (Minor) telah diselesaikan atau mendapatkan dispensasi tertulis dari PM.
  - [ ] Dokumen `qa-signoff-certificate.md` diterbitkan dan ditandatangani oleh QA Lead.
- [ ] Tiket berpindah ke status `PM_MANUAL_UAT`.

---

### Tahap 6: Gerbang PM Manual Browser UAT & Trigger Penulisan Dokumentasi (PM Manual Browser UAT & Tech Writer Trigger)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 6:
- [ ] Sertifikat kelulusan QA (`qa-signoff-certificate.md`) resmi diterbitkan dan dilampirkan pada tiket.
- [ ] Bukti log konsol Playwright bersih (0 error, 0 warning) telah divalidasi oleh PM.
- [ ] Lingkungan Staging berstatus stabil dengan data uji yang representatif.
- [ ] PM memiliki panduan uji manual dan akun kredensial yang valid.

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 6:
- [ ] **Pengujian Manual Browser oleh PM**:
  - [ ] PM melakukan verifikasi langsung pada peramban web terhadap seluruh skenario bisnis PRD.
  - [ ] Jika ditemukan cacat (*Skenario A*): Tiket ditolak dengan status `UAT_REJECTED` dan dikembalikan ke siklus perbaikan kode programmer.
  - [ ] Jika lolos bersih (*Skenario B*): PM menandatangani sertifikat kelulusan manual UAT (`pm-uat-signoff.md`).
- [ ] **Pencatatan Registri Dokumentasi Modul (Wajib)**:
  - [ ] Begitu Skenario B disetujui, modul **wajib langsung dicatat** di [`.agents/team/DOCUMENTATION_REGISTRY.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/DOCUMENTATION_REGISTRY.md) dengan status `Manual Guide: PENDING` dan `SDD: PENDING`.
- [ ] **Penyusunan Dokumentasi Technical Writer (Kebijakan On-Demand PM)**:
  - [ ] *Default (Akselerasi Development)*: Penyusunan SDD dan Manual Guide ditangguhkan agar tim dapat langsung merilis atau lanjut ke modul berikutnya. Dokumen tetap berstatus `PENDING` di registri.
  - [ ] *Jika Ada Perintah PM*: Jika PM memberikan perintah tertulis: *"Susun SDD & Manual Guide"*, Technical Writer menyusun:
    - [ ] **Manual Guide (`manual-guide.md`)**: Panduan langkah demi langkah penggunaan fitur untuk pengguna akhir dan administrator.
    - [ ] **Software Design Document (SDD) Lengkap (`software-design-document-complete.md`)**: Arsitektur 4-Bab, DDL final, dan pola 6-pilar.
    - [ ] **Release Notes & Changelog (`release-notes.md`)**: Daftar perubahan terstandarisasi.
    - [ ] Status di `DOCUMENTATION_REGISTRY.md` diubah menjadi `COMPLETED`.
- [ ] Tiket berpindah ke status `READY_FOR_PRODUCTION`.

---

### Tahap 7: Persetujuan Rilis, Deployment Produksi & Retrospektif (PM Release Approval, Production Deployment & Retrospective)

#### Definition of Ready (DoR) — Syarat Memulai Tahap 7:
- [ ] UAT Manual PM berstatus Lolos Bersih (Skenario B) dan modul telah tercatat resmi di `DOCUMENTATION_REGISTRY.md` (Penyusunan SDD/Manual Guide lengkap tidak memblokir rilis jika berstatus PENDING On-Demand).
- [ ] Branch *Release Candidate* telah dibuat dan ditandai (*tagged*).
- [ ] Prosedur penggelaran (*deployment runbook*) dan rencana *rollback* darurat telah disiapkan.
- [ ] Jendela waktu penggelaran (*deployment window*) telah diumumkan kepada pemangku kepentingan.

#### Definition of Done (DoD) — Syarat Menyelesaikan Tahap 7:
- [ ] **Persetujuan Rilis (Go/No-Go Decision)**:
  - [ ] PM memimpin evaluasi rilis dan secara resmi memutuskan status **GO RELEASE**.
- [ ] **Eksekusi Penggelaran Produksi**:
  - [ ] Pipeline CI/CD produksi berjalan sukses tanpa galat.
  - [ ] Migrasi basis data produksi tuntas dan terverifikasi.
  - [ ] Seluruh variabel lingkungan (*environment variables*) produksi tervalidasi aman.
- [ ] **Verifikasi Pasca-Rilis (Smoke Test & Telemetri)**:
  - [ ] Pengujian asap (*smoke test*) produksi oleh QA dan PM berjalan sukses.
  - [ ] Sistem dipantau selama minimal 60 menit pasca-rilis: tingkat galat server (HTTP 5xx) 0%, latensi respons normal.
- [ ] **Upacara Retrospektif Sprint**:
  - [ ] Sesi retrospektif diselenggarakan bersama seluruh anggota tim.
  - [ ] Catatan evaluasi (*What went well, what could be improved*) dan rencana tindakan konkret (*action items*) didokumentasikan dalam `sprint-retrospective-notes.md`.
- [ ] Tiket resmi ditutup dengan status `CLOSED`.

---

## 3. Matriks Keterlacakan Kualitas (Traceability Matrix)

Untuk memastikan tidak ada kebutuhan bisnis yang hilang di tengah jalan, tim menerapkan pelacakan keterhubungan artefak:

```
[PRD User Story] 
       │ 
       ├─► [Spesifikasi Arsitektur C4 & Skema DDL / OpenAPI]
       │         │
       │         ├─► [Kode PHP Phalcon (Model, Service, Controller)]
       │         │         │
       │         │         ├─► [PHPUnit Unit Test (Coverage >= 80%)]
       │         │         │         │
       │         │         │         ├─► [Playwright E2E Test (0 Error, 0 Warning)]
       │         │         │         │         │
       │         │         │         │         ├─► [PM Manual Browser UAT]
       │         │         │         │         │         │
       │         │         │         │         │         └─► [Manual Guide & Full SDD]
```

Setiap pull request dan dokumen rilis wajib mencantumkan ID User Story yang bersangkutan guna menjamin auditabilitas 100%.
