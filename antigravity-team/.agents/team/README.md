# Engineering Team Charter & Governance (PHP Phalcon Stack)

## 1. Organization Overview
This repository defines the organization, operational standards, quality governance, and collaboration framework for a high-performance engineering team operating under **Project Manager (PM)** direction.

The engineering team utilizes the modern **PHP 8+ with Phalcon Framework** ecosystem, emphasizing high throughput, minimal overhead, strict types, clean object-oriented architecture, and test-driven quality assurance.

---

## 2. Directory Architecture

```text
.agents/team/
├── README.md                                 # Team Charter & Governance Overview
├── roles/                                    # 5 Core Engineering Role Definitions
│   ├── README.md                             # Role Matrix & RACI Collaboration Table
│   ├── technical-ba.md                       # Technical BA / Task Breakdown & Interviewer (Initial Gatekeeper)
│   ├── architect.md                          # System & Database Architect
│   ├── programmer.md                         # Programmer / Software Engineer
│   ├── qa-tester.md                          # QA / Tester
│   └── technical-writer.md                   # Technical Writer
├── standards/                                # Engineering Standards & Best Practices
│   ├── README.md                             # Standards Directory Index
│   ├── coding-standards.md                   # PHP 8+, Phalcon DI, PSR-12, Strict Types, Error Handling
│   ├── database-standards.md                 # Relational 3NF, Naming, Indexing, Reversible Migrations, PHQL
│   ├── git-workflow.md                       # GitFlow, Conventional Commits, PR Gates, Peer Reviews (<=24h)
│   ├── testing-standards.md                  # Test Pyramid, PHPUnit (>=80%), Playwright Clean Console, PM Gate
│   ├── superpowers-integration.md            # Superpowers Skills Matrix & Operational Protocols
│   └── documentation-standards.md            # Diátaxis Framework, OpenAPI 3.0, SDD, Manual Guide, SemVer
├── workflows/                                # Collaborative Workflows, Handover & PM Governance
│   ├── README.md                             # Workflow Engine Overview
│   ├── sdlc-lifecycle.md                     # Comprehensive 7-Stage SDLC Lifecycle Map
│   ├── handover-protocols.md                 # 7 Bilateral Handover Contracts (H1 to H7)
│   ├── dor-dod-matrix.md                     # Exhaustive Definition of Ready & Done Matrix
│   ├── defect-and-remediation.md             # Closed-Loop Feedback & Defect Remediation Lifecycle
│   ├── pm-collaboration-governance.md        # 10-Column Kanban, Agile Ceremonies & Telemetry
│   └── templates/                            # Handover Form, Bug Report & QA Sign-Off Certificate
└── templates/                                # Standard Deliverable Templates
    ├── README.md                             # Templates Directory Index
    ├── architecture/
    │   ├── adr-template.md                   # Architecture Decision Record template
    │   └── system-design-template.md         # C4 System Design Document template
    ├── development/
    │   ├── pr-template.md                    # Pull Request template
    │   └── code-review-checklist.md          # Peer Code Review checklist
    ├── qa/
    │   ├── test-plan-template.md             # Test Plan & Strategy template
    │   ├── test-case-template.md             # Detailed Test Case specification template
    │   └── bug-report-template.md            # Defect & Bug Report template
    └── documentation/
        ├── api-reference-template.md         # REST API Reference template
        ├── user-guide-template.md            # End-User & Admin Manual Guide template
        └── release-notes-template.md         # Release Notes & Changelog template
```

---

## 3. The 5 Core Engineering Roles

1. **[Technical BA / Task Breakdown & Interviewer](roles/technical-ba.md)**:
   - Initial gatekeeper of requirements.
   - Conducts structured discovery interviews with PM.
   - Formulates Product Requirement Documents (PRDs), user stories (INVEST), Work Breakdown Structures (WBS), and acceptance criteria (Gherkin & EARS).
   - Enforces the Definition of Ready (DoR).

2. **[System & Database Architect](roles/architect.md)**:
   - Technical authority and system designer.
   - Authors C4 architecture models, relational 3NF database schemas, and ERD diagrams.
   - Defines OpenAPI 3.0 REST contracts and Architecture Decision Records (ADRs).
   - Maps database models to Phalcon ORM / PHQL with behaviors and transaction boundaries.

