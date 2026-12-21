# Mesin Alur Kerja Kolaboratif & Tata Kelola PM (Collaborative Workflow Engine & PM Governance)

Selamat datang di repositori dokumentasi **Alur Kerja Kolaboratif (Collaborative Workflow Engine)** untuk tim rekayasa perangkat lunak PHP Phalcon di bawah tata kelola aktif **Project Manager (PM)**.

Dokumen ini merupakan direktori induk yang mengorkestrasikan interaksi, serah terima tugas (*handover*), gerbang kualitas (*quality gates*), siklus remediasi cacat (*defect remediation*), serta tata kelola proyek berbasis Kanban dan Agile lintas 5 peran teknis:
1. **Technical BA / Task Breakdown & Interviewer** (Gerbang Awal & Analisis Spesifikasi)
2. **System & Database Architect** (Arsitektur Sistem & Pemodelan Data Relasional)
3. **Programmer** (Implementasi Logika Bisnis & Rekayasa Kode PHP Phalcon)
4. **QA / Tester** (Otomasi Pengujian, Verifikasi Kualitas, & Gate Playwright E2E)
5. **Technical Writer** (Dokumentasi Teknis Pasca-UAT, SDD Lengkap & Panduan Pengguna)

---

## 1. Peta Navigasi Modul Alur Kerja

Seluruh operasional kolaboratif tim diatur melalui modul-modul berikut:

| Berkas | Fokus Utama | Target Peran & Pemangku Kepentingan |
| :--- | :--- | :--- |
| **[`sdlc-lifecycle.md`](./sdlc-lifecycle.md)** | Siklus hidup 7 tahap SDLC end-to-end dari inisiasi ide bisnis hingga rilis produksi dan retrospektif. | Seluruh Tim, PM, Tech Lead |
| **[`handover-protocols.md`](./handover-protocols.md)** | Kontrak bilateral 7 serah terima resmi (H1 hingga H7) lengkap dengan input, output, SLA, dan penandatanganan (*sign-off*). | Pengirim & Penerima Handover, PM |
| **[`dor-dod-matrix.md`](./dor-dod-matrix.md)** | Matriks komprehensif *Definition of Ready* (DoR) dan *Definition of Done* (DoD) per tahap dan per gerbang serah terima. | Seluruh Tim Pengembang & PM |
| **[`defect-and-remediation.md`](./defect-and-remediation.md)** | Alur penanganan bug P0-P3, siklus penolakan PM UAT (Skenario A/B), klarifikasi spesifikasi arsitektur, dan ulasan dokumen. | QA/Tester, Programmer, BA, Architect, PM |
| **[`pm-collaboration-governance.md`](./pm-collaboration-governance.md)** | Struktur papan Kanban 10 kolom, upacara Agile (Standup, Grooming, Triage, Retro), dan metrik telemetri PM. | PM, Scrum Master / Agile Coach, Seluruh Tim |
| **[`templates/`](./templates/)** | Berkas template standar siap pakai: `handover-form.md`, `bug-report.md`, dan `qa-signoff-certificate.md`. | Seluruh Anggota Tim saat Eksekusi Tugas |

---

## 2. Diagram Siklus Hidup Utama (The 7-Stage SDLC Pipeline)

Siklus kerja tim didesain secara deterministik agar tidak ada pekerjaan yang "dilempar melewati pagar" (*throwing over the wall*). Setiap fase memiliki gerbang validasi ketat (*quality gate*):

```mermaid
flowchart TD
    subgraph S1 ["Stage 1: Ideation & Business Goals"]
        PM1["Project Manager"] -->|"Rumusan Masalah & Target Bisnis"| FB["Feature Brief"]
    end

    subgraph S2 ["Stage 2: Technical BA Gate & PRD Formulation"]
        FB -->|"Handover 1 (PM -> BA)"| BA["Technical BA\n(Superpowers: brainstorming, writing-plans)"]
        BA -->|"Interview Mendalam & Analisis Scope"| PRD["PRD, User Stories, Gherkin AC, WBS"]
    end

    subgraph S3 ["Stage 3: System & DB Architecture"]
        PRD -->|"Handover 2 (BA -> Architect)"| ARCH["System & DB Architect\n(Superpowers: brainstorming, writing-plans)"]
        ARCH -->|"Desain C4, PHQL Models, DDL, OpenAPI, ADR"| SPEC["System Design Document & Executable DDL"]
    end

    subgraph S4 ["Stage 4: Implementation & TDD"]
        SPEC -->|"Handover 3 (Architect -> Dev)"| DEV["Programmer\n(Superpowers: test-driven-development, executing-plans)"]
        DEV -->|"PHP 8+ Phalcon, DI Container, Unit Tests >=80%"| PR["Feature Branch & Passing CI"]
    end

    subgraph S5 ["Stage 5: Testing & QA Gate"]
        PR -->|"Handover 4 (Dev -> QA)"| QA["QA / Tester\n(Superpowers: verification-before-completion, systematic-debugging)"]
        QA -->|"Unit/Integration/API Suite Lolos"| QA_AUTO["Automated Suite Passed"]
        QA_AUTO -->|"Wajib Minta Konfirmasi PM"| GATE_PLAY["Playwright E2E Gate\n(Syarat Mutlak: 0 Error, 0 Warning)"]
        GATE_PLAY -->|"Handover 5 (QA -> PM)"| QA_CERT["QA Sign-Off Certificate"]
    end

    subgraph S6 ["Stage 6: PM Manual Browser UAT & Tech Writer Trigger"]
        QA_CERT --> PM_UAT{"PM Manual Browser UAT"}
        PM_UAT -->|"Skenario A: Ditemukan Cacat"| DEFECT_LOOP["Siklus Remediasi Defect\n(Programmer Fix -> QA Re-verify)"]
        DEFECT_LOOP --> DEV
        PM_UAT -->|"Skenario B: Sign-off Lolos Bersih"| HO6["Handover 6 (PM -> Tech Writer Trigger)"]
        HO6 --> TW["Technical Writer\n(Superpowers: writing-plans)"]
        TW -->|"Penyusunan Manual Guide & Full SDD"| DOC_PKG["Final Documentation Package"]
    end

    subgraph S7 ["Stage 7: Release Approval & Retrospective"]
        DOC_PKG -->|"Handover 7 (Tech Writer -> PM)"| REL_DEC{"PM Go/No-Go Decision"}
        REL_DEC -->|"Go Release"| DEPLOY["Produksi / Staging Deployment\n(DevOps / PM)"]
        DEPLOY --> RETRO["Sprint Retrospective & Telemetri"]
    end
```

