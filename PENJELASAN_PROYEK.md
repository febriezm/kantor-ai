# Penjelasan Lengkap Proyek **Kantor AI 3D** (`dev-kantor-ai`)

Dokumentasi teknis ini merangkum arsitektur frontend **React 19 + TypeScript + Vite + Three.js** dan backend **Node.js Worker + SQLite WAL**, alur data, integrasi **Amora**, **HTTP MCP DB**, **eksekutor AI CLI**, **notifikasi real-time & email SMTP**, hingga sistem **17 gaya visual 3D** pada proyek **Kantor AI 3D** (**PT Aurora Tekno Global** — *Maintenance Aplikasi PDAM Tirta Sukapura*).

---

## 1. Gambaran Umum Proyek

**Kantor AI 3D** menggabungkan visualisasi kantor isometrik 3D berkinerja ringan dengan orkestrator pekerjaan rekayasa perangkat lunak berbasis AI multi-agen pada **2 Lantai** (`22m × 17m` / `374 m²` per lantai):

- **Lantai 1 — Divisi Aplikasi Inventori (`db_inventori_sukapura`)**: 5 agen spesialis (`PM`, `Anomali`, `Developer`, `Tester`, `Technical Writer`).
- **Lantai 2 — Divisi Aplikasi Akuntansi (`db_akuntansi_sukapura`)**: 5 agen spesialis (`PM Akuntansi`, `Anomali Akuntansi`, `Dev Akuntansi`, `Tester Akuntansi`, `Tech Writer Akuntansi`).
- **Visualisasi 3D Tanpa Aset Eksternal**: Seluruh bangunan, furnitur, dan karakter agen dibangun dari geometri primitif Three.js (`BoxGeometry`, `SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`) + tekstur kanvas 2D dalam **17 gaya visual 3D**.
- **Orkestrasi Task & Git Worktree End-to-End**: Sinkronisasi otomatis tiket Amora, Kanban Board 4 kolom (`To Do`, `In Progress`, `Review / QA`, `Done`), ekstraksi lampiran dokumen (`PDF`, `DOCX`, `XLSX`, teks/gambar), eksekusi kode pada worktree/branch Git terisolasi (`feat/amr-...`), QA otomatis, pelaporan diff + push branch per lantai, hingga audit anomali terjadwal (`09:00` WIB) dan notifikasi email SMTP.

---

## 2. Teknologi & Dependensi (`package.json`)

