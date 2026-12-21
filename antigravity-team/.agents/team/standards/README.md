# Engineering Standards Directory

## Overview
This directory contains the authoritative technical, engineering, and process standards governing software development across the team. Every team member (Technical BA, System/Database Architect, Programmer, QA Tester, Technical Writer, and Project Manager) must adhere to these standards.

## Standards Index

1. **[Coding Standards](coding-standards.md)** (`coding-standards.md`):
   - Strict types (`declare(strict_types=1);`), modern PHP 8+ features, and PSR-12 formatting.
   - Phalcon Framework patterns: DI container, thin controllers, rich models, Middlewares, and EventsManager.
   - Security standards: `Phalcon\Security` Argon2id/bcrypt password hashing, parameter binding, and CSRF protection.
   - Domain exception hierarchy and structured JSON logging (PSR-3).

2. **[Database Standards](database-standards.md)** (`database-standards.md`):
   - 3NF relational normalization baseline, explicit foreign key constraints, and cascade discipline.
   - Standardized database naming conventions (`snake_case`, plural table names, `id` primary key).
   - Indexing strategies (B-Tree, composite index leftmost prefix rule, over-indexing prevention).
   - Bidirectional, automated database migrations (`up.sql` / `down.sql`).
   - Phalcon Models and PHQL parameter binding rules to prevent SQL injection.

3. **[Git Workflow Standards](git-workflow.md)** (`git-workflow.md`):
   - GitFlow / feature branching taxonomy (`main`, `develop`, `feat/`, `fix/`, `hotfix/`, `release/`).
   - Conventional Commits v1.0.0 (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `BREAKING CHANGE:`).
   - Pull Request gates, required checklist, and <= 24-hour peer review turnaround SLA.
   - Conventional Comments guidelines and linear merge strategy (Squash & Merge).

4. **[Testing Standards](testing-standards.md)** (`testing-standards.md`):
   - Testing pyramid (70% Unit, 20% API/Integration, 10% E2E UI).
   - PHPUnit conventions, AAA pattern (Arrange-Act-Assert), and >= 80% coverage mandate.
   - Codeception / Phalcon API testing with transactional database rollbacks.
   - **Playwright E2E Standards**:
     - **Mandatory PM Approval Gate**: Explicit PM confirmation required before execution.
     - **Syarat Mutlak Clean Console**: 100% clean browser console (zero `console.error`, zero `console.warn`).
   - Defect severity classification (P0-P3) and Definition of Done (DoD) quality gates.

5. **[Documentation Standards](documentation-standards.md)** (`documentation-standards.md`):
   - Diátaxis documentation framework (Tutorials, How-To Guides, Reference, Explanation).
   - OpenAPI 3.0 specification guidelines and standardized JSON response envelopes.
   - GitHub Flavored Markdown (GFM) and inline Mermaid.js diagrams.
   - **Post-UAT Documentation Mandate**:
     - Standard for Manual Guide (End-user and administrator operational manual).
     - Standard for complete Software Design Document (SDD) encompassing C4, DB ERD, APIs, and security.
   - Keep a Changelog standard and Semantic Versioning (SemVer 2.0.0).

6. **[UI & Table Standards (Zero Horizontal Scroll)](ui-table-standards.md)** (`ui-table-standards.md`):
   - Mandat mutlak Project Manager: Seluruh halaman indeks berbasis tabel bebas dari scrollbar horizontal (zero horizontal scroll).
   - Arsitektur tiga lapis: Global CSS (`base.volt`), konfigurasi default DataTables (`autoWidth: false`, `scrollX: false`, `responsive: false`), dan struktur modular view.
   - Matriks alokasi kolom statis (`.col-no`, `.col-status`, `.col-action`) vs kolom fluid responsif dengan text-wrapping (`word-break: break-word`).
   - **Standar Penanda Baris Terpilih**: 5 lapis penanda visual (pita batas kiri solid 5px, latar belakang sapphire lembut kontras tinggi, pin simbol aktif pada nomor urut, garis tepi atas-bawah, dan atribut `aria-selected="true"`).
   - Anti-patterns dan checklist verifikasi QA di browser.

7. **[Checkpoint Recovery Standards](checkpoint-recovery-standards.md)** (`checkpoint-recovery-standards.md`):
   - Protokol ketahanan mati listrik lokal: Git micro-commit (`checkpoint(<peran>): ... [skip-ci]`).
   - Pelacakan status persisten di `.agents/team/STATE.md`.
   - Prosedur auto-recovery saat sesi baru dibuka tanpa mengulang tugas yang sudah selesai.

8. **[DataTables, Filter Komprehensif, & Ekspor Minimalis (Excel & PDF)](datatable-filter-export-standards.md)** (`datatable-filter-export-standards.md`):
   - Standar baku default untuk seluruh modul indeks / tabel di aplikasi Aurora.
   - Paginasi server-side DataTables dengan proteksi token CSRF.
   - Penanda baris terpilih kontras tinggi dan toggle switch interaktif murni di kolom paling kanan tabel.
   - Modal filter komprehensif mencakup seluruh kolom di database (kode, nama, satuan/kategori dengan datalist dinamis, rentang nominal/harga, status) dan tombol Reset Filter.
   - Fitur ekspor ganda: Excel (`PhpSpreadsheet`) dan PDF (`Fpdf`) bernuansa Minimalis Eksekutif resmi Perumda Air Minum Tirta Patriot.
   - Garansi sinkronisasi data cetak 100% menghormati filter pencarian aktif via helper terpusat `buildFilterConditions()`.

