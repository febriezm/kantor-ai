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

### Lantai 1 — Divisi Aplikasi Inventori (`db_inventori_sukapura`)
- **Aktor (5 role):** `PM`, `Anomali`, `Developer`, `Tester`, `Technical Writer`.
- **Ruangan:**
  - **Ruang PM:** meja kerja PM & Anomali, 3 sofa tamu, TV, alat musik, dan figura sertifikat.
  - **Ruang Rapat:** meja rapat utama, TV besar, proyektor, logo Aurora di dinding, dan figura sertifikat.
  - **Ruang Server:** ruangan khusus server berpendingin AC dengan dinding kaca di sisi depan.
  - **Ruang Kerja:** meja Developer, Tester, Technical Writer, serta papan **Kanban Board** 3D interaktif (dapat diklik langsung di scene 3D untuk membuka modal Kanban).
  - **Area Santai & Fasilitas:** Mushola & tempat wudhu, area bermain PlayStation 5, dan Cafe Bar / dapur.

### Lantai 2 — Divisi Aplikasi Akuntansi (`db_akuntansi_sukapura`)
- **Aktor (5 role):** `PM Akuntansi`, `Anomali Akuntansi`, `Dev Akuntansi`, `Tester Akuntansi`, `Tech Writer Akuntansi`.
- **Ruangan (desain berbeda dari Lantai 1):**
  - **Ruang PM Lt. 2:** partisi kisi kayu, meja L-desk eksekutif, meja konsultasi bundar dengan 2 kursi swivel, bangku tamu, galeri dinding, brankas, dan lampu lantai.
  - **Ruang Rapat Lt. 2:** meja boardroom marmer bundar, halo ring chandelier, Dual Command Displays, serta briefing lounge (sofa, podium, flipchart, dan credenza).
  - **Ruang Arsip & Focus Call:** 3 lemari arsip Compactus, meja audit, dan focus booth akustik.
  - **Ruang Kerja Lt. 2:** loker karyawan 6 pintu, enterprise copier, partisi meja akustik, check-in kiosk, dan papan Kanban Board 3D.
  - **Rooftop Cafe:** area terbuka berpagar kaca dengan mini coffee bar, lampu gantung cafe, dan 3 set meja bundar berpayung (`1 meja = 2 kursi`).
  - **Lounge & Pantry Lt. 2:** lounge berdinding kaca menghadap kamera, Smart TV KPI, meja catur, L-sofa modular, serta pantry modern (kitchenette, microwave, mesin espresso, vending machine, kulkas 2 pintu, dan meja bistro).

---

## Fitur Utama & Alur Kerja Maintenance PDAM

Seluruh panel HUD terisolasi mengikuti lantai/aplikasi yang aktif (`Lt. 1 · Inventori` atau `Lt. 2 · Akuntansi`):

1. **Integrasi Amora Realtime & Notifikasi (`5 detik`)**
   - Task dari Amora (REST API dengan JWT per lantai, atau fallback MCP read-only ke `vw_tasks`) disinkronkan otomatis setiap **5 detik**, termasuk penghapusan task yang sudah dihapus di Amora dan sinkronisasi status kolom Kanban (`To Do`, `In Progress`, `Review / QA`, `Done`) melalui `AMORA_WRITE_BACK`.
   - Menu **🔔 Notifikasi** di kanan atas dan toast alert menampilkan task baru Amora secara real-time, lengkap dengan tombol tandai dibaca/clear, Desktop Notification, serta efek suara ping.
2. **🗂️ Kanban Board (`To Do`, `In Progress`, `Review / QA`, `Done`)**
   - Dapat dibuka dari HUD kanan atas, tombol **🗂️ Kanban** di Mission Board, maupun klik langsung papan tulis di scene 3D.
   - Berisi tombol **`+ Buat Task`** (form pembuatan task manual sesuai struktur Amora: pilihan aplikasi/PDAM, prioritas, tanggal mulai/deadline, checklist bertahap, serta lampiran dokumen) dan modal **Komentar** bergaya chat Amora (beserta upload lampiran).
