# System Architecture Specification: User Authentication & Profile API

**Document ID:** ARCH-SPEC-AUTH-001  
**Project:** Aurora Platform Services (PHP Phalcon Ecosystem)  
**Author:** System & Database Architect  
**Audience:** Programmer, QA Tester, Technical Writer, PM  
**Status:** APPROVED & BASELINED  
**Date:** 2026-11-05  

---

## 1. Executive Summary & Architectural Style

Layanan *User Authentication & Profile API* dibangun menggunakan **Clean Layered Architecture (Arsitektur Berlapis Bersih)** di atas kerangka kerja **PHP 8+ Phalcon Framework 5+**. Pola ini memisahkan secara tegas antara lapisan presentasi (*Controllers/Envelopes*), lapisan logika bisnis domain (*Services*), dan lapisan persistensi data (*Phalcon Models & PHQL*).

Semua dependensi dikelola melalui **Inversion of Control (IoC) & Dependency Injection (DI)** menggunakan container `Phalcon\Di\FactoryDefault`, memastikan keterikatan rendah (*loose coupling*), keamanan optimal, dan kemudahan pengujian unit (*testability*).

---

## 2. C4 Architecture Models

### 2.1 C4 Level 2: Container Diagram
Menunjukkan bagaimana container aplikasi mikro berkomunikasi dengan penyimpanan data dan klien eksternal.

```mermaid
graph TD
    UserClient[Web Frontend / Mobile Client / API Consumer] -->|HTTPS JSON REST Requests| WebServer[Web Server / PHP-FPM / Nginx]
    WebServer -->|FastCGI| Bootstrap[public/index.php Phalcon Bootstrap]
    Bootstrap -->|Inject Services| DIContainer[Phalcon DI Container]
    DIContainer -->|Route Request| Router[Phalcon Router]
    Router -->|Dispatch| Controllers[App Controllers: Auth & User]
    Controllers -->|Business Logic| DomainServices[App Services: AuthService & UserService]
    DomainServices -->|ORM / PHQL| Models[App Models: Users, UserProfiles, AuthTokens]
    Models -->|PDO Parameterized Queries| Database[(Relational Database: SQLite / MySQL)]
```

### 2.2 C4 Level 3: Component Diagram (Phalcon Internal Layer)
Memetakan interaksi mendalam antar komponen internal aplikasi Phalcon.

```mermaid
graph LR
    subgraph PresentationLayer ["Lapisan Presentasi (Controller)"]
        AuthController["AuthController\n- registerAction()\n- loginAction()"]
        UserController["UserController\n- getProfileAction()\n- updateProfileAction()"]
        BaseController["BaseController\n- jsonResponse()\n- errorResponse()"]
        AuthController -->|Inherits| BaseController
        UserController -->|Inherits| BaseController
    end

    subgraph ServiceLayer ["Lapisan Layanan Domain (Services)"]
        AuthService["AuthService\n- registerUser()\n- authenticateUser()\n- validateToken()"]
        UserService["UserService\n- getProfileByUserId()\n- updateProfile()"]
    end

    subgraph PersistenceLayer ["Lapisan Data (Phalcon Models)"]
        Users["Model: Users\n(Phalcon\\Mvc\\Model)"]
        UserProfiles["Model: UserProfiles\n(Phalcon\\Mvc\\Model)"]
        AuthTokens["Model: AuthTokens\n(Phalcon\\Mvc\\Model)"]
    end

    subgraph SecurityInfra ["Layanan Infrastruktur & Keamanan"]
        PhalconSecurity["Phalcon Security Service\n(Argon2id / PBKDF2 Hashing)"]
        TokenGenerator["Cryptographic Engine\n(High-entropy Hex 64-char)"]
    end

    AuthController -->|Calls| AuthService
    UserController -->|Calls| UserService
    UserController -->|Token Check| AuthService
    AuthService -->|Uses| PhalconSecurity
    AuthService -->|Uses| TokenGenerator
    AuthService -->|Queries & Saves| Users
    AuthService -->|Creates Session| AuthTokens
    AuthService -->|Initializes Profile| UserProfiles
    UserService -->|Updates & Fetches| UserProfiles
    UserService -->|Reads| Users
```

