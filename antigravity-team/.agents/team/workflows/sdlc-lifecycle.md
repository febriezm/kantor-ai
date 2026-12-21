# Panduan Komprehensif Siklus Hidup SDLC (7-Stage SDLC Lifecycle)

Dokumen ini menjabarkan secara rinci siklus hidup pengembangan perangkat lunak (Software Development Life Cycle - SDLC) 7 tahap yang diterapkan pada ekosistem rekayasa **PHP Phalcon**. Siklus ini menggabungkan ketelitian rekayasa berbasis peran, gerbang kualitas tanpa kompromi (*strict quality gates*), metodologi **Superpowers Skills**, dan tata kelola aktif oleh **Project Manager (PM)**.

---

## 1. Ikhtisar Pipa Tahapan SDLC (The 7-Stage Pipeline)

```mermaid
graph TD
    S1["Tahap 1: Ideation & Business Goals\n(Lead: PM)"] -->|"Handover 1: Feature Brief"| S2
    S2["Tahap 2: Technical BA Gate & PRD Formulation\n(Lead: Technical BA | Superpowers: brainstorming, writing-plans)"] -->|"Handover 2: PRD & WBS"| S3
    S3["Tahap 3: System & Database Architecture\n(Lead: Architect | Superpowers: brainstorming, writing-plans)"] -->|"Handover 3: SDD, DDL, OpenAPI, ADR"| S4
    S4["Tahap 4: Implementation & TDD\n(Lead: Programmer | Superpowers: test-driven-development, executing-plans)"] -->|"Handover 4: PR & Passing CI (>=80%)"| S5
    S5["Tahap 5: Testing & QA Quality Gate\n(Lead: QA / Tester | Superpowers: verification-before-completion, systematic-debugging)"] -->|"Handover 5: QA Sign-Off Certificate"| S6
    
    subgraph S6_Sub ["Tahap 6: PM Manual Browser UAT & Tech Writer Trigger"]
        S6_UAT{"PM Manual Browser UAT"}
        S6_UAT -->|"Skenario A: Cacat Ditemukan\n(Kickback Loop)"| S4
        S6_UAT -->|"Skenario B: Lolos Bersih\n(Handover 6: Trigger)"| S6_DOC["Technical Writer:\nManual Guide & Full SDD"]
    end
    
    S5 --> S6_UAT
    S6_DOC -->|"Handover 7: Final Docs Package"| S7["Tahap 7: Release Approval, Deployment & Retro\n(Lead: PM & DevOps)"]
```

---

## 2. Rincian Mendalam 7 Tahap SDLC

---

### Tahap 1: Inisiasi Ide & Sasaran Bisnis (PM Ideation & Business Goals)

#### 1.1 Tujuan & Konteks Bisnis
Mengidentifikasi kebutuhan pengguna atau peluang bisnis, memvalidasi kelayakan strategis, dan merumuskan sasaran terukur (*SMART business goals*) sebelum sumber daya rekayasa teknis dialokasikan.

#### 1.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama (Lead)**: Project Manager (PM)
- **Peran Pendukung**: Pemangku Kepentingan Bisnis (*Business Stakeholders*), Technical BA (Observasi Awal).

#### 1.3 Prasyarat & Input
- Kebutuhan pasar (*market research*), umpan balik pengguna (*user feedback*), atau kebutuhan inisiatif strategis organisasi.
- Batasan anggaran (*budget*), tenggat waktu rilis target (*target release milestone*), dan metrik keberhasilan bisnis (misal: rasio konversi pendaftaran, latensi respons API).

#### 1.4 Aktivitas Utama
1. Menyusun ringkasan masalah pengguna (*problem statement*) dan proposisi nilai.
2. Menentukan target pengguna (*target user personas*) dan skenario penggunaan umum.
3. Melakukan analisis kelayakan tingkat tinggi (*high-level feasibility assessment*).
4. Merumuskan draf dokumen awal: **Feature Brief**.

#### 1.5 Luaran & Artefak (Outputs)
- `feature-brief.md` yang memuat latar belakang, tujuan bisnis, metrik sukses, batasan anggaran, dan estimasi waktu.

