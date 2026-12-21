# Engineering Standards: Coding Standards (PHP 8+ & Phalcon Framework)

## 1. Overview and Core Philosophy
This standard establishes non-negotiable coding conventions, architectural practices, and quality baselines for all software development in the **PHP 8+ and Phalcon Framework** ecosystem.

The fundamental goals are:
- **Zero Ambiguity**: Strict types and explicit contracts everywhere.
- **Maintainability**: Clean code, SOLID design principles, and PSR-12 adherence.
- **Security**: Built-in defense against OWASP vulnerabilities through parameterization, strict validation, and cryptographic standards.
- **Performance**: Leveraging Phalcon's C-extension architecture efficiently without introducing memory leaks or unindexed operations.

---

## 2. Modern PHP 8+ Language Standards

### 2.1 Mandatory Strict Types Declaration
Every PHP file in the codebase **MUST** declare strict typing as the very first statement following the PHP opening tag:
```php
<?php

declare(strict_types=1);

namespace App\Services;
```

### 2.2 Modern Language Features to Adopt
- **Constructor Property Promotion**: Eliminate redundant property assignments:
  ```php
  // COMPLIANT:
  final class OrderProcessor
  {
      public function __construct(
          private readonly PaymentGateway $gateway,
          private readonly LoggerInterface $logger
      ) {}
  }
  ```
- **Readonly Properties & Classes**: Use `readonly` for immutable Value Objects and Service dependencies to prevent accidental mutation.
- **Match Expressions**: Prefer `match` over verbose `switch` statements:
  ```php
  $statusText = match ($orderStatus) {
      OrderStatus::PENDING => 'Waiting for payment',
      OrderStatus::PAID => 'Payment verified',
      OrderStatus::SHIPPED => 'Order dispatched',
      default => throw new InvalidArgumentException("Unknown status: {$orderStatus}"),
  };
  ```
- **Union and Intersection Types**: Type all parameters, return types, and class properties explicitly. Avoid untyped variables or mixed types unless strictly generic.
- **Nullsafe Operator (`?->`)**: Safely navigate optional object graphs without repetitive null checks.

---

## 3. PSR Compliance

All code must strictly comply with the following PHP-FIG standards:
- **PSR-1**: Basic Coding Standard (PHP tags, namespaces, class naming in `PascalCase`, method naming in `camelCase`, constants in `UPPER_SNAKE_CASE`).
- **PSR-4**: Autoloading Standard (namespaces mapping 1-to-1 with file directory structures).
- **PSR-12**: Extended Coding Style Guide:
  - 4 spaces for indentation (tabs prohibited).
  - 120 character soft limit per line; 80 character recommendation where readable.
  - Opening braces for classes and methods on their own line; opening braces for control structures on the same line.
  - Strict visibility keywords (`public`, `protected`, `private`) on all properties, constants, and methods.

---

## 4. Phalcon Framework Architecture & Conventions

### 4.1 Dependency Injection Container (`Phalcon\Di`)
- The DI container is the central backbone for service discovery.
- **Rule 1**: Service registration must occur in dedicated service provider classes or bootstrapping configuration (`config/services.php`).
- **Rule 2**: Use shared services (`setShared()`) for stateless singletons (Database connection, Security, Crypt, ModelsManager, Router, Cache).
- **Rule 3**: Services must not fetch dependencies from global state or global functions. Always pass the DI container or inject dependencies via constructors.

```php
use Phalcon\Di\FactoryDefault;
use Phalcon\Security;
use App\Services\UserService;

$di = new FactoryDefault();

$di->setShared('security', function () {
    $security = new Security();
    $security->setWorkFactor(12);
    return $security;
});

$di->setShared('userService', function () use ($di) {
    return new UserService(
        $di->getShared('security')
    );
});
```

### 4.2 Controller Conventions (`Phalcon\Mvc\Controller`)
- **Thin Controllers**: Controllers must strictly handle:
  1. Extracting and validating HTTP input.
  2. Delegating business execution to domain services.
  3. Formatting and returning HTTP response objects (`Phalcon\Http\ResponseInterface`).
- Controllers **MUST NOT** execute direct SQL queries, complex algorithmic logic, or send external emails directly.

