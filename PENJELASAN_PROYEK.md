# Penjelasan Lengkap Proyek **Kantor AI 3D** (`dev-kantor-ai`)

Dokumentasi ini merangkum arsitektur, struktur berkas, alur data, mekanisme rendering 3D, sistem tema (*gaya*), hingga otomasi pengujian dan perekaman video pada proyek **Kantor AI 3D** (`kantor-ai-template`).

---

## 1. Gambaran Umum Proyek

**Kantor AI 3D** adalah aplikasi web interaktif berbasis **React 19 + TypeScript + Vite + Three.js** yang memvisualisasikan aktivitas harian tim agen AI di dalam sebuah kantor isometrik 3D.

Fitur utama yang tersedia:
- **Visualisasi Kantor 3D Ringan**: Seluruh objek (agen, meja, monitor, kursi, ruangan, hingga lingkungan sekitar) dibentuk dari geometri primitif Three.js (`BoxGeometry`, `SphereGeometry`, `CylinderGeometry`, `ConeGeometry`, `CapsuleGeometry`) dan tekstur prosedural kanvas 2D—tanpa mengunduh aset/model 3D eksternal (`.glb`/`.gltf`), sehingga ringan dijalankan di perangkat seluler maupun desktop.
- **Jadwal & Aktivitas Agen Real-Time**: Setiap agen bergerak dan beranimasi sesuai jadwal jam kerja (WIB) dan hari (Senin–Minggu): mengetik (`kerja`), menyusun laporan (`laporan`), membaca buku (`belajar`), bersantai/jalan-jalan (`siaga` ke Mission Board, meja kopi, atau sofa), atau tidak hadir (`pulang`).
- **Integrasi Laporan Agen (`src/laporan.json`)**: Menampilkan gelembung ringkasan di atas kepala agen secara bergantian, lencana `!` untuk butir yang menunggu keputusan, indikator `⚠` disertai meja berkedip merah untuk item mendesak, serta ringkasan **Mission Board** di HUD kiri bawah.
- **17 Gaya Visual 3D (`src/gaya/`)**: Terdiri dari 1 gaya bawaan (`asli`), 7 gaya *menyeluruh*, dan 9 gaya *paduan* (menambah dunia di sekitar kantor).
- **Mode Timelapse & Perekaman Video MP4**: Mendukung simulasi 1 hari kerja dalam 30 detik (`?timelapse=1`) dan skrip perekaman frame-by-frame headless Chrome + FFmpeg (`npm run rekam`) menjadi video vertikal (Reels/Shorts) maupun landscape.

---

## 2. Teknologi & Dependensi (`package.json`)

| Komponen | Paket / Versi | Peran |
|---|---|---|
| **UI Framework** | `react` & `react-dom` (`^19.3.0`) | Mengelola state aplikasi, HUD, overlay label 2D, pemilih gaya, dan modal detail agen. |
| **3D Engine** | `three` (`0.170.0`) + `@types/three` | Rendering WebGL menggunakan `OrthographicCamera`, pencahayaan dinamis siang/malam, dan proyeksi koordinat 3D ke 2D. |
| **Build Tool & Dev Server** | `vite` (`^8.3.1`), `@vitejs/plugin-react` (`^6.1.1`) | Server pengembangan (`localhost:5173`), bundling produksi (`dist/`), serta `runnerImport` untuk unit test Node.js. |
| **Bahasa** | `typescript` (`^7.0.2`) | Pemeriksaan tipe ketat (`strict: true` pada `tsconfig.json`). |
| **Testing & Video** | Node.js built-in (`node:assert/strict`), Chrome CDP, `ffmpeg` | Pengujian logika murni (`scripts/test.mjs`) dan rendering video MP4 deterministik (`scripts/rekam.mjs`). |

---

## 3. Struktur Berkas Proyek