#### 1.6 Kriteria Gerbang Keluar (Exit Gate)
- Sasaran bisnis telah disetujui oleh sponsor proyek.
- Ruang lingkup cukup jelas untuk dipelajari oleh Technical BA.
- Trigger: Siap untuk dijadwalkan ke sesi wawancara mendalam (Handover 1).

---

### Tahap 2: Gerbang Technical BA & Formulasi PRD (Technical BA Gate & PRD Formulation)

#### 2.1 Tujuan & Konteks Bisnis
Berfungsi sebagai **gerbang awal (gatekeeper)** yang mengubah ide bisnis PM menjadi dokumen spesifikasi fungsional terstruktur, mendalam, tanpa ambiguitas, dan siap dieksekusi oleh tim rekayasa.

#### 2.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama (Lead)**: Technical BA / Task Breakdown & Interviewer
- **Peran Pendukung**: Project Manager (Narasumber Wawancara), Architect (Konsultan Kelayakan Awal).

#### 2.3 Superpowers Skills yang Diintegrasikan
- **`brainstorming`**: Digunakan saat memfasilitasi wawancara mendalam dengan PM. Menggali *edge cases*, mengeksplorasi skenario kegagalan, dan memvalidasi asumsi tersembunyi.
- **`writing-plans`**: Digunakan untuk menyusun Product Requirement Document (PRD) yang terstruktur rapi, memecah epics menjadi User Stories dengan kriteria penerimaan Gherkin, dan menyusun Work Breakdown Structure (WBS).

#### 2.4 Prasyarat & Input
- `feature-brief.md` dari Tahap 1.
- Ketersediaan jadwal PM untuk sesi wawancara mendalam (minimal 45–60 menit).

#### 2.5 Aktivitas Utama
1. **Wawancara Mendalam (Deep-Dive Interview)**:
   - Menanyakan alur bisnis utama, alur alternatif, dan batasan teknis/keamanan.
   - Mengonfirmasi definisi ruang lingkup: *In-Scope* vs *Out-of-Scope*.
2. **Formulasi PRD**:
   - Menuliskan latar belakang bisnis, persona, user journey map.
   - Menyusun *User Stories* dengan format baku: *"As a... I want to... So that..."*.
   - Menetapkan kriteria penerimaan berbasis perilaku (*Behavior-Driven Development*) dengan format Gherkin: `Given... When... Then...`.
3. **Penyusunan Work Breakdown Structure (WBS)**:
   - Memecah pekerjaan ke dalam paket kerja modular dengan estimasi kompleksitas (Story Points atau T-shirt sizing).
4. **Validasi DoR**:
   - Memverifikasi bahwa dokumen memenuhi *Definition of Ready* untuk arsitek sistem.

#### 2.6 Luaran & Artefak (Outputs)
- `interview-notes-pm.md` (Transkrip dan catatan inti wawancara).
- `prd-[feature-name].md` (Product Requirement Document lengkap).
- `task-breakdown-wbs.md` (Daftar breakdown tugas teknis terinci).

#### 2.7 Kriteria Gerbang Keluar (Exit Gate)
- PRD dan WBS ditandatangani oleh PM dan Technical BA.
- Nol poin ambiguitas fungsional yang tersisa.
- Siap diserahterimakan ke System & Database Architect (Handover 2).

---

### Tahap 3: Arsitektur Sistem & Basis Data (System & Database Architecture)

#### 3.1 Tujuan & Konteks Bisnis
Merancang fondasi teknis yang skalabel, aman, dan berkinerja tinggi sesuai kebutuhan PRD. Menetapkan kontrak antarmuka (API Contract) dan skema basis data sebelum sebaris kode logika ditulis.

#### 3.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama (Lead)**: System & Database Architect
- **Peran Pendukung**: Technical BA (Klarifikasi Bisnis), Programmer Lead (Konsultasi Teknis), QA Lead (Review Testability).

#### 3.3 Superpowers Skills yang Diintegrasikan
- **`brainstorming`**: Digunakan saat mengevaluasi alternatif arsitektur (misal: perbandingan algoritma hashing Argon2id vs Bcrypt, skema indexing database, strategi caching Redis).
- **`writing-plans`**: Digunakan untuk menyusun System Design Document (SDD), Architectural Decision Records (ADRs), dan spesifikasi migrasi database.

