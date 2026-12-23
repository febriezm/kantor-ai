# Standar Knowledge Wajib Semua Role (Lantai 1 & Lantai 2)

Dokumen ini menjadi acuan ringkas bersama seluruh role (**PM**, **Developer**, **Tester**, **Technical Writer**, dan **Anomali**) di **PT Aurora Tekno Global** untuk fokus implementasi **PDAM Tirta Sukapura**:

## 1. Cakupan Aplikasi & Sumber Knowledge
- **Lantai 1 — Aplikasi Inventori (`SIMENTOR`)**: acuan kode & skema di `knowledge/inventori.md`, repo VPS `/opt/repos/inventori/pdam-tirta-sukapura` (`REPO_PATH_INVENTORI`), dan MCP DB Read-Only `db_inventori_sukapura`.
- **Lantai 2 — Aplikasi Akuntansi (`AKSARA`)**: acuan kode & skema di `knowledge/akuntansi.md`, repo VPS `/opt/repos/akuntansi/pdam-tirta-sukapura` (`REPO_PATH_AKUNTANSI`), dan MCP DB Read-Only `db_accis_sukapura_tasik`.

## 2. Tata Kelola Eksekusi & Perubahan
1. **Validasi Pemahaman PM**: sebelum memetakan task ke Developer, PM menganalisis kejelasan deskripsi. Bila belum jelas, task dikembalikan ke tahap klarifikasi (`pm_clarify`) dan dilanjutkan dari prompt sebelumnya setelah diperjelas user.
2. **Hak Akses Database (Read-Only)**: agen hanya membaca struktur & data DB melalui HTTP MCP. Bila task membutuhkan perubahan skema atau data (`ALTER`, `CREATE`, `UPDATE`, SP), query SQL-nya disertakan pada laporan hasil untuk dijalankan operator.
3. **Alur Git Worktree & Merge**: setiap task dikerjakan otomatis pada worktree/branch terisolasi dari `development` (`.aurora-worktrees/<ticketId>`). Review diff dan aksi **Gabung ke development** atau **Hapus Worktree** dikontrol penuh melalui modal **Lihat Diff Kode**.
4. **Custom Skills & Audit Anomali**: aturan tambahan eksekutor diatur lewat tab **Skills** (`skills/`), dan audit anomali berjalan otomatis setiap **09:00 WIB** atau manual lewat tombol **Cek Anomali**.
