# Aurora Team Development Simulation: User Authentication & Profile API

**Milestone:** M3 — Simulasi Uji Tugas Antar Peran End-to-End (5 Roles + Project Manager)  
**Tech Stack:** PHP 8+ / Phalcon Framework 5+ / SQLite & MySQL / Playwright Browser E2E  
**Target Location:** `c:\Users\zal\www\antigravity-team\.agents\team\simulation\`  
**Status:** 100% SELESAI, TERUJI, & TERVERIFIKASI PENUH  

---

## 1. Ikhtisar Simulasi (Simulation Overview)

Direktori ini memuat **Simulasi Nyata End-to-End** yang menguji interaksi, kolaborasi, dan serah terima tugas (*handover*) antar 5 peran rekayasa perangkat lunak ditambah Project Manager (PM) pada platform Aurora.

Simulasi ini menerapkan fitur nyata: **"User Authentication & Profile API"**, membuktikan bahwa struktur tim (R1) dan alur kerja bilateral (R2) beroperasi secara konkret tanpa dead-ends, tanpa asumsi sepihak, dan dengan standar jaminan kualitas tertinggi.

---

## 2. Struktur Direktori Deliverables

```
.agents/team/simulation/
├── README.md                                  # Dokumentasi ringkasan simulasi & hasil verifikasi
├── 00-pm-brief/
│   └── feature-brief.md                       # Inisiasi bisnis, sasaran produk, dan 4 User Stories (US-1 s/d US-4)
├── 01-technical-ba/
│   ├── interview-notes-pm.md                  # Transkrip wawancara 5-fase dengan PM
│   ├── prd-user-auth.md                       # PRD lengkap (INVEST Stories, Gherkin AC, NFRs)
│   ├── task-breakdown-wbs.md                  # 3-Tier WBS pemetaan tugas teknis dan estimasi
│   └── ba-handover.md                         # Kontrak Serah Terima H2 resmi ke Architect
├── 02-architect/
│   ├── system-architecture-spec.md            # Desain arsitektur C4, IoC DI Container, ADR-001/002
│   ├── database-schema.sql                    # Skrip DDL SQL relasional executable (SQLite & MySQL)
│   ├── erd-diagram.md                         # Diagram ERD Mermaid dan Kamus Data
│   ├── openapi-spec.yaml                      # Kontrak OpenAPI 3.0.3 untuk 4 endpoint
│   └── architect-handover.md                  # Kontrak Serah Terima H3 resmi ke Programmer
├── 03-programmer/
│   ├── composer.json                          # Konfigurasi PSR-4 autoloading (`App\\`) & dep PHP 8+
│   ├── public/
│   │   └── index.php                          # Bootstrap Phalcon, DI registration, JSON response handler
│   ├── config/
│   │   ├── config.php                         # Pengaturan aplikasi, database, dan security
│   │   └── services.php                       # DI Container (PDO SQLite, Security, Request/Response)
│   ├── app/
│   │   ├── models/                            # Entity Models (Users, UserProfiles, AuthTokens)
│   │   ├── controllers/                       # REST Controllers (Auth, User, Base)
│   │   └── services/                          # Domain Logic (AuthService, UserService)
│   ├── tests/
│   │   └── Unit/                              # Unit test suite (AuthServiceTest, UserTest)
│   └── programmer-handover.md                 # Kontrak Serah Terima H4 resmi ke QA Tester
├── 04-qa-tester/
│   ├── test-plan.md                           # Rencana pengujian komprehensif (Scope, Tooling, SLA)
│   ├── test-cases.md                          # 15 Matriks kasus uji (TC-AUTH-001 s/d TC-AUTH-015)
│   ├── phpunit.xml                            # Konfigurasi PHPUnit testing runner
│   ├── tests/Api/ApiFunctionalTest.php        # Otomasi pengujian fungsional API
│   ├── playwright/auth-profile.spec.js        # E2E Playwright (Strict Zero Console & PM Approval Gate)
│   ├── test-execution-report.md               # Laporan eksekusi pengujian 100% Pass
│   ├── defect-log.md                          # Siklus remediasi cacat DEF-SIM-001 (CLOSED)
│   └── qa-handover.md                         # Sertifikat QA Sign-Off & Handover H5 ke PM
├── 05-technical-writer/
│   ├── manual-guide.md                        # Panduan manual Pengguna & Administrator
│   ├── software-design-document.md            # SDD komprehensif (C4, DDL, API Reference, Security)
│   ├── developer-quickstart.md                # Panduan cepat integrasi 5-menit dengan cURL
│   └── techwriter-handover.md                 # Kontrak Serah Terima H7 ke PM untuk rilis produksi
└── 06-verification/
    ├── handover-validation-report.md          # Matriks keterlacakan end-to-end lengkap
    └── run-simulation.ps1                     # Runner verifikasi otomatis 6-tahap
```

---

## 3. Rantai Kontrak Serah Terima Bilateral (Handover Chain)

```
[H1] PM ➔ Technical BA
     Feature Brief: Inisiasi bisnis, latar belakang, dan 4 sasaran user story.
        │
        ▼
[H2] Technical BA ➔ Architect
     Paket PRD berstandar INVEST, kriteria penerimaan Gherkin, dan 3-tier WBS.
        │
        ▼
[H3] Architect ➔ Programmer
     Spesifikasi arsitektur C4, skrip DDL SQL relasional, dan kontrak OpenAPI 3.0.3.
        │
        ▼
[H4] Programmer ➔ QA Tester
     Kode sumber PHP 8+ Phalcon, dependency injection, models, controllers, dan unit tests.
        │
        ▼
[H5] QA Tester ➔ Project Manager
     Laporan uji 15 kasus uji (100% lulus), log Playwright Zero Console, dan Sertifikat QA Sign-Off.
        │
        ▼
[H6] Project Manager ➔ Technical Writer
     Trigger persetujuan PM Manual Browser UAT (Skenario B: Clean Sign-Off).
        │
        ▼
[H7] Technical Writer ➔ Project Manager
     Paket dokumentasi final (Manual Guide, SDD Lengkap, Quickstart) untuk keputusan Go/No-Go rilis.
```

---

## 4. Cara Menjalankan Verifikasi Otomatis

Jalankan script verifikasi PowerShell satu klik:

```powershell
powershell -ExecutionPolicy Bypass -File .agents/team/simulation/06-verification/run-simulation.ps1
```

Script akan mengeksekusi 6 tahap validasi:
1. Memeriksa keberadaan dan integritas 39 file deliverable.
2. Mengeksekusi skrip SQL DDL relasional dan memverifikasi pembuatan tabel pada SQLite.
3. Memeriksa sintaks PHP dan arsitektur PSR-4 pada seluruh file kode sumber.
4. Menjalankan rangkaian test runner otomatis memvalidasi 15 kasus uji (TC-AUTH-001 s/d TC-AUTH-015).
5. Memverifikasi skrip Playwright untuk listener Zero Console Error/Warning dan PM Approval Gate.
6. Memverifikasi tanda tangan digital resmi pada seluruh dokumen serah terima bilateral (H2, H3, H4, H5, H7).
