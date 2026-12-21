# 🚀 AURORA DEVELOPMENT TEAMWORK
> **Arsitektur Tim Multi-Agent Kolaboratif & Standar Rekayasa Perangkat Lunak**  
> **Sistem**: Internal Engineering Tools & Automation Framework untuk Platform Aurora  
> **Repositori Resmi**: `git@gitlab.com:zal_febrian/antigravity-team.git`

---

## ⚡ 1. Panduan Instalasi Cepat (Quick Installation)

Plugin ini dirancang sebagai **Global Plugin Antigravity** sehingga dapat dipanggil dan digunakan di seluruh workspace proyek aplikasi Aurora tanpa perlu menduplikasi atau menyalin folder konfigurasi tim ke dalam repositori aplikasi.

### Langkah Instalasi (Windows PowerShell)
Jalankan satu baris perintah berikut di dalam terminal PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\sync-plugin.ps1
```

Skrip [sync-plugin.ps1](file:///d:/WWW/antigravity-team/scripts/sync-plugin.ps1) akan secara otomatis:
1. Memastikan folder plugin global tersedia di `$env:USERPROFILE\.gemini\config\plugins\aurora-team`.
2. Menyalin berkas manifes `plugin.json` dan dokumentasi terkait.
3. Menyinkronkan folder aturan (`rules/`), keahlian (`skills/`), dan aset resmi (`assets/`).

### Verifikasi Status Pemasangan
Pastikan plugin berstatus aktif pada file konfigurasi global Antigravity (`~/.gemini/config/config.json`):
```json
{
  "plugins": {
    "aurora-team": {
      "enabled": true
    }
  }
}
```

### Prosedur Pembaruan (Sync Update)
Setiap kali ada pembaruan aturan kerja, standar, atau keahlian di repositori ini, cukup jalankan kembali skrip sinkronisasi:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\sync-plugin.ps1
```
Perubahan akan langsung aktif secara global di seluruh workspace Antigravity.

---

## 👥 2. Struktur Peran Tim & Alur Kerja (Team Architecture & Workflow)

Setiap inisiatif pengembangan dialirkan secara teratur melalui peran spesialis dengan gerbang kendali mutu ketat:

### Flow Diagram Alur Kerja Multi-Agent
```mermaid
flowchart TD
    PM["👤 Project Manager (Owner)"] -->|"Ide / Kebutuhan Baru"| BA["1. Technical BA\n(Gatekeeper Wawancara & PRD)"]
    BA -->|"PRD & WBS Disetujui"| Lead["Technical Orchestrator"]
    
    subgraph Parallel ["Eksekusi Simultan"]
        Lead -->|"Desain Skema DB & API Contract"| Arch["2. System & DB Architect"]
        Lead -->|"Implementasi Kode TDD"| Dev["3. Software Engineer (Coder)"]
        Lead -->|"Test Suites & Mock Fixtures"| QA["4. QA / Tester"]
    end

    Dev -->|"Unit & Integration Lolos"| GateQA{"Izin PM untuk Playwright?"}
    GateQA -->|"Disetujui PM"| E2E["Playwright E2E Test\n(100% Zero Console Error/Warn)"]
    E2E -->|"Semua Pengujian Lolos"| UAT{"🛡️ Gerbang UAT PM\n(Uji Manual Browser)"}
    
    UAT -->|"Skenario A (Ada Koreksi)"| Dev
    UAT -->|"Skenario B (Sign-Off Disetujui)"| TW["5. Technical Writer\n(Penyusunan SDD & Manual Guide)"]
```

### Rincian Tanggung Jawab & Batasan 5 Peran Tim:

| Peran | Panggilan Agent | Fokus & Tanggung Jawab Utama | Dokumen Panduan |
| :--- | :--- | :--- | :--- |
| **Technical BA** | `requirements_interviewer` | **Gerbang Awal**: Mewawancarai PM secara interaktif, menggali batasan *in/out-of-scope*, merumuskan dokumen PRD (Gherkin format), dan memecah tiket tugas (WBS). | [`.agents/team/roles/technical-ba.md`](.agents/team/roles/technical-ba.md) |
| **System/DB Architect** | `db_architect` | Merancang arsitektur sistem, skema database relasional PHQL, indexing, diagram C4/ERD, dan kontrak antarmuka OpenAPI 3.0. | [`.agents/team/roles/architect.md`](.agents/team/roles/architect.md) |
| **Software Engineer** | `programmer` | Mengimplementasikan logika bisnis backend (Controller, Service, Model, DI), kepatuhan PSR-12, dan integrasi frontend. | [`.agents/team/roles/programmer.md`](.agents/team/roles/programmer.md) |
| **QA / Tester** | `qa_tester` | Melakukan unit testing, integrasi API, serta pengujian browser Playwright E2E dengan syarat mutlak *zero console error/warning*. | [`.agents/team/roles/qa-tester.md`](.agents/team/roles/qa-tester.md) |
| **Technical Writer** | `technical_writer` | Menyusun dokumen teknis definitif (Software Design Document / SDD) dan User Manual Guide resmi hanya setelah lolos UAT PM. | [`.agents/team/roles/technical-writer.md`](.agents/team/roles/technical-writer.md) |

