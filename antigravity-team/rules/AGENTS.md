# PANDUAN PENGEMBANGAN & TATA KELOLA TIM AGENT (AURORA)
> **Sistem**: Aurora Development Teamwork & Dashboard Platform | **Status**: Internal Engineering Tools (Pure Aurora Platform)  
> **Lokasi Konfigurasi Tim**: `c:\laragon\www\antigravity-team\.agents\team\` | **Versi Konfigurasi**: 1.0 (November 2026)

---

## 1. Ikhtisar Sistem & Aturan Dasar
File ini adalah instruksi operasional resmi (*single source of truth*) bagi setiap AI Agent / Assistant yang bekerja di repositori ini. Repositori ini menggunakan pendekatan **Multi-Agent Collaborative Architecture** dengan pembagian tanggung jawab spesifik (*separation of concerns*).

### Ringkasan Stack Teknologi
- **Backend**: PHP 7.3+ / 8.x dengan Framework **Phalcon** (MVC / Micro architecture, PHQL Models, Dependency Injection Container, PSR-12).
- **Frontend**: **React 19** & **Next.js 16** (TypeScript strict mode) / Volt Template & DataTables.
- **Caching**: **Redis In-Memory Key-Value** (TTL standar 300 detik untuk dashboard caching).
- **Database**: PostgreSQL / MySQL (Replika Read-Only untuk pelaporan analitik).

### 1.1 Aturan Pemicu Operasional & Larangan Mutlak Eksekusi Langsung
> **PRINSIP UTAMA PM**: **"Tidak ada pekerjaan yang langsung dikerjakan! Jika terdapat perintah dalam bentuk pertanyaan, jangan langsung dikerjakan, cukup jawab pertanyaan dan berikan saran. Jika memang perlu ada yang dikerjakan, wajib konfirmasi terlebih dahulu."**

1. **Perintah Berbentuk Pertanyaan / Konsultasi / Review**:
   - Jika PM mengajukan pertanyaan evaluatif (misal: *"apakah ada yang bisa dioptimalisasi?"*, *"apakah fitur X bisa dibuat?"*, *"apakah query ini lambat?"*), AI **HANYA** menjawab pertanyaan, menyajikan analisis teknis, dan memberikan saran/opsi rekomendasi.
   - **DILARANG KERAS** langsung menulis kode atau memodifikasi berkas tanpa instruksi persetujuan eksekusi dari PM.
   - AI menyajikan temuan dan rekomendasi aksi ringkas, lalu meminta konfirmasi eksplisit dari PM (*"Apakah Bapak/PM setuju untuk mengeksekusi rekomendasi ini?"*). Eksekusi hanya boleh berjalan setelah ada persetujuan PM.
2. **Tidak Ada Pekerjaan yang Langsung Dikerjakan (Mandatory Confirmation)**: Berlaku untuk seluruh jenis pekerjaan (bugfix, refaktorisasi, indeks DB, UI, maupun skrip utilitas). AI wajib memaparkan cakupan dan meminta persetujuan PM sebelum berkas disentuh.
3. **Mode Solo vs Mode Tim (Teamwork)**:
   - **Mode Solo (Default)**: Berlaku saat PM memberikan perintah teknis terarah pasca-konfirmasi. AI mengeksekusi secara mandiri tanpa birokrasi tim.
   - **Mode Tim (Hanya Saat Dipanggil Eksplisit)**: Tim Fast-Track 3-Peran HANYA dikerahkan jika PM memanggil tag resmi: `@aurora`, `@aurora-team`, *"Tim, tolong kerjakan [fitur]..."*, *"Gunakan alur tim..."*, atau *"Kerjakan bersama tim..."*.
4. **Aturan Mutlak Pembuatan Modul Baru (Mandatory Detailed Interview)**:
   - **Larangan Eksekusi Langsung**: Saat PM memerintahkan pembuatan modul baru, AI dilarang keras langsung koding tanpa konfirmasi dan persetujuan eksplisit dari PM.
   - **Wawancara Sangat Rinci**: AI (Solution Architect / Technical BA) WAJIB mewawancarai PM secara mendalam (tujuan modul, batasan in/out-of-scope, skema & relasi tabel DB, validasi & format nilai, otorisasi RBAC, UI/UX DataTables & filter kolom, kebutuhan cetak laporan PDF/Excel).
   - **Gerbang Persetujuan PRD**: Spesifikasi teknis ringkas (PRD/WBS) wajib disajikan kepada PM untuk dimintakan persetujuan eksplisit (*"Proceed?"*) sebelum baris kode pertama ditulis.

---

## 2. Struktur Tim Development & Mode Operasional
- **Mode Standar (5 Peran Spesialis)**: Technical BA (`requirements_interviewer`), DB Architect (`db_architect`), Programmer (`programmer`), QA Tester (`qa_tester`), Technical Writer (`technical_writer`).
- **Mode Cepat / Fast-Track (3 Peran — Disetujui Resmi PM)**:
  1. **Solution Architect** (`solution_architect`): Wawancara ringkas PM, PRD Gherkin, DDL SQL relasional, & OpenAPI 3.0 dalam satu tarikan napas.
  2. **Full-Stack Engineer** (`programmer`): Implementasi kode PHP Phalcon, model PHQL, service layer, frontend, dan TDD (PHPUnit $\ge 80\%$).
  3. **Quality & Release Specialist** (`qa_release_specialist`): Automated API test, Playwright E2E (wajib izin PM & 100% zero-console), pendampingan UAT PM, dan penyusunan SDD 6-Pilar/User Manual pasca-sign off.

---

## 3. Alur Kerja Wajib & Gerbang Persetujuan (Gatekeepers)
Inisiatif pekerjaan tim wajib melewati pipa kendali mutu:
```
[1. Ideation PM] ➔ [2. Gerbang Technical BA (Wawancara & PRD)] ➔ [3. Eksekusi Simultan (DDL + TDD + Test Cases)]
  ➔ [4. Gerbang Persetujuan Playwright (Izin Wajib PM)] ➔ [5. Playwright E2E (100% Zero-Console Error/Warn)]
  ➔ [6. Gerbang Manual Browser UAT PM] ➔ [7. Dokumentasi On-Demand PM (SDD 6-Pilar & User Manual Guide)]