#### 3.4 Prasyarat & Input
- PRD lengkap dan disetujui beserta kriteria penerimaan Gherkin dari Tahap 2.
- Standar rekayasa tim: [`database-standards.md`](../standards/database-standards.md) dan [`coding-standards.md`](../standards/coding-standards.md).

#### 3.5 Aktivitas Utama & Ekosistem Phalcon
1. **Pemodelan Arsitektur C4 & Alur Data**:
   - Merancang diagram Context, Container, dan Component untuk arsitektur MVC / Service-Repository Phalcon.
2. **Desain Skema Basis Data Relasional (RDBMS)**:
   - Merancang Entity Relationship Diagram (ERD).
   - Menulis skrip DDL SQL yang *executable* (`schema.sql`) dengan tipe data presisi, indeks komposit, dan foreign key constraints.
   - Memetakan entitas ke model Phalcon (`Phalcon\Mvc\Model`) dan perumusan query PHQL.
3. **Spesifikasi Kontrak API (OpenAPI 3.0)**:
   - Mendefinisikan endpoint RESTful, metode HTTP, skema request body, parameter query, header autentikasi JWT, dan format response envelope Phalcon.
4. **Dokumentasi Keputusan Arsitektur (ADR)**:
   - Mencatat konteks, alternatif yang dipertimbangkan, keputusan yang diambil, dan konsekuensinya.

#### 3.6 Luaran & Artefak (Outputs)
- `system-architecture-spec.md` (Spesifikasi arsitektur teknis).
- `database-schema.sql` (Skrip DDL SQL siap dieksekusi).
- `erd-diagram.md` (Diagram visual relasi entitas Mermaid).
- `openapi-spec.yaml` (Kontrak API OpenAPI 3.0 kanonikal).
- `adr-[001-title].md` (Catatan keputusan arsitektural).

#### 3.7 Kriteria Gerbang Keluar (Exit Gate)
- DDL SQL tervalidasi sukses saat diimpor pada lingkungan database sandbox.
- Kontrak OpenAPI valid secara sintaksis dan lolos review tim dev.
- Siap diserahterimakan ke Programmer (Handover 3).

---

### Tahap 4: Implementasi & Rekayasa Kode Berbasis TDD (Implementation & TDD)

#### 4.1 Tujuan & Konteks Bisnis
Membangun logika bisnis yang bersih, teruji, dan sesuai spesifikasi arsitektur menggunakan framework **PHP Phalcon**, dengan disiplin pengujian mandiri ketat (unit test >=80% coverage).

#### 4.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama (Lead)**: Programmer / Software Engineer
- **Peran Pendukung**: Architect (Konsultan Teknis / Peninjau PR), Peer Developer (Code Reviewer).

#### 4.3 Superpowers Skills yang Diintegrasikan
- **`test-driven-development`**: **Wajib**. Menerapkan siklus Red-Green-Refactor:
  1. *Red*: Menulis PHPUnit test terlebih dahulu berdasarkan kriteria penerimaan Gherkin (test gagal).
  2. *Green*: Mengimplementasikan kode Phalcon minimal hingga test lulus.
  3. *Refactor*: Membersihkan kode, mengoptimasi query PHQL, dan merapikan injeksi dependensi tanpa merusak test.
- **`executing-plans`**: Mengeksekusi checklist implementasi secara disiplin tanpa melompati langkah atau menambahkan fitur di luar scope (*no premature refactoring*).
- **`receiving-code-review`**: Menanggapi umpan balik ulasan kode dari rekan sejawat atau arsitek secara teknis, objektif, dan solutif.

#### 4.4 Prasyarat & Input
- Spesifikasi arsitektur lengkap, DDL SQL, dan kontrak OpenAPI dari Tahap 3.
- Lingkungan pengembangan lokal berbasis PHP 8+, ekstensi Phalcon terpasang, Composer, dan database lokal.

#### 4.5 Aktivitas Utama & Ekosistem Phalcon
1. **Manajemen Cabang Git**:
   - Membuat branch fitur terisolasi dari branch `staging`: `feature/<ticket-id>-<short-description>`.
2. **Konfigurasi Dependensi & DI Container**:
   - Mendaftarkan service di `Phalcon\Di\FactoryDefault` (db, security, crypt, session, response, logger).
3. **Model & Validasi Phalcon**:
   - Membuat model turunan `Phalcon\Mvc\Model` dengan relasi `belongsTo`, `hasMany`.
   - Mengimplementasikan validasi model menggunakan `Phalcon\Filter\Validation`.
