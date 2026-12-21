# Test Case Specification Template

# Test Case: [TC-ID] [Concise Descriptive Title]

- **Module**: [E.g., Authentication / User Profile]
- **Target Feature**: [E.g., User Login & JWT Issuance]
- **Test Type**: [ API Test | Functional | Integration | Playwright E2E ]
- **Priority**: [ P0 - Blocker | P1 - Critical | P2 - Major | P3 - Minor ]
- **Execution Mode**: [ Automated | Manual ]
- **Author**: [QA Engineer Name]

---

## 1. Description & Objective
*State clearly what specific business rule, endpoint behavior, or user journey is being validated.*

Example:
> Verify that submitting valid user credentials to `/api/v1/auth/login` returns an HTTP 200 OK response containing a signed JWT token and valid expiration timestamp, and that when executed via browser, the browser console remains 100% free of errors and warnings.

---

## 2. Preconditions
1. Staging environment is running and healthy.
2. Test user account exists: `email: john.doe@example.com`, `password: Password123!`, `is_active: 1`.
3. If executing Playwright E2E: Explicit prior PM approval has been recorded.

---

## 3. Test Steps & Expected Results

| Step # | Action | Input Data / Payload | Expected Result | Actual Result | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | Send HTTP POST to `/api/v1/auth/login` | `{"email": "john.doe@example.com", "password": "Password123!"}` | HTTP 200 OK returned | HTTP 200 OK | PASS |
| 2 | Inspect response JSON headers | `Content-Type` header | Matches `application/json` | `application/json` | PASS |
| 3 | Inspect response JSON body | Check `success`, `data.token`, `data.expires_in` | `success == true`, token is non-empty JWT string | Valid JWT returned | PASS |
| 4 | [E2E Only] Inspect browser console log | Browser console listener stream | **Zero `console.error` and zero `console.warn`** | Console clean (0 errors, 0 warnings) | PASS |
| 5 | Request `/api/v1/user/profile` using token | Header `Authorization: Bearer <token>` | HTTP 200 OK with profile payload | Profile returned | PASS |

---

## 4. Negative / Boundary Test Variations

| Variation ID | Variant Condition | Test Input Payload | Expected Status & Code |
| :--- | :--- | :--- | :--- |
| **TC-VAR-01** | Empty password field | `{"email": "john.doe@example.com", "password": ""}` | HTTP 422 Unprocessable Entity (`VALIDATION_ERROR`) |
| **TC-VAR-02** | Invalid email format | `{"email": "not-an-email", "password": "Password123!"}` | HTTP 422 Unprocessable Entity (`INVALID_EMAIL`) |
| **TC-VAR-03** | Incorrect password | `{"email": "john.doe@example.com", "password": "WrongPassword!"}` | HTTP 401 Unauthorized (`INVALID_CREDENTIALS`) |
| **TC-VAR-04** | Non-existent user | `{"email": "ghost@example.com", "password": "Password123!"}` | HTTP 401 Unauthorized (`INVALID_CREDENTIALS`) |

---

## 5. Postconditions
- Database user record remains intact with unchanged `password_hash`.
- Refresh token record persisted with valid expiration timestamp in `user_tokens`.
- Temporary session state cleaned up.