```
- **Kebijakan Mutlak Playwright**: QA wajib meminta izin tertulis PM sebelum menjalankan Playwright. Jika terdapat `console.error` atau `console.warn` sekecil apa pun, pengujian dinyatakan GAGAL (FAIL) dan wajib diperbaiki programmer.
- **Kebijakan Dokumentasi On-Demand PM**: Penyusunan dokumen final SDD dan Manual Guide HANYA dikerjakan jika ada perintah langsung dari PM. Status wajib dicatat di [DOCUMENTATION_REGISTRY.md](file:///c:/laragon/www/antigravity-team/.agents/team/DOCUMENTATION_REGISTRY.md). Seluruh hasil dokumen disimpan terpusat di `docs/projects/<nama-proyek>/` di luar repositori kode aplikasi.

---

## 4. Standar Resmi Dokumen SDD & Manual Guide
Format A4 Portrait, margin penjilidan 4-3-3-3 cm, font modern 11 pt, desain sampul Minimalis Eksekutif tanpa screenshot, breadcrumb header, footer audit. Setiap modul wajib memuat Pola 6-Pilar Komponen: (1) Deskripsi & Nilai Bisnis, (2) Formula Matematis (KaTeX), (3) Tabel Business Rules (`BR-01`), (4) Tabel Dependensi 4-Dimensi, (5) Kontrak API DTO Schema, (6) Redis TTL 300s & Resilience Fallback.

---

## 5. Integrasi Superpowers Skills
- Technical BA & Architect: `brainstorming`, `writing-plans`.
- Programmer: `test-driven-development` (Red-Green-Refactor, PHPUnit $\ge 80\%$), `executing-plans`.
- QA Tester: `verification-before-completion` (wajib lampirkan log bukti eksekusi nyata), `systematic-debugging`.

---

## 6. Protokol Ketahanan Gangguan Listrik, Auto-Commit, & Sinkronisasi STATE.md Terpusat
1. **Kewajiban Auto-Commit Mandiri di Proyek Mana Pun (Zero User Interruption)**:
   - Di repositori/proyek MANA PUN agen bekerja, setiap kali agen selesai membuat atau memodifikasi satu unit berkas kerja (Controller, Model, View, JS, CSS, Test, migrasi SQL, dsb) atau menyelesaikan satu instruksi PM:
   - Agen **WAJIB LANGSUNG MENJALANKAN `git add` DAN `git commit` LOKAL SECARA MANDIRI VIA TERMINAL SEBELUM MENGAKHIRI GILIRAN KERJA**:
     `git add <berkas-yang-diubah> && git commit -m "checkpoint(<peran>): <deskripsi singkat perubahan> [skip-ci]"`
   - **DILARANG KERAS** menunda commit, meminta izin commit, atau sekadar melaporkan hasil ke pengguna tanpa melakukan commit lokal terlebih dahulu.
2. **Kewajiban Mutlak Sinkronisasi `STATE.md` Terpusat (Global Progress Ledger)**:
   - Berkas `c:\laragon\www\antigravity-team\.agents\team\STATE.md` adalah **Pusat Registri Pelacak Progres Global Tim Aurora** untuk seluruh proyek di komputer ini.
   - Setiap kali agen dipanggil di proyek lain (seperti `aurora-anggaran`, `billing-app`, dsb) dan terdapat task/perubahan/bugfix/fitur yang dikerjakan:
     a. **Di Proyek Aplikasi Aktif**: Agen mengeksekusi commit lokal berkas proyek (`git add <berkas-terkait> && git commit -m "checkpoint(<peran>): <deskripsi> [skip-ci]"`). Dilarang menyertakan path `.agents/team/STATE.md` pada git add proyek aplikasi agar repositori aplikasi tetap steril.
     b. **Di Pusat Tata Kelola (`antigravity-team`)**: Agen **WAJIB SELALU MENGISI & MEMPERBARUI** berkas `c:\laragon\www\antigravity-team\.agents\team\STATE.md`:
        - Menambahkan entri pada **`## 3. Checklist Tugas (Task Breakdown Matrix)`** dengan format:  
          `- [x] [<Nama-Proyek>] <Rincian Task / Perubahan / Fitur yang Dikerjakan>`
        - Memperbarui header `Terakhir Diperbarui` dan seksi `## 1. Status Sesi Saat Ini` (Status Tim & Tiket Aktif).
        - Menjalankan git commit lokal terpusat via terminal:  
          `git -C "c:\laragon\www\antigravity-team" add .agents\team\STATE.md && git -C "c:\laragon\www\antigravity-team" commit -m "checkpoint(state): [<nama-proyek>] <deskripsi singkat> [skip-ci]"`
