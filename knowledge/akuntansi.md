# Knowledge Base — Aplikasi Akuntansi (PDAM Tirta Sukapura) · Lantai 2

> Dokumen standar coding, arsitektur modul, & referensi tabel untuk seluruh agen **Lantai 2 (Akuntansi)** berdasarkan scan langsung repositori `dev-tasik-akuntansi`.

- **Nama Aplikasi**: `AKSARA` (`Akuntansi Sistem Manajemen Terintegrasi`)
- **Klien Fokus**: `PDAM Tirta Sukapura Kabupaten Tasikmalaya`
- **App Key**: `akuntansi` (`Lantai 2`)
- **Stack Aplikasi**: PHP `^8.4` (`declare(strict_types=1);`) + Phalcon 5 (`ext-phalcon ^5.0`, template `atg/base-phalcon-phoenix` Phoenix Bootstrap 5), Volt `.volt`, `openspout/openspout` `^4.28`, `phpoffice/phpspreadsheet` `^1.30`, `mpdf/mpdf` `^8.2.5`, `fpdf`, `endroid/qr-code`, `nesbot/carbon`, `sentry/sentry`
- **Git Repo**: `https://git.aurorasystem.co.id/tirta-sukapura/akuntansi.git` (branch aktif: `development`, `production`)
- **Lokasi Repo di VPS**: `/opt/repos/akuntansi/pdam-tirta-sukapura` (disetel lewat `REPO_PATH_AKUNTANSI` di `.env`)
- **MCP Database HTTP (Read-Only)**: `db_accis_sukapura_tasik` (`MCP_AKUNTANSI_*` di `.env`)

> [!IMPORTANT]
> **Aturan Baku Agen Lantai 2:**
> 1. **Developer hanya Read DB** via HTTP MCP `db_accis_sukapura_tasik`. Dilarang menulis query mutasi langsung ke DB production/dev; bila task memerlukan/berhubungan dengan database (`CREATE TABLE`, `ALTER TABLE`, `INSERT`, `UPDATE`, `SP`), wajib melampirkan query SQL MySQL lengkap siap copy-paste di field `dbQuery` pada `POST /api/advance` agar dapat disalin dan dieksekusi manual oleh operator. **Khusus module baru**: wajib juga menyertakan query `INSERT INTO system_menu` & `INSERT INTO system_menu_otorisasi` (cek `parent_menu`, `link_menu`, `urutan`, dan `system_role.id` via MCP Read-Only).
> 2. **Branch Git Terpisah**: Perubahan kode dikerjakan di worktree/branch baru berbasis `development` (`feat/...-akuntansi` atau `fix/...-akuntansi`).
> 3. **Kesesuaian Codebase**: Selalu ikuti namespace `App\Modules\Defaults\...`, `Core\Facades\*`, `BaseController`, `BaseModel`, dan UI Phoenix Bootstrap 5 (`btn-phoenix-*`, `badge-phoenix-*`, jQuery + DataTables).
> 4. **Cache Volt**: Perubahan template `.volt` di lingkungan cache wajib memperhatikan aturan clear view cache (`php scripts/clear-view-cache.php`) bila cache view aktif.

---

## 1. Tim Actor Lantai 2 (Akuntansi)
1. **PM Akuntansi (`pm_ak`)** — Analisis task, pemetaan ke modul `App\Modules\Defaults\...`, penugasan ke Developer Akuntansi, & review akhir.
2. **Anomali Akuntansi (`anomali_ak`)** — Audit harian `09:00 WIB` pada `db_accis_sukapura_tasik` (`MCP_AKUNTANSI_ANOMALI_SP`).
3. **Dev Akuntansi (`developer_ak`)** — Coding PHP 8.4 + Phalcon 5 + Volt di branch terisolasi + validasi `php -l`.
4. **Tester Akuntansi (`tester_ak`)** — QA git diff, sintaks `php -l` / JS, & verifikasi data read-only.
5. **Tech Writer Akuntansi (`techwriter_ak`)** — Menyusun laporan perubahan & verifikasi QA/DB untuk review sebelum merge manual.

---

## 2. Arsitektur & Konvensi Kode (`dev-tasik-akuntansi`)
- **Entry & Routing**:
  - `app/routes/main.php` + `app/config/router.php` (**Annotation Routing aktif**).
  - Namespace utama: `App\Modules` (`Defaults => 'panel'`, `sukapura => 'sukapura'`), contoh `@routeGroup('/transjurnal/dhhd')`.
- **Facade & Base Class**:
  - Controller mewarisi `App\Modules\Defaults\BaseController` dan memakai `Core\Facades\Response`, `Core\Facades\Request`, `Core\Facades\Security`, `Core\Paginator\DataTables\DataTable`, `App\Libraries\Log`.
  - Model mewarisi `App\Modules\Defaults\BaseModel` (mengaktifkan `useDynamicUpdate(true)` dan `keepSnapshots(true)`).
- **Helper**:
  - `app/helpers/date_helper.php` & `app/helpers/number_helper.php`.
- **Tampilan & Keamanan**:
  - Volt `.volt` di `app/views/`, Phoenix Bootstrap 5, DataTables, dan sanitasi output (`htmlspecialchars()`) untuk mencegah XSS.

---