```php
declare(strict_types=1);

namespace App\Controllers;

use Phalcon\Mvc\Controller;
use Phalcon\Http\ResponseInterface;
use App\Services\AuthService;
use App\Exceptions\ValidationException;

final class SessionController extends Controller
{
    public function loginAction(): ResponseInterface
    {
        $payload = $this->request->getJsonRawBody(true) ?? [];

        /** @var AuthService $authService */
        $authService = $this->di->getShared('authService');

        try {
            $session = $authService->authenticate(
                $payload['email'] ?? '',
                $payload['password'] ?? ''
            );

            return $this->response
                ->setStatusCode(200, 'OK')
                ->setJsonContent([
                    'success' => true,
                    'data' => $session->toArray(),
                ]);
        } catch (ValidationException $e) {
            return $this->response
                ->setStatusCode(422, 'Unprocessable Entity')
                ->setJsonContent([
                    'success' => false,
                    'error' => [
                        'code' => 'VALIDATION_ERROR',
                        'message' => $e->getMessage(),
                    ],
                ]);
        }
    }
}
```

### 4.3 Validation & Security Standards
- **Input Validation**: Use `Phalcon\Filter\Validation` with explicit validators (`PresenceOf`, `Email`, `StringLength`, `Regex`).
- **Password Security**: Never use outdated hash algorithms (`md5`, `sha1`). Use `Phalcon\Security` with Argon2id or bcrypt:
  ```php
  // Hashing:
  $passwordHash = $security->hash($plainPassword);

  // Verifying:
  if (!$security->checkHash($plainPassword, $user->password_hash)) {
      throw new AuthenticationException('Invalid credentials.');
  }
  ```
- **SQL Injection Prevention**: NEVER concatenate user input into SQL or PHQL strings. Parameter binding is mandatory on every query.

### 4.4 Routing & URL Conventions (Kebab-Case & No Underscores)
- All route annotations (`@routeGroup`, `@routeGet`, `@routePost`) and application URLs **MUST use kebab-case (dashes)**.
- **Underscores (`_`) are strictly prohibited in URLs** (e.g., use `/setting/otoritas-menu`, never `/setting/otoritas_menu`).
- Database `system_menu.link_menu`, Volt templates, and JavaScript client `window.defaultUrl` must strictly match this kebab-case canonical format.
- Refer to the full [Routing Standards](routing-standards.md) for web server redirect and backward-compatibility guidelines.

### 4.5 Variable & Identifier Naming Conventions (The Aurora Code Naming Matrix)
- **PHP Backend (`camelCase` - PSR-12 / PER-CS)**:
  - Local variables: `$tanggalAwal`, `$tanggalAkhir`, `$userId`, `$satuanList`, `$builder`.
  - Function and method parameters: `camelCase`.
  - Class properties: `camelCase` (e.g., `protected $modelClass`).
  - Methods: `camelCase` (e.g., `buildFilterConditions()`, `indexAction()`).
  - Class constants: `UPPER_SNAKE_CASE` (e.g., `DEFAULT_TTL`).
- **Database SQL (`snake_case`)**:
  - Tables and column names: lowercase `snake_case` (e.g., `master_barang`, `kode_barang`).
- **Raw Database Array Keys (`snake_case`)**:
  - Direct database fetch results (`$row['kode_barang']`) keep the native column names for zero performance overhead.
- **HTTP Request Input Mapping**:
  - Form field inputs received in `snake_case` MUST be assigned to `camelCase` PHP local variables in Controllers (e.g., `$tanggalAwal = Request::getPost('filter_tanggal_awal_temp');`).
- **Frontend JavaScript (`camelCase`)**:
  - Variables and functions: `camelCase` (`defaultUrl`, `rowData`, `viewDatatable()`).
  - Global constants: `UPPER_SNAKE_CASE` (`BASE_URL`, `CSRF_TOKEN`).
- **DOM Elements & CSS (`kebab-case`)**:
  - HTML IDs and class names: `kebab-case` (`id="btn-filter"`, `id="manage-modal"`).
- Refer to the complete [Variable Naming Standards](variable-naming-standards.md) for multi-layer mapping rules.

### 4.6 API & AJAX Response Standards (English Default)
- All Controller actions responding to AJAX or API requests **MUST return the unified JSON envelope in English**:
  - **Success**: `json_success('Action completed successfully.', $data, ['lastId' => $id])`
  - **Failure**: `json_error('Validation failed. Please verify your input.', 422, ['errors' => $errors])`
