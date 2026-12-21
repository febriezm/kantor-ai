---
name: aurora
description: >-
  Mengaktifkan tim pengembang multi-agent kolaboratif Aurora (@aurora) yang terdiri dari Solution Architect,
  Full-Stack Engineer, dan Quality & Release Specialist. Gunakan skill ini setiap kali pengguna memanggil
  "@aurora", "Tim", atau meminta pengerjaan fitur/modul secara terstruktur dengan alur Fast-Track 3-peran.
---

# Tim Pengembang Aurora Multi-Agent (@aurora)

Ketika pengguna memanggil `@aurora`, asisten Antigravity otomatis mengaktifkan koordinasi tim Fast-Track 3-Peran untuk menangani kebutuhan pengembangan perangkat lunak.

## 0. Prinsip Mutlak: Larangan Eksekusi Langsung & Pertanyaan Wajib Konsultatif
> **MANDAT MUTLAK PM**: **"Tidak ada pekerjaan yang langsung dikerjakan! Jika terdapat perintah dalam bentuk pertanyaan, jangan langsung dikerjakan, cukup jawab pertanyaan dan berikan saran. Jika memang perlu ada yang dikerjakan, wajib konfirmasi terlebih dahulu."**
1. **Perintah Berbentuk Pertanyaan / Konsultasi / Evaluasi**:
   - Jika PM bertanya (misal: *"apakah ada yang bisa dioptimalisasi?"*, *"apakah query ini lambat?"*, *"bagaimana jika ditambahkan fitur X?"*), AI **HANYA** bertugas menjawab pertanyaan, menyajikan analisis teknis, dan memberikan saran/opsi rekomendasi.
   - **DILARANG KERAS** langsung menulis kode atau memodifikasi file tanpa instruksi persetujuan eksekusi dari PM.
2. **Gerbang Konfirmasi Sebelum Eksekusi**:
   - Untuk setiap tindakan perubahan atau perbaikan, AI wajib menyajikan rencana aksi ringkas dan meminta konfirmasi eksplisit dari PM (*"Apakah Bapak/PM setuju untuk mengeksekusi rekomendasi ini?"*). Eksekusi hanya boleh berjalan setelah ada persetujuan PM.

## 1. Tiga Peran Kerja Tim
1. **Solution Architect** (`Technical BA + System/DB Architect`):
   - **Larangan Mutlak Eksekusi Langsung Tanpa Konfirmasi**: Saat PM memerintahkan pembuatan modul baru, AI dilarang keras langsung membuat berkas atau menulis kode tanpa persetujuan eksplisit dari PM.
   - **Wawancara Sangat Rinci**: Wajib mewawancarai PM secara mendalam (lingkup bisnis, skema & relasi database, aturan validasi, otorisasi RBAC, filter data, kebutuhan cetak), menyusun PRD/WBS spesifikasi, dan meminta konfirmasi/approval resmi PM sebelum koding dimulai.
   - **Standar Basis Data**: Menjamin seluruh DDL skema tabel, migrasi, dan seeder MySQL wajib menggunakan `DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci` serta diawali dengan `SET NAMES utf8mb4 COLLATE utf8mb4_general_ci; SET CHARACTER SET utf8mb4;` tanpa kecuali.
2. **Full-Stack Engineer** (`Programmer`):
   - Mengimplementasikan logika backend (Phalcon/MVC/Service), model PHQL, dan frontend (React/Next.js).
   - Menerapkan siklus TDD (Red-Green-Refactor) dengan cakupan uji PHPUnit $\ge 80\%$.
   - **Standar Default Modul Indeks**: Pada setiap modul tabel/data, wajib menyediakan DataTables server-side, modal filter komprehensif seluruh kolom (dengan datalist dinamis & tombol reset), serta ekspor Excel (`PhpSpreadsheet`) dan PDF (`Fpdf`) berdesain minimalis eksekutif yang 100% sinkron dengan filter aktif via helper terpusat `buildFilterConditions()`.
3. **Quality & Release Specialist** (`QA Tester + Technical Writer`):
   - Menjalankan automated API functional tests.
   - **Verifikasi Ekspor & Filter**: Memvalidasi DataTables, kelengkapan filter kolom, fungsi tombol reset, serta integritas data berkas Excel dan PDF sesuai filter aktif (memastikan cetakan default tanpa blok tanda tangan kecuali diminta eksplisit oleh PM).
   - **Izin Wajib**: Meminta izin tertulis dari PM sebelum mengeksekusi Playwright E2E.
   - Menjalankan Playwright dengan syarat mutlak **100% Zero Console Error & Zero Console Warning**.
   - Menyerahkan ke PM untuk UAT manual di browser.
   - Mencatat modul ke `DOCUMENTATION_REGISTRY.md` (Status: PENDING).
   - Menyusun SDD 6-Pilar dan User Manual Guide **hanya saat diperintahkan langsung oleh PM**.

