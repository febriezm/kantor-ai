# Kantor AI 3D — PT Aurora Tekno Global

Visualisasi dan orkestrasi kerja tim AI 3D interaktif berbasis **React + Vite + Three.js** untuk **PT Aurora Tekno Global** (*IT Consultant & Financial Technology*), dengan fokus maintenance aplikasi **PDAM Tirta Sukapura** dalam gedung kantor **2 Lantai** (`22m × 17m` / `374 m²` per lantai).

## Mulai Cepat

```bash
npm install
cp .env.example .env
npm start
```

- `npm start` menjalankan frontend UI (`http://localhost:5173`) sekaligus backend worker (`WORKER_PORT=3001` secara default).
- Untuk mode UI saja: `npm run dev`.
- Untuk menjalankan worker saja: `npm run worker`.

### Parameter URL

| URL | Fungsi |
|---|---|
| `http://localhost:5173/` | Tampilan kantor realtime |
| `http://localhost:5173/?jam=08.10` | Pratinjau kondisi kantor pada jam tertentu (juga mendukung mode malam & lampu ruangan) |
| `http://localhost:5173/?timelapse=1` | Putar ringkasan aktivitas harian secara cepat |
| `http://localhost:5173/?gaya=<id>` | Memilih salah satu dari 17 gaya visual 3D (juga bisa diganti lewat pemilih gaya di HUD atau `GAYA` di `src/config.ts`) |
| `http://localhost:5173/?libur=1` | Mode hari libur |

## Arsitektur Gedung 2 Lantai

HUD menyediakan pemilih tampilan lantai (**`Lt. 1 · Inventori`**, **`Lt. 2 · Akuntansi`**, dan **`Semua`**) lengkap dengan tangga penghubung eksterior di sisi timur:

### Lantai 1 — Divisi Aplikasi Inventori (`db_inventori_sukapura`)
- **Aktor (5 role):** `PM`, `Anomali`, `Developer`, `Tester`, `Technical Writer`.
- **Ruangan:**
  - **Ruang PM:** meja kerja PM & Anomali, 3 sofa tamu, TV, alat musik, dan figura sertifikat.
  - **Ruang Rapat:** meja rapat utama, TV besar, proyektor, logo Aurora di dinding, dan figura sertifikat.
  - **Ruang Server:** ruangan khusus server berpendingin AC dengan dinding kaca di sisi depan.
  - **Ruang Kerja:** meja Developer, Tester, Technical Writer, serta Mission Board.
  - **Area Santai & Fasilitas:** Mushola & tempat wudhu, area bermain PlayStation 5, dan Cafe Bar / dapur.

### Lantai 2 — Divisi Aplikasi Akuntansi (`db_akuntansi_sukapura`)
- **Aktor (5 role):** `PM Akuntansi`, `Anomali Akuntansi`, `Dev Akuntansi`, `Tester Akuntansi`, `Tech Writer Akuntansi`.
- **Ruangan (desain berbeda dari Lantai 1):**
  - **Ruang PM Lt. 2:** partisi kisi kayu, meja L-desk eksekutif, meja konsultasi bundar dengan 2 kursi swivel, bangku tamu, galeri dinding, brankas, dan lampu lantai.
  - **Ruang Rapat Lt. 2:** meja boardroom marmer bundar, halo ring chandelier, Dual Command Displays, serta briefing lounge (sofa, podium, flipchart, dan credenza).
  - **Ruang Arsip & Focus Call:** 3 lemari arsip Compactus, meja audit, dan focus booth berdinding normal.
  - **Ruang Kerja Lt. 2:** loker karyawan 6 pintu, enterprise copier, partisi meja akustik, dan check-in kiosk.
  - **Rooftop Cafe:** area terbuka berpagar kaca dengan mini coffee bar, lampu gantung cafe, dan 3 set meja bundar berpayung (`1 meja = 2 kursi`).
  - **Lounge & Pantry Lt. 2:** lounge dengan dinding kaca menghadap kamera, Smart TV KPI, meja catur, L-sofa modular, serta pantry modern (kitchenette, microwave, mesin espresso, vending machine, kulkas 2 pintu, dan meja bistro).

## Alur Maintenance PDAM & Isolasi Per Lantai

Seluruh panel utama pada UI (**Temuan Anomali**, **Mission Board**, dan **Maintenance PDAM**) terisolasi mengikuti lantai/aplikasi yang sedang aktif (`Lt. 1 · Inventori` atau `Lt. 2 · Akuntansi`):

