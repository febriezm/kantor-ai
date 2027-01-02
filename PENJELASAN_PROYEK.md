# Penjelasan Lengkap Proyek **Kantor AI 3D** (`dev-kantor-ai`)

Dokumentasi teknis ini merangkum arsitektur frontend **React 19 + TypeScript + Vite + Three.js** dan backend **Node.js Worker + SQLite WAL**, alur data, integrasi **Amora**, **HTTP MCP DB Read-Only**, **eksekutor AI multi-provider** (Antigravity CLI + OpenAI/Anthropic Native Agent), **observability Rustrak + rrweb-hub**, **notifikasi Email SMTP & Bot Telegram 2-arah**, hingga sistem **Mode CEO 3D** dan **17 gaya visual 3D** pada proyek **Kantor AI 3D** (**PT Aurora Tekno Global** — *Maintenance Aplikasi PDAM Tirta Sukapura*).

---

## 1. Gambaran Umum Proyek

**Kantor AI 3D** menggabungkan visualisasi kantor isometrik 3D berkinerja ringan (lengkap dengan **Mode CEO 3D** interaktif) dengan orkestrator pekerjaan rekayasa perangkat lunak berbasis AI multi-agen pada **2 Lantai** (`22m × 17m` / `374 m²` per lantai):

- **Lantai 1 — Divisi Aplikasi Inventori (`SIMENTOR`, `db_inventori_sukapura`)**: 5 agen spesialis (`PM`, `Anomali`, `Developer`, `Tester`, `Technical Writer`).
- **Lantai 2 — Divisi Aplikasi Akuntansi (`AKSARA`, `db_akuntansi_sukapura`)**: 5 agen spesialis (`PM Akuntansi`, `Anomali Akuntansi`, `Dev Akuntansi`, `Tester Akuntansi`, `Tech Writer Akuntansi`).
- **Visualisasi 3D Tanpa Aset Eksternal**: Seluruh bangunan, furnitur, tangga eksterior, dan karakter agen dibangun dari geometri primitif Three.js (`BoxGeometry`, `SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`) + tekstur kanvas 2D dalam **17 gaya visual 3D** dengan animasi, kolisi solid, dan ekspresi aktivitas aktor.
- **Mode CEO 3D & Interaksi Aktor**: CEO dapat masuk langsung ke dalam gedung 3D (Third-Person / First-Person), berjalan lintas lantai lewat tangga tanpa menembus furnitur/aktor, duduk di seluruh meja/kursi, serta berinteraksi dan berdialog dengan setiap aktor lewat antarmuka bergaya *Harvest Moon*.
- **Orkestrasi Task, Wajib Query SQL DB & Git Worktree End-to-End**:
  - Sinkronisasi otomatis tiket Amora tiap 5 detik (task baru, penghapusan, maupun **edit judul/deskripsi/jenis/deadline/kategori/checklist/status/lantai**).
  - Kanban Board 4 kolom (`To Do`, `In Progress`, `Review / QA`, `Done`), ekstraksi lampiran dokumen (`PDF`, `DOCX`, `XLSX`, teks/gambar), eksekusi kode pada worktree/branch Git terisolasi (`feat/amr-...`), Auto-QA (`php -l`, `node --check`, DB Write Guard), pelaporan diff + `Push Branch` per lantai.
  - **Wajib SQL Eksekusi Manual (`dbQuery`)**: task yang menyentuh database wajib melampirkan query MySQL siap *copy-paste* (termasuk `INSERT INTO system_menu` & `system_menu_otorisasi` bila membuat module baru), ditampilkan dengan tombol **Salin Query**.
  - **Revisi / Prompt Lanjutan**: task yang sudah berstatus `Done` tetap dapat diberi prompt baru dari **Maintenance PDAM** maupun tombol **Revisi** di Kanban tanpa mengulang dari nol.
  - **Observability Rustrak, Audit Anomali `09:00 WIB`, Email SMTP & Bot Telegram 2-Arah**: integrasi isu error Rustrak + ringkasan rekaman `rrweb-hub`, audit anomali terjadwal, push email HTML & notifikasi/perintah interaktif Telegram.

---

## 2. Teknologi & Dependensi (`package.json`)

