# Engineering Standards: Documentation & Technical Writing Standards

## 1. Overview and Core Philosophy
Technical documentation is an equal citizen alongside source code in the software repository. Clear, accurate, and structured documentation accelerates developer onboarding, reduces support burden, eliminates miscommunication between roles, and provides an authoritative historical record of technical decisions.

The fundamental principles are:
- **Docs-as-Code**: Documentation is stored in Git, written in Markdown, peer-reviewed via Pull Requests, and version-controlled.
- **The Diátaxis Framework**: Content is strictly categorized by user intent (Tutorials, How-To Guides, Reference, Explanation).
- **Post-UAT Authority**: Official final documentation (Software Design Document and Manual Guide) is authored following PM Manual UAT Sign-Off.
- **Zero Documentation Drift**: Code samples and API references must match working software builds exactly.

---

## 2. The Diátaxis Framework Architecture

All repository documentation must map to one of the four quadrants of the **Diátaxis framework**:

```
                       PRACTICAL
                           │
             How-To Guides │ Tutorials
           (Problem-Oriented)│ (Learning-Oriented)
                           │
    WORK ──────────────────┼────────────────── ACQUISITION
                           │
              Reference    │ Explanation
        (Information-Oriented)│ (Understanding-Oriented)
                           │
                      THEORETICAL
```

### 2.1 The Four Diátaxis Modes

1. **Tutorials (Learning-Oriented)**:
   - *Goal*: Take a newcomer by the hand through a set of steps to achieve a working result.
   - *Tone*: Welcoming, inspiring, guided, safe.
   - *Rules*: Do not explain abstract background theory or provide multiple branching choices. Focus on success and immediate payoff.
   - *Example*: `developer-quickstart.md` (Local Phalcon setup in 5 minutes).

2. **How-To Guides (Problem-Oriented)**:
   - *Goal*: Guide a user who already understands basics through the solution of a specific, real-world task.
   - *Tone*: Direct, practical, concise, assumption-aware.
   - *Rules*: Sequential step numbers, prerequisite lists, expected outcomes.
   - *Example*: `user-profile-guide.md` (How to update user profile information and upload avatars).

3. **Reference (Information-Oriented)**:
   - *Goal*: Provide comprehensive, authoritative technical description and data layout.
   - *Tone*: Neutral, precise, exhaustive, structured.
   - *Rules*: Tabular data, parameter constraints, exact data types, HTTP status codes.
   - *Example*: `api-reference.md` (OpenAPI endpoint inventory and response schemas).

4. **Explanation (Understanding-Oriented)**:
   - *Goal*: Clarify and illuminate concepts, architectural decisions, and context.
   - *Tone*: Discursive, conceptual, analytical, perspective-giving.
   - *Rules*: Connect dots, explain *why* certain designs were chosen, discuss trade-offs and alternative approaches.
   - *Example*: System Architecture Specifications and Architecture Decision Records (ADRs).

---

## 3. Post-UAT Documentation Standards (PM Policy Mandate)

Following the **PM Manual UAT Gate** (Scenario B approval), the Technical Writer produces two comprehensive post-UAT artifacts according to strict structural standards:

### 3.1 Standard for Manual Guide (Panduan Penggunaan Aplikasi)
The Manual Guide provides complete operational guidance for end users and system administrators. Every Manual Guide must contain:
1. **Title and Target Persona**: Clear statement of who the guide is written for (e.g., End User, Customer Support Specialist, System Administrator).
2. **System Prerequisites**: Necessary permissions, supported browsers, required authentication credentials.
3. **Core Operational Workflows**:
   - Numbered step-by-step instructions.
   - Input field specification tables (Field name, description, required/optional, format examples).
   - Expected UI behaviors and confirmations.
4. **Administrative & Management Functions**:
   - Access control configurations.
   - Audit trail review and status monitoring.
5. **Troubleshooting & FAQ**:
   - Common operational mistakes (e.g. invalid password formats, expired tokens).
   - Clear diagnostic steps and self-service remediation instructions.

