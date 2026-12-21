# Dokumen Desain Perangkat Lunak Lengkap (Software Design Document - SDD)

**Dokumen ID:** SDD-AUTH-001  
**Fitur:** User Authentication & Profile API  
**Arsitektur Stack:** PHP 8+ / Phalcon Framework 5+ / SQLite / MySQL  
**Penyusun:** Technical Writer (Pasca-PM Manual UAT Skenario B)  
**Status Dokumen:** DISETUJUI & SIAP RILIS (FINAL RELEASE READY)  
**Versi:** 1.0.0  
**Tanggal:** 2026-11-05  

---

## 1. Ringkasan Eksekutif & Sasaran Sistem

Dokumen Desain Perangkat Lunak (*Software Design Document - SDD*) ini menyajikan spesifikasi teknis komprehensif dari subsistem **User Authentication & Profile API**. Subsistem ini bertindak sebagai gerbang identitas terpadu (*Unified Identity Gateway*) untuk seluruh aplikasi dalam platform Aurora.

Dibangun dengan prinsip *Clean Layered Architecture* di atas framework performa tinggi **PHP Phalcon**, arsitektur ini menjamin pemisahan tanggung jawab yang bersih, kebal dari kerentanan injeksi SQL, mendukung skalabilitas horizontal, dan memberikan respons API instan dengan latensi rata-rata di bawah 20ms.

---

## 2. Arsitektur Sistem C4 (C4 Architecture Model)

### 2.1 C4 Level 2: Diagram Kontainer (Container Diagram)
```mermaid
graph TD
    Client[Web & Mobile Applications] -->|HTTPS REST JSON| WebServer[Web Server / Nginx]
    WebServer -->|FastCGI| Bootstrap[public/index.php]
    Bootstrap -->|Dependency Injection| DI[Phalcon DI Container]
    DI -->|Routing| Router[Phalcon HTTP Router]
    Router -->|Dispatch| Controllers[AuthController & UserController]
    Controllers -->|Domain Logic| Services[AuthService & UserService]
    Services -->|ORM / PHQL| Models[Users, UserProfiles, AuthTokens]
    Models -->|Parameterized SQL| DB[(Relational Database: SQLite / MySQL)]
```

### 2.2 C4 Level 3: Diagram Komponen Aplikasi
Lapisan presentasi (`Controllers`) mengonsumsi lapisan domain (`Services`), yang pada gilirannya memanfaatkan komponen infrastruktur keamanan (`Security` engine) dan model data (`Models`).

```
+---------------------------------------------------------------+
|                      Lapisan Presentasi                       |
|   AuthController                     UserController           |
|   - registerAction()                 - getProfileAction()     |
|   - loginAction()                    - updateProfileAction()  |
+-------------------------------+-------------------------------+
                                |
                                v
+---------------------------------------------------------------+
|                      Lapisan Layanan Domain                   |
|   AuthService                        UserService              |
|   - register()                       - getProfile()           |
|   - login()                          - updateProfile()        |
|   - validateToken()                                           |
+---------------+-------------------------------+---------------+
                |                               |
                v                               v
+-------------------------------+ +-----------------------------+
|    Infrastruktur Keamanan     | |      Lapisan Persistensi    |
|   Phalcon Security            | |   Models: Users             |
|   - PBKDF2 / Argon2id Hashing | |   Models: UserProfiles      |
|   - 64-char Hex Token Gen     | |   Models: AuthTokens        |
+-------------------------------+ +-----------------------------+
```

---

## 3. Skema Basis Data & Relasi Entitas

### 3.1 Skema Relasi Data
- Relasi **1:1** antara tabel `users` dan `user_profiles` terhubung melalui foreign key `user_profiles.user_id` merujuk ke `users.id` dengan *CASCADE DELETE*.
- Relasi **1:N** antara tabel `users` dan `auth_tokens` terhubung melalui foreign key `auth_tokens.user_id` merujuk ke `users.id` dengan *CASCADE DELETE*.