3. **[Programmer (Software Engineer)](roles/programmer.md)**:
   - Implements clean, maintainable application code in PHP 8+ and Phalcon.
   - Enforces strict typing (`declare(strict_types=1);`), PSR-12, and SOLID principles.
   - Registers services in Phalcon DI container and writes thin controllers and domain services.
   - Authors reversible database migrations (`up.sql` and `down.sql`).
   - Achieves minimum 80% line and branch unit test coverage with PHPUnit.

4. **[QA / Tester](roles/qa-tester.md)**:
   - Validates functional correctness, API contracts, and non-functional requirements.
   - Develops PHPUnit/Codeception API test automation suites.
   - Executes **Playwright End-to-End (E2E) web testing** under two mandatory rules:
     - **Mandatory PM Approval Gate**: Explicit PM confirmation required prior to execution.
     - **Syarat Mutlak Clean Console**: 100% clean browser console (zero `console.error`, zero `console.warn`).
   - Manages defect lifecycle (P0-P3) and issues formal QA Sign-Off Certificates.

5. **[Technical Writer](roles/technical-writer.md)**:
   - Documentation architect using the Diátaxis framework.
   - Authors interactive API references with verified cURL and PHP client code snippets.
   - **Documentation Ledger & On-Demand Trigger**:
     - Immediately logs verified modules into `DOCUMENTATION_REGISTRY.md` with status `PENDING` upon PM Manual UAT Sign-Off (Scenario B).
     - Authors complete SDD and Manual Guide **only upon explicit instruction from the PM** to maximize feature development velocity.
   - Delivers the complete post-UAT package when ordered:
     - Comprehensive **Manual Guide** (user & admin operational manual).
     - Authoritative **Software Design Document (SDD)** covering system architecture, DB schema, APIs, and security (6-Pillar Pattern).
   - Maintains `CHANGELOG.md` and release notes adhering to Keep a Changelog and SemVer.

---

## 4. Key Cross-Role Governance Policies

### 4.1 Definition of Ready (DoR) Gate
No development task enters sprint implementation until the Technical BA certifies:
- Approved PRD with clear business goals.
- Granular User Stories satisfying INVEST.
- Unambiguous Acceptance Criteria written in Gherkin / EARS.
- Architectural feasibility confirmed by the System/DB Architect.

### 4.2 Definition of Done (DoD) Gate
No feature milestone is accepted for release until:
- 100% of acceptance criteria verified.
- Unit and integration tests pass with **>= 80% line and branch coverage**.
- Code reviewed and approved by peer/architect within 24h SLA.
- Reversible database migrations tested cleanly.
- Playwright E2E passed with prior PM approval and **100% clean browser console (zero errors, zero warnings)**.
- Zero open P0 (Blocker) and zero open P1 (Critical) defects.
- PM Manual UAT completed and signed off (Scenario B).
- Module officially logged in `DOCUMENTATION_REGISTRY.md` (SDD and Manual Guide authored on-demand upon PM order).
- Formal QA Sign-Off Certificate issued.

---

## 5. Panduan Instalasi & Penerapan Publik (Public Installation Guide)

> 📘 **Dokumen Tutorial Lengkap**: Lihat [**Panduan Pemasangan Global Plugin Antigravity (Symlink / Junction)**](../../docs/tutorials/plugin-symlink-installation.md) untuk instruksi mendalam, diagram alur, konfigurasi JSON, serta panduan verifikasi.

Repositori ini dapat disematkan secara sistematis sebagai **Global Plugin Antigravity** tanpa perlu mengotori repositori proyek aplikasi Anda dengan symlink, submodule, atau file konfigurasi tim. Repositori proyek aplikasi Anda tetap steril 100% murni kode sumber.

### 5.1 Metode Instalasi Global (Pilih Salah Satu)

#### Metode A: Tautan Direktori / Junction (Direkomendasikan untuk Maintainer / Kontributor Aktif)
Gunakan metode ini jika Anda mengelola repo tim ini secara aktif dan ingin setiap perubahan aturan/peran langsung berefek seketika (*live instant reflection*) di seluruh proyek Anda:

1. **Clone repositori tim** ke direktori kerja pilihan Anda:
   ```bash
   git clone <REPOSITORY_URL> antigravity-team
   ```
2. **Buat Junction / Symlink ke direktori plugin Antigravity**:
   - **Windows (PowerShell)**:
     ```powershell
     # Pastikan folder plugins tersedia
     New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.gemini\config\plugins"
     
     # Buat Directory Junction
     New-Item -ItemType Junction -Path "$env:USERPROFILE\.gemini\config\plugins\aurora-team" -Target "<PATH_KE_FOLDER_ANTIGRAVITY_TEAM>"
     ```
   - **Linux / macOS (Bash)**:
     ```bash
     mkdir -p ~/.gemini/config/plugins
     ln -s /path/ke/antigravity-team ~/.gemini/config/plugins/aurora-team
     ```

---

#### Metode B: Direct Clone (Direkomendasikan untuk Pengguna & Rekan Tim)
Gunakan metode ini jika Anda hanya ingin mengonsumsi kerangka kerja tim tanpa memodifikasi intinya:

- **Windows (PowerShell)**:
  ```powershell
  cd "$env:USERPROFILE\.gemini\config\plugins"
  git clone <REPOSITORY_URL> aurora-team
  ```
- **Linux / macOS (Bash)**:
  ```bash
  cd ~/.gemini/config/plugins
  git clone <REPOSITORY_URL> aurora-team
  ```

---

### 5.2 Verifikasi Aktivasi Plugin

Pastikan plugin aktif pada konfigurasi Antigravity Anda di file `~/.gemini/config/config.json` (atau `%USERPROFILE%\.gemini\config\config.json`):

```json
{
  "plugins": {
    "aurora-team": {
      "enabled": true
    }
  }
}
```

---

### 5.3 Cara Penggunaan pada Proyek Apa Pun

Buka folder proyek aplikasi mana pun di Antigravity (folder proyek Anda tidak memerlukan berkas konfigurasi tim apa pun):

1. **Mode Solo (Default — Bantuan Cepat)**:
   - Tanyakan konsultasi teknis, perbaikan bug kecil, pembuatan query SQL, atau review kode secara langsung. AI akan mengeksekusi seketika tanpa birokrasi tim.
2. **Mode Tim (On-Demand — Pengerahan Tim Resmi)**:
   - Cukup panggil dengan tag resmi atau kata kunci di chat:
     > *"**@aurora** tolong kerjakan [nama fitur/modul]..."*  
     > atau  
     > *"**Tim**, tolong kerjakan [nama fitur/modul]..."*
   - Agen **Solution Architect**, **Full-Stack Engineer**, dan **Quality & Release Specialist** akan otomatis aktif memproses fitur secara terstruktur hingga tuntas.

---

### 5.4 Penyimpanan Dokumentasi Terpusat di Luar Proyek

Ketika Project Manager memerintahkan penyusunan dokumen (SDD / User Manual Guide), seluruh berkas hasil kerja akan otomatis disimpan di luar repositori proyek aplikasi:
```text
antigravity-team/
└── docs/
    └── projects/
        └── <nama-proyek>/
            ├── DOCUMENTATION_REGISTRY.md
            ├── sdd/       # Dokumen SDD 6-Pilar & Ekspor PDF Resmi
            └── manual/    # User & Admin Manual Guide
```
Dengan skema ini, repositori aplikasi Anda tetap 100% murni kode sumber, sementara seluruh dokumentasi resmi terpusat dan terdata rapi.

---

### 5.5 Pembaruan Versi Tim di Masa Depan
Jika repositori tim ini mendapatkan pembaruan peran atau SOP di Git:
- **Pengguna Metode A**: Cukup `git pull` langsung di direktori kerja repo tim Anda.
- **Pengguna Metode B**: Cukup jalankan `git pull` di folder plugin:
  ```bash
  cd ~/.gemini/config/plugins/aurora-team
  git pull origin main
  ```
*Seketika seluruh proyek Anda langsung menggunakan standar tim terbaru tanpa perlu mengubah proyek satu per satu.*
