# Entity Relationship Diagram (ERD) & Data Dictionary

**Modul:** User Authentication & Profile API  
**Arsitek:** System & Database Architect  
**Tanggal:** 2026-11-05  

---

## 1. Diagram Relasi Entitas (Mermaid ERD)

```mermaid
erDiagram
    USERS ||--|| USER_PROFILES : "has one (1:1)"
    USERS ||--o{ AUTH_TOKENS : "has many active sessions (1:N)"

    USERS {
        VARCHAR(36) id PK "UUID format"
        VARCHAR(50) username UK "Unique username"
        VARCHAR(100) email UK "Unique email address"
        VARCHAR(255) password_hash "Argon2id or PBKDF2 hash"
        VARCHAR(64) password_salt "Cryptographic salt"
        VARCHAR(20) role "Role: user or admin"
        DATETIME created_at "Creation timestamp"
        DATETIME updated_at "Update timestamp"
    }

    USER_PROFILES {
        VARCHAR(36) id PK "UUID format"
        VARCHAR(36) user_id FK,UK "Relates to USERS.id (1:1)"
        VARCHAR(100) full_name "User real full name"
        TEXT bio "User biography (max 500 chars)"
        VARCHAR(255) avatar_url "Public URL to avatar"
        DATETIME updated_at "Last update timestamp"
    }

    AUTH_TOKENS {
        VARCHAR(64) token PK "64-char Hexadecimal token"
        VARCHAR(36) user_id FK "Relates to USERS.id"
        DATETIME expires_at "Expiration timestamp (TTL: 3600s)"
        DATETIME created_at "Session creation timestamp"
    }
```

---

## 2. Kamus Data (Data Dictionary)

### 2.1 Tabel: `users`
Menyimpan kredensial identitas utama akun pengguna.

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Batasan / Constraint | Deskripsi Fungsi |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `id` | VARCHAR(36) | NO | Tidak Ada | PRIMARY KEY | Identifikator unik akun pengguna berformat UUIDv4. |
| `username` | VARCHAR(50) | NO | Tidak Ada | UNIQUE, INDEX | Nama pengguna untuk login/identifikasi publik (3–30 karakter alfanumerik & underscore). |
| `email` | VARCHAR(100) | NO | Tidak Ada | UNIQUE, INDEX | Alamat email resmi terdaftar untuk notifikasi dan login. |
| `password_hash` | VARCHAR(255) | NO | Tidak Ada | - | Nilai hash kata sandi hasil komputasi Argon2id / PBKDF2. |
| `password_salt` | VARCHAR(64) | NO | Tidak Ada | - | Salt kriptografis unik 32-byte berkekuatan tinggi per pengguna. |
| `role` | VARCHAR(20) | NO | `'user'` | - | Peran otorisasi pengguna (`user` atau `admin`). |
| `created_at` | DATETIME | NO | `CURRENT_TIMESTAMP` | - | Waktu pembuatan akun pertama kali. |
| `updated_at` | DATETIME | NO | `CURRENT_TIMESTAMP` | - | Waktu pembaruan akun terakhir kali. |

### 2.2 Tabel: `user_profiles`
Menyimpan informasi personal dan atribut profil pengguna (relasi 1:1 terhadap `users`).

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Batasan / Constraint | Deskripsi Fungsi |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `id` | VARCHAR(36) | NO | Tidak Ada | PRIMARY KEY | Identifikator unik record profil. |
| `user_id` | VARCHAR(36) | NO | Tidak Ada | UNIQUE, FK `users(id)` | Foreign key yang menghubungkan profil ke tabel `users`. `ON DELETE CASCADE`. |
| `full_name` | VARCHAR(100) | YES | NULL | - | Nama lengkap resmi pengguna (maksimal 100 karakter). |
| `bio` | TEXT | YES | NULL | - | Deskripsi biodata singkat pengguna (maksimal 500 karakter). |
| `avatar_url` | VARCHAR(255) | YES | NULL | - | URL publik menuju file avatar atau gambar foto profil. |
| `updated_at` | DATETIME | NO | `CURRENT_TIMESTAMP` | - | Waktu pembaruan informasi profil terakhir kali. |

### 2.3 Tabel: `auth_tokens`
Menyimpan sesi otentikasi Bearer token aktif pengguna (relasi 1:N terhadap `users`).

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Batasan / Constraint | Deskripsi Fungsi |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `token` | VARCHAR(64) | NO | Tidak Ada | PRIMARY KEY, INDEX | String heksadesimal 64-karakter sebagai Bearer token sesi. |
| `user_id` | VARCHAR(36) | NO | Tidak Ada | FK `users(id)`, INDEX | Foreign key pemilik token sesi. `ON DELETE CASCADE`. |
| `expires_at` | DATETIME | NO | Tidak Ada | INDEX | Waktu kedaluwarsa token (3600 detik sejak dibuat). |
| `created_at` | DATETIME | NO | `CURRENT_TIMESTAMP` | - | Waktu penerbitan token sesi. |