### 3.2 Standard for Complete Software Design Document (SDD)
The post-UAT Software Design Document serves as the permanent, authoritative architectural and operational design record of the system. Every enterprise SDD produced must strictly follow the **4-Chapter Enterprise Architecture Layout**:

1. **BAB 1: PENDAHULUAN**
   - 1.1 Tujuan Dokumen (Developer, QA, PM, DevOps, Audit).
   - 1.2 Ruang Lingkup Sistem & Modul.
   - 1.3 Katalog Kebutuhan Fungsional (bernomor) & Non-Fungsional (Kinerja, Keamanan, Availability 99%, Skalabilitas, Backup, Usability, Logging & Audit).

2. **BAB 2: ARSITEKTUR SISTEM**
   - 2.1 Alur Kerja Sistem (Tabel 3-Kolom Granular: No, Tahapan, Deskripsi Proses, Keterangan Teknis).
   - 2.2 Use Case Diagram & Skenario Aktor.
   - 2.3 Spesifikasi Teknis Runtime (Frontend, Backend, Database, In-Memory Cache).
   - 2.4 Arsitektur Integrasi Aplikasi (Data Ingestion dari sistem sumber operasional).

3. **BAB 3: DESAIN RINCI KOMPONEN (Pola 6-Pilar)**
   Setiap modul wajib dijabarkan dengan format standar 6 pilar:
   - A. Deskripsi & Nilai Bisnis Modul.
   - B. Formula Bisnis Matematis (dirender via KaTeX/LaTeX display) & Aturan Batas (*Division by Zero, Edge Cases*).
   - C. Tabel Business Rules berkode (`BR-01`, `BR-02`, dst).
   - D. Tabel Dependensi Modul (Master Data, Transaksi, API/Integrasi, Hak Akses RBAC).
   - E. Kontrak API & JSON Schema DTO (Request & Response Payload terverifikasi).
   - F. Arsitektur Komponen Backend, Caching Strategy (Redis TTL 300s), Resilience Fallback (*Skeleton Loading & Stale-while-revalidate*), dan Frontend Props Interface (TypeScript).

4. **BAB 4: ANTARMUKA SISTEM (UI SPECIFICATIONS)**
   - Mockup visual dashboard dengan frame sudut membulat (*rounded 8px*) dan *soft elevation shadow*.
   - Anotasi fungsi untuk setiap kartu metrik (*metric card*), panel geser (*auto-sliding panels*), grafik tren, dan peta interaktif GIS.

### 3.3 Visual, Layout & Typography Standardization for SDD
Seluruh dokumen SDD wajib mematuhi standar tipografi dan tata letak resmi berikut:

1. **Ukuran Kertas & Margin (Page Setup)**:
   - Kertas: **A4 (210 mm x 297 mm)**, Portrait (Landscape khusus untuk diagram ERD/C4 lebar).
   - Margin Penjilidan Resmi: **Kiri 4 cm**, **Atas 3 cm**, **Kanan 3 cm**, **Bawah 3 cm**.
2. **Tipografi & Skala Huruf**:
   - Font Utama: **Calibri / Arial** (alternatif: Times New Roman 12pt).
   - Font Kode/Monospace: **Consolas / Fira Code** (9–10 pt).
   - Judul Dokumen: 20–24 pt Bold.
   - Heading 1 (BAB): 14–16 pt Bold UPPERCASE.
   - Heading 2 (Sub-bab): 12–13 pt Bold Title Case.
   - Heading 3 (Sub-sub-bab): 11–12 pt Bold.
   - Body Text: 11 pt (Calibri/Arial), Rata Kiri-Kanan (*Justify*), Spasi 1.15 s/d 1.5, Spacing After 6 pt.
3. **Desain Sampul (Cover Architecture)**:
   - *Dual-Tone Left-Spine Accent*: Bilah vertikal gradien Deep Navy (`#0F172A`) ke Sapphire (`#1E3A8A`) di tepi kiri kertas.
   - Kategori Dokumen: `E N G I N E E R I N G   S P E C I F I C A T I O N` (8.5 pt tracking lebar).
   - Status Pill Badge: `● PRODUCTION APPROVED V1.0` (Emerald Green capsule badge).
   - Hero Floating Mockup Frame dengan bayangan lembut.
   - Tabel Kotak Kontrol Dokumen di area bawah.