3. **Alur Eksekusi AI 10 Langkah (`Maintenance PDAM`)**
   - **Analisis PM → Klarifikasi / Mapping → Eksekusi Developer:** Agen AI membaca basis pengetahuan aplikasi (`knowledge/inventori.md` atau `knowledge/akuntansi.md`), isi lampiran dokumen (`PDF`, `DOCX`, `XLSX/XLS`, teks/gambar), dan akses **Read-Only DB** via HTTP MCP Server.
   - **Eksekusi Per Checklist & Fast-Track:** Mendukung eksekusi bertahap per checklist maupun task penuh dengan pemilihan model otomatis/Fast-Track untuk task ringan.
   - **QA Tester & Laporan Technical Writer:** Tester menguji hasil kerja Developer (otomatis kembali ke Developer bila QA gagal), lalu Technical Writer menyusun laporan lengkap untuk persetujuan PM.
   - **Diff Kode & Push Branch Per Lantai (`Git Worktree / Branch`):** Setiap task dieksekusi di worktree/branch terisolasi (mis. `feat/amr-119-inventori`). Lewat modal **Diff Kode**, operator dapat meninjau perubahan kode, menekan **`Push Branch`** ke `origin` menggunakan kredensial Git per lantai, lalu melakukan merge manual ke `development` → `production`, serta membersihkan worktree lewat **`Hapus Worktree`**.
4. **Audit Anomali Harian (`09:00` WIB) & Notifikasi Email (`nodemailer`)**
   - Setiap pukul **09:00 WIB** (`AUDIT_DAILY_TIME`), server otomatis menjalankan audit anomali Lantai 1 (`sp_simentor_anomali`) & Lantai 2 (`MCP_AKUNTANSI_ANOMALI_SP`), memperbarui card **Temuan Anomali** di HUD kiri, serta mengirimkan laporan email via **Server SMTP** ke penerima Global dan/atau per lantai.
   - Ketika task selesai dikerjakan atau dipindahkan ke kolom **Done** di Kanban, email notifikasi **Task Selesai** juga dikirimkan sesuai ruang lingkup lantai task tersebut (disertai tombol tautan ke `APP_PUBLIC_URL`).
5. **⚙️ Setting (Modal Besar 4 Tab)**
   - **AI & Token:** Login OAuth Google Antigravity, **Pool Multi-Akun & Auto-Swap** saat kena limit 429, pengaturan model & Fast-Track, sisa kuota model, limit harian, dan rincian pengeluaran token harian/per task.
   - **Koneksi:** Input **JWT Token Amora** per lantai, kredensial **Git Push** (`GIT_USERNAME` & `GIT_TOKEN`) per lantai terenkripsi **AES-256-GCM**, serta pengaturan **Notifikasi Email & Server SMTP** (Global, Lt. 1, Lt. 2, tes koneksi & kirim laporan langsung).
   - **Skills:** Daftar, pencarian, tambah/hapus, dan sinkronisasi file skill agent AI (`SKILL.md`).
   - **Knowledge:** Panduan 4 langkah alur kerja Kantor AI, status koneksi & uji koneksi **MCP DB, Amora, & Skills** per lantai.
6. **Keamanan, AuthGate & Key Akses Per Lantai**
   - `AuthGate` mengamankan dashboard dengan sesi login ketika diaktifkan untuk deploy publik.
   - **Key Akses Per Lantai** membatasi aksi sensitif (eksekusi AI, buat/hapus task, ubah token/kredensial lantai) agar hanya operator berwenang di Lantai 1 atau Lantai 2 yang dapat menjalankannya; status gembok dan tombol **🔐 Kunci** tersedia di pojok kanan bawah di sebelah pemilih **Gaya**.

---

## Konfigurasi Lingkungan (`.env`)

Salin `.env.example` menjadi `.env` lalu sesuaikan nilainya (jangan pernah commit `.env`, `server/*.db*`, atau `server/.aurora-master.key`):

