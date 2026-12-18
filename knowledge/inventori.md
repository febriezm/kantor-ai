# Knowledge Base — Aplikasi Inventori (PDAM Tirta Sukapura)

- **Klien Fokus**: `PDAM Tirta Sukapura`
- **App Key**: `inventori`
- **Stack Aplikasi**: PHP 8.4 + Phalcon 5 (`atg/base-phalcon-phoenix`, Volt templates `.volt`, FPDF/mPDF/PhpSpreadsheet)
- **Git Repo**: `https://git.aurorasystem.co.id/tirta-sukapura/inventori.git` (`development`, `main`, `production`)
- **Lokasi Repo Codebase**: `c:\laragon\www\dev-inventori-sukapura`
- **Server Lokal & Uji**: `./run-local.sh` (`http://localhost:8161`) dan validasi sintaks `php -l <file.php>`
- **MCP Database HTTP (Read-Only)**: `db_inventori_sukapura` (108 tabel/view)
- **Aturan DB & Git**:
  - Developer **hanya Read DB** lewat MCP HTTP (jika ada tambah/ubah tabel/kolom atau query update data, siapkan rancangan SQL-nya lalu disesuaikan manual oleh kita).
  - Perubahan kode **wajib dibuat di branch baru** di `dev-inventori-sukapura` (mis. `feat/amr-101-inventori` / `fix/amr-102-inventori`); **merge ke `development` / `production` dilakukan manual oleh kita**.

## Struktur Kode & Modul Nyata (`app/`)
- **Routing**: `app/routes/main.php` dan anotasi `@routeGroup(...)` pada masing-masing `Controller.php`
- **Base & Trait**: `app/Modules/Defaults/BaseController.php`, `BaseModel.php`, `app/Traits/LoggableModelTrait.php`
- **Master (`app/Modules/Defaults/Master/`)**: `Barang` (`master_barang`), `Jenis` (`master_jenis`), `Kategori` (`master_kategori`), `Keperluan` (`master_keperluan`), `Paket` (`master_paket`, `master_paket_detail`), `Satker` (`master_satker`), `Supplier` (`master_rekanan`), `Watermeter` (`ref_water_meter`), `Hakakses`, `Menu`, `Otoritasmenu`
- **Pengadaan (`app/Modules/Defaults/Pengadaan/`)**: `Dpb` (`simentor_dpb`), `Po` (`simentor_po`), `PoGantung` (`simentor_po_gantung`), `Lpb` (`simentor_lpb`), `Verifikasi`
- **Pengeluaran (`app/Modules/Defaults/Pengeluaran/`)**: `Bpb` (`simentor_bpb`, `simentor_bpb_realisasi`), `Bppb`, `BkpCabang` (`simentor_bkp_cabang`), `BkpKimia`, `BkpLainnya`, `BkbSL` (`simentor_bkb_sl`), `SpkRab` (`simentor_spk_rab`), `Verifikasi`
- **Transaksi Lainnya (`app/Modules/Defaults/Transaksilainnya/`)**: `Opname` (`simentor_opname`, `simentor_opname_detail`), `Retur` (`simentor_retur`), `BarangBekas` (`simentor_barang_bekas`), `BarangRusak` (`simentor_barang_rusak`), `Verifikasi`
- **Laporan (`app/Modules/Defaults/Laporan/`)**: `Stokbarang` (`sp_rekap_stok_bulanan_kategori`), `Kartubarang` (`sp_lap_simentor_kartu_barang`), `Belumdipakai`, `Daftarop`, `Pemakaian`, `Pengadaan`, `Pengeluaran`, `Rekapkeperluan`
- **Setting & TTD (`app/Modules/Defaults/Setting/`, `Penandatanganan/`)**: `User`, `Role`, `OtoritasMenu`, `OtoritasAksi`, `SyncSimpel`, `TandaTangan` (`simentor_ttd`, `simentor_ttd_log`), `LogAkses` (`system_log_akses`)
- **Tampilan**: `app/views/Defaults/...` (`.volt`) & template layout `app/views/template/`

## Tabel & View Database Kunci (`db_inventori_sukapura`)
- **Master**: `master_barang`, `master_kategori`, `master_jenis`, `master_paket`, `master_paket_detail`, `master_satker`, `master_rekanan`, `ref_water_meter`
- **Stok & Transaksi**: `simentor_stok`, `simentor_dpb`, `simentor_dpb_detail`, `simentor_po`, `simentor_po_detail`, `simentor_lpb`, `simentor_lpb_detail`, `simentor_bpb`, `simentor_bpb_detail`, `simentor_bpb_realisasi`, `simentor_bkp_cabang`, `simentor_opname`, `simentor_opname_detail`, `simentor_retur`
- **View & Stored Procedure**: `vw_barang_get_data`, `vw_lpb_detail`, `vw_po_detail`, `vw_dpb_detail`, `sp_rekap_stok_bulanan_kategori`, `sp_lap_simentor_kartu_barang`, `sp_simentor_anomali`, `sp_simentor_anomali_detail`

## Checklist Role saat Eksekusi Task
1. **PM**: cocokkan permintaan task dengan modul di `app/Modules/Defaults/`, view `.volt`, dan tabel `db_inventori_sukapura`. Kembalikan ke klarifikasi jika cakupan/modul belum jelas.
2. **Developer**: buat branch baru dari `development` di `c:\laragon\www\dev-inventori-sukapura`; patuhi aturan `Phalcon 5` + `declare(strict_types=1)` + `LoggableModelTrait` (`BarangModel` mengikat `setSource('...')`). Cek DB hanya via MCP Read-Only; tulis rancangan SQL di catatan jika butuh perubahan DB.
3. **Tester (QA)**: cek `git diff`, jalankan `php -l` pada seluruh file PHP yang berubah, validasi route/view/stored procedure & integritas tabel via MCP Read-Only.
4. **Technical Writer**: susun ringkasan perubahan file, branch, modul terkait, serta dampak tabel DB untuk disetujui PM dan di-merge manual oleh kita.
5. **Anomali (09:00)**: jalankan audit harian pukul `09:00` berbasis 15 aturan `sp_simentor_anomali` & `sp_simentor_anomali_detail(p_param)` via HTTP MCP `db_inventori_sukapura`, lalu laporkan hasilnya ke PM dan perbarui card **Temuan Anomali**.