```text
dev-kantor-ai/
├── index.html                  # HTML utama + pemuatan font Plus Jakarta Sans
├── package.json                # Skrip npm (dev, build, test, rekam) & dependensi
├── tsconfig.json               # Konfigurasi TypeScript (strict, ES2020, ESNext)
├── vite.config.ts              # Konfigurasi Vite + plugin React
├── AGENTS.md / CLAUDE.md / GEMINI.md # Aturan kolaborasi agen AI pada repo ini
├── README.md                   # Panduan ringkas penggunaan & kustomisasi
├── LICENSE                     # Ketentuan lisensi proyek
├── scripts/
│   ├── test.mjs                # Unit test logika kantor (office.ts & gaya/daftar.ts)
│   └── rekam.mjs               # Skrip perekam MP4 frame-by-frame via Chrome CDP + FFmpeg
├── skill/
│   └── kantor-ai-3-agen/       # Skill siap pakai untuk membuat kantor AI 3 agen
│       ├── SKILL.md
│       ├── LICENSE
│       └── kantor-ai-3-agen.zip
└── src/
    ├── main.tsx                # Entry point ReactDOM.createRoot & import styles.css
    ├── config.ts               # Konfigurasi kantor, ruangan, agen, jadwal, laporan, babak
    ├── laporan.json            # Data laporan harian tiap agen (ringkasan, menunggu, mendesak, angka)
    ├── office.ts               # Logika bisnis murni (jadwal, timelapse, idle walk, Mission Board)
    ├── App.tsx                 # Komponen UI utama, HUD, label overlay, modal detail, pemilih gaya
    ├── OfficeScene.tsx         # Komponen Three.js (geometri kantor, aktor, kamera, animasi)
    ├── styles.css              # Styling fullscreen, animasi CSS, tilt-shift, tema hologram
    └── gaya/
        ├── tipe.ts             # Interface InfoGaya & PembangunGaya
        ├── daftar.ts           # Metadata 17 gaya (ringan tanpa three.js) & resolver gayaAwal()
        ├── alat.ts             # Factory buatKit(), Pelacak resource, helper geometri & tekstur kanvas
        ├── index.ts            # Registry PEMBANGUN & buatKitGaya(id)
        ├── kakilima.ts         # Modul bersama untuk tema angkringan, pecellele, dan bakso
        └── <17 file gaya>.ts   # Implementasi masing-masing gaya 3D
```

---

## 4. Penjelasan Mendalam Tiap Modul Utama

### 4.1. Pusat Konfigurasi (`src/config.ts` & `src/laporan.json`)
File `src/config.ts` dirancang agar pengguna cukup mengubah satu berkas ini untuk menyesuaikan kantor:
- **`KANTOR`**: Nama (`nama`) dan subjudul (`subjudul`) yang tampil di HUD kiri atas.
- **`GAYA` & `TAMPIL_PEMILIH_GAYA`**: Menentukan tema default (`'asli'`) serta apakah tombol pemilih gaya di pojok kanan bawah ditampilkan.
- **`RUANGAN`**: Mendefinisikan 3 zona ruangan dari kiri ke kanan (`bizdev` di `x: -7..-1.8`, `keuangan` di `x: -1.8..2`, `studio` di `x: 2..7`), lengkap dengan warna lantai dan karpet.
- **`AGEN`**: Daftar 6 agen default (`raka`, `sekar`, `gilang`, `riska`, `esok`, `lita`), mencakup `key`, `nama`, `tugas`, `ruang`, `warna` baju, dan koordinat meja `(x, z)`.
- **`JADWAL`**: Jadwal mingguan (WIB) per agen atau `'*'` (semua agen), menentukan waktu mulai (`mulai`), durasi (`menit`), hari aktif (`1..7`), jenis aktivitas (`'kerja' | 'laporan' | 'belajar'`), dan teks label.
- **`JAM_KANTOR`**: Rentang operasional harian (`07:30`–`18:00`). Di luar jadwal khusus namun masih di dalam jam kantor (Senin–Jumat), agen berstatus `'siaga'`. Di luar itu, statusnya `'pulang'`.
- **`BABAK`**: Pembagian 3 babak untuk mode timelapse dengan total durasi `30 detik`:
  1. `07:28` – `08:44` (`12 detik`): *Pagi · radar & email*
  2. `15:36` – `16:10` (`9 detik`): *Sore · laporan harian*
  3. `19:52` – `20:26` (`9 detik`): *Malam · belajar*