| Komponen | Paket / Versi | Peran |
|---|---|---|
| **UI Framework** | `react` & `react-dom` (`^19.3.0`) | Antarmuka HUD, modal Kanban/Setting/Diff/Komentar, Login AuthGate, notifikasi, dan overlay label 2D. |
| **3D Engine** | `three` (`0.170.0`) + `@types/three` | Rendering WebGL `OrthographicCamera`, pencahayaan siang/malam, klik interaktif papan 3D, dan proyeksi koordinat ke HTML overlay. |
| **Build Tool & Test Loader** | `vite` (`^8.3.1`), `@vitejs/plugin-react` (`^6.1.1`) | Dev server (`localhost:5173`), bundling produksi (`dist/`), dan `runnerImport` pada pengujian Node.js. |
| **Bahasa** | `typescript` (`^7.0.2`) | Type-checking ketat (`tsc -b`, `strict: true`). |
| **Parser Dokumen & Email** | `mammoth` (`^1.13.1`), `unpdf` (`^3.1.0`), `xlsx` (`^0.18.5`), `nodemailer` (`^11.1.0`) | Membaca lampiran task Word/PDF/Excel untuk konteks agen AI dan mengirim laporan email via SMTP. |
| **Backend & Database** | Node.js HTTP server (`server/index.mjs`) + `node:sqlite` (WAL) | REST API/SSE worker, penyimpanan persisten SQLite WAL, enkripsi `AES-256-GCM`, MCP client, dan runner CLI. |
| **Testing & Perekam Video** | `node:assert/strict`, Chrome CDP, `ffmpeg` | Pengujian otomatis 24 skenario (`scripts/test.mjs`) dan perekaman MP4 (`scripts/rekam.mjs`). |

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
│   ├── test.mjs                      # 24 unit & integration test (office, workflow, API, mailer, AI)
│   └── rekam.mjs                     # Perekam video MP4 frame-by-frame via Chrome CDP + FFmpeg
├── server/                           # Backend Worker Node.js (PORT 3001)
│   ├── index.mjs                     # Router HTTP API, SSE streaming, scheduler 09:00 WIB & auto-sync 5 detik
│   ├── env.mjs                       # Pemuat .env + reload dinamis MCP/worker env
│   ├── storage.mjs                   # Database SQLite WAL (`server/kantor-ai.db`) untuk state, logs, secrets, metrics
│   ├── store.mjs                     # Inisialisasi state workflow & helper migrasi store
│   ├── security.mjs                  # Enkripsi AES-256-GCM, autentikasi sesi AuthGate, & kunci akses per lantai
│   ├── amora.mjs                     # Integrasi REST API Amora (JWT per lantai + Write-Back) & MCP fallback (`vw_tasks`)
│   ├── mcp.mjs                       # Klien HTTP MCP DB Read-Only (Inventori & Akuntansi) + parser tabular SP anomali
│   ├── attachments.mjs               # Manajemen upload/unduh & ekstraksi teks PDF/DOCX/XLSX/gambar lampiran task
│   ├── executor.mjs                  # Runner Antigravity CLI, Fast-Track task ringan, auto-QA, & stream-json parser
│   ├── repo-tools.mjs                # Manajemen Git worktree/branch (`feat/amr-...`), diff, push branch, & cleanup
│   ├── accounts.mjs                  # Pool multi-akun Google OAuth & auto-swap saat limit/429
│   ├── ai-settings.mjs               # Konfigurasi model AI, quota, limit harian, dan metrik penggunaan token
│   ├── mailer.mjs                    # Layanan SMTP `nodemailer` untuk email Anomali 09:00 WIB & Task Selesai
│   ├── notifications.mjs             # Antrean notifikasi real-time task baru Amora per lantai
│   ├── knowledge.mjs                 # Pembaca file `knowledge/*.md` untuk konteks eksekusi AI
│   ├── skills.mjs                    # Manajemen & sinkronisasi skill agen AI (`SKILL.md`)
│   ├── process-tools.mjs             # Utilitas proses anak & kontrol lifecycle eksekutor
│   └── vite-api.mjs / vite-api.d.mts # Integrasi API lokal saat mode dev Vite
└── src/
    ├── main.tsx                      # Entry point ReactDOM & stylesheet utama
    ├── config.ts                     # Konfigurasi kantor, 4 zona ruangan, 10 agen (Lt. 1 & 2), jadwal, babak timelapse
    ├── laporan.json                  # Data ringkasan laporan agen untuk overlay 3D & Mission Board
    ├── office.ts                     # Logika murni jadwal WIB, `idleAt`, `lapseAt`, `officeDesks`, `missionBoard`
    ├── workflow.ts                   # State machine 10 langkah, Kanban 4 kolom, formatter Jakarta WIB, anomali & merge state
    ├── actorExpressions.ts           # Status ekspresi wajah/monitor aktor (bekerja, struggle/error, siap)
    ├── App.tsx                       # Orkestrator UI utama, HUD, pemilih lantai/gaya, Mission Board, Anomali, & modal trigger
    ├── AuthGate.tsx                  # Layar login sesi (VPS publik) & verifikasi Key akses per lantai
    ├── SimPanel.tsx                  # Panel samping kanan "Maintenance PDAM" (alur kerja, eksekusi AI, terminal log)
    ├── KanbanModal.tsx               # Modal besar Kanban Board 4 kolom + modal chat komentar Amora
    ├── CreateTaskModal.tsx           # Modal form "+ Buat Task Baru" + editor deskripsi, checklist, & lampiran
    ├── DiffModal.tsx                 # Modal review perubahan kode, Push Branch ke origin, & Hapus Worktree
    ├── AiSettingCard.tsx             # Modal besar "Setting Kantor AI" (4 tab: AI & Token, Koneksi, Skills, Knowledge)
    ├── SkillsTab.tsx                 # Konten tab Skills di dalam modal Setting
    ├── AmoraTaskAlerts.tsx           # Komponen notifikasi lonceng + toast alert + ping suara & Desktop Notification
    ├── amoraAlerts.ts                # Logika filter notifikasi, status baca/clear, dan Web Audio ping
    ├── ConfirmDialog.tsx             # Dialog konfirmasi seragam untuk Reset, Delete, & Clear
    ├── AutoNotice.tsx                # Banner pemberitahuan otomatis dengan timer tutup
    ├── reportPrint.ts                # Utilitas pratinjau/cetak laporan task
    ├── OfficeScene.tsx               # Mesin scene 3D Three.js 2 lantai, tangga eksterior, klik papan Kanban, kamera, & aktor
    ├── styles.css                    # Styling terpadu (skala tipografi H1–H3, theme Hologram, malam, & responsif mobile)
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