| Komponen | Paket / Versi | Peran |
|---|---|---|
| **UI Framework** | `react` & `react-dom` (`^19.3.0`) | Antarmuka HUD, modal Kanban/Setting/Diff/Komentar/SQL/Revisi, Chat Bot AI, AuthGate, Floating Toast, & dialog CEO. |
| **3D Engine** | `three` (`0.170.0`) + `@types/three` | Rendering WebGL `OrthographicCamera` / kamera Mode CEO, pencahayaan siang/malam, klik interaktif papan 3D, & proyeksi koordinat. |
| **Build Tool & Test Loader** | `vite` (`^8.3.1`), `@vitejs/plugin-react` (`^6.1.1`) | Dev server (`localhost:5173`), bundling produksi (`dist/`), dan `runnerImport` pada pengujian Node.js. |
| **Bahasa** | `typescript` (`^7.0.2`) | Type-checking ketat (`tsc -b`, `strict: true`). |
| **Parser Dokumen & Email** | `mammoth` (`^1.13.1`), `unpdf` (`^3.1.0`), `xlsx` (`^0.18.5`), `nodemailer` (`^11.1.0`) | Ekstraksi teks lampiran Word/PDF/Excel untuk konteks agen AI & Chat Bot, serta pengiriman email SMTP. |
| **Backend & Database** | Node.js HTTP server (`server/index.mjs`) + `node:sqlite` (WAL) | REST API/SSE worker, penyimpanan persisten SQLite WAL, enkripsi `AES-256-GCM`, MCP client, Bot Telegram, Rustrak, & runner AI multi-provider. |
| **Testing & Perekam Video** | `node:assert/strict`, Chrome CDP, `ffmpeg` | Pengujian otomatis **`35` skenario** (`scripts/test.mjs`) dan perekaman MP4 (`scripts/rekam.mjs`). |

---

## 3. Struktur Berkas Proyek