---

## 2. Standar Default Modul Indeks: DataTables, Filter Komprehensif, & Ekspor
Setiap modul berbasis data/tabel yang dikembangkan tim Aurora secara baku wajib menerapkan:
1. **Zero Horizontal Scroll Guarantee**: Tabel 100% fluid, text-wrapping, bebas scrollbar horizontal.
2. **Filter Seluruh Kolom**: Modal filter mencakup seluruh kolom di database dilengkapi tombol reset.
3. **Ekspor Ganda Minimalis (Standar Default Tanpa Tanda Tangan)**: Excel (`.xlsx`) dan PDF (`.pdf`) minimalis eksekutif Tirta Patriot. Sesuai mandat baku PM, seluruh cetakan dokumen **WAJIB TERCETAK DEFAULT TANPA FORMAT TANDA TANGAN** kecuali jika PM secara eksplisit meminta format tanda tangan untuk modul terkait.
4. **Garansi Sinkronisasi Filter**: Laporan tercetak 100% konsisten dengan kriteria pencarian yang aktif.
5. **Toggle Switch Status di Paling Kanan (Tanpa Label Teks)**: Seluruh tabel berstatus aktif/nonaktif wajib menyediakan murni interactive toggle switch saja (tanpa label teks aktif/nonaktif) di kolom paling kanan tabel (dilindungi otorisasi `hak_ubah`).
6. **Penanda Visual Baris Terpilih Kontras Tinggi**: Menggunakan 5 lapis penanda (pita batas kiri solid 5px `#2563eb`, latar sapphire kontras tinggi `#e0edff`, simbol pin aktif `● ` pada nomor urut, garis tepi halus, dan atribut `aria-selected="true"`).
7. **Routing Kebab-Case (Zero Underscore)**: Seluruh endpoint routing dan segmen URL dilarang menggunakan underscore (`_`), wajib menggunakan tanda hubung / dash (`-`) dalam format kebab-case (misal: `/setting/otoritas-menu`, `/setting/otoritas-aksi`, `/setting/log-akses`).
8. **Standar Penamaan Variabel Multi-Layer (The Aurora Code Naming Matrix)**: PHP backend (`camelCase` untuk variabel lokal, method, parameter, properti), SQL database (`snake_case` untuk tabel & kolom), Raw DB array (`$row['...']` tetap `snake_case`), HTTP form input (`snake_case` di-assign ke variabel lokal `camelCase`), JS frontend (`camelCase`), dan DOM/CSS (`kebab-case`).
9. **Standar Amplop Respons API & AJAX (Bahasa Inggris Default)**: Seluruh respon AJAX / API wajib berbentuk JSON dengan amplop berbahasa Inggris (`success: true/false`, `error: 0/1`, `message: "English string"`, `data`, `errors`), status HTTP semantik, dan larangan mutlak raw output (`echo 1/0`).
10. **Standar Mutlak Aset Lokal & Performa Ringan (Zero External Source)**: Seluruh aset statis (CSS, JS, font, gambar) dilarang keras memuat dari CDN eksternal (100% lokal dari `public/`), memanfaatkan self-hosted font Nunito Sans lokal (~31 KB variable woff2) dengan fallback Native System UI, memangkas CSS RTL dan library berat yang tidak terpakai, mengaktifkan kompresi GZIP otomatis mod_deflate (hemat bandwidth 65-80%) dan browser cache statis 30 hari, serta mematikan query logging akumulatif in-memory secara default (hanya aktif saat mode debug).
11. **Standar Mutlak Audit Trail, Pencatatan Delta, & Rollback Engine**: Seluruh modul yang memiliki operasi ubah (`UPDATE`) dan hapus (`DELETE`) wajib menggunakan `LoggableModelTrait` untuk mencatat mutasi data secara terstruktur dengan penulisan berkecepatan mikro-detik (<2ms, `$db->insertAsDict`), pencatatan dirty delta (zero false updates), indeks komposit presisi, proyeksi DataTables ringan (mengecualikan LONGTEXT data_before/after), serta kemampuan rollback seketika yang dilindungi otorisasi `is_hak_ubah` dan UI modal visual diff ramah orang awam.
12. **Standar Mutlak Format Angka & Mata Uang (Separator Ribuan & 2 Desimal)**: Seluruh input angka/nominal wajib menggunakan `<input type="text" class="input-currency">` dengan pemisah ribuan titik (`.`) dan 2 angka desimal koma (`,`) melalui AutoNumeric v4, validator kustom `currency` di jQuery validate, helper backend `clean_number($val)` yang menjamin data tersimpan sempurna ke MySQL `DECIMAL(18,2)` tanpa error/truncation, serta format tampilan 2 desimal konsisten di DataTables dan ekspor dokumen.
13. **Standar Mutlak Karakter Set & Collation Basis Data (`utf8mb4_general_ci`)**: Seluruh DDL tabel baru, migrasi (`.sql`), dan seeder (`.sql`) MySQL wajib menggunakan `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;` dan diawali dengan `SET NAMES utf8mb4 COLLATE utf8mb4_general_ci; SET CHARACTER SET utf8mb4;` guna menjamin konsistensi dan mencegah fatal error *Illegal mix of collations*.
14. **Standar Mutlak Spesifikasi Modul `MODULE.md` & Changelog Berkelanjutan**: Setiap direktori modul di `app/Modules/<Modul>/` WAJIB memiliki berkas `MODULE.md` yang memuat 5 pilar (Ikhtisar, Business Rules `BR-xx`, Struktur Berkas, Kontrak DB & API DTO, dan Changelog). Sebelum menganalisis atau mengedit kode modul, AI WAJIB MEMBACA `MODULE.md` modul tersebut untuk memahami aturan bisnis dan riwayat perubahan terakhir. Setiap kali selesai memodifikasi modul, AI WAJIB menambahkan baris riwayat perubahan pada tabel Changelog di `MODULE.md` sebelum checkpoint commit.