---

## 3. Desain Dependency Injection (DI) Container Phalcon

Dalam `config/services.php`, seluruh layanan esensial didaftarkan ke `Phalcon\Di\FactoryDefault`:

```php
use Phalcon\Di\FactoryDefault;
use Phalcon\Db\Adapter\Pdo\Sqlite;
use Phalcon\Encryption\Security;
use Phalcon\Http\Response;
use Phalcon\Http\Request;

$di = new FactoryDefault();

// 1. Database Connection Service
$di->setShared('db', function () use ($config) {
    return new Sqlite([
        'dbname' => $config->database->dbname,
    ]);
});

// 2. Security & Hashing Service (Argon2id / PBKDF2)
$di->setShared('security', function () {
    $security = new Security();
    $security->setWorkFactor(12);
    $security->setDefaultHash(Security::CRYPT_ARGON2ID);
    return $security;
});

// 3. HTTP Request & Response Services
$di->setShared('request', function () {
    return new Request();
});

$di->setShared('response', function () {
    return new Response();
});

// 4. Domain Services Registration
$di->setShared('authService', function () use ($di) {
    return new \App\Services\AuthService($di->get('db'), $di->get('security'));
});

$di->setShared('userService', function () use ($di) {
    return new \App\Services\UserService($di->get('db'));
});
```

---

## 4. Model Keamanan & Autentikasi

1. **Password Hashing**:
   - Algoritma: Argon2id (dengan fallback aman ke PBKDF2-SHA512).
   - Salt: Salt kriptografis unik 32-byte dibuat secara otomatis per pengguna.
   - Masking Sensitif: Field `password_hash` dan `password_salt` wajib di-filter secara mutlak saat konversi entity ke array/JSON.
2. **Bearer Token Session Management**:
   - Token string: 64 karakter heksadesimal acak berkekuatan 256-bit entropy (`bin2hex(random_bytes(32))`).
   - Masa Berlaku: 3600 detik (1 jam) dari saat diterbitkan (`datetime('now', '+3600 seconds')`).
   - Validasi Header: Client mengirimkan `Authorization: Bearer <token>`. Middleware atau BaseController mengekstrak token dan memeriksa masa aktifnya.
3. **Pencegahan Serangan Umum**:
   - **SQL Injection**: 100% kueri database menggunakan Parameterized Prepared Statements / PHQL binds.
   - **User Enumeration**: Respons kegagalan login bersifat seragam (`HTTP 401: Invalid email or password`), baik jika email tidak ditemukan maupun jika password salah.

---

## 5. Architectural Decision Records (ADR)

### ADR-001: Pilihan Engine Database & SQLite untuk Simulasi Lokal
- **Status**: ACCEPTED
- **Konteks**: Diperlukan basis data relasional yang mendukung ACID, foreign key cascading, dan transaksi utuh, namun dapat dieksekusi secara instan tanpa ketergantungan server eksternal saat audit verifikasi lokal.
- **Keputusan**: Menggunakan SQLite dengan struktur DDL yang sepenuhnya portabel ke MySQL/PostgreSQL.
- **Konsekuensi**: Pengujian unit dan fungsional dapat berjalan seketika dalam hitungan milidetik secara terisolasi tanpa instalasi RDBMS server terpisah.

### ADR-002: Arsitektur Service-Oriented dalam Phalcon
- **Status**: ACCEPTED
- **Konteks**: Controller Phalcon dapat menjadi terlalu gemuk (*fat controller*) jika logika bisnis hashing, kalkulasi token, dan validasi domain diletakkan di dalam aksi controller.
- **Keputusan**: Memisahkan logika domain ke dalam `AuthService` dan `UserService`. Controller hanya bertindak sebagai orkestrator HTTP (mengurai request payload, memanggil service, dan memformat envelope JSON).
