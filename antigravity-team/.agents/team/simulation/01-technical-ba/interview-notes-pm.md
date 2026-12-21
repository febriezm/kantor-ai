# Catatan Wawancara Mendalam: PM & Technical BA (5-Phase Interview)

**Dokumen ID:** INT-AUTH-001  
**Topik:** Spesifikasi Kebutuhan & Batasan Fitur "User Authentication & Profile API"  
**Pewawancara:** Technical BA / Task Breakdown & Interviewer  
**Narasumber:** Project Manager (PM)  
**Waktu Pelaksanaan:** 2026-11-05, Pukul 09:00 - 10:15 WIB (75 Menit)  
**Metodologi Superpowers Digunakan:** `brainstorming`, `writing-plans`  
**Status:** DIVERIFIKASI & DISETUJUI  

---

## Ringkasan Eksekutif

Sesi wawancara terstruktur 5 fase ini dilakukan oleh Technical BA sebagai gerbang awal (*gatekeeper*) tim engineering sebelum spesifikasi diserahkan kepada System/Database Architect, Programmer, QA Tester, dan Technical Writer. Wawancara ini mengonfirmasi ruang lingkup fitur, aturan validasi, penanganan kesalahan, batas performa, serta protokol verifikasi berstandar tinggi (Zero Console Warning Playwright dan PM Manual UAT).

---

## Transkrip Lengkap 5 Fase Wawancara

### Fase 1: Definisi Masalah & Visi Strategis (Problem Definition & Vision)

**Technical BA:** "Selamat pagi Pak PM. Mari kita mulai dengan visi mendasar di balik inisiatif *User Authentication & Profile API*. Apa latar belakang utama masalah yang ingin diselesaikan platform Aurora saat ini?"

**PM:** "Selamat pagi. Saat ini platform Aurora berkembang cepat, namun setiap modul prototipe kami sebelumnya menyimpan atau memvalidasi kredensial pengguna dengan cara yang tidak seragam. Kami memerlukan satu layanan mikro autentikasi terpusat yang tangguh, modular, dan berperforma tinggi. Stack backend telah diputuskan menggunakan **PHP dengan framework Phalcon**, karena kita membutuhkan eksekusi C-extension yang sangat kencang dan konsumsi memori yang minimal."

**Technical BA:** "Apa tolok ukur kesuksesan bisnis yang ingin kita capai dalam milestone ini?"

**PM:** "Tiga hal utama: pertama, alur registrasi dan login harus instan dengan latensi p95 di bawah 200 milidetik. Kedua, keamanan kredensial mutlak tidak boleh ada celah kebocoran plain text atau SQL injection. Ketiga, alur kerja antar peran di tim kita harus terbukti berjalan mulus dari awal hingga dokumentasi akhir."

---

### Fase 2: Persona Pengguna & Alur Perjalanan (User Personas & Journey Mapping)

**Technical BA:** "Siapa saja persona utama yang akan berinteraksi dengan API ini?"

**PM:** "Ada dua persona:
1. *End-User (Pengguna Baru & Terdaftar)*: Mendaftar akun mandiri, login untuk mendapatkan sesi, melihat profil akun, dan memperbarui biodata atau avatar.
2. *Client Application / Frontend Developer*: Konsumen API yang mengonsumsi endpoint REST JSON, menyimpan Bearer token, dan menyisipkannya pada header otorisasi setiap permintaan terlindungi."

**Technical BA:** "Bagaimana user journey saat login gagal atau token kedaluwarsa?"

**PM:** "Jika login gagal, sistem harus merespons dengan pesan netral untuk mencegah *user enumeration* (jangan katakan 'password salah' atau 'email tidak ditemukan', melainkan 'Invalid email or password'). Jika token kedaluwarsa atau tidak valid, kembalikan status HTTP 401 Unauthorized yang jelas agar frontend otomatis mengarahkan user ke halaman login."

---

### Fase 3: Batasan Ruang Lingkup & Penanganan Kasus Ekstrem (Scope Boundaries & Edge Cases)

**Technical BA:** "Mari kita bedah validasi data untuk registrasi. Apa saja aturan untuk username, email, dan password?"

**PM:** "Aturan ketatnya:
- `username`: Alfanumerik dan garis bawah (`_`), panjang 3 hingga 30 karakter. Unik di seluruh sistem.
- `email`: Format email standar RFC 5322, wajib unik, case-insensitive.
- `password`: Minimal 8 karakter, wajib memiliki minimal 1 huruf kapital, 1 angka, dan 1 karakter spesial. Plain password langsung di-hash saat masuk service."

**Technical BA:** "Bagaimana dengan penanganan duplikasi data saat registrasi?"