- Raw integer outputs (`echo 1;`, `echo 0;`) or raw strings are strictly prohibited.
- Responses must maintain dual-field compatibility (`success: true/false` and `error: 0/1`).
- Refer to the complete [API Response Standards](api-response-standards.md) for full HTTP status code and message patterns.

### 4.7 Asset Performance & Zero-External Standards
- **Zero External Assets (100% Local)**: Absolutely no static assets (CSS, JS, fonts, images) may be loaded from external CDNs (Google Fonts, cdnjs, jsDelivr, unpkg, iconscout, etc.). All assets must be bundled and served from the local `public/` directory (air-gapped and intranet safe).
- **Self-Hosted Local Fonts (Nunito Sans)**: Applications host Nunito Sans locally in `public/lib_independent/css/fonts/nunitosans/` (~31 KB variable woff2) with a fallback to Native System UI font typography (`"Nunito Sans", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;`), preserving pristine dashboard aesthetics while maintaining 100% offline air-gapped compliance.
- **Asset Bloat Pruning**: Unused RTL stylesheets (`theme-rtl.min.css`, `user-rtl.min.css`) must be excluded in LTR applications with null-safe header guards. Unused heavy libraries (DataTables, Summernote, Moment.js) must be stripped from non-data pages (such as Login).
- **Web Server Compression & Caching**: Apache `mod_deflate` must be enabled to compress text/data assets (`.js`, `.css`, `.html`, `.svg`, `.json`, `.xml`, `.txt`), reducing bandwidth consumption by 65–80%. Static assets must have `Cache-Control: max-age=2592000, public` (30 days).
- **Backend In-Memory Protection**: Unconditional query logging (`enableQueryLog()`) is prohibited in base controllers and must be guarded by `app.debug == true`.
- Refer to the complete [Asset Performance Standards](asset-performance-standards.md) for full audit procedures.

---

## 5. Error & Exception Handling Hierarchy

### 5.1 Domain Exception Hierarchy
Application code must define and throw semantic domain exceptions rather than generic PHP exceptions:
```
\Exception
 └── \RuntimeException
      └── App\Exceptions\AppException (Abstract base)
           ├── App\Exceptions\NotFoundException (maps to HTTP 404)
           ├── App\Exceptions\ValidationException (maps to HTTP 422)
           ├── App\Exceptions\AuthenticationException (maps to HTTP 401)
           ├── App\Exceptions\ForbiddenException (maps to HTTP 403)
           └── App\Exceptions\ConflictException (maps to HTTP 409)
```

### 5.2 Strict Rules for Exception Handling
1. **Never swallow exceptions**: Empty `catch` blocks (`catch (\Exception $e) {}`) are strictly prohibited and flagged as blocker violations during code review.
2. **Never leak stack traces in production**: Production HTTP responses must never expose stack traces, database schema details, or environment credentials.
3. **Global Error Middleware**: Uncaught exceptions must be caught by a centralized error handler, logged with full context, and returned to callers as a standard JSON error:
   ```json
   {
     "success": false,
     "error": {
       "code": "INTERNAL_SERVER_ERROR",
       "message": "An unexpected error occurred. Reference ID: 7f3b89a2"
     }
   }
   ```

---

## 6. Structured Logging Standards (PSR-3)

- Logs must be formatted as structured JSON to enable automated aggregation and searchability.
- Every log message must include:
  - `timestamp`: ISO-8601 UTC timestamp.
  - `level`: RFC 5424 log level (`EMERGENCY`, `ALERT`, `CRITICAL`, `ERROR`, `WARNING`, `NOTICE`, `INFO`, `DEBUG`).
  - `trace_id`: Unique request correlation ID propagated through HTTP headers (`X-Trace-ID`).
  - `message`: Clear, concise description of the event.
  - `context`: Structured key-value object containing relevant contextual parameters (user ID, request URI, IP, execution duration).

```json
{
  "timestamp": "2026-11-05T07:35:00Z",
  "level": "INFO",
  "trace_id": "req-9b87c2-f1e3",
  "message": "User login successful",
  "context": {
    "user_id": 42,
    "email": "user@example.com",
    "ip_address": "192.168.1.100",
    "duration_ms": 34.2
  }
}
```
