# 🚀 Panduan Pemasangan Tim Aurora sebagai Global Plugin Antigravity (Metode Symlink / Junction)

> **Sistem**: Aurora Development Teamwork (Multi-Agent Collaborative Architecture)  
> **Pemilik Proyek (Project Manager)**: Perumda Air Minum Tirta Patriot Kota Bekasi  
> **Target Pengguna**: Developer, Maintainer, & Tim Rekayasa Perangkat Lunak  
> **Versi Dokumen**: 1.0 (November 2026)

---

## 📌 1. Mengapa Menggunakan Metode Symlink / Junction?

Saat mengembangkan beberapa aplikasi sekaligus di Antigravity, kita menginginkan standar kerja tim, peran AI, dan aturan rekayasa perangkat lunak berlaku seragam di seluruh proyek **tanpa harus menduplikasi file**.

Metode **Directory Junction / Symlink** memberikan 3 keuntungan fundamental:

1. **Zero Repo Pollution (100% Repositori Aplikasi Steril)**:  
   Repositori proyek aplikasi Anda (misal `aurora-anggaran`, `billing-pdam`, dsb.) tetap 100% murni kode sumber aplikasi. Tidak ada folder `.agents`, file panduan tim, submodule Git, atau symlink yang mencemari riwayat Git proyek aplikasi.
2. **Live Instant Reflection (Satu Sumber Kebenaran)**:  
   Source code tata kelola tim tetap berada di folder kerja pengembang (`c:\laragon\www\antigravity-team`). Setiap pembaruan aturan di `rules/AGENTS.md`, keahlian di `skills/aurora/`, atau dokumen standar rekayasa akan **langsung aktif seketika di seluruh proyek** tanpa perlu install ulang.
3. **Multi-Project Ubiquity**:  
   Cukup pasang satu kali di tingkat sistem operasi, tim Aurora otomatis siap sedia dipanggil di workspace proyek mana pun.

---

## 🏗️ 2. Arsitektur Pemetaan Sistem

> [!IMPORTANT]
> **Temuan Teknis Engine Antigravity di Windows**:  
> Language Server Antigravity (`agy`) memindai subfolder `~/.gemini/config/plugins/` menggunakan pembacaan direktori native Go (`os.ReadDir`). Pada Windows, NTFS Directory Junction memiliki flag mode `ModeSymlink`, sehingga `IsDir()` bernilai `false` dan diabaikan (*skipped*) oleh pemindai.  
> Oleh karena itu, direktori `~/.gemini/config/plugins/aurora-team/` **wajib berupa direktori fisik nyata** yang memuat `plugin.json`, `assets/logo.svg`, `rules/AGENTS.md`, dan `skills/`.

```text
📁 C:\laragon\www\antigravity-team\  (Source Code Tim Utama)
   │
   └── 🔄 (Sinkronisasi Otomatis) ───► C:\Users\<Username>\.gemini\config\plugins\aurora-team\
                                        ├── plugin.json (Manifest Global)
                                        ├── assets/logo.svg (Logo Resmi Tim)
                                        ├── rules/AGENTS.md (Aturan Baku <24KB)
                                        └── skills/ (aurora & aurora-team)
```

---

## 🛠️ 3. Langkah Pemasangan Cepat (Windows PowerShell)

Cukup jalankan script sinkronisasi bawaan repositori:

```powershell
# Jalankan script sinkronisasi:
powershell -ExecutionPolicy Bypass -File .\scripts\sync-plugin.ps1
```

Script di atas otomatis:
1. Memastikan direktori `$env:USERPROFILE\.gemini\config\plugins\aurora-team` tersedia sebagai folder fisik.
2. Menyalin manifes `plugin.json`, logo `assets/logo.svg`, aturan `rules/AGENTS.md`, dan keahlian `skills/`.
3. Mengaktifkan plugin `aurora-team` seketika di Language Server Antigravity.

---

### Langkah 3: Daftarkan Skill ke Layer Built-in Antigravity (Opsional & Sangat Direkomendasikan)
Agar keahlian `@aurora` juga terdeteksi di layer *built-in skills* Antigravity secara permanen:

```powershell
# 1. Pastikan folder builtin skills tersedia
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.gemini\antigravity\builtin\skills"

# 2. Buat Junction untuk skill aurora & aurora-team
New-Item -ItemType Junction `
  -Path "$env:USERPROFILE\.gemini\antigravity\builtin\skills\aurora" `
  -Target "C:\laragon\www\antigravity-team\skills\aurora"

New-Item -ItemType Junction `
  -Path "$env:USERPROFILE\.gemini\antigravity\builtin\skills\aurora-team" `
  -Target "C:\laragon\www\antigravity-team\skills\aurora-team"
```

---

### Langkah 4: Registrasi Manifest JSON Global (`plugins.json` & `skills.json`)
Antigravity menyediakan mekanisme deklarasi resmi melalui berkas konfigurasi JSON di direktori `~/.gemini/config/`.

1. **Buat / Perbarui file `$env:USERPROFILE\.gemini\config\plugins.json`**:
   ```json
   {
     "entries": [
       {
         "path": "C:/laragon/www/antigravity-team"
       }
     ]
   }
   ```