1. **Sumber Task:** Tiket masuk dari integrasi Amora atau dibuat manual melalui tab **`+ Buat Task`**.
2. **Analisis PM:** PM memeriksa kejelasan task; jika belum dipahami akan dikembalikan untuk klarifikasi, jika jelas langsung di-mapping dan ditugaskan ke Developer.
3. **Eksekusi Developer:** Menggunakan knowledge base aplikasi terkait (`knowledge/inventori.md` atau `knowledge/akuntansi.md`) dan akses **Read-Only DB** via MCP Server, membuat Git branch baru, lalu mengeksekusi perubahan kode. Jika ada kebutuhan perubahan struktur/data DB, AI menyertakan query untuk ditinjau dan dijalankan operator.
4. **QA Tester:** Menguji hasil kerja Developer; bila masih ada bug/error, task dikembalikan ke Developer hingga lolos pengujian.
5. **Dokumentasi & Persetujuan:** Technical Writer menyusun laporan lengkap ke PM, lalu PM menyetujui penyelesaian task agar operator dapat melakukan review/merge manual (`Merge dev` / `Merge prod`).
6. **Audit Anomali Harian (`09:00` WIB):** Aktor Anomali menjalankan pemeriksaan lewat MCP database (`sp_simentor_anomali` / audit Akuntansi) dan memperbarui card **Temuan Anomali** (disertai navigasi ke ruangan terkait dan tombol `Clear` per aplikasi).
7. **Pergerakan Otomatis Aktor:** Saat tidak memiliki task, aktor beraktivitas santai di area istirahat; begitu ada task atau anomali pada rolenya, aktor berjalan menuju meja kerjanya masing-masing hingga tugas selesai.
8. **Setting AI:** Menampilkan pilihan model CLI, sisa kuota/token secara live, serta catatan pemakaian token harian dan per task.

## Konfigurasi Lingkungan (`.env`)

Salin `.env.example` ke `.env` dan sesuaikan nilainya sebelum menjalankan worker dan MCP database (jangan pernah commit `.env` atau kredensial rahasia):

- `WORKER_PORT`: port server worker backend (default `3001`).
- `AMORA_*`: URL, akun, dan kredensial integrasi tiket Amora.
- `MCP_HTTP_URL`, `MCP_HTTP_TOKEN`, `MCP_HTTP_DATABASE`: koneksi MCP Read-Only untuk aplikasi Inventori (`db_inventori_sukapura`).
- `MCP_AKUNTANSI_URL`, `MCP_AKUNTANSI_TOKEN`, `MCP_AKUNTANSI_DATABASE`, `MCP_AKUNTANSI_ANOMALI_SP`: koneksi MCP Read-Only & stored procedure audit untuk aplikasi Akuntansi (`db_akuntansi_sukapura`).
- `AUDIT_DAILY_TIME`: jadwal audit anomali otomatis harian (default `09:00`).

## Struktur Direktori Utama

- `src/config.ts` — Konfigurasi kantor, ruangan, 10 aktor (Lt. 1 & Lt. 2), jadwal, katalog aplikasi, dan gaya aktif (`GAYA`).
- `src/office.ts` & `src/workflow.ts` — Logika status kantor, jadwal, pergerakan aktor, serta state machine & papan simulasi Maintenance PDAM.
- `src/OfficeScene.tsx` — Scene 3D Three.js untuk Gedung Lantai 1, Lantai 2, tangga eksterior, pencahayaan siang/malam, dan animasi aktor.
- `src/App.tsx` & `src/SimPanel.tsx` — HUD, kontrol lantai, Mission Board, Temuan Anomali, Maintenance PDAM, dan Setting AI.
- `src/gaya/` — `alat.ts`, `daftar.ts`, `kakilima.ts`, dan builder untuk **17 gaya visual 3D** (`asli` + 16 variasi gaya yang semuanya mendukung mode 2 lantai).
- `src/laporan.json` — Data laporan ringkas harian di UI (hindari menampilkan nominal uang atau data rahasia bila video akan dibagikan).
- `server/` (`index.mjs`, `mcp.mjs`, `store.mjs`, `executor.mjs`) — Backend worker, jembatan MCP database, penyimpanan state, dan eksekutor AI.
- `knowledge/` (`inventori.md`, `akuntansi.md`, dan panduan kerja) — Basis pengetahuan standar kode & tabel database per aplikasi.
- `scripts/` (`start-all.mjs`, `test.mjs`, `rekam.mjs`) — Launcher aplikasi penuh, unit test, dan perekam video timelapse.

## Perintah Pengembangan & Pengujian

```bash
npm test                 # Menjalankan unit test logika kantor & workflow (scripts/test.mjs)
npm run build            # TypeScript check (tsc -b) + build produksi Vite
npm run rekam -- out.mp4 # Merekam timelapse kantor menjadi file MP4
```

---
<!-- kredit-maliki -->
**Kredit:** Template oleh Maliki Saputra (@malikisaputra) — https://malikisaputra.biz.id.
**Lisensi Nonkomersial Maliki Studio:** gratis untuk belajar & usaha/organisasi sendiri. Dilarang dijual, dijual ulang, atau dipakai untuk jasa berbayar. Kredit wajib dipertahankan. Lihat `LICENSE`.