## 3. Peta Modul Utama (`app/Modules/Defaults/`)
1. **Dashboard**: `InfoSinkronQuery`, `InfoSinkronSync`
2. **TransJurnal**: `Dhhd`, `DhhdAktiva`, `DhhdSl`, `Jbkhasildph`, `Jbkmulticek`, `Jbkmultivoucher`, `Jbksingle`, `JbkUm`, `Jpklpp`, `Jpksetorbank`, `Jurnalaktiva`, `Jurnaljpbik`, `Jurnalpenambahanstok`, `Jurnalpenerimaan`, `Jurnalpenguranganstok`, `Jurnalpenyusutan`, `Jurnalrekair`, `Jurnalreknonair`, `Jurnalrekondanmutasi`, `Jurnaluangmukakerja`, `Jurnaluangmukatj`, `Jurnalumum`, `MemoUm`, `Bayarkontrak`, `PelunasanKontrak`, `PenerbitanDPH`, `PenerbitanDPHUm`, `Sumberkontrak`
3. **TransSync & SyncConfig**: `BillingLpp`, `BillingLppTb`, `DhhdPersediaan`, `DrdAir`, `DrdNonAir`, `InventoriPemakaian`, `InventoriPengadaan`, `KoreksiAir`, `MasterBarang`
4. **Aktiva Tetap**: `AktivaMapping`, `AktivaTarif`, `DaftarAktiva`, `HitungPenyusutan`, `LapNilaiBuku`, `PenghapusanAktiva`, `RefPerhitungan`, `RevaluasiAktiva`, `TransferAktivaBiaya`
5. **Anggaran & Uang Muka**: `AjuanDanVerifikasi`, `KelolaBiaya`, `KelolaInvestasi`, `KelolaPendapatan`, `LaporanBiaya`, `LaporanInvestasi`, `LaporanPendapatan`, `SppAjuan`, `DhhdUangMuka`, `JbkUm`, `RupaRupaUmPj`, `UangMukaPj`
6. **LapKeuangan**: `LapArusKas`, `LapEkuitas`, `LapLabaRugi`, `LapLabaRugiSakep`, `LapNeraca`, `LapNeracaSakep`
7. **LapPendukung**: `BukuBesar`, `DaftarUangMuka`, `LapBiayaPasangSl`, `LapFifoBarang`, `LapJBK`, `LapRekapKontrak`, `LapStatusVoucher`, `MonitoringUangMuka`, `NeracaLajur`, `NeracaSaldo`, `NeracaSaldoSatker`, `PencarianJurnal`, `RealisasiAnggaran`, `RekapJurnal`, `RincianJurnal`
8. **ReferensiData, Master, & Setting**: `Perkiraan` (COA), `Golongan`, `Kelompok`, `SaldoAwal`, `SatuanKerja`, `SatkerKelompok`, `Mapping*`, `ClosingAkhirTahun`, `ClosingSaldoPersediaanStok`, `KunciDBJurnalBulanan`, `FormatSkema*`, `PengaturanTTD*`, `User`, `Role`, `Otoritas*`, `LogAkses`

---

## 4. Tabel Kunci Model (`$this->setSource(...)`)
- **Jurnal & DPH**: `mjournal`, `djournal`, `mjournal_stok_opname`, `dph`, `dph_detail`, `dph_saldo_operasional`, `trans_jurnal_dhhd_vw`, `trans_jurnal_dph_vw`
- **Kontrak, Pemasangan & Uang Muka**: `kontrak`, `memo_biaya_pasang`, `trans_uangmuka_pj`, `vw_akuntansi_ba_pemasangan`, `trans_jurnal_sumber_kontrak_vw`, `uang_muka_um_pj_dhhd_view`
- **Referensi Akun & COA**: `masteraccount_perkiraan`, `masteraccount_kelompok`, `masteraccount_golongan`, `masteraccount_perkiraan_mapping`, `closedaccount`, `accountstatus`, `vw_master_saldo_awal`
- **Aktiva Tetap**: `aktiva_data`, `aktiva_mapping_penyusutan_akun`, `aktiva_penghapusan`, `vw_aktiva_mapping_penyusutan_akun`, `vw_history_susut_aktiva_2026`, `vw_transfer_aktiva_biaya_history`
- **Anggaran & SPP**: `budget`, `spp`, `anggaran_kontrol_verifikasi`, `anggaran_biaya_lr`, `anggaran_pendapatan_lr`, `anggaran_investasi_lr`, `vw_master_anggaran_tahunan`
- **Sinkronisasi Billing & Inventori**: `temp_sync_drd_jurnal`, `temp_sync_drd_na_jurnal`, `temp_sync_koreksi_air_jurnal`, `temp_sync_jpk_jurnal`, `temp_sync_lpp_a_jurnal`, `temp_sync_lpp_na_jurnal`, `stok_barang_fifo`, `sync_config_inventori`, `sync_config_mapping_lpp_posting`, `ref_barang_inventory`
- **Setting & Otoritas**: `periodeaktif`, `ttd_lap`, `format_lap_aruskas`, `format_skema_lr_sakep`, `format_skema_neraca_sakep`, `master_satker`, `master_bagian`, `master_direktorat`, `system_user`, `system_role`, `system_menu`, `system_log_akses`
