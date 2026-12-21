# Alur Kerja Cepat Multi-Agent (Fast-Track 3-Role Workflow)
> **Sistem**: Aplikasi Dashboard Management Aurora  
> **Status**: Resmi Disetujui oleh Project Manager (PM)  
> **Fokus Utama**: Kecepatan Eksekusi Tinggi (*High Velocity*) tanpa Menghilangkan Kualitas & Gerbang Persetujuan

---

## 1. Ikhtisar & Rasionalisasi Perampingan

Untuk mempercepat pengerjaan fitur baru dan pemeliharaan aplikasi tanpa mengurangi keandalan sistem, struktur tim dirampingkan dari 5 peran spesialis menjadi **3 Peran Gabungan (*Consolidated Roles*)**.

Perampingan ini memangkas waktu tunggu antrean (*waiting time*) dan jeda serah terima (*handover friction*) hingga **40% – 60%**, seraya tetap mempertahankan 4 gerbang kendali mutu mutlak:
1. Klarifikasi & kesepakatan ruang lingkup di awal.
2. Izin resmi PM sebelum pengujian otomatis Playwright di browser.
3. Syarat mutlak **100% Zero Console Error & Zero Console Warning**.
4. Pengujian manual browser (*PM Manual Browser UAT*) sebelum rilis resmi.

---

## 2. Struktur 3 Peran Gabungan

```mermaid
flowchart TD
    PM["👤 Project Manager (Owner)"] -->|"Ide / Kebutuhan Fitur"| SA["1. Solution Architect\n(Technical BA + System/DB Architect)"]
    SA -->|"PRD Ringkas + DDL SQL + OpenAPI 3.0"| Dev["2. Full-Stack Engineer\n(Programmer)"]
    Dev -->|"Kode PHP Phalcon + TDD (>=80%)"| QR["3. Quality & Release Specialist\n(QA Tester + Technical Writer)"]
    
    QR -->|"Izin PM untuk Playwright"| Gate{"Izin PM?"}
    Gate -->|"Disetujui"| E2E["Playwright E2E Test\n(100% Zero Console Error/Warn)"]
    E2E -->|"Lolos Bersih"| UAT{"🛡️ Gerbang UAT PM\n(Uji Manual Browser)"}
    
    UAT -->|"Skenario A (Koreksi)"| Dev
    UAT -->|"Skenario B (Sign-Off Disetujui)"| QR_Docs["Penyusunan Instan:\nSDD 6-Pilar & User Manual Guide"]
    QR_Docs --> Release["Rilis Produksi (Done)"]
```

### Rincian Peran, Tanggung Jawab, & Penggabungan:

| Peran Gabungan | Panggilan Agent | Komposisi Peran Asal | Tanggung Jawab Utama | Dokumen Panduan |
| :--- | :--- | :--- | :--- | :--- |
| **1. Solution Architect** | `solution_architect` | **Technical BA** + **System/DB Architect** | - Melakukan wawancara cepat dengan PM.<br>- Mengunci batasan *in/out-of-scope*.<br>- **Langsung** memetakan ke DDL SQL relasional 3NF, ERD, dan kontrak OpenAPI 3.0 dalam satu tarikan nafas (tanpa jeda handover). | [`.agents/team/roles/technical-ba.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/roles/technical-ba.md)<br>[`.agents/team/roles/architect.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/roles/architect.md) |
| **2. Full-Stack Engineer** | `programmer` | **Software Engineer** | - Murni fokus pada implementasi logika bisnis PHP Phalcon.<br>- Model PHQL, Dependency Injection, Controller tipis, dan integrasi frontend React/Next.js.<br>- Pengujian mandiri TDD dengan PHPUnit (Cakupan $\ge 80\%$). | [`.agents/team/roles/programmer.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/roles/programmer.md) |
| **3. Quality & Release Specialist** | `qa_release_specialist` | **QA Tester** + **Technical Writer** | - Menjalankan pengujian otomatis fungsional API.<br>- Menjalankan Playwright E2E setelah mendapat izin PM (Wajib 100% bersih error & warning).<br>- Mendampingi PM saat UAT.<br>- **Langsung** mengonversi bukti pengujian menjadi SDD Pola 6-Pilar dan User Manual Guide pasca-sign off UAT. | [`.agents/team/roles/qa-tester.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/roles/qa-tester.md)<br>[`.agents/team/roles/technical-writer.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/roles/technical-writer.md) |

---

## 3. Pipa 4 Tahap SDLC Cepat (*Accelerated 4-Stage Pipeline*)

### Tahap 1: Wawancara Rinci & Cetak Biru Arsitektur (Solution Architect)
- **Larangan Mutlak Eksekusi Tanpa Konfirmasi**: Saat PM memerintahkan pembuatan modul baru, Solution Architect **DILARANG KERAS LANGSUNG MEMBUAT FILE ATAU MENULIS KODE TANPA PERSETUJUAN EKSPLISIT DARI PM**.
- **Aktivitas Wawancara Sangat Rinci**:
  1. Solution Architect mewawancarai PM secara sangat mendalam dan rinci untuk menggali:
     - Tujuan bisnis, batasan *in/out-of-scope*, serta alur transaksi pengguna.
     - Skema tabel database relasional (nama tabel `snake_case`, tipe data, indeks pencarian, *constraints*, dan relasi *foreign key*).
     - Aturan validasi form input dan keunikan data (*unique keys*).
     - Hak akses dan otorisasi RBAC (menu, hak input, ubah, hapus, cetak, verifikasi).
     - Antarmuka DataTables (kolom tabel, modal filter seluruh kolom, switch toggle status di paling kanan).
     - Kebutuhan cetak laporan (apakah butuh ekspor Excel/PDF, dan apakah memerlukan format tanda tangan pengesahan atau standar baku default tanpa tanda tangan).
     - Kebutuhan audit trail & rollback: Mengidentifikasi seluruh operasi ubah dan hapus untuk diintegrasikan ke audit trail otomatis dan kapabilitas rollback seketika sesuai [`.agents/team/standards/audit-rollback-standards.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/standards/audit-rollback-standards.md).
  2. Menghasilkan paket dokumen cetak biru:
     - PRD ringkas berformat Gherkin (`prd.md`).
     - Skrip DDL database SQL (`schema.sql`).
     - Kontrak OpenAPI 3.0 (`openapi.yaml`) dengan kepatuhan standar baku routing Kebab-Case (Zero Underscore).