- `WORKER_PORT` & `WORKER_HOST` — Port (default `3001`) dan host bind server worker.
- `AMORA_MODE`, `AMORA_BASE_URL`, `AMORA_ORIGIN`, `AMORA_API_TOKEN_1/2`, `AMORA_WRITE_BACK`, `AMORA_MCP_*` — Integrasi REST API Amora per lantai dan fallback MCP read-only.
- `MCP_HTTP_*` & `MCP_AKUNTANSI_*` — Koneksi MCP DB Read-Only untuk Inventori (`db_inventori_sukapura`) dan Akuntansi (`db_akuntansi_sukapura`), beserta `MCP_AKUNTANSI_ANOMALI_SP`.
- `AUDIT_DAILY_TIME` — Jam audit anomali harian otomatis (default `09:00` WIB).
- `EMAIL_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_TO_GLOBAL`, `EMAIL_TO_1`, `EMAIL_TO_2`, `APP_PUBLIC_URL` — Konfigurasi SMTP dan penerima laporan anomali & task selesai (juga bisa diisi langsung via **⚙️ Setting → Koneksi**).
- `REPO_PATH_INVENTORI`, `REPO_PATH_AKUNTANSI`, `GIT_WORKTREE_MODE`, `GIT_AUTO_PUSH`, `GIT_USERNAME_1/2`, `GIT_TOKEN_1/2` — Path repo target tiap lantai, mode worktree, dan token Git Push per lantai.
- `AGY_BIN`, `AGY_MODEL`, `AGY_EFFORT_FAST`, `EXECUTOR_*_TIMEOUT_MS` — Pengaturan eksekutor Antigravity CLI.
- `DB_PATH`, `AURORA_MASTER_KEY`, `ALLOWED_ORIGINS`, `AUTH_ENABLED`, `AUTH_USERNAME`, `AUTH_PASSWORD`, `AUTH_SESSION_HOURS` — Penyimpanan SQLite WAL, enkripsi AES-256-GCM, CORS, dan proteksi login VPS.

---

## Struktur Direktori Utama

- `src/config.ts` — Konfigurasi kantor, ruangan, 10 agen (Lt. 1 & Lt. 2), jadwal kerja (WIB), dan gaya default (`GAYA`).
- `src/office.ts` & `src/workflow.ts` — Logika status kantor, jadwal, pergerakan santai, serta state machine Maintenance PDAM 10 langkah, Kanban Board, pemformatan tanggal WIB (`Asia/Jakarta`), dan pelaporan anomali.
- `src/OfficeScene.tsx` — Scene 3D Three.js untuk Gedung Lantai 1, Lantai 2, tangga eksterior, pencahayaan siang/malam, klik papan Kanban 3D, ekspresi & animasi aktor.
- `src/App.tsx`, `src/SimPanel.tsx`, `src/KanbanModal.tsx`, `src/CreateTaskModal.tsx`, `src/DiffModal.tsx`, `src/AiSettingCard.tsx`, `src/SkillsTab.tsx`, `src/AmoraTaskAlerts.tsx`, `src/AuthGate.tsx`, `src/ConfirmDialog.tsx` — Seluruh antarmuka HUD, modal Kanban/Komentar/Buat Task/Diff/Setting, login, dan notifikasi.
- `src/gaya/` — `alat.ts`, `daftar.ts`, `kakilima.ts`, dan builder untuk **17 gaya visual 3D** (`asli` + 16 variasi gaya yang mendukung mode 2 lantai) serta `styles.css` (tipografi terstandarisasi, tema Hologram, dan responsif mobile).
- `src/laporan.json` — Data laporan ringkas harian di UI (hindari menampilkan nominal uang atau data rahasia bila video akan dibagikan).
- `server/` (`index.mjs`, `env.mjs`, `storage.mjs`, `store.mjs`, `security.mjs`, `amora.mjs`, `mcp.mjs`, `attachments.mjs`, `executor.mjs`, `repo-tools.mjs`, `accounts.mjs`, `ai-settings.mjs`, `mailer.mjs`, `notifications.mjs`, `knowledge.mjs`, `skills.mjs`, `process-tools.mjs`, `vite-api.mjs`) — Backend worker, penyimpanan SQLite WAL + enkripsi AES-256-GCM, jembatan Amora & MCP, parser lampiran, email SMTP, dan eksekutor AI CLI.
- `knowledge/` (`inventori.md`, `akuntansi.md`, `README.md`) — Basis pengetahuan standar kode & skema database per aplikasi.
- `scripts/` (`start-all.mjs`, `test.mjs`, `rekam.mjs`) — Launcher aplikasi penuh, `24` unit test logika & backend, serta perekam video timelapse MP4.

---

## Perintah Pengembangan & Pengujian

```bash
npm test                 # Menjalankan 24 unit test (scripts/test.mjs)
npm run build            # TypeScript check (tsc -b) + build produksi Vite
npm run rekam -- out.mp4 # Merekam timelapse kantor menjadi file MP4
```

---
<!-- kredit-maliki -->
**Kredit:** Template oleh Maliki Saputra (@malikisaputra) — https://malikisaputra.biz.id.
**Lisensi Nonkomersial Maliki Studio:** gratis untuk belajar & usaha/organisasi sendiri. Dilarang dijual, dijual ulang, atau dipakai untuk jasa berbayar. Kredit wajib dipertahankan. Lihat `LICENSE`.