4. **Service Layer & Controller**:
   - Memisahkan logika bisnis kompleks ke Service Layer; Controller hanya menangani request parsing dan delegasi.
   - Format response JSON standar: `{ "status": "success", "code": 200, "data": { ... } }`.
5. **Unit & Integration Testing (PHPUnit)**:
   - Menulis unit tests untuk seluruh model dan service.
   - Menjamin cakupan kode minimal **80% code coverage**.
6. **Code Review & Pull Request (PR)**:
   - Membuka PR ke branch `staging` dengan checklist PR lengkap.
   - Memastikan build CI hijau (PHP CS Fixer PSR-12, PHPStan level 6+, PHPUnit pass).
   - Deployment otomatis ke lingkungan QA Staging.

#### 4.6 Luaran & Artefak (Outputs)
- Source code PHP Phalcon lengkap dan bersih di branch Git.
- Suite test PHPUnit yang lulus dengan cakupan >= 80%.
- PR yang disetujui (*approved*) oleh minimal satu *reviewer*.
- Aplikasi terdeploy aktif di lingkungan Staging.

#### 4.7 Kriteria Gerbang Keluar (Exit Gate)
- Pipeline CI lulus 100% (linting, static analysis, unit tests).
- Uji coba *smoke test* happy-path pada Staging divalidasi oleh programmer.
- Siap diserahterimakan ke QA / Tester (Handover 4).

---

### Tahap 5: Pengujian Kualitas & Gerbang QA (Testing & QA Quality Gate)

#### 5.1 Tujuan & Konteks Bisnis
Melakukan verifikasi komprehensif atas keandalan, keamanan, dan kesesuaian fungsional sistem terhadap PRD melalui pengujian otomatis berlapis, diakhiri dengan pengujian akhir antarmuka web (Playwright E2E) berstandar konsol bersih.

#### 5.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama (Lead)**: QA / Tester
- **Peran Pendukung**: Programmer (Remediasi Cacat), Project Manager (Pemberi Otorisasi Gate Playwright).

#### 5.3 Superpowers Skills yang Diintegrasikan
- **`verification-before-completion`**: **Prinsip Utama: Evidence before assertions**. QA dilarang menyatakan lulus tanpa melampirkan log eksekusi nyata dari terminal (`phpunit`, `playwright test`).
- **`systematic-debugging`**: Jika ditemukan kegagalan pengujian atau peringatan pada konsol browser, QA melakukan pelacakan akar masalah terstruktur (*reproduce -> isolate -> trace -> verify*) sebelum mengajukan tiket bug.

#### 5.4 Prasyarat & Input
- Aplikasi terdeploy di lingkungan Staging dengan data mock/seeder.
- PR dan catatan pengujian dari Programmer (Tahap 4).
- Rencana pengujian (*Test Plan*) dan matriks kasus uji (*Test Cases*).

#### 5.5 Aktivitas Utama & Alur Pengujian Berlapis
1. **Smoke Test Sanity Check**:
   - Memastikan server Staging aktif, database termigrasi, dan endpoint dasar merespons.
2. **API Functional & Boundary Testing**:
   - Menjalankan test suite API otomatis terhadap kontrak OpenAPI 3.0.
   - Menguji skenario validasi, batasan *payload*, otentikasi JWT tidak valid, dan *error responses*.
3. **Pengujian Regresi (Regression Testing)**:
   - Memastikan fitur baru tidak merusak alur kerja lama yang sudah ada.
4. **Gerbang Otorisasi Playwright (PM Approval Gate)**:
   - **KEBIJAKAN WAJIB**: Sebelum pengujian E2E dijalankan, QA **HARUS** mengirimkan notifikasi permohonan eksekusi dan mendapatkan persetujuan tertulis dari Project Manager.
5. **Eksekusi Pengujian Playwright E2E**:
   - Menjalankan skenario browser otomatis (login, manipulasi profil, transaksi).
   - **SYARAT MUTLAK (Zero Console Policy)**:
     - Konsol browser harus **100% BERSIH**.
     - Dilarang keras ada `console.error` (kegagalan script, 404 resource, network error).
     - Dilarang keras ada `console.warn` (peringatan deprecation, CSS invalid, unhandled promise warning).
