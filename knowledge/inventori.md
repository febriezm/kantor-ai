# Knowledge Base — Aplikasi Inventori (PDAM Tirta Sukapura)

- **Klien Fokus**: `PDAM Tirta Sukapura`
- **App Key**: `inventori`
- **Nama Aplikasi**: `SIMENTOR` (`Sistem Informasi Inventori dan Aset Tirta Sukapura`)
- **Stack Aplikasi**: PHP `^8.4` + Phalcon 5 (`ext-phalcon ^5.0`, template `atg/base-phalcon-phoenix`, Volt `.volt`, PhpSpreadsheet, FPDF/exFPDF/mPDF/FPDI, `endroid/qr-code`, `intervention/image`, `nesbot/carbon`)
- **Git Repo**: `https://git.aurorasystem.co.id/tirta-sukapura/inventori.git` (branch utama: `development`, `main`, `production`)
- **Lokasi Repo Codebase**: `c:\laragon\www\dev-inventori-sukapura`
- **Server Lokal & Uji**: `./run-local.sh` (`php -S 0.0.0.0:8161 -t public .htrouter.php`, URL `http://localhost:8161`) & validasi sintaks `php -l <file.php>`
- **MCP Database HTTP (Read-Only)**: `db_inventori_sukapura` (61 tabel + 47 view = 108 objek, 53 stored routine, 4 trigger)

> [!IMPORTANT]
> **Aturan Wajib DB & Git**:
> 1. **Developer hanya Read DB** via HTTP MCP `db_inventori_sukapura`. Dilarang menulis query mutasi langsung ke DB production/dev; jika task membutuhkan atau berhubungan dengan database (`CREATE TABLE`, `ALTER TABLE`, `INSERT`, `UPDATE`, `TRIGGER`, `SP`), wajib melampirkan QUERY SQL MySQL lengkap siap copy-paste di field `dbQuery` pada `POST /api/advance` (jangan hanya menuliskan catatan perlu migrasi) agar dieksekusi manual oleh operator. **Khusus module baru**: wajib juga menyertakan query `INSERT INTO system_menu` & `INSERT INTO system_menu_otorisasi` (cek `parent_menu`, `link_menu`, `urutan`, dan `system_role.id` via MCP Read-Only).
> 2. **Branch Git Terpisah**: Setiap perubahan kode wajib dikerjakan di branch baru dari `development` (mis. `feat/amr-101-inventori`, `fix/amr-102-inventori`). Merge ke `development` / `production` dan `git push` dilakukan manual oleh operator.
> 3. **Kesesuaian Codebase**: Dilarang mengarang helper, library, route, atau nama tabel/kolom di luar standar proyek di bawah ini.

---

## 1. Arsitektur Core & Konvensi Wajib PHP (Phalcon 5)

