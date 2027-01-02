# Kantor AI 3D — PT Aurora Tekno Global

Platform visualisasi dan orkestrasi kerja tim AI 3D interaktif berbasis **React 19 + TypeScript + Vite + Three.js** dengan **Backend Worker Node.js + SQLite WAL** untuk **PT Aurora Tekno Global** (*IT Consultant & Financial Technology*), difokuskan pada maintenance aplikasi **PDAM Tirta Sukapura** dalam gedung kantor **2 Lantai** (`22m × 17m` / `374 m²` per lantai).

---

## Mulai Cepat

```bash
npm install
cp .env.example .env
npm start
```

- `npm start` menjalankan frontend UI (`http://localhost:5173`) sekaligus backend worker (`WORKER_PORT=3001`) melalui `scripts/start-all.mjs`.
- Untuk mode frontend saja: `npm run dev`.
- Untuk menjalankan worker backend saja: `npm run worker`.

### Parameter URL

| URL | Fungsi |
|---|---|
| `http://localhost:5173/` | Tampilan kantor realtime |
| `http://localhost:5173/?jam=08.10` | Pratinjau kondisi kantor pada jam tertentu (termasuk mode malam & pencahayaan ruangan) |
| `http://localhost:5173/?timelapse=1` | Putar ringkasan aktivitas harian (4 babak dalam 30 detik) |
| `http://localhost:5173/?gaya=<id>` | Memilih salah satu dari 17 gaya visual 3D (dapat diganti lewat pemilih **Gaya** di HUD atau `GAYA` di `src/config.ts`) |
| `http://localhost:5173/?libur=1` | Mode hari libur (akhir pekan tidak dipetakan ke hari kerja) |

---

## Arsitektur Gedung 2 Lantai

HUD menyediakan pemilih lantai (**`Lt. 1 · Inventori`**, **`Lt. 2 · Akuntansi`**, dan **`Semua`**) lengkap dengan tangga penghubung eksterior di sisi timur:

### Lantai 1 — Divisi Aplikasi Inventori (`SIMENTOR` · `db_inventori_sukapura`)
- **Aktor (5 role):** `PM`, `Anomali`, `Developer`, `Tester`, `Technical Writer`.
- **Ruangan:** Ruang PM, Ruang Rapat, Ruang Server berdinding kaca, Ruang Kerja (beserta papan Kanban 3D interaktif), serta area santai (Mushola & tempat wudhu, area PlayStation 5, dan Cafe Bar).

### Lantai 2 — Divisi Aplikasi Akuntansi (`AKSARA` · `db_akuntansi_sukapura`)
- **Aktor (5 role):** `PM Akuntansi`, `Anomali Akuntansi`, `Dev Akuntansi`, `Tester Akuntansi`, `Tech Writer Akuntansi`.
- **Ruangan:** Ruang PM Lt. 2, Ruang Rapat Lt. 2 (meja marmer bundar & Dual Command Displays), Ruang Arsip & Focus Call, Ruang Kerja Lt. 2, Rooftop Cafe, serta Lounge & Pantry modern.

---

## Fitur Utama & Alur Kerja Maintenance PDAM

Seluruh panel HUD terisolasi mengikuti lantai/aplikasi yang aktif (`Lt. 1 · Inventori` atau `Lt. 2 · Akuntansi`):

1. **Mode CEO 3D & Interaksi Langsung Aktor**
   - Klik **`Mode CEO 3D`** untuk masuk ke gedung 3D (kamera Third-Person atau First-Person), berjalan lintas lantai lewat tangga dengan kolisi solid terhadap dinding, meja, kursi, dan aktor, duduk di seluruh meja/kursi, serta berdialog langsung bergaya *Harvest Moon* (`E`) dengan tiap aktor.
2. **Integrasi Amora Realtime (5 Detik) & Sinkronisasi Edit**
   - Task dari Amora (REST API JWT per lantai atau fallback MCP read-only ke `vw_tasks`) disinkronkan tiap **5 detik**: task baru, penghapusan, write-back komentar/checklist/status, serta **sinkronisasi otomatis perubahan saat task diedit di Amora** (judul, deskripsi, prioritas/jenis, deadline, kategori, assignees, checklist, lampiran, status, hingga perpindahan aplikasi/lantai).
   - Menu **🔔 Notifikasi**, toast melayang pojok kanan atas, suara ping, Desktop Notification, serta panduan **Setup Awal Wajib** per lantai untuk user baru.