### 4.1. Konfigurasi & Logika Kantor (`src/config.ts`, `src/office.ts`, `src/laporan.json`)
- **`src/config.ts`**:
  - `KANTOR`: identitas **PT Aurora Tekno Global**.
  - `RUANGAN`: 4 zona per lantai (`pm`, `meeting`, `kerja`, `santai`) seluas `22m × 17m`.
  - `AGEN`: 10 agen terbagi menjadi **Lantai 1 (`inventori`)** (`pm`, `anomali`, `developer`, `tester`, `techwriter`) dan **Lantai 2 (`akuntansi`)** (`pm_ak`, `anomali_ak`, `developer_ak`, `tester_ak`, `techwriter_ak`).
  - `JADWAL`, `JAM_KANTOR` (`07:30`–`18:00`), dan `BABAK` (4 babak timelapse total `30 detik`).
- **`src/office.ts`**:
  - Fungsi murni (`agentDoing`, `officeDesks`, `missionBoard`, `lapseAt`, `idleAt`, `params`) yang menghitung aktivitas saat ini, rotasi santai `16 detik` saat tidak bertugas (`siaga`), serta mode `?timelapse=1`, `?jam=...`, `?libur=1`, dan `?rekam=1`.

### 4.2. Workflow Engine & Kanban (`src/workflow.ts`)
- **State Machine 10 Langkah (`STAGE_INFO`)**:
  `intake_pm` → `pm_clarify` → `pm_assign` → `dev_work` → `db_pending` (opsional bila ada penyesuaian DB) → `qa_test` (dapat looping kembali ke `dev_work` jika QA menemukan bug) → `tech_doc` → `pm_approve` → `done`.
- **Kanban 4 Kolom (`KANBAN_COLUMNS`)**: memetakan seluruh stage workflow ke kolom `todo`, `in_progress`, `review_qa`, dan `done` (`ticketKanbanColumn`, `moveTicketStage`).
- **Standar Waktu Indonesia (`Asia/Jakarta`)**: seluruh tanggal, waktu task, audit anomali, dan timestamp komentar chat menggunakan formatter konsisten WIB (`formatJakartaDateTime`, `formatJakartaCommentDateTime`, `formatIndoDateInput`).
- **Sinkronisasi Checklist & Amora**: `syncTicketChecklist`, `removeDeletedAmoraTickets`, `deleteManualTicket`, dan pembaruan status branch (`mergeTicketBranch`, `markTicketWorktreeCleaned`).

### 4.3. Antarmuka Pengguna & Standar Desain (`src/App.tsx` + Komponen UI + `src/styles.css`)
- **HUD & Navigasi Lantai**: Switching mulus antar `Lt. 1 · Inventori`, `Lt. 2 · Akuntansi`, dan `Semua`, disertai status **Key** lantai dan panel kiri (**Temuan Anomali** & **Mission Board** dengan filter status).
- **Kanban Board & Komentar (`KanbanModal.tsx`, `CreateTaskModal.tsx`)**: Modal 4 kolom interaktif lengkap dengan filter lantai, pengurutan, form pembuatan task baru, checklist, preview lampiran, serta modal komentar chat Amora.
- **Maintenance PDAM & Diff Kode (`SimPanel.tsx`, `DiffModal.tsx`)**: Eksekusi AI per task atau per checklist, streaming log terminal real-time dari worker, peninjauan diff per file, tombol **`Push Branch`** (`feat/amr-...`), dan **`Hapus Worktree`**.
- **Modal Besar Setting (`AiSettingCard.tsx`, `SkillsTab.tsx`)**: 4 tab (`AI & Token`, `Koneksi`, `Skills`, `Knowledge`) dalam layout grid 2 kolom presisi dengan badge status real-time (`Realtime · 5 dtk lalu`, `Terhubung`, `JWT Aktif`, `Tersimpan`, dll.).
- **Standarisasi Tipografi & Tema (`src/styles.css`)**:
  - Hierarki tipografi seragam seluruh proyek (`H1` modal `1.0625rem` 800, `H1` dialog/side panel `0.95rem` 800, `H2` header card `0.875rem` 700, `H3` sub-bagian/item `0.8rem` 700, body `0.75rem`, form label `0.73rem` 600, meta/badge `0.66rem–0.7rem`, tanpa `italic` yang tidak seragam).
  - Dukungan penuh tema siang, malam (`[data-night]`), tema khusus **Hologram** (`[data-gaya='hologram']`), dan tata letak responsif mobile (`<= 960px`, `<= 767px`, `<= 680px`).

### 4.4. Scene 3D & 17 Gaya Visual (`src/OfficeScene.tsx` & `src/gaya/`)
- Membangun arsitektur berbeda antara Lantai 1 dan Lantai 2, tangga eksterior penghubung di sisi timur, serta papan tulis 3D interaktif yang memicu pembukaan **Kanban Board** saat diklik.
- Sistem **desk-ready gate** & ekspresi aktor (`actorExpressions.ts`): agen berjalan ke meja saat mulai mengeksekusi task, menampilkan indikator mood/ekspresi kerja, serta kembali bersantai setelah selesai.
- **17 Gaya Visual (`src/gaya/`)**: 1 bawaan (`asli`), 7 menyeluruh (`clay`, `felt`, `voxel`, `vinyl`, `diorama`, `kayu`, `stickman`), dan 9 paduan (`pulau`, `toko`, `menara`, `taman`, `gedung30`, `hologram`, `angkringan`, `pecellele`, `bakso`) yang semuanya kompatibel dengan mode 2 lantai.

