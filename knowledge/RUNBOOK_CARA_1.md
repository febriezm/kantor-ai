# Playbook Eksekusi Cara 1 — Antigravity Multi-Agent per Role

Panduan ini dipakai untuk mengeksekusi tiket nyata dari `+ Task WA/Amora` pada **Aplikasi Inventori PDAM Tirta Sukapura** (`c:\laragon\www\dev-inventori-sukapura`) menggunakan subagent Antigravity sambil menyinkronkan tampilan 3D Kantor AI (`http://localhost:3001`).

## Persiapan
1. Pastikan server berjalan lewat `npm start` di `c:\laragon\www\dev-kantor-ai` (Frontend `http://localhost:5173`, Worker API `http://localhost:3001`).
2. Tambahkan task baru di tab **`+ Task WA/Amora`** pada panel kanan atas.
3. Jalankan perintah berikut di chat Antigravity (atau jadikan acuan orchestrator):

> *"Eksekusi tiket aktif pada `http://localhost:3001/api/state` memakai protokol Cara 1 di `knowledge/RUNBOOK_CARA_1.md` serta aturan/standar tim di `antigravity-team/` pada repo aplikasi target."*

## Alur Eksekusi per Subagent
1. **PM (`intake_pm` → `mapping_pm`)**:
   - Baca tiket aktif dari `GET http://localhost:3001/api/state`, `knowledge/inventori.md`, dan struktur modul `c:\laragon\www\dev-inventori-sukapura\app\Modules\Defaults\`.
   - Jika deskripsi belum cukup jelas (modul/kriteria belum pasti): panggil `POST http://localhost:3001/api/advance` dengan `{ "rejectPm": true }` dan minta klarifikasi ke pengguna.
   - Jika sudah jelas: panggil `POST http://localhost:3001/api/advance` `{}` agar lanjut ke Developer.
2. **Developer (`dev_work` di `c:\laragon\www\dev-inventori-sukapura`)**:
   - Wajib cek branch `development` lalu buat branch baru sesuai tiket: `git -C c:\laragon\www\dev-inventori-sukapura checkout -b <feat|fix>/<id>-inventori`.
   - Cek struktur tabel hanya secara **Read-Only** melalui HTTP MCP (`db_inventori_sukapura`).
   - Jika butuh perubahan tabel/kolom/data DB: tulis draft SQL untuk pengguna dan **tunggu** sampai pengguna mengonfirmasi DB disesuaikan (`POST http://localhost:3001/api/tickets/db-adjusted`).
   - Terapkan perubahan kode PHP/Volt sesuai konvensi Phalcon 5 (`declare(strict_types=1)`, `LoggableModelTrait`).
   - Setelah siap uji: panggil `POST http://localhost:3001/api/advance` `{}` menuju QA.
3. **Tester (`qa_test` ↔ `qa_rework`)**:
   - Periksa `git diff` pada branch Developer, jalankan `php -l` pada seluruh file PHP berubah, dan verifikasi query/rute view serta aturan DB Read-Only.
   - Jika ada bug/error: panggil `POST http://localhost:3001/api/advance` `{ "failQa": true }` agar kembali ke Developer. Jika lolos: panggil `POST http://localhost:3001/api/advance` `{ "failQa": false }`.
4. **Technical Writer & PM Approve (`tech_doc` → `pm_approve` → `done`)**:
   - Ringkas daftar file yang diubah, branch baru, hasil QA, dan dampak tabel (perbarui `knowledge/inventori.md` bila ada modul/tabel baru), lalu advance `tech_doc` → `pm_approve` → `done`.
   - **Merge Git Manual oleh Operator**: jangan auto-merge ke `development` / `production`; pengguna yang menekan merge manual setelah meninjau branch.
5. **Anomali (`09:00` atau Audit Manual)**:
   - Jalankan query agregat Read-Only ke `db_inventori_sukapura` dan kirim ke `POST http://localhost:3001/api/anomalies/audit`.