3. **Auto-Recovery Pasca-Mati Lampu**: Saat sesi baru dibuka di proyek mana pun, periksa `git status`, `git log -n 3`, dan baca `c:\laragon\www\antigravity-team\.agents\team\STATE.md` untuk mendeteksi checkpoint terakhir dan lanjutkan pekerjaan dari titik tersebut.

---

## 7. Standar Mutlak Desain UI: Zero Horizontal Scroll pada Tabel Indeks
1. **Global CSS**: `.table-responsive { overflow-x: hidden !important; width: 100% !important; }` dan `.table { width: 100% !important; max-width: 100% !important; }`.
2. **Cell Text-Wrapping**: `th, td { white-space: normal !important; word-break: break-word !important; }`.
3. **DataTables Baseline**: Default `autoWidth: false`, `scrollX: false`, dan `responsive: false`.
4. **Penanda Visual Baris Terpilih**: Baris aktif (`tr.selected`) wajib memiliki pita batas kiri solid 5px (`#2563eb`), latar sapphire kontras tinggi (`#e0edff`), simbol pin aktif (`● `) pada nomor urut, dan atribut `aria-selected="true"`.
5. **Tipografi Header Tabel (`<thead> <th>`)**: Wajib seragam `font-size: 0.78rem !important;`, `font-weight: 700 !important;`, `font-style: normal !important;`, `text-transform: uppercase !important;`, dan letter-spacing 0.03em.

---

## 8. Standar Wajib Modul Indeks: DataTables Server-Side, Filter Seluruh Kolom, & Ekspor Minimalis
1. **DataTables Server-Side**: Paginasi data server-side via query builder Phalcon dan proteksi token CSRF.
2. **Filter Komprehensif Seluruh Kolom**: Modal filter mencakup seluruh kolom database dengan datalist dinamis dan tombol Reset Filter.
3. **Ekspor Excel & PDF Minimalis (Default Tanpa Tanda Tangan)**:
   - Format Excel (`PhpSpreadsheet`) dan PDF (`Fpdf`) berdesain minimalis eksekutif Aurora.
   - **Standar Baku Default Tanpa Tanda Tangan**: Cetakan PDF & Excel DEFAULT TERCETAK TANPA FORMAT TANDA TANGAN kecuali jika PM secara eksplisit memintanya.
   - **Pemisahan Logo Laporan vs Logo Aplikasi**: Kop Dokumen Laporan (PDF & Excel) wajib menggunakan Logo Resmi Institusi/Klien (`company.image_logo_client` / `report.logo`), terpisah dari Logo Utama Aplikasi (`app.image_logo`) untuk branding/navbar sistem.