2. **Buat / Perbarui file `$env:USERPROFILE\.gemini\config\skills.json`**:
   ```json
   {
     "entries": [
       {
         "path": "C:/laragon/www/antigravity-team/skills"
       }
     ]
   }
   ```

*(Gunakan garis miring forward slash `/` pada format path JSON di Windows).*

---

### Langkah 5: Pastikan Plugin Berstatus Aktif di `config.json`
Buka file `$env:USERPROFILE\.gemini\config\config.json`. Pastikan plugin `aurora-team` terdaftar dengan nilai `"enabled": true`:

```json
{
  "plugins": {
    "aurora-team": {
      "enabled": true
    }
  }
}
```

---

### Langkah 6: Alternatif Perintah untuk Command Prompt (CMD) & Linux/macOS

#### Alternatif A: Windows Command Prompt (CMD)
```cmd
:: Buat junction plugin
mklink /J "%USERPROFILE%\.gemini\config\plugins\aurora-team" "C:\laragon\www\antigravity-team"

:: Buat junction builtin skill
mklink /J "%USERPROFILE%\.gemini\antigravity\builtin\skills\aurora" "C:\laragon\www\antigravity-team\skills\aurora"
mklink /J "%USERPROFILE%\.gemini\antigravity\builtin\skills\aurora-team" "C:\laragon\www\antigravity-team\skills\aurora-team"
```

#### Alternatif B: Linux / macOS (Bash)
```bash
# Buat symlink plugin
mkdir -p ~/.gemini/config/plugins
ln -s ~/www/antigravity-team ~/.gemini/config/plugins/aurora-team

# Buat symlink builtin skill
mkdir -p ~/.gemini/antigravity/builtin/skills
ln -s ~/www/antigravity-team/skills/aurora ~/.gemini/antigravity/builtin/skills/aurora
```

---

## ✅ 4. Verifikasi Keberhasilan Pemasangan

Untuk memastikan instalasi berhasil sempurna 100%, jalankan perintah verifikasi berikut di PowerShell:

```powershell
# 1. Periksa status dan target Junction
Get-Item "$env:USERPROFILE\.gemini\config\plugins\aurora-team" | Select-Object Name, LinkType, Target

# 2. Uji akses keterbacaan berkas Master Rule melalui Junction
Test-Path "$env:USERPROFILE\.gemini\config\plugins\aurora-team\rules\AGENTS.md"
```

**Kriteria Sukses**:
- Nilai `LinkType` bernilai `Junction`.
- Nilai `Target` mengarah ke folder repositori `antigravity-team`.
- Nilai `Test-Path` bernilai `True`.

---

## 🎯 5. Cara Penggunaan di Proyek Aplikasi Apa Pun

Setelah terpasang, buka folder proyek aplikasi apa pun di Antigravity, lalu buat sesi percakapan baru (**New Chat** / `Ctrl + N`):

### A. Memanggil Mode Tim Cepat (Fast-Track 3-Peran)
Ketik langsung perintah Anda menggunakan kata kunci resmi:
```text
@aurora tolong buatkan modul master tarif pelanggan
```
atau dengan kalimat alami:
```text
Tim, tolong kerjakan modul monitoring tagihan air...
```
atau:
```text
Gunakan alur tim untuk fitur ekspor laporan keuangan...
```

> [!NOTE]  
> **Catatan Penting UI Chat**:  
> Anda **TIDAK PERLU** memilih file dari menu dropdown `@` di kolom chat. Simbol `@` di chat IDE berfungsi sebagai *Workspace File Picker* (pencari file lokal proyek). Cukup ketik teks `@aurora` secara biasa dan langsung tekan Enter. AI otomatis mendeteksi kata kunci tersebut dan mengaktifkan **Solution Architect**.

### B. Mode Solo / Asisten Langsung (Default)
Jika Anda hanya ingin konsultasi teknis, bertanya tentang query SQL, atau meminta review kode kecil, cukup tanyakan tanpa kata kunci di atas:
```text
Apakah query ini sudah optimal untuk PostgreSQL?
```
AI akan menjawab secara langsung tanpa melalui alur birokrasi tim.

---

## 🔄 6. Prosedur Pembaruan & Pelepasan Plugin (Uninstall)

### Pembaruan (Update):
Karena menggunakan *symlink / junction*, setiap kali Anda melakukan `git pull` atau mengedit file di folder `antigravity-team`, perubahan tersebut **langsung aktif seketika** di seluruh workspace Antigravity tanpa perlu perintah instalasi ulang.

### Pelepasan (Uninstall / Un-link):
Jika suatu saat Anda ingin melepas plugin dari Antigravity:
```powershell
# Menghapus junction saja (source code asli di www\antigravity-team tetap aman 100%)
Remove-Item "$env:USERPROFILE\.gemini\config\plugins\aurora-team"
Remove-Item "$env:USERPROFILE\.gemini\antigravity\builtin\skills\aurora"
```
*(Perintah di atas hanya menghapus tautan junction, tidak menghapus berkas sumber proyek Anda).*
