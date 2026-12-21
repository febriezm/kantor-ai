# Product Requirements Document (PRD): User Authentication & Profile API

**Document ID:** PRD-AUTH-001  
**Project:** Aurora Microservices Platform  
**Owner:** Technical BA / Task Breakdown & Interviewer  
**Audience:** Architect, Programmer, QA Tester, Technical Writer, PM  
**Current Status:** APPROVED & FROZEN  
**Handover Target:** System & Database Architect (Handover H2)  
**Date:** 2026-11-05  

---

## 1. Pendahuluan & Sasaran Produk

Layanan **User Authentication & Profile API** dirancang sebagai subsistem identitas inti (*core identity provider*) untuk platform Aurora. Subsistem ini dibangun di atas fondasi teknologi **PHP 8+ dengan framework Phalcon**, menyediakan antarmuka REST API JSON berkecepatan tinggi, aman dari serangan siber (injeksi SQL, pencurian sesi, *user enumeration*), dan terstruktur rapi untuk mendukung skalabilitas horizontal.

---

## 2. Prinsip INVEST pada User Stories

Setiap kebutuhan pengguna dirumuskan berdasarkan standar **INVEST**:
- **I**ndependent: Bebas dari ketergantungan antar story yang tidak perlu.
- **N**egotiable: Fleksibel dalam rincian implementasi teknis namun tegas pada kontrak API.
- **V**aluable: Menghasilkan nilai nyata langsung bagi pengguna dan platform.
- **E**stimable: Ruang lingkup terukur jelas (dapat diestimasi tim pengembang).
- **S**mall: Berukuran pas untuk diselesaikan dalam 1 iterasi sprint.
- **T**estable: Memiliki kriteria penerimaan berbasis Gherkin yang dapat diuji otomatis secara biner (Pass/Fail).

---

## 3. Rincian User Stories & Kriteria Penerimaan Gherkin / EARS

### US-1: Pendaftaran Akun Pengguna Baru (User Registration)
**Sebagai** calon pengguna baru Aurora,  
**Saya ingin** mendaftarkan akun dengan memasukkan username, email, password, dan nama lengkap,  
**Agar** saya memiliki kredensial resmi untuk mengakses layanan terautentikasi.

#### Acceptance Criteria (Format Gherkin):
```gherkin
Scenario: Registrasi Berhasil dengan Kredensial Valid
  Given payload registrasi berisi username "johndoe", email "john.doe@example.com", password "Password123!", dan full_name "John Doe"
  When client mengirimkan permintaan POST ke "/api/v1/auth/register"
  Then sistem mengembalikan status HTTP 201 Created
  And response envelope berisi status "success"
  And data pengguna yang dikembalikan memuat "id", "username", "email", "full_name", dan "created_at"
  And response body TIDAK memuat field "password_hash" atau "password_salt"
  And entitas profil awal otomatis dibuat di tabel "user_profiles"

Scenario: Registrasi Gagal Karena Email Duplikat
  Given pengguna dengan email "john.doe@example.com" sudah terdaftar di sistem
  When client mengirimkan permintaan POST ke "/api/v1/auth/register" dengan email tersebut
  Then sistem mengembalikan status HTTP 409 Conflict
  And response envelope memuat pesan "Email already registered"

Scenario: Registrasi Gagal Karena Format Password Lemah (EARS Rule)
  When pengguna mendaftar dengan password yang kurang dari 8 karakter atau tanpa karakter kapital/angka/simbol
  Then sistem wajib menolak permintaan dengan HTTP 400 Bad Request
  And mengembalikan rincian error validasi kompleksitas password
```

---

### US-2: Autentikasi Pengguna & Penerbitan Token (User Login)
**Sebagai** pengguna terdaftar,  
**Saya ingin** melakukan login menggunakan email dan password,  
**Agar** saya memperoleh Bearer auth token untuk mengotorisasi sesi saya.