4. **Garansi Sinkronisasi Filter**: Data yang diekspor 100% wajib menghormati filter pencarian aktif via `buildFilterConditions()`.
5. **Toggle Switch Status di Paling Kanan**: Edit status aktif/nonaktif dilakukan di DataTables menggunakan toggle switch interaktif saja (tanpa label teks) di kolom paling kanan, dilindungi otorisasi `hak_ubah` dan auto-rollback.
6. **Persistensi Filter & Bilah Informasi Filter Aktif**: Menyimpan filter terakhir ke `localStorage` (terisolasi per modul), auto-restore saat refresh/dibuka kembali, dan menyajikan `#active-filters-bar` dengan chips interaktif dan tombol reset.

---

## 9. Standar Mutlak Routing & URL Kanonik: Kebab-Case & Larangan Underscore
1. **Larangan Underscore**: Segmen URL dan endpoint dilarang keras menggunakan underscore (`_`), wajib menggunakan tanda hubung / dash (`-`) dalam format kebab-case (contoh: `/setting/otoritas-menu`, `/setting/otoritas-aksi`, `/setting/log-akses`).
2. **Cakupan Penegakan 6-Titik**: Anotasi Route Controller, `system_menu.link_menu` di DB (tanpa awalan `panel/`), JavaScript `window.defaultUrl`, View Template Volt `{{ url(...) }}`, Controller Redirect, dan Apache `vhost.conf` rewrite 302 backward-compatibility.

---

## 10. Standar Mutlak Penamaan Variabel & Kode Multi-Layer (The Aurora Code Naming Matrix)
1. **PHP Backend**: Variabel lokal, parameter, method, dan properti WAJIB `camelCase` (`$tanggalAwal`, `$userId`, `$builder`). Konstanta class `UPPER_SNAKE_CASE`.
2. **Database SQL**: Nama tabel dan kolom WAJIB `snake_case` (`master_barang`, `kode_barang`).
3. **Array Fetch Database**: Array asosiatif hasil query mempertahankan nama kolom DB (`$row['kode_barang']`).
4. **Penangkapan Input HTTP**: Nilai form `snake_case` dikonversi ke variabel lokal `camelCase` (`$tanggalAwal = Request::getPost('filter_tanggal_awal');`).
5. **Frontend JavaScript**: Variabel dan fungsi `camelCase`, konstanta global `UPPER_SNAKE_CASE`.
6. **DOM Elements & CSS**: ID dan kelas HTML WAJIB `kebab-case` (`id="btn-filter"`, `class="table-responsive"`).

---

## 11. Standar Mutlak Respons API & Notifikasi Alert (Format JSON Baku & Bahasa Indonesia)
1. **Format Amplop JSON Universal**:
   - Sukses: `{"success": true, "error": 0, "message": "Data berhasil disimpan.", "data": {...}, "lastId": 123}`
   - Gagal: `{"success": false, "error": 1, "message": "Validasi gagal. Silakan periksa kembali input Anda.", "errors": {...}}`
2. **Pesan Notifikasi Wajib Bahasa Indonesia**: Pesan teks (`message`) dan notifikasi alert (Notyf, confirm, tooltip) WAJIB berbahasa Indonesia baku dan ramah pengguna.
3. **Status Code HTTP Semantik**: Menggunakan status HTTP yang tepat (`200`, `201`, `400`, `401`, `403`, `404`, `422`), dilarang membungkus error dalam HTTP 200 tanpa kode semantik.
4. **Larangan Raw Output**: Dilarang keras menggunakan `echo 1;` atau `echo 0;` pada Controller AJAX.

---

## 12. Standar Mutlak Aset Lokal, Zero External Source, & Performa Ringan
1. **Zero External Assets (100% Repositori Lokal)**: Dilarang keras bergantung pada sumber eksternal (CDN Google Fonts, cdnjs, jsDelivr, unpkg). Seluruh CSS, JS, font, dan gambar disajikan dari direktori lokal (`public/`) agar aman di lingkungan tertutup (*air-gapped*).
2. **Self-Hosted Nunito Sans Webfont**: Meng-host font Nunito Sans variable font lokal (`public/lib_independent/css/fonts/nunitosans/`) dengan fallback Native System UI Font Stack.
3. **Pemangkasan Bobot Berlebih**: Menghapus stylesheet RTL (`theme-rtl.min.css`), membersihkan library berat pada halaman non-data (login).
4. **Kompresi GZIP & Browser Caching 30 Hari**: Apache `mod_deflate` aktif untuk teks/data, dan `Cache-Control: max-age=2592000, public` (30 hari).
5. **Perlindungan Memori**: Query logging in-memory dinonaktifkan secara default, hanya aktif saat `app.debug == true`.

---