### 1.1 Struktur Direktori & Autoload (`composer.json`)
- Namespace PSR-4: `App\` → `app/`, `Core\` → `system/`.
- Routing catch-all: `app/routes/main.php` (`/{uri:.*}` → `Defaults\Auth\Controller::indexAction`).
- `app/config/router.php`: **Annotation Routing aktif** (`App\Modules`, `defaultModule: 'Defaults'`, `Defaults => 'panel'`).
- `app/config/config.php`: `timezone: 'Asia/Jakarta'`, `autoescape: false`, `annotationRoute: true`, session prefix `PQSESS_GLOBAL_SPI`.
- `app/config/database.php`: 3 koneksi MySQL via `Core\Db\Dialect\MysqlLegacy`:
  1. `db` (`main` — default `inventori_sukapura`)
  2. `db_kepegawaian` (`kepegawaian` — data pegawai `vw_employee_periode`)
  3. `db_simpel` (`simpel` — data pelayanan pelanggan `calon_pelanggan`, `survey`, `layanan_pelanggan`, `layanan_buka_kembali`, `pembayaran`)

### 1.2 Konvensi Routing & Middleware Controller
- **Prefix `/panel` otomatis**: Karena modul `Defaults` dipetakan ke prefix `panel`, anotasi `@routeGroup('/pengadaan/daftar_permintaan_barang')` menghasilkan URL `/panel/pengadaan/daftar_permintaan_barang/*`. **Jangan menuliskan `/panel/` di dalam `@routeGroup`**.
- **Header Wajib Controller**:
  ```php
  <?php
  declare(strict_types=1);
  namespace App\Modules\Defaults\<Kategori>\<Modul>;
  ```
  Class `Controller extends BaseController` (`App\Modules\Defaults\BaseController`) dengan `@middleware('RequireUser')` (`app/Middlewares/RequireUser.php`, mengecek `Session::has('user')`).
- **Otorisasi Aksi di `indexAction()`**: `BaseController::initialize()` menghitung 6 hak akses dari `system_menu` JOIN `system_menu_otorisasi` berdasarkan `id_role` & longest-matching URL, lalu selalu teruskan ke view:
  ```php
  $this->view->is_can_insert       = $this->is_hak_input;
  $this->view->is_can_update       = $this->is_hak_ubah;
  $this->view->is_can_delete       = $this->is_hak_delete;
  $this->view->is_can_print        = $this->is_hak_cetak;
  $this->view->is_can_verifikasi   = $this->is_hak_verifikasi;
  $this->view->is_can_unverifikasi = $this->is_hak_unverifikasi;
  ```
- **Endpoint Publik QR**: Berada di `App\Modules\Defaults\Publicuser\Controller` (`@routeGroup('/Publicuser')`, tanpa `@middleware('RequireUser')`).

### 1.3 Konvensi Model & Audit Log (`BaseModel` & `LoggableModelTrait`)
- Model modul extends `App\Modules\Defaults\BaseModel` (memiliki `assignWithSkip($data, $skipOnCreate, $skipOnUpdate)`) dan wajib memakai `use LoggableModelTrait;` (`app/Traits/LoggableModelTrait.php`).
- `LoggableModelTrait` otomatis mengisi `created_at` (`beforeCreate`), `updated_at` (`beforeUpdate`), menyimpan snapshot `$oldData`, dan mencatat `system_log_akses` lewat `App\Libraries\Log::write(...)` saat `afterCreate` / `afterUpdate` / `afterDelete`. Jangan hapus trait ini saat memodifikasi model yang sudah memakainya.
- Binding tabel di `initialize()` menggunakan `$this->setSource('nama_tabel')`. Untuk koneksi eksternal (`db_simpel` / `db_kepegawaian`), panggil `$this->setConnectionService('db_simpel')` sebelum `setSource(...)`.

### 1.4 Konvensi Action Controller, Sanitasi, Transaksi & Response JSON
- **Sanitasi Parameter**:
  - Input string biasa dari GET/POST wajib melalui `escape_xss($this->request->getPost('...'))` (`Core\Facades\Request::getPost(...)`).
  - Parameter URL terenkripsi Base64 (`action`, `idData`, `idDataBkpc`, `keperluan`, `periode`, `type`, `nomor_lpb`, `id_bpb`) di-decode memakai `dekripsiBase64(...)`.
  - Payload detail JSON (`dataBarangDipilih`) langsung di-`json_decode($rawDetail, true)` **tanpa** `escape_xss` sebelum decode agar tanda kutip JSON tidak rusak menjadi `&quot;`.
- **DataTables Server-Side**:
  - Query Builder PHQL: `DataTable::fromBuilder($builder)->sendResponse()` (`Core\Paginator\DataTables\DataTable`).
  - Raw SQL / Array PDO (`FETCH_ASSOC`): `DataTable::fromArray($rows)->sendResponse()`.
- **Transaksi Database**:
  - Semua action mutasi (`createDataAction`, `updateDataAction`, `deleteDataAction`, `verifikasiAction`, `unverifikasiAction`) wajib dibungkus `$this->db->begin()`, `$this->db->commit()`, dan `catch (\Throwable $e) { $this->db->rollback(); ... }`.
  - Pengeluaran stok (`Bpb`) wajib melakukan row locking `SELECT ... FOR UPDATE` (`simentor_bkp_cabang`, `master_barang`) dan memvalidasi kecukupan stok lewat `SELECT func_stok_barang(?) as stok` serta menolak `id_barang` duplikat dalam satu dokumen.
- **Format JSON Response**:
  - Sukses: `Response::setStatusCode(200, "OK"); return Response::setJsonContent(['error' => 0, 'message' => '...']);`
  - Gagal: `Response::setStatusCode(400, "FAILED"); return Response::setJsonContent(['error' => 1, 'message' => '...']);`
- **Penomoran Dokumen**: Panggil Stored Procedure nomor (`CALL sp_generate_nomor_*(...)`) melalui endpoint `generateNomorHeadAction` dan validasi ulang duplikasi `nomor` sebelum `save()`.

### 1.5 Helper PHP Tersedia (`app/helpers/*` & `system/helpers/*`)
- **XSS & Tanggal (`app/helpers/date_helper.php`)**: `escape_xss`, `unescape_xss`, `tgl_indo`, `DateIndo`, `hari`, `hariIndo`, `month_indo`, `monthShort`, `indonesian_date`, `numToBulan`, `bulanToNum`, `bulanToNumWithZeros`, `formatPeriodeToBulanTahun`, `format_date_ind`, `dateUSA`, `dateSQL`, `dateINA`, `datetimeUSA`, `datetimeINA`, `previous_month`, `next_month`, `previous_period`, `next_period`.
- **Angka, Enkripsi & Array (`app/helpers/number_helper.php`)**: `enkripsiBase64`, `dekripsiBase64`, `encrypt`, `decrypt`, `format_rupiah`, `deFormatRupiah`, `clean_number`, `format_number`, `format_qty`, `rupiah`, `terbilang`, `array_group_by`.
- **System Helpers (`system/helpers/*`)**: `to_roman_number`, `id_number_format`, `bytes_format`, `to_camel_case`, `to_pascal_case`, `to_snake_case`, `timestamp`, `hashids_encode`, `hashids_decode`, `env`.

---

## 2. Konvensi Frontend (`Volt` + `jQuery` + `Bootstrap 5 / Phoenix`)

- **Template Layout**: `{% extends 'template/base.volt' %}` dengan block `title`, `inline_style`, `content`, `specify_js`, `inline_script`.
- **URL Base Modul**: `base.volt` menyediakan `window.baseUrl = "{{ url() }}"`; tiap script modul wajib set `window.defaultUrl = \`\${baseUrl}panel/<path_modul>/\`;`.
- **Library UI Terpasang di `base.volt`** (**WAJIB pakai ini, jangan memanggil `Swal` / SweetAlert karena tidak dimuat**):
  - Toast notifikasi: `window.notyf` (`notyf.success(msg)` atau `notyf.open({ type: 'error' | 'warning', message: msg })`).
  - Dialog konfirmasi: `jquery-confirm` (`$.confirm(...)`, `$.alert(...)`).
  - Tabel & Grid: `DataTables` (Bootstrap 5 + RowReorder) dan `Handsontable`.
  - Input & Validasi: `Select2`, `jquery.validate`, `Flatpickr`, `bootstrap-datepicker` (`.year-picker`), `autoNumeric`, `Cleave.js`, `jquery.maskedinput`, `Summernote`.
- **Helper JS Global (`base.volt`)**:
  - `deFormatRupiah(string)`, `formatRupiahevent(angka, prefix)`
  - `escapeHtml(str)`
  - `async encryptData(id)` (AJAX POST ke `panel/referensi/encryptSimple`)
  - `window.tampilkanPopupGambarBarang(dataBarang)` (otomatis terpasang pada klik baris `#datatableBarang`, `#datatableBarangDipilih`, `#table-detail-barang-dpb` → GET `panel/referensi/getFotoBarang`)
  - **Select2 Pegawai TTD**: `.ttd-select2` mengambil data AJAX `panel/referensi/getDataPegawai` dan mengisi `ttd[urutan][nama|nup|jabatan|id_pgw]`.
- **Pola Halaman Master vs Transaksi**:
  - **Master** (`index.volt` + `index.js`): DataTables server-side + `#manageModal` (CRUD) + `#filterModal` (checkbox `.toggle-input` untuk mengaktifkan filter sebelum `datatable.ajax.reload()` atau export Excel).
  - **Transaksi** (`index.volt` + `form.volt` + `index.js` + `form.js`): List di `index.volt`, tambah/ubah di `/form?action=<b64>&idData=<b64>`, Enter key diinput form di-prevent agar tidak submit tidak sengaja, detail barang disimpan dalam state `dataBarangDipilih` dan dikirim sebagai string JSON `dataBarangDipilih`.
- **Cetakan PDF & Excel**:
  - PDF menggunakan subclass `app/Libraries/Cetakan/<Kategori>/<Modul>/Pdf/DefaultLayout.php` (atau `*Basah.php`, `Spk.php`, `SjLayoutPdf.php`).
  - Excel menggunakan `PhpSpreadsheet` via `app/Libraries/Cetakan/ExcelBase.php` dan turunannya.

---

## 3. Alur Bisnis End-to-End Aplikasi Inventori

### 3.1 Formula Stok Barang (`func_stok_barang(kode_barang)`)
Semua validasi stok keluar real-time menggunakan fungsi MySQL `func_stok_barang(kode_barang)`:
$$\text{Stok} = (\text{stok\_awal} + \text{POG}_{is\_lpb \neq 1} + \text{LPB} + \text{Retur} + \text{Opname}_{\text{masuk}}) - (\text{BPB/BPP} + \text{Barang Rusak} + \text{Opname}_{\text{keluar}})$$
- `stok_awal` berasal dari `simentor_stok.qty`.
- **Catatan Penting**: Stok berkurang saat dokumen **BPB / BPP** (`simentor_bpb_detail`) dibuat, **bukan** saat BKP Cabang atau BPPB.

### 3.2 Alur Pengadaan (Barang Masuk)
1. **DPB (Daftar Permintaan Barang)** — `Pengadaan/Dpb` → `simentor_dpb`, `simentor_dpb_detail`
   - Jenis: `Teknik` (`TEK`), `Non Teknik` (`NTEK`), `ATK`, `Lainnya` (`LAIN2`); kategori: Persediaan (`is_stok=1`) / Non-Persediaan (`0`). Dapat memakai `master_paket` (`is_paket=1`, `jml_paket`).
   - Nomor otomatis: `CALL sp_generate_nomor_dpb(:tanggal, :jenis)` → format `001/DPB/{KODE_JENIS}/{ROMAWI}/{TAHUN}`.
   - Otomatis membuat slot `simentor_ttd` (`id_jenis=1`) & file QR ke `public/uploads/qrCodeDpb/qr-{id}.png` (`Publicuser/detailDpb`).
2. **OP / PO & SPK (Order Pembelian)** — `Pengadaan/Po` → `simentor_po`, `simentor_po_detail`
   - Menarik 1 atau lebih DPB (`po.id_dpb` comma-separated, cek via `FIND_IN_SET(d.id, p.id_dpb)`) dan menandai `simentor_dpb.is_terambil = 1`.
   - Menghubungkan ke `master_rekanan` (`kode_rekanan`), menghitung nilai sebelum/sesudah pajak (`harga_setelah_pajak`).
   - **PO Gantung** (`Pengadaan/PoGantung` → `simentor_po_gantung`): pembelian yang barangnya sudah masuk stok sementara `is_lpb != 1` sebelum LPB penuh terbit.
3. **LPB (Laporan Penerimaan Barang)** — `Pengadaan/Lpb` → `simentor_lpb`, `simentor_lpb_detail`
   - Merealisasikan PO (`id_po` → menandai `simentor_po.is_terambil = 1`), mendukung penerimaan bertahap, cetak LPB & Surat Jalan (SJ), dan upload dokumen.
   - **Invarian Ketat**: Total `qty` LPB tidak boleh melebihi `qty` PO, dan total rupiah `lpb_detail.harga` harus konsisten dengan `po_detail.harga_setelah_pajak`.

### 3.3 Alur Pengeluaran & Integrasi SIMPEL / SAMBAR (Barang Keluar)
1. **Permintaan Barang Cabang / BKP** — `simentor_bkp_cabang`, `simentor_bkp_cabang_detail`
   - Varian modul sesuai keperluan (`master_keperluan`, `master_satker`):
     - `BkpCabang` (umum cabang & sambungan baru), `BkbSL` (`simentor_bkb_sl` untuk Sambungan Langganan), `BkpKimia` (bahan kimia), `BkpLainnya` (`is_rkp=1` sambungan, `is_pelayanan=1` GWM, `is_pelayanan=2` pengaduan), `SpkRab` (`simentor_spk_rab`).
   - Terintegrasi ke DB `simpel` (`calon_pelanggan_temporary`, `survey_temporary`, `pelanggan_rkp`, `vw_simpel_*`). Untuk SAMBAR (`id_keperluan = 1`), flag `survey_temporary.is_barang_terambil` wajib ter-update.
   - **Database Trigger Aktif**: `TR_Detail_I_SetBKPCabangWaterMeter` (`AFTER INSERT`) & `TR_Detail_U_SetBKPCabangWaterMeter` (`AFTER UPDATE`) pada `simentor_bkp_cabang_detail` otomatis mengisi `id_barang_wm` & `kode_barang_wm` di `simentor_bkp_cabang` bila `is_rkp = 1`.
2. **BPB / BPP (Bukti Pengeluaran Barang)** — `Pengeluaran/Bpb` → `simentor_bpb`, `simentor_bpb_detail`
   - Mengambil 1+ BKP Cabang (`id_bkpc` → set `simentor_bkp_cabang.is_terambil = 1`) dan opsional mengunci `ref_water_meter.is_terambil = 1`.
   - Nomor otomatis: `CALL sp_generate_nomor_bpb(:tanggal)` → format `001/BPP/{ROMAWI}/{TAHUN}`.
   - Wajib cek `FOR UPDATE` + `func_stok_barang(kode_barang) >= qty`.
3. **BPPB (Bon Pertanggungjawaban Barang)** — `Pengeluaran/Bppb` → `simentor_bpb_realisasi`, `simentor_bpb_realisasi_detail`
   - Pertanggungjawaban pemakaian barang atas BPB (`id_bpb` → set `simentor_bpb.is_terambil = 1`), memakai `sp_generate_nomor_bpb_realisasi`, `sp_jml_sisa_bppb`, dan `sp_insert_bppb_pelanggan_rkp`.
   - **Invarian Ketat**: Total `qty` realisasi BPPB per barang tidak boleh melebihi `qty` BPP induknya.

### 3.4 Alur Transaksi Lainnya
- **Stock Opname (`Transaksilainnya/Opname`)**: `simentor_opname` + `simentor_opname_detail` (`jenis = 'masuk' | 'keluar'`).
- **Retur Barang (`Transaksilainnya/Retur`)**: `simentor_retur` + `simentor_retur_detail` (pengembalian barang ke gudang atas BPP/BPPB → menambah stok).
- **Barang Rusak (`Transaksilainnya/BarangRusak`)**: `simentor_barang_rusak` + `simentor_barang_rusak_detail` (pengurangan stok akibat rusak/cacat).
- **Barang Bekas (`Transaksilainnya/BarangBekas`)**: `simentor_barang_bekas` + `simentor_barang_bekas_detail`.

### 3.5 Alur Tanda Tangan Digital, Verifikasi & Penandatanganan
- Template TTD per jenis dokumen dikonfigurasi pada `Setting/TandaTangan` (`simentor_setting_ttd`).
- Konstanta `id_jenis` pada `SimentorTtdModel` & `SettingttdModel`:
  `DPB=1`, `OP=2`, `LPB=3`, `BKP=4`, `BPB=5`, `BPPB=6`, `RETUR=7`, `BR=8`, `BB=9`, `OPNAME=10`, `SPK=11`.
- Setiap dokumen menyimpan urutan penanda tangan di `simentor_ttd` (`id_jenis`, `id_data`, `id_pgw`, `urutan_ke`, `verifikasi_dt`).
- Portal verifikasi: `/panel/penandatanganan`, `/panel/pengadaan/verifikasi`, `/panel/pengeluaran/verifikasi`, `/panel/transaksilainnya/verifikasi`.
- Pembatalan (`unverifikasi`) dibatasi hanya untuk `id_role` `'1'` atau `'3'`, dan setiap verifikasi/unverifikasi wajib mencatat riwayat ke `simentor_ttd_log`.

---

## 4. Peta Lengkap Modul & Rute Aktif (`app/Modules/Defaults/`)

> **URL Dasar Web**: `/panel` + nilai `@routeGroup(...)` di bawah ini.

| Kelompok | Modul & File Controller | `@routeGroup` | Tabel Utama |
|---|---|---|---|
| **Core & Auth** | `Auth\Controller\Controller`, `Dashboard\Controller`, `GantiPassword\Controller`, `Redirect\Controller`, `Referensi\Controller` | `/auth`, `/dashboard`, `/ganti-password`, `/Redirect`, `/referensi` | `system_user`, `system_pdam`, `simentor_ttd` |
| **Publik / Portal** | `Publicuser\Controller`, `Portalpublic\Controller` | `/Publicuser`, `/Portalpublic` | View QR detail DPB/PO/LPB/BKP/BPB/BPPB/Retur/Opname/SPK |
| **Master** | `Master\Barang` (`Barang\Controller`) | `/master/master_barang` | `master_barang`, `vw_barang_get_data` |
| | `Master\Jenis` (`Jenis\Controller`) | `/master/master_jenis` | `master_jenis` |
| | `Master\Kategori` (`Kategori\Controller`) | `/master/master_kategori` | `master_kategori` |
| | `Master\Keperluan` (`Keperluan\Controller`) | `/master/master_keperluan` | `master_keperluan` |
| | `Master\Paket` (`Paket\Controller`) | `/master/master_paket` | `master_paket`, `master_paket_detail`, `watermeter_size` |
| | `Master\Satker` (`Satker\Controller`) | `/master/master_satker` | `master_satker` |
| | `Master\Supplier` (`Supplier\Controller`) | `/master/master_supplier` | `master_rekanan` |
| | `Master\Watermeter` (`Watermeter\Controller`) | `/master/master_water_meter` | `ref_water_meter` |
| | `Master\Menu`, `Master\Hakakses`, `Master\Otoritasmenu` | `/master/menu`, `/Master/Hakakses`, `/Master/Otoritasmenu` | `system_menu`, `hak`, `billing_menu_otorisasi` |
| **Pengadaan** | `Pengadaan\Dpb\Controller` | `/pengadaan/daftar_permintaan_barang` | `simentor_dpb`, `simentor_dpb_detail` |
| | `Pengadaan\Po\Controller` | `/pengadaan/order_pembelian` | `simentor_po`, `simentor_po_detail` |
| | `Pengadaan\PoGantung\Controller` | `/pengadaan/order_pembelian_gantung` | `simentor_po_gantung`, `simentor_po_gantung_detail` |
| | `Pengadaan\Lpb\Controller` | `/pengadaan/laporan_penerimaan_barang` | `simentor_lpb`, `simentor_lpb_detail` |
| | `Pengadaan\Verifikasi\Controller` | `/pengadaan/verifikasi` | `vw_datatable_ttd_{dpb,po_gantung,po,lpb}` |
| **Pengeluaran** | `Pengeluaran\BkpCabang\Controller` | `/pengeluaran/bon_keperluan_perlengkapan_cabang` | `simentor_bkp_cabang`, `simentor_bkp_cabang_detail`, `pelanggan_rkp` |
| | `Pengeluaran\BkbSL\Controller` | `/pengeluaran/bon_keperluan_barang_sl` | `simentor_bkb_sl`, `simentor_bkb_sl_detail` |
| | `Pengeluaran\BkpKimia\Controller` | `/pengeluaran/bon_keperluan_perlengkapan_kimia` | `simentor_bkp_cabang`, `simentor_bpb` |
| | `Pengeluaran\BkpLainnya\Controller` | `/pengeluaran/bon_keperluan_perlengkapan_lainnya` | `simentor_bkp_cabang` (`is_rkp`, `is_pelayanan`) |
| | `Pengeluaran\SpkRab\Controller` | `/pengeluaran/spk_rab` | `simentor_spk_rab`, `simentor_spk_rab_detail` |
| | `Pengeluaran\Bpb\Controller` | `/pengeluaran/bukti_pengeluaran_barang` | `simentor_bpb`, `simentor_bpb_detail` |
| | `Pengeluaran\Bppb\Controller` | `/pengeluaran/bon_pertanggungjawaban_barang` | `simentor_bpb_realisasi`, `simentor_bpb_realisasi_detail` |
| | `Pengeluaran\Verifikasi\Controller` | `/pengeluaran/verifikasi` | `vw_datatable_ttd_{bkp_cabang,bkp_sl,bpb,bpb_realisasi}` |
| **Transaksi Lain** | `Transaksilainnya\Opname\Controller` | `/transaksilainnya/opname` | `simentor_opname`, `simentor_opname_detail` |
| | `Transaksilainnya\Retur\Controller` | `/transaksilainnya/retur_barang` | `simentor_retur`, `simentor_retur_detail` |
| | `Transaksilainnya\BarangRusak\Controller` | `/transaksilainnya/barang_rusak` | `simentor_barang_rusak`, `simentor_barang_rusak_detail` |
| | `Transaksilainnya\BarangBekas\Controller` | `/transaksilainnya/barang_bekas` | `simentor_barang_bekas`, `simentor_barang_bekas_detail` |
| | `Transaksilainnya\Verifikasi\Controller` | `/transaksilainnya/verifikasi` | `vw_datatable_ttd_retur`, `vw_ttd_{barang_rusak,barang_bekas}` |
| **Laporan** | `Laporan\Stokbarang\Controller` | `/laporan/stok_barang` | SP `sp_rekap_stok_bulanan_kategori` |
| | `Laporan\Kartubarang\Controller` | `/laporan/kartu_barang` | SP `sp_lap_simentor_kartu_barang` |
| | `Laporan\Pengadaan\Controller` | `/laporan/pengadaan_barang` | SP `sp_laporan_pengadaan_{tahun,bulan,tanggal}` |
| | `Laporan\Pengeluaran\Controller` | `/laporan/pengeluaran_barang` | SP `sp_laporan_pengeluaran_{tahun,bulan,tanggal}` |
| | `Laporan\Pemakaian\Controller` | `/laporan/pemakaian_barang` | SP `sp_laporan_pemakaian_barang` |
| | `Laporan\Belumdipakai\Controller` | `/laporan/belum_dipakai` | SP `sp_laporan_pengeluaran_belum_bppb` |
| | `Laporan\Rekapkeperluan\Controller` | `/laporan/rekap_keperluan` | SP `sp_laporan_rekap_keperluan_bpb` |
| | `Laporan\Daftarop\Controller` | `/laporan/daftar_op` | View / Query daftar OP |
| **Setting & TTD** | `Penandatanganan\Controller` | `/penandatanganan` | `simentor_ttd`, `simentor_ttd_log`, `vw_datatable_ttd_*` |
| | `Setting\User`, `Role`, `OtoritasMenu`, `OtoritasAksi`, `TandaTangan`, `LogAkses`, `SyncSimpel`, `Profile`, `App` | `/setting/{user,role,otoritas_menu,otoritas_aksi,tanda_tangan,log_akses,sync_simpel,profile}`, `/Setting/App` | `system_{user,role,menu,menu_otorisasi,log_akses}`, `simentor_setting_ttd` |

> **Folder Legacy/Backup (JANGAN diubah kecuali diminta)**: `Pengeluaran\BpbOld`, `Pengeluaran\BppbOld`, `Pengeluaran\Bppbbakcup`, `Transaksilainnya\ReturOld`, `Laporan\Rekapkeperluan\Controller_bc.php`, `BaseController_bc.php`.

---

## 5. Peta Lengkap Database `db_inventori_sukapura` (Hasil Audit Skema Live)

### 5.1 Tabel Utama (Base Tables)
- **Master & Referensi**: `master_barang`, `master_kategori`, `master_jenis`, `master_keperluan`, `master_paket`, `master_paket_detail`, `master_satker`, `master_rekanan`, `masteraccount_perkiraan`, `ref_water_meter`. *(Snapshot backup di DB: `master_barang_261019`, `master_barang_261106`, `master_paket_261202`, `master_paket_detail_261202`)*.
- **Stok & TTD**: `simentor_stok` *(backup: `simentor_stok_sep26`)*, `simentor_setting_ttd`, `simentor_ttd`, `simentor_ttd_log`, `simentor_ttd_temp`.
- **Pengadaan**: `simentor_dpb`, `simentor_dpb_detail`, `simentor_po`, `simentor_po_detail`, `simentor_po_gantung`, `simentor_po_gantung_detail`, `simentor_lpb`, `simentor_lpb_detail`, `simentor_spp`, `simentor_spp_detail`, `spp`, `spp_detail`.
- **Pengeluaran & SAMBAR**: `simentor_bkp_cabang`, `simentor_bkp_cabang_detail` *(backup: `*_261124`)*, `simentor_bkb_sl`, `simentor_bkb_sl_detail`, `simentor_bpb`, `simentor_bpb_detail`, `simentor_bpb_realisasi`, `simentor_bpb_realisasi_detail`, `simentor_spk_rab`, `simentor_spk_rab_detail`, `pelanggan_rkp`, `calon_pelanggan_temporary`, `survey_temporary`.
- **Transaksi Lainnya**: `simentor_opname`, `simentor_opname_detail`, `simentor_retur`, `simentor_retur_detail`, `simentor_barang_rusak`, `simentor_barang_rusak_detail`, `simentor_barang_bekas`, `simentor_barang_bekas_detail`.
- **System**: `system_user`, `system_role`, `system_menu`, `system_menu_otorisasi`, `system_pdam`, `system_log_akses`.

### 5.2 Views Database
- **Barang & Integrasi**: `vw_barang_get_data`, `vw_get_kategori_barang`, `vw_paket_detail`, `vw_paket_detail_bk`, `vw_simpel_master_barang`, `vw_simpel_paket`, `vw_simpel_paket_detail`, `vw_api_integrasi_master_barang`, `vw_api_integrasi_master_paket`, `vw_api_integrasi_master_paket_detail`, `vw_api_integrasi_master_watermeter`, `akuntansi_vw_daftar_barang_po_lengkap`.
- **Detail Transaksi & Realisasi**: `vw_dpb_detail`, `vw_po_detail`, `vw_lpb_detail`, `vw_bkpc_detail`, `vw_spk_rab_detail`, `v_simentor_bpb_realisasi`, `v_simentor_bpb_realisasi_rollup`, `vw_bpb_realisasi_agg`, `vw_datatable_simentor_bpb_realisasi`.
- **TTD & Verifikasi**: `vw_simentor_ttd`, `vw_ttd_{dpb,po,po_gantung,lpb,bkp_cabang,bpb,bpb_realisasi,opname,retur,barang_rusak,barang_bekas,spk_rab}`, `vw_datatable_ttd_{dpb,po,po_gantung,lpb,bkp_cabang,bkp_sl,bpb,bpb_realisasi,opname,retur,spk_rab}`, `system_vw_datatable_master_role`, `system_vw_datatable_master_user`.

### 5.3 Stored Functions, Procedures & Triggers (Total: 53 Routine + 4 Trigger)
- **Functions (3)**: `func_stok_barang`, `func_GetPrevMonth`, `func_mergemy`.
- **Procedures Penomoran (15)**: `sp_generate_kode_barang`, `sp_generate_nomor_{dpb,po,po_gantung,lpb,sj,bkp_cabang,bpb,bpb_realisasi,spk,spk_rab,opname,retur,barang_rusak,barang_bekas}`.
- **Procedures Dashboard (12)**: `sp_dashboard_{barang_belum_retur,barang_per_kategori,grafik_transaksi,perhitungan_barang,perhitungan_bppb,po_belum_dibuatkan,rekap_pemakaian,rekap_top10,ringkasan_kategori,ringkasan_po,status_stok}`, `sp_rekap_stok_dashboard`.
- **Procedures Laporan & Proses (16)**: `sp_rekap_stok_bulanan_kategori`, `sp_lap_simentor_kartu_barang`, `sp_lap_simentor_kartu_barang_backup(2026-04)`, `sp_lap_simentor_kartu_barang_satker`, `sp_laporan_{pemakaian_barang,pemakaian_barang_satker,pengadaan_bulan,pengadaan_tahun,pengeluaran_belum_bppb,pengeluaran_belum_bppb_satker,pengeluaran_bulan,pengeluaran_tahun,rekap_keperluan_bpb}`, `sp_simentor_lap_lpb_bulan`, `sp_insert_bppb_pelanggan_rkp`, `sp_jml_sisa_bppb`.
- **Procedures Integrasi, System & Anomali (7)**: `sp_api_integrasi_pelbaru_get_serial_watermeter`, `sp_api_integrasi_pel_baru_sinkronisasi_calon_pelanggan`, `sp_api_int_pel_baru_sinkron_upd_pkt_calon_plg`, `system_sp_set_menu_aksi`, `system_sp_set_menu_hak`, `sp_simentor_anomali`, `sp_simentor_anomali_detail`.
- **Triggers (4)**: `TR_Detail_I_SetBKPCabangWaterMeter`, `TR_Detail_U_SetBKPCabangWaterMeter` (pada `simentor_bkp_cabang_detail` + copy pada `_261124`).

---

## 6. Audit Harian Anomali `09:00` (`sp_simentor_anomali`)

Pemeriksaan integritas data di `db_inventori_sukapura` memvalidasi **15 aturan anomali**:
1. **1.0**: DPB `is_terambil = 1` tetapi belum ada di `simentor_po`.
2. **2.0**: DPB `is_terambil = 0` tetapi sudah direferensikan di `simentor_po`.
3. **3.0**: PO `is_terambil = 0` tetapi sudah memiliki LPB (`simentor_lpb`).
4. **4.0**: PO `is_terambil = 1` tetapi belum memiliki LPB.
5. **5.0**: `simentor_bkp_cabang.kode_satker` kosong atau `NULL`.
6. **6.0**: Sisa stok barang bernilai negatif (`stok_awal + masuk_LPB_POG + retur - keluar_BPB < 0`).
7. **7.0**: Total `qty` LPB melebihi `qty` PO (`simentor_lpb_detail` vs `simentor_po_detail`).
8. **8.0**: `simentor_stok.id_barang` tidak terdaftar di `master_barang`.
9. **9.0**: BKP Cabang `is_terambil = 1` tetapi tidak ada di `simentor_bpb`.
10. **10.0**: BKP Cabang `is_terambil = 0` tetapi sudah masuk ke `simentor_bpb`.
11. **11.0**: BPP/BPB `is_terambil = 1` tetapi belum ada BPPB (`simentor_bpb_realisasi`).
12. **12.0**: BPP/BPB `is_terambil = 0` tetapi sudah direalisasikan di BPPB.
13. **13.0**: Total `qty` realisasi BPPB melebihi `qty` BPP/BPB induknya.
14. **14.0**: Total rupiah `simentor_lpb_detail.harga` tidak sama dengan `simentor_po_detail.harga_setelah_pajak`.
15. **15.0**: BKP SAMBAR (`id_keperluan = 1`) sudah tercatat, tetapi `survey_temporary.is_barang_terambil` masih `0` / `NULL`.

---

## 7. Checklist Role saat Eksekusi Task

1. **PM (Project Manager)**:
   - Cocokkan permintaan task dengan modul pada `app/Modules/Defaults/`, view `.volt`/`.js`, serta tabel/view/SP pada `db_inventori_sukapura`.
   - Tolak / kembalikan task ke antrian klarifikasi bila modul target, kriteria penerimaan, atau dampaknya ke stok/TTD/integrasi SIMPEL belum jelas.
2. **Developer**:
   - Buat branch baru dari `development` di `c:\laragon\www\dev-inventori-sukapura` (jangan pernah edit langsung di `main`/`production` atau commit langsung ke `development`).
   - Patuhi standar `Phalcon 5`: `declare(strict_types=1);`, `@routeGroup` tanpa prefix `/panel`, `@middleware('RequireUser')`, `LoggableModelTrait` + `setSource(...)`, `escape_xss(...)`, `DataTable::fromBuilder`/`fromArray`, transaksi `$this->db->begin()`/`commit()`/`rollback()`, `FOR UPDATE` + `func_stok_barang` untuk mutasi stok, serta frontend `notyf` + `$.confirm` + `window.defaultUrl`.
   - **Akses DB hanya Read-Only** melalui MCP HTTP `db_inventori_sukapura`; jika butuh `ALTER`/`UPDATE`/SP, tuangkan rancangan SQL-nya ke ringkasan hasil.
3. **Tester (QA)**:
   - Periksa `git diff` membandingkan branch kerja vs `development`.
   - Jalankan `php -l` pada **semua file `.php` yang diubah**, dan cek sintaks file `.js` bila ada perubahan frontend (`node --check` atau inspeksi manual).
   - Validasi relasi tabel, view, dan 15 invarian `sp_simentor_anomali` melalui MCP Read-Only.
4. **Technical Writer**:
   - Susun laporan terstruktur (bahasa jelas, ringkas): daftar file berubah, nama branch & hash commit, modul & route terkait, status pengecekan `php -l`/QA, serta rancangan SQL manual (jika ada) untuk review PM sebelum merge manual oleh operator.
5. **Anomali (`09:00`)**:
   - Jalankan audit harian pukul `09:00` berbasis 15 aturan `sp_simentor_anomali` & detail `sp_simentor_anomali_detail` melalui HTTP MCP `db_inventori_sukapura`, laporkan temuan ke PM, dan perbarui card **Temuan Anomali**.