```text
dev-kantor-ai/
├── index.html                        # HTML utama + font Plus Jakarta Sans
├── package.json                      # Skrip npm (start, dev, worker, build, test, rekam)
├── .env.example                      # Template variabel lingkungan (.env di-gitignore)
├── tsconfig.json                     # Konfigurasi TypeScript ketat
├── vite.config.ts                    # Konfigurasi Vite + proxy API worker
├── AGENTS.md / CLAUDE.md / GEMINI.md # Aturan kolaborasi agen AI pada repositori
├── README.md                         # Panduan ringkas penggunaan & arsitektur fitur
├── PENJELASAN_PROYEK.md              # Dokumentasi teknis lengkap proyek ini
├── knowledge/                        # Basis pengetahuan standar kode & DB per aplikasi
│   ├── README.md
│   ├── inventori.md
│   └── akuntansi.md
├── scripts/
│   ├── start-all.mjs                 # Menjalankan frontend Vite + backend worker bersamaan
│   ├── test.mjs                      # 35 unit & integration test (office, workflow, SQL DB, Rustrak, Providers, Telegram, mailer)
│   └── rekam.mjs                     # Perekam video MP4 frame-by-frame via Chrome CDP + FFmpeg
├── server/                           # Backend Worker Node.js (PORT 3001)
│   ├── index.mjs                     # Router HTTP API, SSE streaming, scheduler 09:00 WIB, auto-sync Amora/Rustrak, & Telegram poller
│   ├── env.mjs                       # Pemuat .env + reload dinamis MCP/worker env
│   ├── storage.mjs                   # Database SQLite WAL (`server/kantor-ai.db`) untuk state, logs, secrets, metrics
│   ├── store.mjs                     # Inisialisasi state workflow & helper migrasi store
│   ├── security.mjs                  # Enkripsi AES-256-GCM, autentikasi sesi AuthGate, & kunci akses per lantai
│   ├── amora.mjs                     # Integrasi REST API Amora (JWT per lantai + Write-Back) & MCP fallback (`vw_tasks`)
│   ├── mcp.mjs                       # Klien HTTP MCP DB Read-Only (Inventori & Akuntansi) + parser tabular SP anomali
│   ├── attachments.mjs               # Manajemen upload/unduh & ekstraksi teks PDF/DOCX/XLSX/gambar lampiran task & chat
│   ├── chat.mjs                      # Backend Chat Bot Agen AI general-purpose + konteks live Kantor AI & action command
│   ├── executor.mjs                  # Runner Antigravity CLI & Native Agent, Fast-Track, wajib dbQuery/system_menu, & stream-json parser
│   ├── openai-agent.mjs              # Native coding agent OpenAI-Compatible & Anthropic Messages (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`)
│   ├── providers.mjs                 # Backend Providers Manager: probe `/models`, test chat, custom headers/extra_body, paste import, health monitor
│   ├── repo-tools.mjs                # Manajemen Git worktree/branch (`feat/amr-...`), deteksi Model/Controller/SQL baru, diff, push branch, & cleanup
│   ├── accounts.mjs                  # Pool multi-akun Google OAuth/API endpoint & auto-swap saat limit/429
│   ├── ai-settings.mjs               # Konfigurasi model AI, quota, limit harian, override role/lantai, & metrik penggunaan token
│   ├── mailer.mjs                    # Layanan SMTP `nodemailer` untuk email Anomali 09:00 WIB & Task Selesai (termasuk blok SQL)
│   ├── notifications.mjs             # Antrean notifikasi real-time task baru Amora per lantai
│   ├── rustrak.mjs                   # Integrasi observability Rustrak + rrweb-hub (REST/MCP, ringkasan replay <= 60 baris, korelasi request_id)
│   ├── telegram.mjs                  # Layanan Bot Telegram 2-arah (alert per lantai/global, tombol inline, & perintah interaktif)
│   ├── knowledge.mjs                 # Pembaca file `knowledge/*.md` untuk konteks eksekusi AI
│   ├── skills.mjs                    # Manajemen & sinkronisasi skill agen AI (`SKILL.md`)
│   ├── process-tools.mjs             # Utilitas proses anak & kontrol lifecycle eksekutor
│   └── vite-api.mjs / vite-api.d.mts # Integrasi API lokal saat mode dev Vite
└── src/
    ├── main.tsx                      # Entry point ReactDOM & stylesheet utama
    ├── config.ts                     # Konfigurasi kantor, 4 zona ruangan, 10 agen (Lt. 1 & 2), jadwal, babak timelapse
    ├── laporan.json                  # Data ringkasan laporan agen untuk overlay 3D & Mission Board
    ├── office.ts                     # Logika murni jadwal WIB, `idleAt`, `lapseAt`, `officeDesks`, `missionBoard`
    ├── workflow.ts                   # State machine 10 langkah, Kanban 4 kolom, validator SQL DB & module baru, sync edit Amora, formatter WIB
    ├── actorExpressions.ts           # Status ekspresi & reaksi interaktif aktor (bekerja, menyemangati di game lounge, error/siap)
    ├── ceoWalk.ts                    # Navigasi Mode CEO 3D, kolisi furnitur/aktor solid, kursi duduk, & pathfinding lantai 1–2
    ├── HarvestMoonDialog.tsx         # Modal dialog interaksi langsung CEO ↔ Aktor di scene 3D beserta quick-prompts & potret
    ├── AiChatWidget.tsx              # Widget Chat Bot Agen AI melayang (custom system prompt, temperature, regenerate, upload file & preview gambar)
    ├── App.tsx                       # Orkestrator UI utama, HUD, Mode CEO, pemilih lantai/gaya, Mission Board, Anomali, & modal trigger
    ├── AuthGate.tsx                  # Layar login sesi (VPS publik) & verifikasi Key akses per lantai
    ├── SimPanel.tsx                  # Panel samping kanan "Maintenance PDAM" (eksekusi, terminal log, Rustrak replay, SQL Card, & Revisi)
    ├── KanbanModal.tsx               # Modal besar Kanban Board 4 kolom + modal Komentar Amora + modal Query SQL + modal Revisi
    ├── CreateTaskModal.tsx           # Modal form "+ Buat Task Baru" + editor deskripsi, checklist, & lampiran
    ├── DiffModal.tsx                 # Modal review diff kode per file, kartu Query SQL, `Push Branch`, & `Hapus Worktree`
    ├── SqlQueryCard.tsx              # Kartu terpadu penampil SQL siap *copy-paste* dengan tombol **Salin Query** & **Tandai Selesai**
    ├── AiSettingCard.tsx             # Modal besar "Setting Kantor AI" 5 tab (`AI & Token`, `Providers`, `Koneksi`, `Skills`, `Knowledge`)
    ├── ProvidersTab.tsx              # Tab `Providers` (manajemen endpoint custom OpenAI/Anthropic, test model, & role/lantai override)
    ├── TelegramSettingCard.tsx       # Kartu konfigurasi Bot Telegram per lantai & Global di tab `Koneksi`
    ├── SkillsTab.tsx                 # Konten tab `Skills` di dalam modal Setting
    ├── AmoraTaskAlerts.tsx           # Komponen notifikasi lonceng + toast alert + Setup Awal Wajib per lantai + suara ping
    ├── amoraAlerts.ts                # Logika filter notifikasi, status baca/clear, dan Web Audio ping
    ├── setupChecklist.ts             # Evaluasi kelengkapan pengaturan awal wajib per lantai (Worker, Amora, Git, MCP, Email)
    ├── ToastContext.tsx              # Sistem global floating toast pojok kanan atas (auto-dismiss & pause on hover)
    ├── ConfirmDialog.tsx             # Dialog konfirmasi seragam untuk Reset, Delete, & Clear
    ├── AutoNotice.tsx                # Komponen banner/toast pemberitahuan otomatis
    ├── Icons.tsx                     # Pustaka ikon SVG terpusat seragam (`AppIcon` & `IconLabel`)
    ├── reportPrint.ts                # Utilitas pratinjau/cetak laporan teknis ke PDF (termasuk blok SQL)
    ├── OfficeScene.tsx               # Mesin scene 3D Three.js 2 lantai, tangga eksterior, Mode CEO, kamera First/Third-Person, & papan Kanban 3D
    ├── styles.css                    # Styling terpadu (skala tipografi H1–H3, theme Hologram, malam, Mode CEO, & responsif multi-resolusi)
    └── gaya/                         # Sistem 17 gaya visual 3D
        ├── tipe.ts                   # Interface InfoGaya & PembangunGaya
        ├── daftar.ts                 # Metadata 17 gaya ringan untuk UI pemilih gaya
        ├── alat.ts                   # Helper `buatKit()`, `Pelacak`, geometri primitif & tekstur kanvas
        ├── index.ts                  # Registry `PEMBANGUN` & `buatKitGaya()`
        ├── kakilima.ts               # Modul bersama gaya angkringan, pecellele, dan bakso
        └── <17 berkas gaya>.ts       # Implementasi masing-masing gaya visual 3D