- **Gerbang Keluar (DoD)**: PM mengonfirmasi dan menyetujui ("Proceed") rancangan arsitektur secara resmi. Barulah tugas diserahkan ke Full-Stack Engineer untuk mulai menulis kode.

### Tahap 2: Implementasi Cepat & Pengujian TDD (Full-Stack Engineer)
- **Aktivitas**:
  1. Membuat migrasi database.
  2. Menulis kode backend PHP Phalcon (Model, Service, Controller) dan frontend dengan standar baku routing Kebab-Case (tanpa underscore), penamaan variabel multi-layer (PHP `camelCase`), amplop respons API/AJAX JSON dalam bahasa Inggris (`success`, `message`, `data`, `errors`), Zero External Assets (100% aset statis dari direktori `public/` dengan Native System UI Font Stack dan kompresi GZIP), serta **pemasangan wajib `LoggableModelTrait`** pada setiap model bisnis untuk pencatatan dirty delta dan kapabilitas rollback seketika.
  3. Menerapkan TDD (Red-Green-Refactor) dan memastikan PHPUnit coverage $\ge 80\%$.
  4. Deploy ke lingkungan Staging/Sandbox.
- **Gerbang Keluar (DoD)**: Seluruh unit test lulus, aplikasi aktif di Staging, diserahkan ke Quality & Release Specialist.

### Tahap 3: Pengujian Kualitas, Izin Playwright & UAT PM (Quality & Release Specialist + PM)
- **Aktivitas**:
  1. Quality & Release Specialist menjalankan test suite API otomatis, memvalidasi kepatuhan Zero Underscore pada seluruh endpoint URL, memeriksa kepatuhan Zero External Assets dan header kompresi GZIP, serta **memvalidasi fungsionalitas perekaman audit trail dan keberhasilan rollback data**.
  2. **GERBANG IZIN**: Meminta konfirmasi tertulis dari PM untuk menjalankan Playwright E2E.
  3. Menjalankan Playwright E2E dengan syarat mutlak: **0 console.error dan 0 console.warn**.
  4. Menyerahkan kredensial uji kepada PM untuk **PM Manual Browser UAT**.
- **Percabangan UAT**:
  - *Skenario A (Ada Koreksi)*: Dikembalikan ke Engineer untuk perbaikan cepat.
  - *Skenario B (Sign-Off Disetujui)*: PM memberikan persetujuan resmi.

### Tahap 4: Pencatatan Registri, Dokumentasi On-Demand & Rilis Produksi (Quality & Release Specialist)
- **Aktivitas**:
  1. Begitu Skenario B disetujui, Quality & Release Specialist **langsung mencatat modul** ke dalam [`.agents/team/DOCUMENTATION_REGISTRY.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/DOCUMENTATION_REGISTRY.md) dengan status `Manual Guide: PENDING` dan `SDD: PENDING`.
  2. **Kebijakan Akselerasi Development**: Penyusunan dokumen final SDD dan User Manual Guide **HANYA dikerjakan jika ada perintah langsung dari PM**. Tanpa perintah ini, pengerjaan dokumen ditangguhkan agar tim dapat langsung beralih ke modul berikutnya tanpa jeda.
  3. **Jika Ada Perintah PM**: Saat PM memberikan instruksi: *"Susun SDD & Manual Guide untuk modul [X]"*, Quality & Release Specialist menyusun:
     - **Software Design Document (SDD)** lengkap dengan standar A4, Cover Minimalis Eksekutif, dan Pola 6-Pilar.
     - **User Manual Guide** berorientasi persona pengguna.
     - **Penyimpanan Terpusat di Luar Repo**: Seluruh berkas disimpan terpusat di `docs/projects/<nama-proyek>/` (bukan di repositori aplikasi) agar repositori aplikasi tetap steril dan murni 100% kode sumber.
     - Memperbarui status di `DOCUMENTATION_REGISTRY.md` menjadi `COMPLETED`.
  4. PM dan tim mengeksekusi perilisan resmi ke lingkungan produksi.

---

## 4. Matriks Disiplin Ketahanan Bencana (Zero Data Loss)
Dalam mode 3-peran ini, **aturan ketahanan mati listrik tetap wajib dijalankan**:
- Setiap peran melakukan micro-commit lokal: `checkpoint(<peran>): <deskripsi> [skip-ci]`.
- Status tugas diperbarui real-time di [`.agents/team/STATE.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/STATE.md).
- Jika terjadi pemadaman mendadak, pemulihan mandiri dilakukan langsung dari item bertanda `[>]`.