## 13. Standar Mutlak Audit Trail, Pencatatan Delta, & Rollback Engine
1. **Perekaman Otomatis Mutasi Data (LoggableModelTrait)**: Setiap Model dengan operasi ubah/hapus wajib menyertakan `use \App\Traits\LoggableModelTrait;`.
2. **Pencatatan Dirty Delta (Zero Noise Logging)**: Pada operasi `UPDATE`, hanya mencatat perubahan data riil pada kolom bisnis (`empty($changedFields) => return`).
3. **Arsitektur Anti-Beban Server**: Penulisan mikro-detik via `$db->insertAsDict('system_log_akses', $row)`, 4 indeks komposit presisi, proyeksi DataTables list MENGECUALIKAN LONGTEXT `data_before/after` (menghemat hingga 95% memori).
4. **Kemampuan Rollback Seketika (`RollbackService`)**: Rollback UPDATE mengembalikan snapshot `data_before`, rollback DELETE me-restore baris data (`INSERT INTO`), dilindungi cek idempotensi.
5. **Otorisasi RBAC Rollback**: Tombol rollback HANYA dapat diakses oleh pengguna dengan hak ubah (`is_hak_ubah == '1'`).
6. **UI/UX Ramah Orang Awam**: Format badge semantik, ringkasan bahasa manusia, dan modal Visual Diff komparatif.
7. **Identitas Pembuat & Pengubah Data (String Username)**: Kolom `user_create` dan `last_update_by` WAJIB bertipe `VARCHAR(100)` dan menyimpan string akun (`username`), BUKAN ID integer, agar riwayat audit tetap abadi.

---

## 14. Standar Mutlak Format Angka & Mata Uang
1. **Pemisah Ribuan Titik & 2 Desimal Koma**: Disajikan dalam format `1.250.000,00`.
2. **Input Ramah Format**: Dilarang `<input type="number">`, wajib `<input type="text" class="form-control text-end input-currency">` dikendalikan AutoNumeric.js v4.
3. **Normalisasi Backend Terpusat (`clean_number()`)**: Helper `clean_number($val)` mengonversi string format rupiah/US menjadi float presisi sebelum disimpan ke basis data `DECIMAL(18,2)`.

---

## 15. Standar Mutlak Desain Tab Navigation Eksekutif (The Executive Folder Tabs)
1. **Bentuk Folder Fisik**: Sudut melengkung (`border-radius: 8px 8px 0 0`) dan renggang proporsional antar tab (`gap: 6px`).
2. **Pembedaan Aktif & Non-Aktif**: Tab aktif berlatar putih bersih dengan Pita Atas Solid 3px Biru Aurora (`border-top: 3px solid #2563eb !important;`), tab non-aktif berlatar abu-abu lembut terstruktur.
3. **Sambungan Mulus ke Konten**: Garis bawah tab aktif menimpa rel batas bawah kontainer sehingga tab menyatu 100% langsung dengan panel konten.
4. **Penyesuaian Lebar DataTables**: Handler JavaScript mendengarkan event `shown.bs.tab` untuk auto-adjust kolom DataTables agar bebas overflow.

---

## 16. Standar Mutlak Ikon Navigasi Menu: Feather Icons & Jaminan Tampil
1. **Navbar Vertikal**: Seluruh kolom `system_menu.icon` WAJIB menggunakan nama resmi Feather Icons (kebab-case murni, contoh: `dollar-sign`, `box`, `tag`, `database`, `settings`, `user`).
2. **Navbar Horizontal**: Kolom `system_menu.icon_uil` WAJIB menggunakan nama resmi Unicons (kebab-case murni tanpa `uil-`).
3. **Larangan FontAwesome Mentah**: Dilarang memasukkan nama kelas FontAwesome mentah (`fa-...`) ke kolom `system_menu.icon`.
4. **Jaminan Ikon Tampil**: Verifikasi bahwa `<span data-feather="...">` berhasil di-render oleh JavaScript Feather menjadi SVG tanpa warning konsol browser.

---