9. **[Routing & URL Kanonik (Kebab-Case & Larangan Underscore)](routing-standards.md)** (`routing-standards.md`):
   - Mandat mutlak Project Manager: Seluruh routing dan segmen URL dilarang menggunakan underscore (`_`) dan wajib menggunakan dash (`-`).
   - Penegakan konsisten pada 6-titik: Anotasi Controller, link tabel `system_menu`, JavaScript `window.defaultUrl`, template Volt, Controller redirect, dan backward compatibility di Apache VirtualHost.

10. **[Variable & Multi-Layer Code Naming Standards](variable-naming-standards.md)** (`variable-naming-standards.md`):
    - Matriks pemisahan tanggung jawab penamaan variabel per layer arsitektur:
    - PHP: `camelCase` untuk variabel lokal, method, parameter, dan properti class (PSR-12/PER).
    - Database: `snake_case` untuk nama tabel dan kolom SQL.
    - JavaScript: `camelCase` untuk variabel dan fungsi, `UPPER_SNAKE_CASE` untuk konstanta.
    - HTML / DOM: `kebab-case` untuk elemen ID dan kelas CSS.

11. **[API & AJAX Unified Response Standards (English Default)](api-response-standards.md)** (`api-response-standards.md`):
    - Standar baku amplop respon JSON untuk seluruh endpoint API dan AJAX Controller dalam Bahasa Inggris.
    - Kunci baku: `success` (boolean), `error` (0/1), `message` (English string), `data` (payload), `errors` (field-level validation).
    - Status code HTTP semantik (`200`, `201`, `400`, `401`, `403`, `404`, `422`, `500`).
    - Larangan mutlak output mentah (`echo 1;`, `echo 0;`).
    - Kompatibilitas ganda (`success` dan `error`) untuk proteksi skrip frontend warisan.

12. **[Asset Performance & Zero-External Standards](asset-performance-standards.md)** (`asset-performance-standards.md`):
    - Standar mutlak zero external assets: 100% aset statis (CSS, JS, font, gambar) disajikan dari direktori lokal repositori `public/` (kebal pemadaman jaringan & air-gapped safe).
    - Self-Hosted Nunito Sans Webfont (~31 KB variable woff2) di-bundle lokal dengan fallback Native System UI (`"Nunito Sans", system-ui, ...`) untuk estetika premium asli tanpa request eksternal.
    - Pemangkasan aset berlebih: eliminasi duplikasi CSS RTL (`theme-rtl.min.css`), penjagaan null-safe pada skrip header, dan pemangkasan library berat pada halaman non-data (seperti Login).
    - Akselerasi web server: kompresi otomatis GZIP Deflate (memangkas ukuran transfer transfer hingga 65-80%) dan browser cache statis 30 hari (`max-age=2592000`).
    - Perlindungan memori backend: penonaktifan akumulasi query log in-memory secara default (hanya aktif saat `app.debug == true`).

13. **[Financial Spreadsheet & Crisp White Workspace Standards](financial-spreadsheet-standards.md)** (`financial-spreadsheet-standards.md`):
    - Standar baku antarmuka lembar kerja keuangan, matriks multi-periode, proyeksi tahunan (12 bulan), dan RKA.
    - The Executive Quarterly Folder Tabs: navigasi kuartal (Q1, Q2, Q3, Q4, Ringkasan, Semua Bulan) dengan event delegation dan persistensi `localStorage`.
    - Zero horizontal scroll guarantee pada tampilan kuartal dan ringkasan (tabel pas layar ~1.095 px s/d 1.140 px).
    - The Crisp White Theme: pembungkus `.card-proyeksi-workspace` berlatar putih bersih (`#ffffff !important`), eliminasi total warna abu-abu kusam, aksen lembut biru es (`#f0f7ff`) untuk kuartal dan ice-blue (`#eff6ff`) untuk tahunan, serta sel input monospace tanpa border dengan inset focus ring biru.
    - Dual-layer fail-safe styling: pendaftaran CSS pada `inject_style` (`<head>`) dan inline fail-safe `<style>` di dalam blok konten view.

14. **[Document Numbering & Anti-Duplicate Auto Sequence Standards](document-numbering-standards.md)** (`document-numbering-standards.md`):
    - Standar wajib penomoran otomatis/manual anti-duplikat berbasis **Opsi 1 (*Tail Resume*)** melalui `DocumentSequenceService::previewNextNumberForTable()`, `resolveDocumentNumber()` (`SELECT ... FOR UPDATE` pada sequence & tabel target berbasis `tableMaxSeq + 1`), serta `reconcileAfterDelete()` setelah penghapusan data agar penomoran melanjutkan dari data aktif terakhir di tabel tanpa melompat.
    - Kewajiban hidden flag `#no_mode` (`auto`/`manual`) pada form untuk mencegah error duplikat pada simpan konkuren antar pengguna serta auto-bump counter (`bumpSequenceIfHigher`) saat input manual berpola kanonik.

15. **[Verification & Unverify Workflow Standards](verification-workflow-standards.md)** (`verification-workflow-standards.md`):
    - Standar wajib **One-Time Verify Lock** (verifikasi hanya diizinkan saat status `PENDING`; dokumen yang sudah `TERVERIFIKASI` tidak dapat diverifikasi ulang langsung dan wajib ditolak `HTTP 422`) serta **Mandatory Unverify Gate** (`POST /unverify` dengan otorisasi `hak_unverifikasi`, penguncian `FOR UPDATE`, cek kunci transaksi hilir sebelum rollback status & nilai detail ke `PENDING`).