- **`src/laporan.json`**: Memuat data dinamis harian per `key` agen:
  - `ringkasan`: Ditampilkan sebagai gelembung dialog di atas kepala agen.
  - `menunggu`: Daftar butir keputusan; memunculkan tombol tanda seru `!` pada tag agen dan masuk ke daftar Mission Board.
  - `mendesak`: Memunculkan ikon `⚠` pada tag dan membuat permukaan meja agen berkedip merah di scene 3D.
  - `angka`: Pasangan `{ label, nilai }` yang dirangkum di grid metrik Mission Board.

---

### 4.2. Mesin Logika Kantor (`src/office.ts`)
Berisi fungsi-fungsi murni (*pure functions*) tanpa ketergantungan DOM/Three.js sehingga mudah diuji di Node.js:
1. **`agentDoing(key, hari, time, selaluKerja)`**:
   - Jika `selaluKerja = true` (default kecuali ada `?libur=1`), hari Sabtu/Minggu (`hari > 5`) dipetakan menjadi Kamis (`wd = 4`) agar kantor demo tetap terlihat bekerja di akhir pekan.
   - Mencocokkan jam terhadap `JADWAL`, lalu fallback ke `siaga` (bila jam kerja Senin–Jumat) atau `pulang`.
2. **`officeDesks(hari, time, selaluKerja)`**:
   - Memetakan `AGEN` + `LAPORAN` menjadi array `DeskState` berisi posisi meja, status aktivitas, teks gelembung yang dipotong rapi hingga maksimal 110 karakter (`clip`), daftar `waiting`, dan `urgent`.
3. **`missionBoard(desks)`**:
   - Mengagregasi seluruh item `menunggu` dan metrik `angka` dari semua agen untuk ditampilkan pada Mission Board.
4. **`lapseAt(t)`**:
   - Menghitung waktu kantor (`HH:MM`) dan babak aktif secara siklis (`t % 30 detik`) berdasarkan `BABAK`.
5. **`idleAt(key, t)`**:
   - Mengatur siklus santai agen saat berstatus `siaga` dalam siklus **16 detik** (dengan offset `index * 5.3` detik antar agen agar tidak berjalan bersamaan).
   - Agen bergantian mengunjungi 3 titik (`'papan'` / Mission Board, `'kopi'` / meja kopi, `'sofa'`) dengan interpolasi *smoothstep* (`ease`): berjalan pergi (0–2.5 dtk), diam di lokasi (2.5–8 dtk), berjalan kembali ke meja (8–10.5 dtk), dan duduk di meja (10.5–16 dtk).
6. **`params(URLSearchParams)`**:
   - Membaca query URL: `?timelapse=1`, `?rekam=1`, `?jam=08.10` (atau `08:10`), dan `?libur=1`.

---

### 4.3. Lapisan UI & Sinkronisasi State (`src/App.tsx` & `src/styles.css`)
`App.tsx` bertindak sebagai pengorkestrasi antara state waktu, logika `office.ts`, canvas 3D `OfficeScene`, dan elemen HTML overlay:
- **Manajemen Waktu Dual-Mode**:
  - **Mode Interaktif Normal**: Interval setiap `100ms` memperbarui `t` (detik sejak mount) dan `now` (`Date` saat ini).
  - **Mode Rekam (`?rekam=1`)**: Tidak menjalankan interval sendiri; mendaftarkan fungsi global `window.__koFrame(x)` yang memanggil `flushSync(() => setT(x))` lalu memicu `drive.current(x)` agar setiap frame video tergambar secara deterministik.
- **Lazy Loading Scene 3D**: `OfficeScene` dimuat menggunakan `React.lazy` + `<Suspense>` agar UI awal cepat tampil.
- **Sistem Overlay 2D (`ko-layer`)**:
  - Label nama agen (`Tag`), indikator pikiran (`</>` saat `kerja`, `•••` saat `laporan`, `📖` saat `belajar`, `☕`/`📌`/`💬` saat santai), gelembung ringkasan bergantian setiap `2.5 detik` (`spotKey`), tombol `!`, ikon `⚠`, serta pin `Mission Board` dirender sebagai DOM HTML biasa di atas `<canvas>`.
  - Posisi elemen DOM diperbarui langsung oleh `OfficeScene.tsx` via `ref` dan CSS `transform: translate3d(x, y, 0)` tanpa memicu re-render React setiap frame.