```

---

## 4. Penjelasan Modul Frontend (`src/`)

### 4.1. Konfigurasi, Logika Kantor & Mode CEO 3D (`src/config.ts`, `src/office.ts`, `src/ceoWalk.ts`, `src/actorExpressions.ts`)
- **`src/config.ts` & `src/office.ts`**: mendefinisikan identitas kantor (`PT Aurora Tekno Global`), 4 zona ruangan seluas `22m × 17m` per lantai, 10 agen (**Lantai 1 `inventori`** & **Lantai 2 `akuntansi`**), jadwal WIB, `idleAt`, `lapseAt`, `officeDesks`, `missionBoard`, dan 4 babak timelapse (`30 detik`).
- **`src/ceoWalk.ts` & `src/HarvestMoonDialog.tsx`**: mengatur gerakan karakter CEO di Lantai 1 & Lantai 2 melalui tangga penghubung, deteksi kolisi benda solid/meja/kursi/aktor agar tidak tembus, daftar kursi duduk (`buildAllCeoSeats`, `stepOutOfSeat`), serta dialog interaksi berhadapan langsung dengan aktor (`E`).
- **`src/actorExpressions.ts`**: mengelola ekspresi dan reaksi interaktif aktor saat bekerja maupun saat beraktivitas di area santai kedua lantai.

### 4.2. Workflow Engine, Wajib SQL DB & Sinkronisasi Amora (`src/workflow.ts`)
- **State Machine 10 Langkah (`STAGE_INFO`)**:
  `intake_pm` → `pm_clarify` → `mapping_pm` → `dev_work` → `qa_test` (dapat looping ke `qa_rework`) → `tech_doc` → `pm_approve` → `done`.
- **Kanban 4 Kolom (`KANBAN_COLUMNS`)**: memetakan stage ke kolom `todo`, `in_progress`, `review_qa`, dan `done` (`ticketKanbanColumn`, `moveTicketStage`).
- **Validasi Wajib Query SQL & Module Baru**:
  - `looksLikeSqlStatements`, `normalizeSqlQuery`, `extractSqlFromText`, `hasSystemMenuAndAuthSql`, dan `detectDbMigrationNeed` memastikan setiap task terkait database melampirkan query SQL lengkap di `dbQuery`, dan setiap task pembuatan **module baru** menyertakan `INSERT INTO system_menu` & `INSERT INTO system_menu_otorisasi`.
- **Revisi Setelah Selesai (`clarifyTicket`)**: task `done` dapat menerima prompt lanjutan (`kind: 'followup'`) yang membuka kembali task ke `intake_pm` sambil tetap mempertahankan branch Git, laporan sebelumnya, dan `dbQuery`.
- **Sinkronisasi Penuh Perubahan Amora (`syncTicketChecklist`)**: memperbarui seluruh perubahan dari aplikasi Amora pada task yang sudah masuk (`title` + sambungan `originalTitle`/`clarifications`, `description`, `kind`, `pdam`, `appKey`, `startDate`, `deadline`, `epic`, `categories`, `assignees`, `watchers`, `reporter`, `checklist`, `attachments`, `amoraComments`, serta `stage`) tanpa menduplikasi kartu dan tetap melindungi eksekusi yang sedang berjalan.
- **Standar Waktu Indonesia (`Asia/Jakarta`)**: seluruh tanggal, waktu task, audit anomali, dan timestamp komentar memakai formatter WIB (`formatJakartaDateTime`, `formatJakartaCommentDateTime`, `formatIndoDateInput`).

### 4.3. Antarmuka Pengguna, SQL Card, Chat Bot & Setting (`src/App.tsx` + Komponen UI)
- **Kanban Board (`KanbanModal.tsx`)**: filter lantai, pencarian, pengurutan, form `+ Buat Task`, modal Komentar chat Amora (dengan upload/preview lampiran), modal **SQL** (untuk menyalin query DB & konfirmasi `Tandai Selesai`), tombol **Diff**, dan tombol **Revisi** pada kolom `Done`.
- **Maintenance PDAM, SQL & Diff (`SimPanel.tsx`, `DiffModal.tsx`, `SqlQueryCard.tsx`, `reportPrint.ts`)**: streaming log eksekusi AI, panel detail isu & replay Rustrak, kartu `SqlQueryCard` siap *copy-paste*, form **Revisi / Tambah Prompt Lanjutan** pada task selesai, cetak PDF laporan, `Push Branch`, dan `Hapus Worktree`.
- **Chat Bot Agen AI (`AiChatWidget.tsx`)**: widget obrolan global dengan *Custom System Prompt*, kontrol variasi/temperature (`Terukur`, `Seimbang`, `Kreatif`), tombol `Regenerate` & `Copy`, upload file (dengan preview gambar & pembersihan otomatis saat hapus riwayat), serta dukungan memicu aksi/menu Kantor AI langsung dari prompt.
- **Setting Modal 5 Tab (`AiSettingCard.tsx`, `ProvidersTab.tsx`, `TelegramSettingCard.tsx`, `SkillsTab.tsx`)**:
  - `AI & Token`: login OAuth Google Antigravity, pool multi-akun & auto-swap 429, model & Fast-Track, sisa kuota, dan pengeluaran token.
  - `Providers`: kelola endpoint API eksternal (`OpenAI Chat Completions`, `Responses`, `Anthropic Messages`), probe model, test chat, paste import cURL/JSON, health monitor berkala, serta override akun/model per lantai & per role.
  - `Koneksi`: ringkasan Setup Awal Wajib, konfigurasi **Penerima Email & Server SMTP**, **Bot Telegram**, **Rustrak + rrweb-hub**, **Amora (JWT Token Lantai 1 & 2)**, dan **Git Push per Lantai**.
  - `Skills` & `Knowledge`: pengelolaan skill agen (`SKILL.md`), uji koneksi terpadu (MCP DB, Amora, Rustrak, Skills), serta panduan pengguna.
- **Notifikasi & Tema (`ToastContext.tsx`, `AmoraTaskAlerts.tsx`, `Icons.tsx`, `styles.css`)**: global floating toast pojok kanan atas, lonceng notifikasi + Setup Awal Wajib per lantai + ping audio/desktop, ikon SVG terpusat, skala tipografi standar, tema Hologram & malam, serta responsif lintas desktop/tablet/mobile.

---

## 5. Penjelasan Backend Worker & Integrasi (`server/`)

- **Database SQLite WAL & Keamanan (`storage.mjs`, `security.mjs`)**: menyimpan state workflow, metrik token, histori email, dan konfigurasi terenkripsi **AES-256-GCM** (JWT Amora, Git credentials, SMTP pass, API key provider, token Rustrak & Bot Telegram) di `server/kantor-ai.db`, lengkap dengan sesi `AuthGate` dan **Key akses per lantai**.
- **Eksekutor Multi-Provider (`executor.mjs`, `openai-agent.mjs`, `providers.mjs`, `accounts.mjs`, `repo-tools.mjs`)**:
  - Mendukung Google Antigravity CLI maupun native coding agent HTTP (`OpenAI-Compatible` & `Anthropic Messages`) di dalam Git worktree terisolasi (`feat/amr-...`), Fast-Track task ringan, dan Auto-QA.
  - `inspectTicketDbDiffHints` memeriksa file `.sql`, `*Model.php` baru, dan `Controller.php` baru; `POST /api/advance` menolak penyelesaian `done` (`400`) jika task DB tidak melampirkan `dbQuery` atau module baru belum menyertakan `system_menu` & `system_menu_otorisasi`.
- **Integrasi Amora (`amora.mjs`) & Auto-Sync (`index.mjs`)**: mode `rest` (JWT terpisah Lt. 1 & 2) + fallback `mcp` (`vw_tasks`), auto-sync tiap 5 detik (import baru, sinkronisasi hasil edit dari Amora, hapus task yang dihapus di Amora, & write-back komentar/checklist/status + blok SQL).
- **Observability Rustrak + rrweb-hub (`rustrak.mjs`)**: menerima webhook (`POST /api/rustrak/webhook`) atau polling berkala per lantai, meringkas replay `.json.gz` secara lokal maksimal 60 baris dengan penyensoran kredensial, mengkorelasikan `request_id`, dan membuat tiket investigasi `Anomali → PM`.
- **Bot Telegram 2-Arah (`telegram.mjs`) & Email SMTP (`mailer.mjs`)**:
  - Bot Telegram mengirim alert HTML ber-tombol inline dan menerima perintah interaktif (`/status`, `/tasks`, `/exec`, `/stop`, `/anomali`, `/rustrak`, `/jawab`, serta balasan langsung pesan klarifikasi PM).
  - Email `nodemailer` mengirim laporan **Temuan Anomali `09:00` WIB** dan **Task Selesai** (termasuk blok Query SQL manual bila ada) ke penerima Global/per lantai dengan tautan ke `APP_PUBLIC_URL`.

---

## 6. Pengujian & Perekaman Video (`scripts/`)

### 6.1. Pengujian Unit & Integrasi (`scripts/test.mjs`)
Dijalankan lewat `npm test` (**`35 tes lulus`**), mencakup:
1. Logika kantor (`office.ts`), jadwal WIB, timelapse 4 babak, `17` gaya visual, serta navigasi/kolisi solid Mode CEO (`ceoWalk.ts`).
2. Alur Maintenance PDAM 10 langkah, Kanban 4 kolom, kunci akses per lantai, serta fitur revisi lanjutan setelah task `done`.
3. Wajib `dbQuery` SQL untuk task DB, wajib `INSERT INTO system_menu` & `system_menu_otorisasi` untuk module baru, serta penyertaan blok SQL di email selesai.
4. Auto-sync Amora (import baru, **sinkronisasi seluruh perubahan saat task diedit di Amora**, auto-prune task terhapus, write-back), audit anomali `09:00 WIB`, & email SMTP.
5. Providers Manager + OpenAI/Anthropic agent, observability Rustrak + ringkasan `rrweb-hub`, & Bot Telegram 2-arah.

### 6.2. Perekam Video MP4 (`scripts/rekam.mjs`)
Dijalankan dengan `npm run rekam -- out.mp4` saat `npm run dev` aktif: memanfaatkan headless Chrome CDP (`window.__koFrame`) dan `ffmpeg` (`libx264`, `yuv420p`) untuk menghasilkan video timelapse deterministik tanpa dropping frame.

---

## 7. Ringkasan Perintah

| Perintah | Fungsi |
|---|---|
| `npm install` | Memasang seluruh dependensi proyek. |
| `npm start` | Menjalankan frontend (`:5173`) dan backend worker (`:3001`) secara bersamaan. |
| `npm run dev` | Menjalankan frontend Vite saja (`http://localhost:5173`). |
| `npm run worker` | Menjalankan backend worker Node.js saja (`server/index.mjs`). |
| `npm test` | Menjalankan `35` unit & integration test (`scripts/test.mjs`). |
| `npm run build` | Melakukan pengecekan TypeScript `tsc -b` dan build produksi ke `dist/`. |
| `npm run rekam -- out.mp4` | Merekam simulasi timelapse ke format video MP4. |