---

## 5. Penjelasan Backend Worker & Integrasi (`server/`)

- **Database SQLite WAL & Keamanan (`storage.mjs`, `security.mjs`)**:
  - State tiket, antrean, riwayat log, metrik token, histori pengiriman email, dan konfigurasi terenkripsi disimpan di `server/kantor-ai.db` dengan mode WAL.
  - Kredensial sensitif (JWT Amora per lantai, `GIT_USERNAME`/`GIT_TOKEN` per lantai, password SMTP) dienkripsi menggunakan **AES-256-GCM** dengan kunci di `server/.aurora-master.key` / `AURORA_MASTER_KEY`.
  - Mendukung autentikasi sesi `AuthGate` serta proteksi **Key akses per lantai** pada endpoint eksekusi dan perubahan konfigurasi.
- **Integrasi Amora (`amora.mjs`) & Auto-Sync (`index.mjs`)**:
  - Mode utama `rest` memakai JWT Token terpisah untuk Lantai 1 & Lantai 2, ditambah auto-sync periodik setiap `5 detik` (sinkronisasi task baru, penghapusan tiket yang hilang di Amora, write-back komentar & perubahan kolom status). Mode `mcp` (`vw_tasks`) tersedia sebagai opsi read-only.
- **HTTP MCP DB Read-Only (`mcp.mjs`) & Audit 09:00 WIB**:
  - Mengakses database Inventori (`db_inventori_sukapura`) dan Akuntansi (`db_akuntansi_sukapura`) dalam mode **Read-Only** untuk konteks developer dan audit anomali otomatis setiap pukul `09:00` WIB (`AUDIT_DAILY_TIME`).
- **Lampiran Dokumen (`attachments.mjs`), Eksekutor CLI (`executor.mjs`) & Git Worktree (`repo-tools.mjs`)**:
  - Mengunduh lampiran task dari Amora atau upload lokal dan mengekstrak isi PDF (`unpdf`), Word (`mammoth`), Excel (`xlsx`), serta berkas teks agar dapat dipahami langsung oleh agen AI.
  - Menjalankan Antigravity CLI secara streaming dengan Fast-Track untuk task ringan, auto-QA, dan isolasi perubahan kode pada Git worktree/branch (`feat/amr-...`) sebelum di-push operator per lantai.
- **Multi-Akun AI (`accounts.mjs`, `ai-settings.mjs`) & Notifikasi Email (`mailer.mjs`, `notifications.mjs`)**:
  - Mengelola pool akun OAuth + auto-swap saat kuota 429 dan pencatatan pemakaian token.
  - Mengirim email HTML via `nodemailer` ke penerima Global dan/atau per lantai untuk laporan **Temuan Anomali 09:00 WIB** dan **Task Selesai** (baik lewat selesainya alur AI maupun perpindahan ke kolom `Done` di Kanban) lengkap dengan tombol tautan ke `APP_PUBLIC_URL`.

---

## 6. Pengujian & Perekaman Video (`scripts/`)

### 6.1. Pengujian Unit & Integrasi (`scripts/test.mjs`)
Dijalankan lewat `npm test` (`24 tes lulus`), memverifikasi:
1. Logika kantor (`office.ts`): jadwal kerja/rapat/laporan/belajar/libur, timelapse 4 babak, `idleAt`, `missionBoard`, parameter URL, dan kelengkapan `17 gaya`.
2. Alur Maintenance PDAM 10 langkah, loop QA gagal, Kanban 4 kolom (`KANBAN_COLUMNS`, `moveTicketStage`), dan isolasi Key akses per lantai.
3. Parser MCP (`sp_simentor_anomali`), parser stream-json Antigravity CLI, Fast-Track executor, & pelacakan token Setting AI.
4. Auto-sync Amora (task baru & auto-clean task terhapus), audit otomatis 09:00 WIB, serta pengiriman email SMTP laporan anomali & task selesai sesuai ruang lingkup lantai.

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
| `npm test` | Menjalankan `24` unit & integration test (`scripts/test.mjs`). |
| `npm run build` | Melakukan pengecekan TypeScript `tsc -b` dan build produksi ke `dist/`. |
| `npm run rekam -- out.mp4` | Merekam simulasi timelapse ke format video MP4. |