- **HUD & Kontrol**:
  - **Header (`ko-hud`)**: Badge status live + jumlah agen bekerja/santai/misi, serta jam & tanggal Indonesia.
  - **Mission Board Mini (`ko-mini`)**: Menampilkan hingga 3 butir menunggu teratas dan 4 metrik angka.
  - **Modal Detail (`ko-sheet`)**: Muncul saat nama agen atau tombol `!` diklik, menampilkan tugas, aktivitas sekarang, ringkasan, peringatan mendesak, dan seluruh butir menunggu.
  - **Pemilih Gaya (`ko-gaya`)**: Mengubah state `gaya`, menyimpannya ke `localStorage` (`kantor-ai-gaya`), dan memperbarui URL via `history.replaceState` tanpa reload halaman.

---

### 4.4. Mesin Scene 3D (`src/OfficeScene.tsx`)
Menggunakan **Three.js** dengan alur sebagai berikut:

1. **Inisialisasi Renderer & Kamera**:
   - Menggunakan `WebGLRenderer` dengan `alpha: true`, `powerPreference: manual ? 'high-performance' : 'low-power'`, `preserveDrawingBuffer: !!manual` (wajib saat screenshot CDP di mode rekam).
   - Membatasi `devicePixelRatio` maksimal `1.5` di perangkat sentuh (`pointer: coarse`) dan `2` di desktop, serta menurunkan target FPS ke 30 fps di layar sentuh demi hemat baterai.
   - Menggunakan `OrthographicCamera` yang responsif (`ResizeObserver`). Pada rasio layar vertikal (`aspect < 0.8`), kamera otomatis berputar (`a = 1.15`) agar kantor memanjang rapi untuk format video Reels/TikTok (`9:16`).

2. **Pembangunan Dunia & Ruangan**:
   - Semua geometri (`kotak`, `bola`, `tabung`, `kerucut`, `kapsul`) dan material (`bahan`) dibuat melalui `Kit` gaya aktif (`buatKitGaya(gaya)`).
   - Membangun lantai 3 ruangan, garis lantai, karpet, alas bangunan, dinding belakang & kiri, partisi antar-ruangan (dengan celah koridor), jendela kaca, papan nama ruangan, Mission Board beserta 8 sticky notes warna-warni, 2 rak buku, 5 tanaman pot, sofa + meja tamu, meja kopi + mesin kopi + gelas, serta 3 lampu gantung.
   - Jika gaya memiliki fungsi `dunia()`, lingkungan tambahan dibangun dan offset elevasi (`dunia.tinggi`) diterapkan ke grup `kantor` dan target kamera. Jika `dunia.gantiLuar` bernilai falsy, halaman rumput, pohon, batu pijakan, dan awan bawaan akan dibangun di luar kantor.

3. **Pembangunan Meja & Karakter Agen (`Actor`)**:
   - Setiap agen memiliki meja kerja, monitor (plus monitor kedua khusus ruangan `bizdev`), keyboard/kertas, pot kecil, buku (muncul saat `belajar`), lampu meja + `PointLight` malam (aktif di desktop), kursi, bayangan lingkaran semi-transparan, serta rig karakter (`root`, `body`, `head`, `hair`, `armL`, `armR`, `legL`, `legR`).

