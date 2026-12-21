# Bug / Defect Report Template

# Bug Report: [BUG-ID] [Short, Descriptive Summary of Issue]

- **Report ID**: `DEF-[MODULE]-[NUMBER]` (e.g., `DEF-AUTH-042`)
- **Severity**: [ P0 - Blocker | P1 - Critical | P2 - Major | P3 - Minor ]
- **Priority**: [ Immediate | High | Medium | Low ]
- **Status**: [ Open | Triaged | In Fix | Ready for Retest | Verified Closed | Rejected ]
- **Reporter**: [QA Engineer Name]
- **Assignee**: [Programmer / Tech Lead Name]
- **Date Reported**: YYYY-MM-DD
- **Target Milestone / Release**: [Sprint X / vX.Y.Z]

---

## 1. Environment & Stack Details
- **Application URL / Host**: `http://staging.aurora.local:8000`
- **PHP Version**: `PHP 8.2.x` (cli/fpm)
- **Phalcon Extension Version**: `Phalcon 5.x`
- **Database Engine**: `PostgreSQL 15` / `MySQL 8.0`
- **Browser / Tool**: [ Chrome 118 / Playwright v1.40 / curl 8.x ]
- **Git Commit / Branch**: `develop` @ `commit-sha`

---

## 2. Problem Summary
*Provide a clear 1-2 sentence description of the malfunction.*

Example:
> Submitting a registration request with an existing email address triggers an unhandled 500 Internal Server Error rather than returning HTTP 409 Conflict with a formatted validation error envelope.

---

## 3. Step-by-Step Instructions to Reproduce
*Steps must be unambiguous, deterministic, and reproducible on a clean environment.*

1. Open terminal or API client.
2. Send an HTTP POST request to `/api/v1/auth/register` with an already-registered email:
   ```bash
   curl -X POST http://staging.aurora.local:8000/api/v1/auth/register \
     -H "Content-Type: application/json" \
     -d '{
       "email": "existing.user@example.com",
       "password": "ValidPassword123!",
       "full_name": "Duplicate User"
     }'
   ```
3. Observe HTTP status code and response payload.

---

## 4. Expected vs. Actual Results

### 4.1 Expected Result
- HTTP Status: `409 Conflict` (or `422 Unprocessable Entity`)
- Response Payload:
  ```json
  {
    "success": false,
    "error": {
      "code": "EMAIL_ALREADY_EXISTS",
      "message": "The specified email address is already registered."
    }
  }
  ```

### 4.2 Actual Result
- HTTP Status: `500 Internal Server Error`
- Response Payload:
  ```json
  {
    "success": false,
    "error": {
      "code": "INTERNAL_SERVER_ERROR",
      "message": "SQLSTATE[23505]: Unique violation: 7 ERROR: duplicate key value violates unique constraint 'uk_users_email'"
    }
  }
  ```

---

## 5. Playwright Console Log Audit (For E2E / UI Issues)
*If the bug was observed during browser or Playwright E2E execution, record console messages:*

```text
[Playwright Console Error]:
Uncaught (in promise) Error: Registration failed with status 500
    at AuthClient.register (http://staging.aurora.local:8000/assets/auth.js:42:15)
[Playwright Console Warning]:
DevTools failed to load source map: Could not parse content for auth.js.map
```
*Note: Any `console.error` or `console.warn` is a mandatory violation of the Clean Console Mandate (Syarat Mutlak).*

---

## 6. Server Application Logs & Stack Trace
```text
[2026-11-05 07:45:12] ERROR: Phalcon\Mvc\Model\Exception: Record cannot be created because unique constraint 'uk_users_email' failed
#0 [internal function]: Phalcon\Mvc\Model->save()
#1 /var/www/app/Services/UserService.php(48): App\Models\User->save()
#2 /var/www/app/Controllers/AuthController.php(35): App\Services\UserService->register(...)
#3 [internal function]: App\Controllers\AuthController->registerAction()
```

---

## 7. Suspected Root Cause & Affected Files
- **Suspected Root Cause**: `UserService::register()` does not perform an explicit pre-check or handle `ConflictException` when Phalcon model `save()` encounters a unique key collision.
- **Affected Files**:
  - `app/Services/UserService.php`
  - `app/Controllers/AuthController.php`

---

## 8. Remediation Criteria & Retest Verification
- [ ] Programmer implements fix handling unique email collisions gracefully.
- [ ] Programmer adds PHPUnit regression test in `tests/Unit/Services/UserServiceTest.php` proving fix.
- [ ] Unit test suite passes with >= 80% coverage.
- [ ] QA verifies reproduction steps on staging: returns HTTP 409 with clean JSON.
- [ ] [If UI-related] Playwright E2E re-run verified with **zero console.error and zero console.warn**.