3. **🗂️ Kanban Board, Query SQL (`SQL`), & Revisi Task Selesai**
   - Modal 4 kolom (`To Do`, `In Progress`, `Review / QA`, `Done`) dari HUD, Mission Board, maupun klik papan 3D di kantor.
   - Mendukung **`+ Buat Task`**, modal **Komentar** bergaya chat Amora (beserta upload lampiran), modal **SQL** (untuk melihat dan menyalin query database), tombol **Diff**, serta tombol **Revisi** pada kolom `Done`.
   - **Revisi / Prompt Lanjutan**: bila task berstatus `Done` dirasa masih kurang sesuai, Anda dapat menambahkan prompt baru lewat tombol **Revisi** di Kanban atau panel **Revisi / Tambah Prompt Lanjutan** di Maintenance PDAM agar AI melanjutkan di branch yang sama tanpa mengulang dari nol.
4. **Alur Eksekusi AI, Wajib Query SQL (`dbQuery`) & Git Worktree**
   - Agen AI membaca `knowledge/inventori.md` / `knowledge/akuntansi.md`, isi lampiran dokumen (`PDF`, `DOCX`, `XLSX`, teks/gambar), dan **Read-Only DB** via HTTP MCP Server.
   - **Wajib Lampiran Query SQL Eksekusi Manual**: setiap task yang berhubungan dengan database wajib melampirkan query MySQL lengkap siap *copy-paste* (dan khusus pembuatan **module baru**, wajib menyertakan juga `INSERT INTO system_menu` & `INSERT INTO system_menu_otorisasi`), lengkap dengan kartu **`Salin Query`** di Laporan Selesai, Kanban (`SQL`), Diff Kode, Cetak PDF, Komentar Amora, dan Email Selesai.
   - Eksekusi berjalan pada Git worktree/branch terisolasi (`feat/amr-...`) dengan Auto-QA (`php -l`, `node --check`, DB Write Guard) serta tombol **`Push Branch`** dan **`Hapus Worktree`** di modal **Diff Kode**.
5. **Observability Rustrak + rrweb-hub, Audit `09:00 WIB`, Email SMTP & Bot Telegram**
   - **Rustrak + rrweb-hub**: menerima webhook/polling error produksi per lantai, meringkas rekaman sesi `rrweb` secara lokal (maksimal 60 baris tersensor PII), mengkorelasikan `request_id`, dan menampilkan tombol **`Tonton Replay (rrweb)`** serta **`Resolve Rustrak`**.
   - **Audit Anomali `09:00 WIB` & Email (`nodemailer`)**: menjalankan audit anomali harian Lantai 1 & 2 dan mengirim laporan email (Anomali & Task Selesai) ke penerima Global/per lantai dengan tautan ke `APP_PUBLIC_URL`.
   - **Bot Telegram 2-Arah**: mengirim alert HTML ber-tombol inline per lantai/global dan mendukung perintah interaktif (`/status`, `/tasks`, `/exec`, `/stop`, `/anomali`, `/rustrak`, `/jawab`, serta balas langsung pesan klarifikasi PM).
6. **Chat Bot Agen AI & Providers Manager (Setting 5 Tab)**
   - **Chat Bot Agen AI** melayang di pojok kanan bawah: fleksibel (*general-purpose*), mendukung *Custom System Prompt*, variasi *temperature*, *Regenerate*, *Copy*, upload file/preview gambar, serta perintah aksi langsung ke UI/gaya Kantor AI.
   - **⚙️ Setting** (5 tab): **`AI & Token`** (OAuth Antigravity, multi-akun auto-swap 429, kuota & token), **`Providers`** (OpenAI-Compatible `/chat/completions`, `/responses`, Anthropic `/messages`, probe model, paste import cURL/JSON, health monitor, override per lantai/role), **`Koneksi`** (Email & SMTP, Telegram, Rustrak, Amora JWT, Git Push per lantai), **`Skills`**, dan **`Knowledge`**.
7. **Keamanan, AuthGate & Key Akses Per Lantai**
   - Autentikasi sesi `AuthGate`, penyimpanan SQLite WAL + enkripsi **AES-256-GCM**, serta **🔐 Kunci** akses per lantai untuk mengisolasi eksekusi AI, pembuatan/hapus task, konfirmasi DB, push Git, & perubahan kredensial lantai.

---

## Konfigurasi Lingkungan (`.env`)

Salin `.env.example` menjadi `.env` lalu sesuaikan nilainya (jangan pernah commit `.env`, `server/*.db*`, atau `server/.aurora-master.key`):