4. **Loop Animasi & Kamera Sutradara (`draw(t)`)**:
   - **Kamera Sinematik**: Setiap `SHOT = 3.2` detik kamera berpindah mulus (*smoothstep* lerp + zoom): pada indeks kelipatan 3 menampilkan *wide shot* seluruh kantor, sedangkan indeks lainnya menyorot *close-up* agen yang sedang terlihat secara bergiliran.
   - **Peralihan Siang/Malam**: Saat `night` (`>= 18:30` atau `< 06:00`) atau `K.selaluMalam` aktif, intensitas lampu langit/matahari turun, kaca jendela meredup, lampu gantung & lampu meja menyala, dan kabut berubah ke warna malam.
   - **Pathfinding Koridor**: Saat agen berstatus `siaga` menuju titik santai (`papan`, `kopi`, `sofa`), fungsi `pathAt()` mengarahkan karakter keluar ke koridor `z = 0.05` terlebih dahulu, bergerak sepanjang sumbu X melewati pintu partisi, baru masuk ke titik tujuan—sehingga agen tidak pernah menembus tembok partisi.
   - **Proyeksi Label 2D**: Setiap frame, koordinat 3D kepala agen dan Mission Board diproyeksikan dengan `proj.copy(at).project(camera)` ke koordinat piksel kanvas dan diterapkan ke elemen DOM overlay.

5. **Pembersihan Memori (*Cleanup*)**:
   - Mendukung jeda otomatis ketika tab tersembunyi (`visibilitychange`) atau kanvas keluar dari viewport (`IntersectionObserver`), dan melakukan `dispose()` seluruh geometri, material, tekstur, serta `WebGLRenderer` saat unmount atau ganti gaya.

---

### 4.5. Sistem 17 Gaya Visual (`src/gaya/`)
Arsitektur gaya memisahkan **metadata UI** (`daftar.ts`) dari **implementasi Three.js** (`index.ts` & `<id>.ts`) agar pemuatan awal tetap ringan:

- **Abstraksi `Kit` (`src/gaya/alat.ts`)**: Setiap komponen scene mengirimkan `Peran` objek (33 peran, seperti `'lantai'`, `'dinding'`, `'meja'`, `'baju'`, `'kulit'`, `'kaca'`, `'layar'`, `'neon'`, dll.). Masing-masing gaya cukup menimpa bagian yang ingin diubah melalui `buatKit(pelacak, opsi)`:
  - `warna()` & `bahan()`: Mengubah palet, tipe material (`MeshLambertMaterial`, `MeshStandardMaterial`, `MeshPhongMaterial`), transparansi, *bumpMap*, atau tekstur kanvas.
  - `kotak()`, `bola()`, `tabung()`, `kerucut()`, `kapsul()`: Mengubah bentuk geometri (misalnya `kotakBulat()`/`tabungBulat()` untuk plastisin *clay* & *vinyl*, atau pikselisasi untuk *voxel*).
  - `hias(mesh, peran)`: Menambahkan dekorasi pasca-pembuatan mesh (misalnya garis tepi `EdgesGeometry` bercahaya cyan pada gaya `hologram`, atau garis tinta pada `stickman`).
  - `dunia(konteks)`: Menambah dunia 3D eksternal, animasi khusus (seperti partikel data mengalir ke Mission Board di `hologram`), serta mengatur jarak kamera/zoom.

- **Daftar 17 Gaya**:
  1. **Bawaan (1)**: `asli` (bentuk sederhana hangat, paling ringan).
  2. **Menyeluruh (7)** — mengubah bentuk & material seluruh objek:
     - `clay` (plastisin pastel, sudut bulat, bump tekstur sidik jari)
     - `felt` (kain flanel/wol berserat dan efek jahitan)
     - `voxel` (balok piksel bergaya gim kotak-kotak)
     - `vinyl` (mainan vinyl mengilap, karakter *chibi* berkepala besar)
     - `diorama` (miniatur meja dengan efek *tilt-shift* CSS di atas & bawah)
     - `kayu` (balok kayu mainan & boneka pasak)
     - `stickman` (dunia putih bergaris tinta, agen batang tipis)
  3. **Paduan (9)** — membangun lingkungan/dunia di sekeliling kantor:
     - `pulau` (pulau melayang di atas laut pastel & awan)
     - `toko` (toko di pinggir trotoar lengkap dengan papan nama & lampu jalan)
     - `menara` (menara neon malam bertumpuk dengan tangga zigzag)
     - `taman` (paviliun di taman dengan kolam, jembatan, pergola, dan cemara)
     - `gedung30` (kantor berada di lantai 13 *cutaway* gedung voxel 30 lantai)
     - `hologram` (blueprint malam, lantai grid cyan, dinding kaca transparan, partikel data animasi)
     - `angkringan` (suasana angkringan malam: tikar lesehan, gerobak terpal, tungku arang, bohlam kuning, motor)
     - `pecellele` (warung tenda pecel lele: spanduk lukis, meja panjang, bangku plastik, penggorengan, kabel listrik)
     - `bakso` (suasana siang depan sekolah: gerobak bakso & es, payung pelangi, pagar sekolah, sepeda)