6. **Penerbitan Sertifikat QA**:
   - Jika seluruh kriteria terpenuhi dan bug P0-P2 adalah nol, QA menerbitkan **QA Sign-Off Certificate**.

#### 5.6 Luaran & Artefak (Outputs)
- `test-plan.md` dan `test-cases.md`.
- `test-execution-report.md` (Laporan eksekusi API & Unit test).
- `playwright-e2e-report.html` dan raw console log bukti nol warning/error.
- `qa-signoff-certificate.md` yang ditandatangani QA Lead.

#### 5.7 Kriteria Gerbang Keluar (Exit Gate)
- 100% test case tereksekusi.
- 0 cacat terbuka untuk P0 (Blocker) dan P1 (Critical).
- Bukti eksekusi Playwright E2E tanpa error & warning telah diverifikasi.
- QA Sign-Off diterbitkan dan diserahkan ke PM (Handover 5).

---

### Tahap 6: Gerbang PM Manual Browser UAT & Trigger Penulisan Dokumentasi (PM Manual Browser UAT & Tech Writer Trigger)

#### 6.1 Tujuan & Konteks Bisnis
Memberikan kontrol final kepada Project Manager untuk memverifikasi aplikasi secara langsung melalui peramban web (*browser*), serta mengaktifkan penulisan dokumentasi teknis menyeluruh hanya setelah aplikasi dipastikan stabil dan disetujui.

#### 6.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama UAT**: Project Manager (PM)
- **Penanggung Jawab Dokumentasi**: Technical Writer (Aktif pasca-UAT sign-off)
- **Peran Pendukung**: Programmer & QA (Siaga jika terjadi penolakan UAT).

#### 6.3 Superpowers Skills yang Diintegrasikan
- **`writing-plans`**: Technical Writer menyusun outline struktur dan peta pembaca untuk User Manual Guide dan Software Design Document (SDD) sebelum penyusunan naskah lengkap.

#### 6.4 Prasyarat & Input
- QA Sign-Off Certificate resmi dari Tahap 5.
- Kredensial persona pengujian di lingkungan Staging.
- Dokumen PRD awal sebagai acuan validasi ekspektasi bisnis PM.

#### 6.5 Aktivitas Utama & Percabangan UAT

```
[Hasil Evaluasi Pengujian Manual PM di Browser]
               │
               ├─► [SKENARIO A: Ditemukan Masalah / Cacat]
               │         │
               │         ├─► PM menerbitkan Catatan Penolakan UAT (Defect Report)
               │         ├─► Tiket dikembalikan ke Programmer untuk diperbaiki
               │         ├─► QA memvalidasi ulang (termasuk Playwright zero-console)
               │         └─► PM menguji ulang hingga bersih sempurna
               │
               └─► [SKENARIO B: UAT Lolos Tanpa Koreksi]
                         │
                         ├─► PM menandatangani PM Manual UAT Sign-Off
                         ├─► Handover 6 Aktif: Wajib Catat di DOCUMENTATION_REGISTRY.md (Status: PENDING)
                         └─► Modul Siap Rilis / Beralih ke Fitur Berikutnya (Fast Development)
                                   │
                                   ▼ (Hanya Jika Ada Perintah Eksplisit PM)
                         [Technical Writer Menyusun SDD 6-Pilar & Manual Guide]
```

1. **Skenario A (Ada Koreksi / Cacat Bisnis & UI)**:
   - PM menemukan ketidaksesuaian flow, teks yang membingungkan, atau bug visual.
   - Status tiket berubah menjadi `UAT_REJECTED`.
   - Programmer melakukan perbaikan terarah; QA melakukan verifikasi ulang.
2. **Skenario B (Sign-Off Bersih / Lolos)**:
   - PM memverifikasi seluruh alur bisnis berjalan intuitif dan sempurna.
   - PM menerbitkan persetujuan resmi: **PM Manual Browser UAT Sign-Off Certificate**.
   - Technical Writer **wajib langsung mencatat** modul ke dalam `DOCUMENTATION_REGISTRY.md` dengan status `PENDING`.
