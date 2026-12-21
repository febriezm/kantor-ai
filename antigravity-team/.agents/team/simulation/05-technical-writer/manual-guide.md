# Panduan Manual Pengguna & Administrator (User & Administrator Manual Guide)

**Dokumen ID:** MG-AUTH-001  
**Fitur:** User Authentication & Profile API  
**Penyusun:** Technical Writer  
**Status Pasca-UAT:** DISAHKAN OLEH PM (SCENARIO B CLEAN SIGN-OFF)  
**Versi:** 1.0.0  
**Tanggal:** 2026-11-05  

---

## 1. Pendahuluan

Selamat datang di Panduan Manual Resmi untuk layanan **User Authentication & Profile API** platform Aurora. Dokumen ini disusun khusus bagi **Pengguna Akhir (*End-Users*)** dan **Administrator Sistem**, memberikan panduan langkah demi langkah yang jelas, terstruktur, dan mudah dipahami untuk mengoperasikan serta mengelola identitas akun pengguna.

---

## 2. Panduan Pengguna (User Guide)

### 2.1 Pendaftaran Akun Baru (Self-Service Registration)
Setiap pengguna baru dapat mendaftarkan akun secara mandiri melalui portal pendaftaran atau antarmuka klien:

1. **Langkah 1**: Buka halaman pendaftaran.
2. **Langkah 2**: Masukkan data wajib:
   - **Username**: 3 hingga 30 karakter alfanumerik dan garis bawah (`_`). Contoh: `johndoe_id`.
   - **Email Address**: Alamat email aktif yang belum pernah terdaftar sebelumnya. Contoh: `john.doe@example.com`.
   - **Password**: Minimal 8 karakter, wajib mengandung kombinasi huruf kapital, angka, dan simbol khusus (contoh: `AuroraSecure2026!`).
   - **Full Name** (*Opsional*): Nama lengkap pengguna.
3. **Langkah 3**: Klik tombol **Register Account**.
4. **Hasil**: Sistem akan menampilkan konfirmasi keberhasilan pendaftaran (`HTTP 201 Created`) dan menerbitkan ID pengguna resmi.

### 2.2 Masuk ke Akun (Login & Session Access)
1. **Langkah 1**: Masukkan alamat email dan kata sandi terdaftar.
2. **Langkah 2**: Klik tombol **Log In**.
3. **Hasil**: Jika kredensial cocok, sistem akan menerbitkan **Bearer Authentication Token** (string 64 karakter heksadesimal).
4. **Masa Berlaku Sesi**: Token berlaku aktif selama **3600 detik (1 jam)**. Simpan token ini pada aplikasi klien Anda untuk disisipkan pada setiap permintaan API berikutnya.

### 2.3 Mengelola Profil Akun (Profile Management)
1. **Melihat Profil**:
   - Sistem akan menampilkan data identitas: ID Pengguna, Username, Email, Nama Lengkap, Bio, dan Avatar URL.
2. **Memperbarui Profil**:
   - Pengguna dapat memperbarui Nama Lengkap, deskripsi Biodata (maksimal 500 karakter), dan tautan Avatar URL.
   - Klik tombol **Save Profile**. Perubahan akan langsung tercatat secara instan (`HTTP 200 OK`).

### 2.4 Panduan Penanganan Pesan Kesalahan (Troubleshooting)

| Pesan Kesalahan | Penyebab Kemungkinan | Solusi Pengguna |
| :--- | :--- | :--- |
| `Invalid email or password.` | Kata sandi salah atau email belum terdaftar. | Periksa kembali ketikan email dan kata sandi Anda. |
| `Email '...' is already registered.` | Email sudah digunakan akun lain. | Gunakan email lain atau lakukan login dengan akun yang sudah ada. |
| `Missing, invalid or expired authorization token.` | Sesi token telah habis (melebihi 1 jam) atau token tidak valid. | Lakukan login ulang untuk mendapatkan token baru. |
| `Biography must not exceed 500 characters.` | Karakter bio melebihi batas 500. | Kurangi panjang tulisan bio Anda agar tidak melebihi 500 karakter. |

---

## 3. Panduan Administrator (Administrator Guide)

### 3.1 Manajemen Sesi dan Token Aktif
Administrator dapat memantau dan membersihkan sesi aktif melalui tabel `auth_tokens`:
- **Pembersihan Token Kedaluwarsa Otomatis**:
  Jalankan kueri pembersihan berkala (cron job):
  ```sql
  DELETE FROM auth_tokens WHERE expires_at < CURRENT_TIMESTAMP;
  ```
- **Pencabutan Sesi Pengguna Tertentu (Revocation)**:
  Untuk memaksa logout seorang pengguna secara darurat:
  ```sql
  DELETE FROM auth_tokens WHERE user_id = 'usr_target_id';
  ```

### 3.2 Audit Keamanan dan Integritas Basis Data
1. **Pemeriksaan Foreign Key**:
   Pastikan konfigurasi SQLite atau MySQL selalu mengaktifkan integritas foreign key (`PRAGMA foreign_keys = ON;`). Menghapus record pada tabel `users` akan otomatis menghapus profil dan token terkait (*Cascading Delete*).
2. **Isolasi Hash Kata Sandi**:
   Pastikan tidak ada endpoint publik yang mengembalikan kolom `password_hash` atau `password_salt`. Keduanya harus selalu di-masking oleh model lapisan domain.