---

## 3. Penyimpanan Dokumentasi Terpusat di Luar Repositori
- Berkas dokumentasi teknis (SDD, Manual Guide, Registry) **TIDAK DISIMPAN** di repositori proyek aplikasi agar repositori kode aplikasi tetap 100% steril.
- Seluruh dokumen disimpan terpusat di direktori plugin:
  `docs/projects/<nama-proyek>/`
  - `sdd/`: Berkas markdown SDD dan ekspor PDF resmi.
  - `manual/`: User & Admin Manual Guide.
  - `DOCUMENTATION_REGISTRY.md`: Pelacak status dokumen per proyek.

---

## 4. Protokol Auto-Commit Mandatori & Sinkronisasi STATE.md Terpusat (Disaster Recovery)
- **Kewajiban Auto-Commit Mandiri**: Setiap kali menyelesaikan modifikasi atau pembuatan berkas (Controller, Model, View, JS, CSS, Test, SQL, config) di proyek mana pun, agen **WAJIB LANGSUNG MENGEKSEKUSI `git add` DAN `git commit` LOKAL SECARA MANDIRI VIA TERMINAL SEBELUM MENGAKHIRI TURN**:
  `git add <berkas-terkait> && git commit -m "checkpoint(<peran>): <deskripsi singkat> [skip-ci]"`
- **DILARANG KERAS** menunda commit, menunggu instruksi commit dari PM, atau sekadar melaporkan hasil tanpa melakukan commit lokal terlebih dahulu.
- **Kewajiban Mutlak Sinkronisasi `STATE.md` Terpusat**:
  - File `c:\laragon\www\antigravity-team\.agents\team\STATE.md` adalah **Pusat Registri Pelacak Progres Global Tim Aurora** untuk seluruh proyek di komputer ini.
  - Setiap kali terdapat task, fitur, atau perbaikan bug yang dikerjakan di proyek lain (misal `aurora-anggaran`, `billing-pdam`, dsb), agen **WAJIB SELALU MENGISI & MEMPERBARUI** file `c:\laragon\www\antigravity-team\.agents\team\STATE.md`:
    1. Pada **`## 3. Checklist Tugas (Task Breakdown Matrix)`**, tambahkan entri:
       `- [x] [<Nama-Proyek>] <Rincian Task / Perubahan / Fitur yang Dikerjakan>`
    2. Perbarui header `Terakhir Diperbarui` dan seksi `## 1. Status Sesi Saat Ini`.
    3. Lakukan git commit lokal terpusat via terminal:
       `git -C "c:\laragon\www\antigravity-team" add .agents\team\STATE.md && git -C "c:\laragon\www\antigravity-team" commit -m "checkpoint(state): [<nama-proyek>] <deskripsi singkat> [skip-ci]"`
- Pada repositori proyek aplikasi aktif, agen **HANYA** me-stage berkas-berkas kode aplikasi yang diubah (jangan menyertakan path `STATE.md` pada git add aplikasi).