---

## 5. Pengujian & Perekaman Video (`scripts/`)

### 5.1. Pengujian Unit (`scripts/test.mjs`)
Dijalankan dengan `npm test`. Menggunakan `vite.runnerImport` untuk mengimpor langsung modul TypeScript (`src/office.ts` dan `src/gaya/daftar.ts`) dan menjalankan 6 kelompok asersi:
1. Jadwal pagi, laporan, belajar, hari kerja vs akhir pekan (`alwaysWork`).
2. Perhitungan babak dan siklus 30 detik pada `lapseAt`.
3. Pergerakan siklus santai `idleAt` mengunjungi berbagai titik dan kembali ke meja.
4. Kelengkapan `officeDesks` (6 meja) dan agregasi `missionBoard`.
5. Parsing parameter URL (`?timelapse=1&rekam=1&jam=08.10`).
6. Kelengkapan 17 gaya (`9` gaya paduan), prioritas `gayaAwal`, dan fallback `cariGaya`.

### 5.2. Perekam Video MP4 (`scripts/rekam.mjs`)
Dijalankan dengan `npm run rekam -- <nama-file.mp4>` saat `npm run dev` sedang aktif.
- Menjalankan Google Chrome/Chromium headless dengan `--remote-debugging-port=9333`.
- Membuka halaman dengan parameter `/?timelapse=1&rekam=1` (opsional `&gaya=<id>`).
- Memanggil `window.__koFrame(f / FPS)` untuk setiap frame secara presisi (default `1080×1920`, `30 fps`, `30 detik` = 900 frame) dan menangkap gambar JPEG lewat Chrome DevTools Protocol (`Page.captureScreenshot`).
- Menggabungkan seluruh frame menjadi MP4 H.264 (`libx264`, `yuv420p`, `-crf 18`, `-movflags +faststart`) menggunakan `ffmpeg`, lalu membersihkan folder frame sementara.

---

## 6. Skill Bawaan (`skill/kantor-ai-3-agen/`)

Proyek ini juga menyertakan paket skill `kantor-ai-3-agen` (`SKILL.md` dan arsip `.zip`) yang dapat dipasang oleh pengguna ke agen AI mereka (Claude Code / Codex / Antigravity) untuk secara interaktif mengonversi template 6 agen menjadi **kantor 3 agen** (Riset, Admin, Konten) yang disesuaikan dengan nama bisnis, bidang usaha, dan laporan riil mereka.

---

## 7. Ringkasan Perintah Pengembangan

| Perintah | Fungsi |
|---|---|
| `npm install` | Memasang seluruh dependensi proyek. |
| `npm run dev` | Menjalankan server pengembangan Vite di `http://localhost:5173`. |
| `npm test` | Menjalankan 6 unit test logika kantor dan daftar gaya (`scripts/test.mjs`). |
| `npm run build` | Melakukan typecheck `tsc -b` dan mem-build aplikasi produksi ke folder `dist/`. |
| `npm run rekam -- out.mp4` | Merekam mode timelapse menjadi file video MP4 (membutuhkan `npm run dev` aktif, Chrome, dan `ffmpeg`). |

### Parameter URL yang Didukung
- `/?jam=08.10` — Mengunci jam kantor ke waktu tertentu (`HH.MM` atau `HH:MM`).
- `/?timelapse=1` — Memutar simulasi 1 hari penuh (3 babak) dalam 30 detik berulang.
- `/?libur=1` — Mengikuti hari akhir pekan sungguhan (secara default kantor demo tetap aktif di akhir pekan).
- `/?gaya=<id>` — Mengaktifkan salah satu dari 17 gaya 3D langsung dari URL.
- `/?rekam=1` — Mengaktifkan mode render frame manual via `window.__koFrame(t)` untuk skrip perekam.