#### Acceptance Criteria (Format Gherkin):
```gherkin
Scenario: Login Berhasil dan Penerbitan Token 3600 Detik
  Given pengguna dengan email "john.doe@example.com" dan password "Password123!" telah aktif
  When client mengirimkan permintaan POST ke "/api/v1/auth/login" dengan kredensial tersebut
  Then sistem mengembalikan status HTTP 200 OK
  And response body memuat token 64 karakter heksadesimal dengan "token_type" berupa "Bearer"
  And masa aktif "expires_in" bernilai 3600 detik
  And token aktif tersimpan di tabel "auth_tokens" dengan timestamp kedaluwarsa yang tepat

Scenario: Login Gagal Karena Kredensial Tidak Cocok (Anti-Enumeration)
  When client mencoba login dengan password yang salah atau email yang tidak terdaftar
  Then sistem wajib mengembalikan status HTTP 401 Unauthorized
  And response memuat pesan netral "Invalid email or password"
  And sistem TIDAK membocorkan apakah email terdaftar atau tidak
```

---

### US-3: Pengambilan Profil Pengguna Terautentikasi (Get User Profile)
**Sebagai** pengguna yang telah login,  
**Saya ingin** mengambil data profil diri saya menggunakan Bearer token,  
**Agar** aplikasi dapat menampilkan informasi identitas saya.

#### Acceptance Criteria (Format Gherkin):
```gherkin
Scenario: Pengambilan Profil Berhasil dengan Bearer Token Valid
  Given client menyertakan header "Authorization: Bearer <valid_token>"
  When client mengirimkan permintaan GET ke "/api/v1/user/profile"
  Then sistem mengembalikan status HTTP 200 OK
  And data profil memuat "username", "email", "full_name", "bio", "avatar_url", dan "role"

Scenario: Akses Ditolak Tanpa Token atau Token Kedaluwarsa
  When client mengirimkan permintaan GET ke "/api/v1/user/profile" tanpa Authorization header atau dengan token yang sudah lewat 3600 detik
  Then sistem mengembalikan status HTTP 401 Unauthorized
  And response memuat pesan "Missing, invalid or expired authorization token"
```

---

### US-4: Pembaruan Profil Pengguna (Update User Profile)
**Sebagai** pengguna yang telah login,  
**Saya ingin** memperbarui data nama lengkap, bio, dan avatar URL saya,  
**Agar** identitas profil saya selalu akurat.

#### Acceptance Criteria (Format Gherkin):
```gherkin
Scenario: Pembaruan Profil Berhasil
  Given client memiliki sesi aktif dengan Bearer token valid
  And payload update berisi "full_name": "Johnathon Doe", "bio": "Senior Cloud Engineer", "avatar_url": "https://example.com/avatar.jpg"
  When client mengirimkan permintaan PUT ke "/api/v1/user/profile"
  Then sistem mengembalikan status HTTP 200 OK
  And data profil pada response memuat nilai yang telah diperbarui beserta "updated_at" terbaru

Scenario: Pembaruan Profil Gagal Karena Bio Melebihi 500 Karakter
  When client mengirimkan bio dengan panjang 501 karakter
  Then sistem mengembalikan status HTTP 400 Bad Request
  And pesan error menyatakan panjang bio melebihi batas maksimum 500 karakter
```

---

## 4. Standar Envelope Respons API Phalcon

Semua respons API wajib mengikuti format pembungkus konsisten:

### Format Respons Sukses:
```json
{
  "status": "success",
  "code": 200,
  "message": "Operasi berhasil",
  "data": {
    "user_id": "usr_7f8a9b",
    "email": "user@example.com"
  }
}
```

### Format Respons Error:
```json
{
  "status": "error",
  "code": 400,
  "message": "Validation failed",
  "error": {
    "fields": {
      "password": "Password must be at least 8 characters and include uppercase, number, and special character."
    }
  }
}
```

---

## 5. Kebutuhan Non-Fungsional (NFRs)

1. **Security & Cryptography**:
   - Password wajib di-hash menggunakan algoritma Argon2id atau PBKDF2-SHA512 dengan salt kriptografis unik 32-byte per user.
   - Database queries wajib menggunakan parameterized PHQL atau PDO Prepared Statements (Zero SQL Injection).
2. **Performance SLA**:
   - Latensi respons p95 `< 200ms` pada kondisi beban 100 RPS.
   - Pemanfaatan memori proses PHP Phalcon `< 32MB` per request worker.
3. **Traceability & Integrity**:
   - Setiap endpoint dan tabel basis data memiliki pemetaan 1:1 terhadap kode pengujian QA dan dokumentasi SDD.