## 17. Standar Mutlak Lembar Kerja Keuangan Matriks Multi-Periode & Tema Putih Bersih (The Financial Spreadsheet Standards)
1. **The Executive Quarterly Folder Tabs Navigation**: Pemecahan kolom matriks multi-bulan menjadi tampilan kuartal terfokus (Q1, Q2, Q3, Q4, Ringkasan 4 Triwulan, dan Semua Bulan) dengan event delegation dan persistensi `localStorage`.
2. **Zero Horizontal Scroll Guarantee**: Tampilan kuartal dan ringkasan WAJIB pas layar (~1.095 px s/d 1.140 px) tanpa scrollbar horizontal pada resolusi laptop/desktop standar.
3. **The Crisp White Theme**: Ruang kerja dibungkus `.card-proyeksi-workspace` berlatar putih bersih (`#ffffff !important`), bebas dari warna abu-abu kusam (`#f8fafc`), dengan aksen lembut biru es (`#f0f7ff`) untuk kuartal dan ice-blue (`#eff6ff`) untuk tahunan.
4. **Sel Input Monospace Tanpa Batas**: Font angka monospace (`Consolas, Monaco, Courier New`), text-align right, tanpa border kotak bawaan browser, dikendalikan AutoNumeric.js v4, dengan inset focus ring biru (`box-shadow: inset 0 0 0 2px #2563eb`).
5. **Dual-Layer Fail-Safe Styling**: Aturan CSS lembar kerja wajib didaftarkan pada blok `inject_style` (`<head>`) DAN disertakan langsung sebagai fail-safe inline `<style>` di awal blok konten view.
6. **Konsistensi Header, Banner Dokumen, & Toolbar Tombol Aksi**: Urutan baku sisi kanan header adalah `[Tahun] [Status] [Simpan Draf] [Sahkan Anggaran / Unlock Override] [Kelola Data* (dropdown utilitas)] [Penandatangan] [Cetak & Ekspor (murni ekspor)]`, disertai Banner Informasi Dokumen identik di bawah header agar tata letak antar modul lembar kerja seragam 1 baris.

---