---

## 3. Tujuh Kontrak Serah Terima Bilateral (*Handover Protocols*)

Untuk menjamin akuntabilitas tanpa friksi, ditetapkan 7 kontrak serah terima bilateral:

| Kode | Pengirim ➔ Penerima | Artefak Serah Terima Utama | SLA Tinjauan | Kriteria Gerbang (*Gate Rule*) |
| :---: | :--- | :--- | :---: | :--- |
| **H1** | **PM ➔ Technical BA** | Feature Brief & Business Goal Matrix | 1 Hari Kerja | Kelayakan bisnis terverifikasi, sasaran terukur (*SMART*). |
| **H2** | **Technical BA ➔ Architect** | Dokumen PRD, User Stories, Gherkin AC, WBS | 2 Hari Kerja | Wawancara PM tuntas, DoR Architect terpenuhi 100%. |
| **H3** | **Architect ➔ Programmer** | Spec Arsitektur, Skema DDL, OpenAPI 3.0, ADR | 1 Hari Kerja | Relasi PHQL jelas, DDL tervalidasi pada RDBMS, kontrak API final. |
| **H4** | **Programmer ➔ QA / Tester** | Branch Git, PHPUnit Suite (>=80%), Staging Deploy | 4 Jam Kerja | Build hijau, PSR-12 clean, 0 syntax/runtime error pada staging. |
| **H5** | **QA / Tester ➔ PM** | Laporan Uji, Playwright E2E Log, QA Sign-Off | 4 Jam Kerja | Konfirmasi izin PM terpenuhi, konsol browser 100% bebas error & warning. |
| **H6** | **PM ➔ Technical Writer** | PM UAT Sign-Off Certificate (Skenario B) | 2 Jam Kerja | Pengujian manual browser oleh PM berhasil tanpa defect tersisa. |
| **H7** | **Technical Writer ➔ PM** | Manual Guide, Full SDD, Release Notes, API Reference | 1 Hari Kerja | Seluruh dokumentasi terverifikasi akurat terhadap kode rilis. |

---

## 4. Integrasi Superpowers Skills Terstandarisasi

Setiap anggota tim wajib menjalankan disiplin keahlian terstandarisasi (**Superpowers Skills**) sesuai panduan pada [`team/standards/superpowers-integration.md`](../standards/superpowers-integration.md):

1. **`brainstorming` & `writing-plans`**:
   - Dijalankan oleh Technical BA dan Architect untuk mengeksplorasi trade-off arsitektural, memecah masalah bisnis yang kompleks, dan merumuskan spesifikasi sebelum kode ditulis.
2. **`test-driven-development` & `executing-plans`**:
   - Diterapkan oleh Programmer untuk memandu implementasi kode PHP Phalcon dengan siklus Red-Green-Refactor dan eksekusi tugas per langkah terverifikasi.
3. **`verification-before-completion` & `systematic-debugging`**:
   - Dijalankan secara ketat oleh QA/Tester. Prinsip **"Evidence before assertions"** menuntut bukti nyata dari terminal (`phpunit`, `playwright test`) dan penyelidikan sistematis jika konsol browser memunculkan warning atau error.
4. **`dispatching-parallel-agents` & `subagent-driven-development`**:
   - Digunakan oleh Project Manager / Orchestrator untuk mengoordinasikan penugasan mandiri antar peran dengan isolasi konteks yang aman.

---

## 5. Konvensi Kualitas Ekosistem PHP Phalcon

Alur kerja kolaboratif ini dikalibrasi secara spesifik untuk karakteristik framework **Phalcon PHP**:
- **Dependency Injection (DI)**: Pemisahan dependensi service (Database, Crypt, Dispatcher, Session, Security, Logger) melalui `Phalcon\Di\FactoryDefault`.
- **Phalcon Models & PHQL**: Seluruh manipulasi data menggunakan model ORM terstruktur dengan validasi model (`Phalcon\Filter\Validation`) dan query PHQL teroptimasi dengan foreign key constraints.
- **Validasi Controller & HTTP Responses**: Response API distandarisasi dalam format envelope JSON (`status`, `code`, `data`, `errors`, `meta`).
- **Zero-Warning Console Standard**: Integrasi Playwright memastikan antarmuka frontend yang mengonsumsi API Phalcon bebas dari *leaked tokens*, *deprecated JS warnings*, atau *failed network requests*.