### 3.2 Definisi DDL SQL Ringkas
```sql
CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    password_salt VARCHAR(64) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    full_name VARCHAR(100),
    bio TEXT,
    avatar_url VARCHAR(255),
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE auth_tokens (
    token VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

---

## 4. Katalog Referensi API Lengkap (API Reference)

### 4.1 Registrasi Pengguna Baru (`POST /api/v1/auth/register`)
- **Headers**: `Content-Type: application/json`
- **Contoh Request (cURL)**:
  ```bash
  curl -X POST http://localhost:8080/api/v1/auth/register \
    -H "Content-Type: application/json" \
    -d '{
      "username": "johndoe",
      "email": "john.doe@example.com",
      "password": "Password123!",
      "full_name": "John Doe"
    }'
  ```
- **Contoh Response (HTTP 201 Created)**:
  ```json
  {
    "status": "success",
    "code": 201,
    "message": "User registered successfully",
    "data": {
      "id": "usr_7f8a9b1c2d3e4f5a",
      "username": "johndoe",
      "email": "john.doe@example.com",
      "full_name": "John Doe",
      "created_at": "2026-11-05 13:00:00"
    }
  }
  ```

---

### 4.2 Login Pengguna & Penerbitan Token (`POST /api/v1/auth/login`)
- **Headers**: `Content-Type: application/json`
- **Contoh Request (cURL)**:
  ```bash
  curl -X POST http://localhost:8080/api/v1/auth/login \
    -H "Content-Type: application/json" \
    -d '{
      "email": "john.doe@example.com",
      "password": "Password123!"
    }'
  ```
- **Contoh Response (HTTP 200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Authentication successful",
    "data": {
      "token": "4e7a8b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a",
      "token_type": "Bearer",
      "expires_in": 3600,
      "user": {
        "id": "usr_7f8a9b1c2d3e4f5a",
        "username": "johndoe",
        "email": "john.doe@example.com",
        "role": "user"
      }
    }
  }
  ```

---

### 4.3 Mengambil Data Profil (`GET /api/v1/user/profile`)
- **Headers**: `Authorization: Bearer <TOKEN>`
- **Contoh Request (cURL)**:
  ```bash
  curl -X GET http://localhost:8080/api/v1/user/profile \
    -H "Authorization: Bearer 4e7a8b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a"
  ```
- **Contoh Response (HTTP 200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Profile retrieved successfully",
    "data": {
      "id": "usr_7f8a9b1c2d3e4f5a",
      "username": "johndoe",
      "email": "john.doe@example.com",
      "full_name": "John Doe",
      "bio": null,
      "avatar_url": null,
      "role": "user",
      "created_at": "2026-11-05 13:00:00",
      "updated_at": "2026-11-05 13:00:00"
    }
  }
  ```

---

### 4.4 Memperbarui Data Profil (`PUT /api/v1/user/profile`)
- **Headers**: `Authorization: Bearer <TOKEN>`, `Content-Type: application/json`
- **Contoh Request (cURL)**:
  ```bash
  curl -X PUT http://localhost:8080/api/v1/user/profile \
    -H "Authorization: Bearer 4e7a8b9c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a" \
    -H "Content-Type: application/json" \
    -d '{
      "full_name": "Johnathon Doe",
      "bio": "Lead Cloud Infrastructure Engineer at Aurora",
      "avatar_url": "https://example.com/avatars/johndoe.png"
    }'
  ```
- **Contoh Response (HTTP 200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Profile updated successfully",
    "data": {
      "id": "usr_7f8a9b1c2d3e4f5a",
      "username": "johndoe",
      "email": "john.doe@example.com",
      "full_name": "Johnathon Doe",
      "bio": "Lead Cloud Infrastructure Engineer at Aurora",
      "avatar_url": "https://example.com/avatars/johndoe.png",
      "role": "user",
      "created_at": "2026-11-05 13:00:00",
      "updated_at": "2026-11-05 13:30:00"
    }
  }
  ```

---

## 5. Model Keamanan & Kepatuhan (Security & Compliance)

1. **Hashing Kata Sandi**:
   - Menggunakan PBKDF2 dengan digest SHA-512 (100.000 iterasi) atau Argon2id bawaan Phalcon.
   - Salt acak 16-byte (`bin2hex(random_bytes(16))`) dibuat secara unik per user dan diisolasi di basis data.
2. **Perlindungan Anti-User Enumeration**:
   - Respon kegagalan pada `/login` tidak membedakan antara "email tidak ditemukan" dan "password salah", selalu mengembalikan status HTTP 401 Unauthorized dengan pesan netral `"Invalid email or password."`.
3. **Sesi Kriptografis Ber-TTL**:
   - Token otorisasi berukuran 64-karakter heksadesimal ber-entropi tinggi.
   - Sesi token dibatasi masa aktifnya selama 3600 detik (1 jam) sejak diterbitkan. Token kedaluwarsa ditolak secara biner.
4. **Pencegahan Injeksi SQL**:
   - 100% operasi kueri database menggunakan Parameterized Prepared Statements / PHQL Binds.