- `WORKER_PORT`, `WORKER_HOST` — Port (default `3001`) dan host bind server worker.
- `AMORA_MODE`, `AMORA_BASE_URL`, `AMORA_ORIGIN`, `AMORA_API_TOKEN_1/2`, `AMORA_WRITE_BACK`, `AMORA_MCP_*` — Integrasi REST API Amora per lantai dan fallback MCP read-only.
- `MCP_HTTP_*`, `MCP_AKUNTANSI_*`, `AUDIT_DAILY_TIME` — Koneksi MCP DB Read-Only Lantai 1 & 2 serta jam audit anomali harian (`09:00` WIB).
- `EMAIL_ENABLED`, `SMTP_*`, `EMAIL_TO_GLOBAL`, `EMAIL_TO_1`, `EMAIL_TO_2`, `APP_PUBLIC_URL` — Konfigurasi SMTP dan penerima email anomali & task selesai.
- `TELEGRAM_BOT_TOKEN*`, `TELEGRAM_CHAT_ID*` — Bot Token & target Chat ID Telegram per lantai/global (dapat diisi melalui **⚙️ Setting → Koneksi**).
- `RUSTRAK_BASE_URL`, `RUSTRAK_PUBLIC_URL`, `RUSTRAK_API_TOKEN_2`, `RUSTRAK_PROJECTS_2`, `RRWEB_*`, `RUSTRAK_WEBHOOK_SECRET` — Koneksi observability Rustrak + rrweb-hub per lantai.
- `REPO_PATH_INVENTORI`, `REPO_PATH_AKUNTANSI`, `GIT_WORKTREE_MODE`, `GIT_AUTO_PUSH`, `GIT_USERNAME_1/2`, `GIT_TOKEN_1/2` — Path repo target, mode worktree, dan token Git Push per lantai.
- `AGY_BIN`, `AGY_MODEL`, `AGY_EFFORT_FAST`, `EXECUTOR_*_TIMEOUT_MS` — Pengaturan eksekutor Antigravity CLI & provider AI.
- `DB_PATH`, `AURORA_MASTER_KEY`, `ALLOWED_ORIGINS`, `AUTH_ENABLED`, `AUTH_USERNAME`, `AUTH_PASSWORD`, `AUTH_SESSION_HOURS`, `API_AUTH_TOKEN`, `FLOOR_KEY_1/2` — SQLite WAL, AES-256-GCM, CORS, login VPS, dan key akses per lantai.

---

## Struktur Direktori Utama

- `src/config.ts`, `src/office.ts`, `src/workflow.ts`, `src/ceoWalk.ts`, `src/actorExpressions.ts` — Konfigurasi kantor, jadwal WIB, state machine 10 langkah, Kanban, validasi SQL DB & module baru, sync edit Amora, navigasi Mode CEO 3D, & ekspresi aktor.
- `src/OfficeScene.tsx` & `src/gaya/` — Scene 3D Three.js 2 lantai, tangga eksterior, Mode CEO, klik papan Kanban 3D, serta **17 gaya visual 3D**.
- `src/App.tsx`, `src/SimPanel.tsx`, `src/KanbanModal.tsx`, `src/CreateTaskModal.tsx`, `src/DiffModal.tsx`, `src/SqlQueryCard.tsx`, `src/AiSettingCard.tsx`, `src/ProvidersTab.tsx`, `src/TelegramSettingCard.tsx`, `src/SkillsTab.tsx`, `src/AiChatWidget.tsx`, `src/HarvestMoonDialog.tsx`, `src/AmoraTaskAlerts.tsx`, `src/ToastContext.tsx`, `src/AuthGate.tsx`, `src/ConfirmDialog.tsx`, `src/Icons.tsx`, `src/reportPrint.ts`, `src/styles.css` — Seluruh antarmuka UI & styling responsif.
- `server/` (`index.mjs`, `env.mjs`, `storage.mjs`, `store.mjs`, `security.mjs`, `amora.mjs`, `mcp.mjs`, `attachments.mjs`, `chat.mjs`, `executor.mjs`, `openai-agent.mjs`, `providers.mjs`, `repo-tools.mjs`, `accounts.mjs`, `ai-settings.mjs`, `mailer.mjs`, `notifications.mjs`, `rustrak.mjs`, `telegram.mjs`, `knowledge.mjs`, `skills.mjs`, `process-tools.mjs`, `vite-api.mjs`) — Backend worker REST/SSE, SQLite WAL + AES-256-GCM, multi-provider AI agent, Rustrak, Bot Telegram, email SMTP, & Git worktree.
- `knowledge/` (`inventori.md`, `akuntansi.md`, `README.md`) — Basis pengetahuan standar kode & skema database per aplikasi.
- `scripts/` (`start-all.mjs`, `test.mjs`, `rekam.mjs`) — Launcher aplikasi penuh, **`35`** unit & integration test, serta perekam video MP4.

---

## Perintah Pengembangan & Pengujian

```bash
npm test                 # Menjalankan 35 unit & integration test (scripts/test.mjs)
npm run build            # TypeScript check (tsc -b) + build produksi Vite
npm run rekam -- out.mp4 # Merekam timelapse kantor menjadi file MP4
```

---
<!-- kredit-maliki -->
**Kredit:** Template oleh Maliki Saputra (@malikisaputra) — https://malikisaputra.biz.id.
**Lisensi Nonkomersial Maliki Studio:** gratis untuk belajar & usaha/organisasi sendiri. Dilarang dijual, dijual ulang, atau dipakai untuk jasa berbayar. Kredit wajib dipertahankan. Lihat `LICENSE`.
