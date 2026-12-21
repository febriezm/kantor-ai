# Pull Request (PR) Template

## 1. Summary of Changes
*Provide a concise explanation of what this Pull Request implements, modifies, or fixes.*

- **Feature / Bug**: [Brief summary]
- **Jira / Ticket Reference**: Closes #[TICKET-ID]
- **Target Branch**: `develop` (or `main` for hotfix)

---

## 2. Type of Change
- [ ] `feat`: New feature (non-breaking change adding functionality)
- [ ] `fix`: Bug fix (non-breaking change fixing an issue)
- [ ] `refactor`: Code restructuring without functional change
- [ ] `perf`: Performance optimization
- [ ] `test`: Adding missing tests or updating test suites
- [ ] `docs`: Documentation updates
- [ ] `BREAKING CHANGE`: Incompatible architectural or API change

---

## 3. Architecture & Database Compliance
- [ ] Complies with approved System Design Document: [Link to SDD/ADR]
- [ ] Database migration included (with both `up.sql` and `down.sql` scripts)
- [ ] PHQL parameter binding used on all database queries (zero raw SQL string concatenations)
- [ ] Phalcon DI container used for all service and model dependencies

---

## 4. Verification & Testing Evidence

### 4.1 Automated Unit & Integration Tests (PHPUnit)
- [ ] Unit test suite passing locally (`vendor/bin/phpunit`)
- [ ] Code coverage threshold satisfied (**Line and branch coverage >= 80%**)

```bash
# Paste terminal execution output of test runner below:
PHPUnit 10.x by Sebastian Bergmann and contributors.

...............................................................  63 / 63 (100%)

Time: 00:00.842, Memory: 18.00 MB

OK (63 tests, 128 assertions)
Code Coverage: 86.4% lines, 82.1% branches
```

### 4.2 Manual / API Test Evidence
*Paste curl command and response snippet demonstrating working functionality:*

```bash
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Password123!"}'

# HTTP/1.1 200 OK
# {"success":true,"data":{"token":"eyJhbGciOi...","expires_in":3600}}
```

---

## 5. Author Self-Review Checklist
- [ ] I have performed a self-review of my code before requesting review.
- [ ] Strict types (`declare(strict_types=1);`) is declared in every PHP file.
- [ ] Code conforms to PSR-12 formatting standards.
- [ ] No hardcoded credentials, API keys, or environment secrets are committed.
- [ ] Public methods and complex domain logic include clear docstrings.
- [ ] No extraneous console logs, `var_dump()`, or `print_r()` left in code.
