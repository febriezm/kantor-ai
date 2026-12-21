# Panduan Cepat Pengembang 5-Menit (5-Minute Developer Quickstart)

**Modul:** Aurora User Authentication & Profile API  
**Bahasa/Stack:** PHP 8+ / Phalcon Micro / SQLite  
**Waktu Penyelesaian:** ~5 Menit  

---

## 1. Prasyarat Lingkungan

Pastikan sistem Anda memiliki:
- PHP 8.1 atau lebih tinggi dengan ekstensi `pdo_sqlite` aktif.
- Alat pengujian HTTP: `curl`, Postman, atau PowerShell.

---

## 2. Langkah 1: Menjalankan Server Lokal

Jalankan PHP built-in web server pada direktori `03-programmer/`:

```bash
cd .agents/team/simulation/03-programmer
php -S 0.0.0.0:8080 -t public public/index.php
```

Uji kesehatan server pada tab terminal lain:
```bash
curl http://localhost:8080/health
```
*Respons:* `{"status":"success","code":200,"message":"Service healthy and running",...}`

---

## 3. Langkah 2: Registrasi Akun Pengguna Baru

Jalankan perintah cURL berikut untuk mendaftarkan akun baru:

```bash
curl -X POST http://localhost:8080/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "dev_alex",
    "email": "alex@aurora.internal",
    "password": "Password123!",
    "full_name": "Alex Developer"
  }'
```

*Respons Sukses (HTTP 201):*
```json
{
  "status": "success",
  "code": 201,
  "message": "User registered successfully",
  "data": {
    "id": "usr_...",
    "username": "dev_alex",
    "email": "alex@aurora.internal",
    "full_name": "Alex Developer"
  }
}
```

---

## 4. Langkah 3: Melakukan Login & Mendapatkan Bearer Token

Lakukan autentikasi untuk memperoleh Bearer token sesi:

```bash
curl -X POST http://localhost:8080/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "alex@aurora.internal",
    "password": "Password123!"
  }'
```

*Respons Sukses (HTTP 200):*
```json
{
  "status": "success",
  "code": 200,
  "message": "Authentication successful",
  "data": {
    "token": "7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b",
    "token_type": "Bearer",
    "expires_in": 3600
  }
}
```
> **Catatan:** Salin nilai `token` heksadesimal di atas untuk langkah berikutnya.

---

## 5. Langkah 4: Mengambil dan Memperbarui Data Profil

### A. Mengambil Data Profil:
```bash
curl -X GET http://localhost:8080/api/v1/user/profile \
  -H "Authorization: Bearer 7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b"
```

### B. Memperbarui Data Biodata & Avatar:
```bash
curl -X PUT http://localhost:8080/api/v1/user/profile \
  -H "Authorization: Bearer 7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b" \
  -H "Content-Type: application/json" \
  -d '{
    "bio": "Building high-performance cloud backends with PHP Phalcon",
    "avatar_url": "https://aurora.internal/avatars/alex.png"
  }'
```

*Respons Sukses (HTTP 200):*
```json
{
  "status": "success",
  "code": 200,
  "message": "Profile updated successfully",
  "data": {
    "username": "dev_alex",
    "bio": "Building high-performance cloud backends with PHP Phalcon",
    "avatar_url": "https://aurora.internal/avatars/alex.png",
    "updated_at": "2026-11-05 14:00:00"
  }
}
```

Selamat! Anda telah mengintegrasikan alur registrasi, autentikasi Bearer token, dan pembaruan profil dalam waktu kurang dari 5 menit.