3. **Penyusunan Dokumentasi oleh Technical Writer (Kebijakan On-Demand PM)**:
   - **Default (Kecepatan Maksimal)**: Penulisan dokumen final SDD dan Manual Guide ditangguhkan agar tim dapat segera merilis atau beralih ke modul berikutnya.
   - **Saat Ada Perintah PM**: Jika PM memberikan perintah langsung, Technical Writer menyusun:
     - **Manual Guide**: Panduan visual ramah pengguna (langkah demi langkah) untuk administrator dan pengguna akhir.
     - **Software Design Document (SDD) Lengkap**: Mendokumentasikan arsitektur sistem, skema basis data final, endpoint API, diagram alur, dan aspek keamanan.
     - **Release Notes & Changelog** terstandarisasi.
     - Memperbarui status di `DOCUMENTATION_REGISTRY.md` menjadi `COMPLETED`.

#### 6.6 Luaran & Artefak (Outputs)
- `pm-uat-signoff.md` (Bukti persetujuan manual browser oleh PM).
- Pembaruan status di [`.agents/team/DOCUMENTATION_REGISTRY.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/DOCUMENTATION_REGISTRY.md).
- `manual-guide.md` & `software-design-document-complete.md` (Disusun saat diperintahkan PM).
- `api-reference.md` dan `release-notes.md`.

#### 6.7 Kriteria Gerbang Keluar (Exit Gate)
- UAT manual PM berstatus *PASSED*.
- Modul tercatat resmi di `DOCUMENTATION_REGISTRY.md`.
- Siap untuk peninjauan rilis akhir ke produksi (Handover 7).

---

### Tahap 7: Persetujuan Rilis, Deployment Produksi & Retrospektif (PM Release Approval, Production Deployment & Retrospective)

#### 7.1 Tujuan & Konteks Bisnis
Mengeksekusi perilisan resmi ke lingkungan produksi secara terkendali, memantau stabilitas layanan pasca-rilis, dan melaksanakan evaluasi retrospektif demi peningkatan berkelanjutan proses kerja tim.

#### 7.2 Penanggung Jawab & Peran Pendukung
- **Penanggung Jawab Utama (Lead)**: Project Manager & DevOps Lead
- **Peran Pendukung**: Seluruh Anggota Tim (Programmer, Architect, QA, Technical Writer).

#### 7.3 Prasyarat & Input
- UAT PM Lolos Bersih (Skenario B) dan tercatat di `DOCUMENTATION_REGISTRY.md` (Dokumen SDD/Manual lengkap tidak memblokir rilis jika berstatus PENDING On-Demand).
- Branch `main` siap rilis (*release candidate tag*).
- Rencana penggelaran (*deployment runbook*) dan rencana *rollback* darurat.

#### 7.4 Aktivitas Utama
1. **Keputusan Go/No-Go Release**:
   - PM memimpin evaluasi kesiapan rilis bersama pimpinan teknis.
   - Memastikan tidak ada risiko keamanan atau cacat P0-P1 yang menggantung.
2. **Eksekusi Penggelaran Produksi (Deployment Execution)**:
   - Menjalankan pipeline CI/CD produksi otomatis (migrasi database database production, kompilasi aset, restart worker).
   - Memvalidasi konfigurasi *production environment variables* dan sertifikat SSL.
3. **Production Smoke Testing & Health Check**:
   - QA dan PM melakukan pengujian ringan pada lingkungan live untuk memastikan fungsi vital berjalan normal.
4. **Pemantauan Telemetri Pasca-Rilis (60 Menit Observasi)**:
   - Memantau server error rate (HTTP 5xx), response time latency, dan utilisasi memori melalui log server/APM.
5. **Sprint Retrospective & Pembaruan Pengetahuan**:
   - Menyelenggarakan sesi retrospektif: *What went well? What could be improved? Action items*.
   - Memperbarui dokumentasi operasional dan *lessons learned*.

#### 7.5 Luaran & Artefak (Outputs)
- Aplikasi aktif dan stabil di lingkungan Produksi (*live tag*).
- `production-deployment-log.md` (Catatan hasil eksekusi rilis).
- `sprint-retrospective-notes.md` (Rangkuman evaluasi dan komitmen aksi tim).

#### 7.6 Kriteria Selesai (Definition of Completion)
- Rilis berhasil tanpa *rollback*.
- Metrik sistem stabil dalam masa observasi.
- Dokumen retrospektif tersimpan dan tiket sprint resmi ditutup (`CLOSED`).