## 18. Indeks Dokumentasi & Referensi Tim
- Direktori Standar Lengkap: [`.agents/team/standards/`](file:///c:/laragon/www/antigravity-team/.agents/team/standards/)
- Registri Dokumen Modul: [`.agents/team/DOCUMENTATION_REGISTRY.md`](file:///c:/laragon/www/antigravity-team/.agents/team/DOCUMENTATION_REGISTRY.md)
- Status Progres Real-Time: [`.agents/team/STATE.md`](file:///c:/laragon/www/antigravity-team/.agents/team/STATE.md)

---

## 19. Standar Mutlak Basis Data: Karakter Set & Collation `utf8mb4_general_ci` pada Seluruh Struktur, Migrasi, & Seeder
1. **Mandat Baku Collation**: Seluruh data struktur pada MySQL, baik berkas skema DDL awal (`database/init/`), berkas migrasi (`database/migrations/`), maupun berkas seeder data (`database/seeds/`), **WAJIB** menggunakan format character set `utf8mb4` dengan collation `utf8mb4_general_ci`.
2. **Definisi Tabel DDL**:
   ```sql
   ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
   ```
3. **Statement Awalan Wajib (Header Statement)**: Seluruh berkas migrasi `.sql` dan seeder `.sql` wajib diawali dengan:
   ```sql
   SET NAMES utf8mb4 COLLATE utf8mb4_general_ci;
   SET CHARACTER SET utf8mb4;
   ```
4. **Larangan Collation Campuran**: Dilarang keras mencampuradukkan collation (misal `utf8mb4_unicode_ci`, `utf8mb4_0900_ai_ci`, `latin1`) demi mencegah error fatal perbandingan string dan relasi join/view di MySQL (*Illegal mix of collations for operation '='*).

---

## 20. Protokol Otomasi Pengetahuan Tim: Auto-Author, Safe Auto-Merge, & Auto-Push
Untuk memastikan seluruh pengetahuan, skill, dan aturan baru yang diajarkan oleh personil tim terintegrasi secara mulus tanpa konflik Git dan tanpa mengubah kebiasaan kerja personil (*Zero Habit Change*):

1. **Auto-Detect Git Author Identity**:
   - Setiap kali personil tim mengajarkan alur kerja, SOP, atau pengetahuan baru, AI **WAJIB** secara otomatis membaca identitas pengembang aktif:
     `git config user.name` dan `git config user.email` (fallback ke variabel lingkungan `$env:USERNAME`).
   - AI menginjeksi metadata identitas tersebut ke baris YAML Frontmatter berkas panduan (`skills/<nama-skill>/SKILL.md` atau `rules/<domain>.md`):
     ```yaml
     ---
     name: <nama-skill>
     description: <deskripsi>
     author: "<user.name> <<user.email>>"
     created_at: "YYYY-MM-DD HH:mm:ss"
     ---
     ```
2. **Isolasi Folder Anti-Konflik**:
   - Setiap unit pengetahuan baru wajib disimpan dalam direktori atau berkas mandiri (`skills/<nama-skill>/SKILL.md`). Dilarang menumpuk teks panduan baru ke dalam satu berkas monolitik agar Git terbebas 100% dari potensi *merge conflict*.
3. **Auto-Commit Lokal Mandiri**:
   - AI langsung mengeksekusi commit lokal berkas pengetahuan:
     `git add skills/<nama-skill>/ && git commit -m "feat(knowledge): <nama-skill> by <user.name> [skip-ci]"`
4. **Safe Auto-Merge (`git pull --rebase origin main`)**:
   - Sebelum melakukan push, AI secara otomatis mengeksekusi:
     `git pull --rebase origin main`
   - Ini memastikan pembaruan pengetahuan dari personil lain di remote ditarik dan digabungkan secara mulus (*linear history*) tanpa membuat *merge commit* ganda.
5. **Auto-Push ke Repositori Terpusat (`git push origin main`)**:
   - AI langsung mengeksekusi:
     `git push origin main`
   - Pengetahuan baru seketika terpublikasi ke repositori terpusat GitLab (`git@gitlab.com:zal_febrian/antigravity-team.git`) sehingga dapat langsung diakses oleh seluruh anggota tim.
6. **Auto-Sync Plugin Lokal**:
   - AI otomatis memanggil skrip `powershell -ExecutionPolicy Bypass -File .\scripts\sync-plugin.ps1` agar pengetahuan baru langsung aktif di Antigravity lokal pengembang.
7. **Ketahanan Jaringan (Graceful Network Fallback)**:
   - Jika koneksi internet sedang offline atau kredensial remote gagal/belum tersimpan, AI tidak boleh crash atau membatalkan sesi. Commit lokal tetap tersimpan aman di disk pengembang dan AI memberikan pemberitahuan ramah bahwa push akan otomatis dilakukan saat koneksi tersedia kembali.

---

## 21. Standar Mutlak Spesifikasi Modul `MODULE.md` & Changelog Berkelanjutan
1. **Kewajiban Berkas `MODULE.md` per Modul**: Setiap direktori modul di `app/Modules/<Modul>/` WAJIB memiliki berkas `MODULE.md` dengan 5 pilar: (1) Ikhtisar & Nilai Bisnis, (2) Matriks Aturan Bisnis (`BR-xx`), (3) Struktur Berkas & Komponen, (4) Kontrak Basis Data & API DTO, dan (5) Log Riwayat Perubahan (Changelog).
2. **Protokol Baca Sebelum Koding (Read-First Rule)**: Sebelum menganalisis, mengedit, atau merombak modul apa pun, AI **WAJIB MEMBACA** `MODULE.md` modul tersebut untuk memahami batasan aturan bisnis dan konteks perubahan terakhir.
3. **Protokol Pemutakhiran Otomatis Changelog**: Setiap kali selesai memodifikasi kode atau skema suatu modul, AI **WAJIB** menambahkan baris riwayat perubahan pada tabel Changelog di `MODULE.md` (tanggal, hash commit, peran, dan deskripsi teknis) sebelum checkpoint commit.

---

## 22. Standar Mutlak Keseragaman UI/UX Halaman Master & Indeks (The Aurora Master UI Consistency Standard)
Seluruh modul baru maupun pembaruan pada kelompok **Master Data** dan halaman indeks standar WAJIB seragam 100% dengan templat baku Phoenix Aurora (`Master/Barang`, `Master/ArusKas`):
1. **Breadcrumb Baku**: `<nav class="mb-3" aria-label="breadcrumb"><ol class="breadcrumb mb-0">...</ol></nav>`.
2. **Wrapper & Header Judul**:
   - Wajib dibungkus `<div class="mb-9">` di luar kontainer utama.
   - Judul halaman menggunakan `<div class="row g-2 mb-3"><div class="col-auto"><h2 class="mb-0">...</h2><p class="text-body-secondary fs-9 mb-0">...</p></div></div>`.
   - **Dilarang keras** membungkus seluruh halaman dalam `.card` dengan judul `<h4>` atau shadow kustom yang berbeda dari halaman Master lainnya.
3. **Toolbar Aksi Seragam**:
   - Ditempatkan pada baris `<div class="mb-3">` di atas kontainer data, rata kanan (`justify-content-between align-items-center` atau `justify-content-end`).
   - Seluruh tombol menggunakan `btn btn-sm ... my-1` dengan warna semantik baku: Filter (`btn-outline-primary`), Perbarui (`btn-success`), Tambah / Simpan (`btn-primary`), Edit (`btn-warning`), Aksi Khusus / Salin (`btn-info`), Hapus (`btn-danger`), serta grup Cetak `PDF` (`btn-outline-danger`) & `Excel` (`btn-outline-success`).
4. **Kontainer Utama & Latar Belakang**:
   - Wajib menggunakan `<div class="mx-n4 px-4 mx-lg-n6 px-lg-6 py-3 bg-body-emphasis border-top border-bottom border-translucent position-relative top-1">` agar latar belakang (`bg-body-emphasis`), margin negatif responsif, dan garis batas atas/bawah seragam di seluruh sistem.
5. **Tabel & Tipografi**:
   - Kelas tabel baku `table table-sm fs-9 mb-0 table-striped table-bordered w-100`, padding sel `6px !important`, dan header `0.78rem` uppercase (`font-weight: 700`).
6. **Header Kolom DataTables Indeks Tanpa Sort**:
   - Seluruh DataTables halaman indeks wajib menonaktifkan pengurutan kolom (`ordering: false` sebagai default pada `AuroraCrud.create()` maupun DataTables kustom), serta dilarang memakai atribut `data-multi-sort="true"` maupun kelas `sort` pada `<th>`.
7. **Margin Bawah Card Tombol Simpan & Batal**:
   - Seluruh card action bar tombol **Simpan & Batal** pada halaman form (maupun card konten paling bawah di luar modal) wajib memiliki margin bawah minimal `mb-5` (`mt-4 mb-5`) agar tidak bentrok dengan garis batas atas `.footer`.

---

## 23. Standar Mutlak Penomoran Dokumen Otomatis & Anti-Duplikat (`DocumentSequenceService` — *Tail Resume*)
Setiap modul transaksi dengan tombol **Nomor Auto** / penomoran sekuensial WAJIB mematuhi [`.agents/team/standards/document-numbering-standards.md`](file:///c:/laragon/www/antigravity-team/.agents/team/standards/document-numbering-standards.md):
1. **Satu Pintu Layanan Terpusat (*Tail Resume* Opsi 1)**: Endpoint pratinjau wajib memanggil `DocumentSequenceService::previewNextNumberForTable()`, penyimpanan/pembaruan di dalam transaksi DB wajib memanggil `DocumentSequenceService::resolveDocumentNumber()` (kunci ganda `FOR UPDATE` pada sequence dan tabel target, menghitung `tableMaxSeq + 1`, serta loop skip-if-exists), dan transaksi penghapusan wajib memanggil `DocumentSequenceService::reconcileAfterDelete()` tepat setelah record dihapus agar bila dokumen terakhir (ekor) dihapus penomoran Auto melanjutkan dari dokumen aktif terakhir (sementara hapus di tengah tetap menjaga kronologi).
2. **Mode Auto vs Manual (`#no_mode`)**: Form wajib mengirim hidden flag `no_mode` (`auto` saat diisi tombol Auto / `manual` saat diketik manual); validasi pra-transaksi di Controller wajib melewati penolakan duplikat saat `no_mode === 'auto'` agar `resolveDocumentNumber()` dapat menaikkan nomor urut secara atomik bila dua pengguna menyimpan bersamaan.
3. **Sinkronisasi Input Manual Kanonik**: Nomor manual berpola kanonik wajib otomatis menaikkan `system_document_sequence.last_seq` (`bumpSequenceIfHigher`) agar klik Auto berikutnya tetap melanjutkan urutan terakhir tanpa bentrok.

---

## 24. Standar Mutlak Alur Verifikasi & Batal Verifikasi (`One-Time Verify Lock & Unverify Gate`)
Setiap modul verifikasi/persetujuan transaksi WAJIB mematuhi [`.agents/team/standards/verification-workflow-standards.md`](file:///c:/laragon/www/antigravity-team/.agents/team/standards/verification-workflow-standards.md):
1. **Larangan Re-Verify Langsung (*One-Time Verify Lock*)**: Dokumen yang sudah terverifikasi (`TERVERIFIKASI`) maupun sudah diproses tahap berikutnya (`PROSES`/`SELESAI`) tidak boleh diverifikasi ulang secara langsung (`POST /verify` hanya mengizinkan status `PENDING`, selain itu tolak `HTTP 422`; tombol Verifikasi UI hanya aktif pada baris berstatus `PENDING`).
2. **Pembatalan Verifikasi Terjaga (*Unverify Gate*)**: Koreksi atas dokumen yang sudah `TERVERIFIKASI` wajib melalui aksi **Batal Verifikasi** (`POST /unverify`, dilindungi `is_hak_unverifikasi === '1'` dan tombol `#btn-unverify-selected` hanya aktif saat status `TERVERIFIKASI`). Backend wajib mengunci `FOR UPDATE`, memvalidasi tidak ada dokumen hilir yang mereferensikan transaksi tersebut (`HTTP 422` jika sudah diproses lanjut), lalu mengembalikan status ke `PENDING`, mengosongkan tanggal/verifikator, dan mereset nilai verifikasi/sisa pada detail secara atomik.


