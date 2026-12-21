# Rincian Struktur Kerja Rekayasa (3-Tier Work Breakdown Structure - WBS)

**Fitur:** User Authentication & Profile API (PHP Phalcon Stack)  
**Dokumen ID:** WBS-AUTH-001  
**Disusun Oleh:** Technical BA / Task Breakdown & Interviewer  
**Tanggal:** 2026-11-05  

---

## 1. Peta Hirarki 3-Tier WBS

```
1.0 Inisiasi & Analisis Kebutuhan (Technical BA)
  ├── 1.1 Wawancara Mendalam PM & Penajaman Lingkup
  ├── 1.2 Formulasi PRD & User Stories INVEST
  └── 1.3 Verifikasi Kriteria Penerimaan & Handover H2
2.0 Desain Arsitektur & Kontrak Sistem (Architect)
  ├── 2.1 Desain Komponen C4 & Pemetaan Framework Phalcon
  ├── 2.2 Desain Skema Basis Data Relasional & Indeks
  ├── 2.3 Penyusunan Spesifikasi Kontrak OpenAPI 3.0
  └── 2.4 Finalisasi ADR & Handover H3
3.0 Implementasi Rekayasa Perangkat Lunak (Programmer)
  ├── 3.1 Bootstrap Phalcon Application & DI Services
  ├── 3.2 Implementasi Data Models & PHQL Parameterization
  ├── 3.3 Implementasi Domain Logic & Hashing Kriptografis
  ├── 3.4 Implementasi Controllers & Response Envelopes
  ├── 3.5 Pengembangan Unit Test PHPUnit (Coverage >=80%)
  └── 3.6 Deployment Staging & Handover H4
4.0 Jaminan Kualitas & Pengujian Komprehensif (QA Tester)
  ├── 4.1 Penyusunan Test Plan & Matriks Kasus Uji (15 TCs)
  ├── 4.2 Otomasi Pengujian Fungsional API
  ├── 4.3 Siklus Remediasi Cacat (Defect Log DEF-SIM-001)
  ├── 4.4 Gate Persetujuan PM & Pengujian Playwright E2E Clean Console
  └── 4.5 Penerbitan QA Sign-Off Certificate & Handover H5
5.0 Gerbang UAT Manual PM & Dokumentasi Teknis (PM & Tech Writer)
  ├── 5.1 Eksekusi UAT Manual Browser oleh PM (Skenario B)
  ├── 5.2 Penyusunan Software Design Document (SDD) Lengkap
  ├── 5.3 Penyusunan User & Administrator Manual Guide
  ├── 5.4 Penyusunan 5-Minute Developer Quickstart
  └── 5.5 Handover H7 & Rekomendasi Rilis
```

---

## 2. Matriks Rincian Tugas WBS Terperinci

| Kode WBS | Nama Tugas / Sub-Paket | Peran Pelaksana | Estimasi | Ketergantungan | Definisi Siap (DoR) | Definisi Selesai (DoD) |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| **1.1** | Wawancara Mendalam PM | Technical BA | 2 Jam | Feature Brief PM | Feature brief disetujui PM | Transkrip wawancara 5 fase lengkap |
| **1.2** | Penyusunan PRD INVEST | Technical BA | 3 Jam | Tugas 1.1 | Transkrip wawancara | PRD dengan 4 User Stories Gherkin |
| **1.3** | Handover H2 ke Architect | Technical BA | 1 Jam | Tugas 1.2 | PRD selesai & diulas | Formulir H2 ditandatangani BA & Architect |
| **2.1** | Desain C4 & MVC Phalcon | Architect | 3 Jam | Tugas 1.3 | PRD & Gherkin AC | Spesifikasi arsitektur C4 selesai |
| **2.2** | DDL Database & Indexes | Architect | 2 Jam | Tugas 2.1 | Entity relationship jelas | Skrip SQL valid tanpa syntax error |
| **2.3** | OpenAPI 3.0 Contract | Architect | 2 Jam | Tugas 2.1 | 4 Endpoint terdefinisi | OpenAPI YAML lolos linter schema |
| **2.4** | Handover H3 ke Programmer | Architect | 1 Jam | Tugas 2.2, 2.3 | DDL & OpenAPI valid | Formulir H3 ditandatangani |
| **3.1** | Phalcon Bootstrap & DI | Programmer | 2 Jam | Tugas 2.4 | Spec Arsitektur & DI | DI container terdaftar (DB, Security, HTTP) |
| **3.2** | Models `Users`, `Profiles`, `Tokens` | Programmer | 3 Jam | Tugas 2.2, 3.1 | DDL SQL database | Model PHQL dengan parameterized query |
| **3.3** | Domain Auth & User Services | Programmer | 4 Jam | Tugas 3.2 | Model data aktif | Hashing Argon2id/PBKDF2 & Token TTL |
| **3.4** | REST Controllers & Envelopes | Programmer | 3 Jam | Tugas 3.3 | Services selesai | 4 Endpoint mengembalikan envelope standar |
| **3.5** | Unit Testing PHPUnit | Programmer | 4 Jam | Tugas 3.4 | Controller & Service | Test suite lulus dengan coverage >=80% |
| **3.6** | Handover H4 ke QA | Programmer | 1 Jam | Tugas 3.5 | Staging running & green test | Formulir H4 ditandatangani Dev & QA |
| **4.1** | Test Plan & 15 Test Cases | QA Tester | 3 Jam | Tugas 3.6 | PRD & Handover H4 | 15 Test Cases (happy, edge, security) |
| **4.2** | Automated API Test Suite | QA Tester | 4 Jam | Tugas 4.1 | Staging API siap diuji | Suite API fungsional 100% lulus |
| **4.3** | Remediasi Bug DEF-SIM-001 | QA & Programmer | 2 Jam | Tugas 4.2 | Bug terdeteksi (token expiry) | Fix terverifikasi & status CLOSED |
| **4.4** | Playwright E2E Clean Console | QA Tester | 3 Jam | Tugas 4.3 | Persetujuan eksekusi dari PM | Log browser 0 error dan 0 warning |
| **4.5** | Sertifikat QA Sign-Off (H5) | QA Tester | 1 Jam | Tugas 4.4 | Seluruh test suite lolos | QA Certificate disahkan ke PM |
| **5.1** | PM Manual Browser UAT | Project Manager | 2 Jam | Tugas 4.5 | QA Sign-off Certificate | Skenario B disetujui tanpa koreksi |
| **5.2** | SDD Lengkap Pasca-UAT | Technical Writer | 4 Jam | Tugas 5.1 | Persetujuan Skenario B PM | Dokumen SDD komprehensif terbit |
| **5.3** | User & Admin Manual Guide | Technical Writer | 3 Jam | Tugas 5.1 | Persetujuan Skenario B PM | Panduan operasional visual lengkap |
| **5.4** | 5-Minute Developer Quickstart | Technical Writer | 2 Jam | Tugas 5.1 | API stabil di Staging | Quickstart teruji jalan dalam 5 menit |
| **5.5** | Handover H7 ke PM | Technical Writer | 1 Jam | Tugas 5.2-5.4 | Paket dokumen selesai | Form H7 ditandatangani & rilis siap |