4. **Header & Footer**:
   - Header: *Dynamic Breadcrumb Navigation* (`Aurora ❯ Bab 3 ❯ § 3.2 Billing`) dengan garis divider gradien tipis.
   - Footer: *Three-Column Enterprise Footer* dengan disclaimer kerahasiaan resmi dan penomoran audit `Halaman X dari Y`.
5. **Format Tabel & Rumus**:
   - *Modern Borderless Table*: Hanya garis horizontal tipis, header gelap elegan (`#0F172A`), tanpa garis vertikal.
   - Rumus matematika diformat dengan KaTeX/LaTeX terpusat.

---

## 4. OpenAPI 3.0 Contract Specifications

API documentation must either be generated from or adhere strictly to **OpenAPI 3.0.3**:

- **Required Object Structure**:
  - `openapi`: Must be `3.0.3` (or higher).
  - `info`: Title, version, description, and contact info.
  - `servers`: Environment base URLs (`local`, `staging`, `production`).
  - `paths`: Grouped by resource entity (e.g., `/api/v1/users`, `/api/v1/auth/login`).
  - `components.schemas`: Reusable domain object schemas and universal error envelopes.
  - `components.securitySchemes`: BearerAuth JWT token specifications.

- **Universal Response Envelope**:
  Every JSON response documented must follow the standardized payload shape:
  ```json
  // Success Envelope:
  {
    "success": true,
    "data": { ... }
  }

  // Error Envelope:
  {
    "success": false,
    "error": {
      "code": "ERROR_CONSTANT_CODE",
      "message": "Human-readable description",
      "details": [ ... ]
    }
  }
  ```

---

## 5. Markdown Formatting, Style & Tooling

### 5.1 Syntax and Layout
- Use standard GitHub Flavored Markdown (GFM).
- Heading hierarchy: Exactly one `# Level 1` heading per document; use `## Level 2` for major sections and `### Level 3` for subsections. Never skip heading levels (e.g., `#` directly to `###`).
- Code blocks: Always specify the syntax language tag (`php`, `sql`, `json`, `bash`, `yaml`, `javascript`, `markdown`, `text`).
- Inline Diagrams: All system diagrams must be rendered using **Mermaid.js** code blocks (`mermaid`) to allow inline version-controlled rendering in Git.

### 5.2 Prose Style Guidelines
- **Voice & Tone**: Objective, professional, concise, and helpful. Avoid colloquialisms or filler words.
- **Tense**: Present tense ("The endpoint returns HTTP 200", not "The endpoint will return HTTP 200").
- **Voice**: Active voice ("The system validates the token", not "The token is validated by the system").
- **Second Person**: Address the user directly as "you" in guides and tutorials.

---

## 6. Release Notes & Changelog Standards

### 6.1 Keep a Changelog Format
Every release must append to `CHANGELOG.md` following the [Keep a Changelog](https://keepachangelog.com/) standard:

```markdown
## [1.0.0] - 2026-11-05

### Added
- User registration and login endpoint with JWT authentication (#101).
- Playwright E2E browser test suite with clean console audit verification (#104).

### Changed
- Refactored user profile query to utilize Phalcon Models Query Builder (#108).

### Deprecated
- Legacy cookie session authentication endpoint scheduled for removal in v2.0 (#95).

### Removed
- Unused legacy user helper scripts (#88).

### Fixed
- Fixed unhandled exception when duplicate email is submitted during registration (#112).

### Security
- Upgraded password hashing algorithm to Argon2id via Phalcon\Security (#115).
```

### 6.2 Semantic Versioning (SemVer 2.0.0)
Versions must follow the `MAJOR.MINOR.PATCH` pattern:
- **MAJOR**: Incompatible API, database, or architectural changes.
- **MINOR**: Backward-compatible functionality additions.
- **PATCH**: Backward-compatible bug fixes.