### Mode Cepat / Fast-Track (3 Peran — Rekomendasi Utama):
Untuk efisiensi pengembangan sehari-hari tanpa mengorbankan kualitas, tim mengoperasikan alur cepat 3-peran:
1. **Solution Architect (`solution_architect`)**: Menggabungkan peran Technical BA + DB Architect (wawancara ringkas, PRD Gherkin, DDL SQL/PHQL, dan OpenAPI 3.0).
2. **Full-Stack Engineer (`programmer`)**: Murni fokus pada implementasi kode backend & frontend berbasis TDD.
3. **Quality & Release Specialist (`qa_release_specialist`)**: Menggabungkan peran QA Tester + Technical Writer (API test, Playwright zero-console, UAT PM, dan penyusunan dokumen SDD on-demand).

### Poin-Poin Penting Operasional:
- **Dual Operational Mode**: Mode Solo (default bantuan cepat langsung tanpa birokrasi) vs Mode Tim (dipanggil via `@aurora`, `@aurora-team`, atau `Tim, ...`).
- **Repositori Aplikasi Steril**: Seluruh dokumen teknis (SDD, Manual Guide) disimpan terpusat di `docs/projects/<nama-proyek>/` di luar repositori kode aplikasi.
- **Protokol Ketahanan Gangguan Listrik**: Auto-commit mikro lokal mandiri (`checkpoint(...) [skip-ci]`) dan tracking status persisten di [STATE.md](file:///d:/WWW/antigravity-team/.agents/team/STATE.md).

---

## 🛡️ 3. Aturan Kerja & Standar Rekayasa (Rules & Standards)

### 1. Prinsip Utama Konfirmasi Mandatori (Mandatory Confirmation)
- **Dilarang langsung eksekusi pada pertanyaan**: Jika PM mengajukan pertanyaan atau permintaan evaluasi, AI hanya menjawab pertanyaan dan memberikan opsi saran/rekomendasi teknis.
- **Wajib konfirmasi sebelum sentuh berkas**: Seluruh jenis pekerjaan modifikasi kode wajib memaparkan cakupan dan meminta persetujuan eksplisit PM sebelum berkas diubah.

### 2. Aturan Mutlak Modul Baru (Mandatory Detailed Interview)
- Dilarang keras langsung koding modul baru tanpa melalui sesi wawancara mendalam oleh Solution Architect / Technical BA (tujuan modul, batasan in/out-of-scope, relasi DB, validasi, otorisasi RBAC, filter UI, dll.).
- Spesifikasi teknis ringkas (PRD/WBS) wajib disetujui PM sebelum baris kode pertama ditulis.

### 3. Kendali Mutu Playwright E2E (Zero-Console Error & Warning)
- QA/Tim **wajib meminta izin tertulis PM** sebelum menjalankan Playwright.
- Pengujian browser Playwright harus **100% bebas dari `console.error` maupun `console.warn`**. Jika muncul warning/error sekecil apa pun, status pengujian dinyatakan **GAGAL (FAIL)** dan wajib diperbaiki.

### 4. Standar Mutlak Desain UI: Zero Horizontal Scroll pada Tabel Indeks
- Kontainer tabel: `.table-responsive { overflow-x: hidden !important; width: 100% !important; }`.
- Cell text-wrapping: `th, td { white-space: normal !important; word-break: break-word !important; }`.
- DataTables Baseline: `autoWidth: false`, `scrollX: false`, dan `responsive: false`.
- Penanda visual baris aktif (`tr.selected`) dengan garis batas kiri solid 5px dan latar kontras tinggi.
- Header tabel (`<thead> <th>`) seragam: `font-size: 0.78rem`, `font-weight: 700`, dan `text-transform: uppercase`.

### 5. DataTables Server-Side & Filter Komprehensif
- Paginasi data server-side via query builder teroptimasi.
- Modal filter mencakup seluruh kolom database dengan datalist dinamis dan tombol reset filter.
- Persistensi filter aktif di `localStorage` per modul serta tampilan bilah info filter aktif (*chips*).
- Toggle switch status interaktif di kolom paling kanan dengan otorisasi hak ubah.

### 6. Standar Routing & URL Kanonik: Kebab-Case
- Segmen URL dan endpoint dilarang keras menggunakan *underscore* (`_`), wajib menggunakan tanda hubung / *dash* (`-`) dalam format *kebab-case* (contoh: `/setting/otoritas-menu`, `/master/kategori-barang`).

### 7. Standar Audit Trail, Delta Logging, & Rollback Engine
- Perekaman mutasi data otomatis via `LoggableModelTrait`.
- **Dirty Delta Logging**: Pada operasi `UPDATE`, hanya perubahan kolom riil yang dicatat ke basis data audit.
- Identitas pembuat/pengubah data disimpan sebagai *string username*, bukan ID integer.
- Kemampuan *Rollback Service* seketika untuk pemulihan data pasca-insiden operasional.

### 8. Aset Lokal & Zero External Dependency
- Dilarang bergantung pada CDN eksternal (Google Fonts, cdnjs, unpkg, jsDelivr). Seluruh aset CSS, JS, font, dan gambar disajikan 100% lokal dari direktori `public/` agar aman di lingkungan tertutup (*air-gapped*).

### 9. Protokol Otomasi Pengetahuan Tim (Auto-Author, Safe Auto-Merge, & Auto-Push)
- **Zero Habit Change & Deteksi Otomatis**: AI otomatis membaca `git config user.name` dan `git config user.email` lalu menyisipkan metadata `author` pada berkas `skills/<nama-skill>/SKILL.md`. Anggota tim tidak perlu mengingat format atau mengisi form manual.
- **Isolasi Folder Anti-Konflik**: Setiap pengetahuan baru disimpan pada direktori mandiri (`skills/<nama-skill>/`) sehingga bebas dari potensi *merge conflict*.
- **Safe Auto-Merge & Auto-Push**: AI otomatis melakukan commit lokal, menjalankan `git pull --rebase origin main` (menggabungkan update rekan tim secara mulus), mem-push langsung ke GitLab (`git push origin main`), dan menyinkronkan plugin lokal secara instan.


---

## 🎯 4. Cara Penggunaan Sehari-hari (How to Use)

Buka proyek aplikasi apa pun di Antigravity IDE, lalu mulai percakapan:

### A. Memanggil Mode Tim (Fast-Track 3-Peran)
Gunakan salah satu kata kunci pembuka berikut:
```text
@aurora tolong buatkan modul master aset dan inventaris
```
atau dengan format native chip Antigravity:
```text
@[plugin:aurora-team] tolong buatkan modul master aset dan inventaris
```
atau dengan kalimat alami:
```text
Tim, tolong kerjakan modul pemantauan transaksi...
```
atau:
```text
Gunakan alur tim untuk modul laporan audit...
```

### B. Menggunakan Mode Solo (Asisten Langsung)
Cukup tanyakan langsung kebutuhan teknis tanpa kata kunci tim:
```text
Tolong evaluasi apakah query ini sudah optimal untuk PostgreSQL?
```
AI langsung menjawab dan memberikan rekomendasi teknis secara instan.

---

## 📁 5. Peta Direktori Repositori

```text
antigravity-team/
├── .agents/
│   └── team/                              # Direktori resmi tata kelola & standar tim
│       ├── roles/                         # Batasan & SOP 5 peran spesialis
│       ├── standards/                     # Standar coding, database, UI, testing, & recovery
│       ├── templates/                     # Template PRD, DDL, testing, & SDD
│       ├── workflows/                     # Alur kerja SDLC & Fast-Track 3-peran
│       └── STATE.md                       # Tracker live status & pemulihan bencana
├── assets/                                # Aset logo resmi Aurora Team
├── docs/                                  # Dokumentasi tutorial & arsitektur
│   └── tutorials/                         # Panduan instalasi plugin symlink/sync
├── rules/                                 # Aturan baku global untuk engine AI (AGENTS.md)
├── scripts/                               # Skrip utilitas otomasi (sync-plugin.ps1)
├── skills/                                # Keahlian built-in Aurora (@aurora, @aurora-team)
├── plugin.json                            # Manifes resmi Global Plugin Antigravity
├── AGENTS.md                              # Master instruksi agen di repositori
└── README.md                              # Ringkasan utama (file ini)
```
