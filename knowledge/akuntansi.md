# Knowledge Base — Aplikasi Akuntansi (PDAM Tirta Sukapura) · Kerangka Lantai 2

- **Klien Fokus**: `PDAM Tirta Sukapura`
- **App Key**: `akuntansi`
- **Penempatan Kantor**: `Lantai 2` (Tim Khusus Aplikasi Akuntansi)
- **Status Kesiapan**: `Kerangka Awal` *(menunggu clone repositori lokal & kredensial HTTP MCP DB Akuntansi Sukapura)*
- **Stack Aplikasi (Rencana Standar)**: PHP 8.4 + Phalcon 5 (`atg/base-phalcon-phoenix`, Volt `.volt`, PhpSpreadsheet, FPDF/mPDF)
- **Git Repo (Target)**: `https://git.aurorasystem.co.id/tirta-sukapura/akuntansi.git` (`development`, `main`, `production`)
- **Lokasi Repo Codebase (Target)**: `c:\laragon\www\dev-akuntansi-sukapura`
- **MCP Database HTTP (Read-Only)**: `db_akuntansi_sukapura` *(disetel melalui `MCP_AKUNTANSI_*` di `.env` saat siap)*

> [!NOTE]
> File ini adalah kerangka standar untuk tim **Lantai 2 (Akuntansi)**. Setelah repositori Akuntansi Tirta Sukapura & HTTP MCP DB terhubung, lakukan scan penuh codebase dan perbarui bagian modul serta skema tabel/SP agar akurat 100%.

---

## 1. Tim Actor Lantai 2 (Akuntansi)
1. **PM Akuntansi (`pm_ak`)** — Analisis task Amora/WA, pemetaan ke modul Akuntansi, penugasan ke Developer Akuntansi, & approval akhir.
2. **Anomali Akuntansi (`anomali_ak`)** — Audit harian `09:00 WIB` atas keseimbangan jurnal, buku besar, dan integrasi posting inventori/billing.
3. **Dev Akuntansi (`developer_ak`)** — Eksekusi coding pada branch baru berbasis `development` + akses MCP DB Read-Only (siapkan query SQL bila butuh ubah DB).
4. **Tester Akuntansi (`tester_ak`)** — QA diff, sintaks `php -l` / JS, dan validasi kesesuaian saldo/jurnal via MCP Read-Only.
5. **Tech Writer Akuntansi (`techwriter_ak`)** — Menyusun laporan perubahan & hasil QA untuk persetujuan PM sebelum merge manual oleh operator.

---

## 2. Rencana Cakupan Modul & Tabel Kunci Akuntansi PDAM (Akan Diverifikasi Saat Scan Repo)
- **Master Akuntansi**: `Master Perkiraan (COA)`, `Kelompok Akun`, `Saldo Awal`, `Penandatanganan`, `Setting Periode`.
- **Transaksi Jurnal**: `Jurnal Kas Masuk / Keluar`, `Jurnal Bank`, `Jurnal Umum / Memorial`, `Jurnal Penutup`, `Posting Jurnal Inventori & Rekening`.
- **Laporan Keuangan**: `Buku Besar`, `Neraca Saldo`, `Laporan Laba Rugi (SAK ETAP / SAK EP)`, `Neraca`, `Arus Kas`, `Perubahan Ekuitas`.
- **Audit Anomali `09:00` (Rencana)**: Keseimbangan debit vs kredit jurnal, jurnal belum ter-posting, selisih saldo buku besar vs sub-ledger, dan mapping akun COA yang kosong.
