# Standar Rekayasa: Protokol Ketahanan Gangguan Listrik & Pemulihan Checkpoint (Disaster Recovery)

Dokumen ini mengatur prosedur operasional bagi seluruh agen untuk menjamin **Zero Data Loss (Nol Kehilangan Data)** ketika terjadi pemadaman listrik mendadak (*power outage*), *system crash*, atau pemutusan jaringan internet pada perangkat lokal.

---

## 1. Prinsip Dasar "Micro-Commit Checkpointing"

Dalam lingkungan kerja dengan ketidakstabilan pasokan listrik lokal:
- Agen **dilarang menunda commit** hingga seluruh fitur selesai 100%.
- Agen wajib memecah pekerjaan implementasi ke dalam unit-unit atomik kecil (maksimal 1-2 file per unit kerja).
- Setiap unit atomik selesai ditulis dan lolos validasi sintaks dasar, agen **wajib langsung melakukan commit lokal**.

### Format Konvensi Commit Checkpoint:
```text
checkpoint(<peran>): <deskripsi singkat unit kerja> [skip-ci]
```
*Contoh:*
- `checkpoint(programmer): buat model Phalcon Users.php [skip-ci]`
- `checkpoint(programmer): implementasi AuthService login logic [skip-ci]`
- `checkpoint(tester): tambah skenario unit test validasi email [skip-ci]`

Tag `[skip-ci]` memastikan commit checkpoint lokal tidak memicu pipeline CI/CD yang berlebihan jika di-push nanti.

---

## 2. Manajemen Status Persisten (`STATE.md`)

File [`.agents/team/STATE.md`](file:///c:/Users/zal/www/antigravity-team/.agents/team/STATE.md) adalah sumber kebenaran persisten yang mencatat siklus kerja saat ini.

### Aturan Pembaruan `STATE.md`:
1. **Sebelum Memulai Tugas**: Ubah status tugas terkait dari `[ ]` menjadi **`[>]`** (In-Progress).
2. **Saat Tugas Selesai**: Ubah tanda `[>]` menjadi **`[x]`** (Completed).
3. **Commit Bersamaan**: File `STATE.md` selalu di-commit bersamaan dengan file kode yang dihasilkan.

---

## 3. Alur Kerja Pemulihan Mandiri (Post-Blackout Recovery Workflow)

Ketika komputer menyala kembali pasca-mati lampu dan agen baru diaktifkan:

```mermaid
flowchart TD
    Start["🔌 Komputer / Sesi Baru Dinyalakan"] --> GitCheck["1. Cek 'git status' & Bersihkan Lock"]
    GitCheck --> ReadState["2. Baca file '.agents/team/STATE.md'"]
    ReadState --> Identify{"Apakah ada tugas berstatus [>] ?"}
    
    Identify -->|"Ya (Tugas Terputus)"| FileAudit["3. Audit Berkas Tugas Terakhir\n(Cek file korup/terpotong)"]
    Identify -->|"Tidak (Semua [x] atau [ ])"| NextTask["3. Ambil Tugas Berikutnya [ ]"]
    
    FileAudit --> Resume["4. Lanjutkan Koding Tepat di Item [>]"]
    NextTask --> StartNew["4. Mulai Tugas Baru (Ubah jadi [>])"]
    
    Resume --> CommitCheckpoint["5. Commit Checkpoint Baru & Ubah ke [x]"]
    StartNew --> CommitCheckpoint
```

---

## 4. Penanganan Khusus Kendala Crash Windows (*Edge Cases*)

### 1. File `.git/index.lock` Tertinggal
Jika listrik mati tepat saat git sedang menulis, Windows mungkin meninggalkan file `.git/index.lock` yang menyebabkan error `fatal: Unable to create '.git/index.lock': File exists`.
- **Solusi Otomatis Agen**:
  ```powershell
  if (Test-Path ".git/index.lock") {
      Remove-Item ".git/index.lock" -Force
  }
  ```

### 2. File Setengah Tertulis (*Half-Written File*)
Jika file PHP atau JSON terpotong di baris tengah:
- Agen membandingkan file dengan `git diff` atau `git log -p -1`.
- Jika file rusak parah, lakukan `git checkout <file>` untuk mengembalikan ke commit checkpoint terakhir yang valid, lalu tulis ulang fungsi tersebut dengan bersih.