**PM:** "Jika email atau username sudah terdaftar, sistem harus mengembalikan status **HTTP 409 Conflict** dengan rincian field mana yang konflik, bukan 500 error."

**Technical BA:** "Untuk sesi dan token autentikasi, apa skema yang diinginkan?"

**PM:** "Kita gunakan mekanisme Bearer token dengan string kriptografis berkekuatan tinggi (minimal 64 karakter hex). Masa berlaku (*Time-to-Live / TTL*) token adalah **3600 detik (1 jam)** sejak login dibuat. Token dicatat di tabel `auth_tokens` sehingga sesi dapat divalidasi dan dicabut (*revoke*) jika diperlukan."

**Technical BA:** "Apakah ada fitur reset password atau upload file avatar dalam sprint ini?"

**PM:** "Tidak ada. Reset password, aktivasi email, dan upload file biner avatar secara tegas berstatus **Out-of-Scope** untuk MVP Sprint 1 ini. Field `avatar_url` hanya menerima string URL."

---

### Fase 4: Kebutuhan Non-Fungsional, Keamanan & Ekosistem Phalcon (NFR & Phalcon Stack)

**Technical BA:** "Bagaimana implementasi standar pada framework Phalcon?"

**PM:** "Gunakan standar arsitektur Phalcon modern:
1. **Dependency Injection (DI)**: Layanan basis data (`db`), hashing/security (`security`), serta request/response harus terdaftar bersih di `services.php`.
2. **Models & PHQL**: Entity `Users`, `UserProfiles`, dan `AuthTokens` menggunakan model Phalcon dengan parameterized queries untuk menjamin kebal injeksi SQL.
3. **Response Envelope**: Semua respons API wajib dibungkus format envelope standar:
   ```json
   {
     "status": "success" | "error",
     "code": 200,
     "message": "Deskripsi hasil",
     "data": { ... } // atau "error": { ... }
   }
   ```
4. **Keamanan Password**: Gunakan service security bawaan Phalcon (`Phalcon\Encryption\Security` atau Argon2id/PBKDF2). Jangan pernah mengekspos hash atau salt di response JSON profil!"

---

### Fase 5: Kriteria Penerimaan, Gate Pengujian & Kebijakan Rilis (Gates & Policies)

**Technical BA:** "Terkait kebijakan pengujian dan handover, mohon penegasan aturan khusus dari PM yang wajib dipatuhi tim QA dan Technical Writer."

**PM:** "Ini poin sangat krusial yang tidak boleh dilanggar:
1. **Approval Gate Eksekusi Playwright E2E**: Sebelum QA menjalankan pengujian Playwright E2E pada web interface, QA **WAJIB** meminta persetujuan tertulis dari saya (PM).
2. **Kebijakan Zero Console (100% Bersih)**: Saat Playwright E2E berjalan, browser console harus nol error (`console.error = 0`) dan nol warning (`console.warn = 0`). Jika ada 1 warning saja, test dianggap GAGAL.
3. **Gerbang Manual UAT oleh PM**: Setelah QA merilis sertifikat sign-off, saya akan menguji manual langsung di browser.
   - *Skenario A (Ada bug/koreksi)*: Dikembalikan ke Programmer dan QA untuk diperbaiki melalui siklus remediasi defek.
   - *Skenario B (Lolos bersih tanpa koreksi)*: Menjadi pemicu resmi (*official trigger*) bagi Technical Writer untuk memulai penulisan dokumen akhir: **Manual Guide** dan **Software Design Document (SDD) Lengkap**."

**Technical BA:** "Sangat jelas dan terstruktur. Kami akan merumuskan hasil wawancara ini ke dalam PRD dengan format INVEST dan acceptance criteria berbasis Gherkin, serta WBS 3 level untuk dieksekusi oleh Architect, Programmer, QA, dan Tech Writer."

---

## Hasil Sintesis & Poin Tindak Lanjut

| Area | Poin Kesepakatan | Target PIC |
| :--- | :--- | :--- |
| **Endpoint API** | 4 Endpoint: Register, Login, Get Profile, Update Profile | Architect & Programmer |
| **Model Data** | 3 Tabel Relasional: `users`, `user_profiles`, `auth_tokens` | Architect |
| **Keamanan** | Zero Plaintext, Argon2id/PBKDF2 Hashing, Bearer Token TTL 3600s | Programmer |
| **Automasi QA** | 15 Test Cases, PHPUnit Functional API Test, Playwright E2E | QA Tester |
| **E2E Policy** | PM Approval Gate + Zero Console Error/Warning | QA Tester & PM |
| **Dokumentasi** | Pasca-UAT Skenario B: SDD Lengkap, Manual Guide, Quickstart | Technical Writer |
