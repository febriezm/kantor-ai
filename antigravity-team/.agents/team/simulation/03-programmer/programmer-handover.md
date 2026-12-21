# Formulir Serah Terima Tugas H4: Programmer ➔ QA / Tester

**Nomor Handover:** H4-SIM-AUTH-001  
**Fitur:** User Authentication & Profile API (PHP Phalcon Stack)  
**Pihak Pengirim:** Lead Programmer / Software Engineer  
**Pihak Penerima:** QA / Software Tester  
**Tanggal:** 2026-11-05  
**Status Kontrak:** DITERIMA & DITANDATANGANI (SIGNED-OFF)  

---

## 1. Paket Masukan & Artefak yang Diserahkan (Deliverables Package)

| No | Komponen / File | Deskripsi Teknis | Status Verifikasi |
| :-: | :--- | :--- | :-: |
| 1 | `composer.json` | Konfigurasi PSR-4 autoloading (`App\\`) & dep PHP 8+ | Terverifikasi |
| 2 | `public/index.php` | Bootstrap Phalcon, DI registration, JSON response handler | Terverifikasi |
| 3 | `config/config.php` & `config/services.php` | Container DI (PDO SQLite, Security, Request/Response) | Terverifikasi |
| 4 | `app/models/` (`Users`, `UserProfiles`, `AuthTokens`) | Model data relasional dengan parameterized queries | Terverifikasi |
| 5 | `app/controllers/` (`Auth`, `User`, `Base`) | Controller REST API dengan response envelope standar | Terverifikasi |
| 6 | `app/services/` (`AuthService`, `UserService`) | Logika domain, salt & hash PBKDF2, Bearer token TTL | Terverifikasi |
| 7 | `tests/Unit/` (`AuthServiceTest`, `UserTest`) | Unit test suite lokal dengan in-memory SQLite | 100% Pass Rate |

---

## 2. Pemeriksaan Kriteria Gerbang (Definition of Ready - DoR Check)

- [x] **Ketersediaan Lingkungan**: Server endpoint lokal siap dijalankan via `php -S 0.0.0.0:8080 -t public public/index.php` atau test runner otomatis.
- [x] **Cakupan Pengujian Unit**: Seluruh pengujian unit pada domain authentication dan profile lulus 100% (zero failure).
- [x] **Kepatuhan Kontrak API**: Struktur request dan respons JSON identik 100% dengan `02-architect/openapi-spec.yaml`.
- [x] **Keamanan Kredensial**: Password hash dan salt disaring ketat sebelum payload dikembalikan ke pemanggil.

---

## 3. Catatan Pengujian Programmer (Developer Test Notes)

- **Endpoint Aktif**:
  1. `POST /api/v1/auth/register` (201 Created, 400 Bad Request, 409 Conflict)
  2. `POST /api/v1/auth/login` (200 OK, 400 Bad Request, 401 Unauthorized)
  3. `GET /api/v1/user/profile` (200 OK, 401 Unauthorized)
  4. `PUT /api/v1/user/profile` (200 OK, 400 Bad Request, 401 Unauthorized)
- **Kredensial Uji Coba**:
  - Akun Contoh: `email: john.doe@example.com`, `password: Password123!`, `username: johndoe`
  - Token Sesi Contoh: String heksadesimal 64 karakter (TTL: 3600 detik).

---

## 4. Lembar Pengesahan (Sign-Off Block)

| Peran | Nama / Agen | Tanda Tangan | Tanggal & Jam |
| :--- | :--- | :--- | :--- |
| **Pengirim (Lead Programmer)** | *Chandra Wijaya, Lead Software Engineer* | `[SIGNED: CW-DEV-20261105]` | 2026-11-05 13:00 WIB |
| **Penerima (QA / Tester)** | *Dian Kusuma, Senior QA Engineer* | `[SIGNED: DK-QA-20261105]` | 2026-11-05 13:15 WIB |
