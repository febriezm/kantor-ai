# Test Plan Template

# Test Plan: [Feature / Milestone Name]

- **Plan Version**: 1.0.0
- **QA Lead / Author**: [QA Engineer Name]
- **Target Milestone**: [Sprint X / Release vX.Y.Z]
- **Created Date**: YYYY-MM-DD
- **Status**: [ Draft | Approved | In Execution | Completed ]
- **Approved By**: [Project Manager Name]

---

## 1. Scope and Objectives

### 1.1 In-Scope Features
- [Feature 1: E.g., User Registration API & Validation]
- [Feature 2: E.g., JWT Authentication & Expiration Verification]
- [Feature 3: E.g., User Profile Retrieval & Update API]
- [Feature 4: E.g., Playwright E2E Browser Flow with Clean Console]

### 1.2 Out-of-Scope Features
- [Deferred items: E.g., Third-party social OAuth integrations]
- [Excluded items: E.g., Load testing beyond 1,000 concurrent users]

---

## 2. Test Strategy Across Testing Tiers

| Testing Level | Scope & Target | Tooling & Framework | Pass Baseline |
| :--- | :--- | :--- | :--- |
| **Unit Testing** | Domain services, models, validators | PHPUnit 10+ | 100% pass; **>= 80% coverage** |
| **API & Contract Testing** | REST endpoints, OpenAPI schema validation, HTTP codes | PHPUnit / Codeception | 100% pass across all endpoints |
| **Integration Testing** | Database transactions, foreign key cascades, DI wiring | Codeception Phalcon Module | 100% pass with rollback isolation |
| **Security Testing** | SQL injection, unauthorized access, BOLA | OWASP ZAP / Custom curl | Zero high/medium vulnerabilities |
| **E2E Browser Testing** | Full user workflows in web browser | **Playwright** | 100% pass; **PM Approval Gate**; **100% Clean Console** |

---

## 3. Playwright E2E Testing Protocol & PM Approval Gate

### 3.1 Mandatory PM Approval Gate (Konfirmasi Wajib)
- **Protocol**: Prior to launching the Playwright E2E test suite, the QA Engineer must formally submit an execution request to the Project Manager (PM) confirming that all unit, integration, and API tests have passed with >= 80% coverage.
- **Gatekeeper**: Project Manager must grant explicit written confirmation before Playwright execution begins.

### 3.2 Syarat Mutlak: 100% Clean Browser Console
- **Policy**: During execution of Playwright test cases, the browser console must remain **100% clean**:
  - **Zero `console.error`** messages permitted.
  - **Zero `console.warn`** messages permitted.
  - **Zero unhandled runtime exceptions (`pageerror`)** permitted.
- Any presence of a console error or warning constitutes an **immediate blocker (P0/P1)** and causes the test suite to fail.

---

## 4. Test Environment & Test Data

- **Staging Base URL**: `http://staging.aurora.local:8000`
- **Database Engine**: PostgreSQL 15 / MySQL 8.0 with isolated staging schema
- **Test User Accounts**:
  - Regular User: `user.test@example.com` / `Password123!`
  - Admin User: `admin.test@example.com` / `AdminSecret123!`
  - Suspended User: `banned.test@example.com` / `Password123!`

---

## 5. Entry & Exit Criteria

### 5.1 Entry Criteria (When Testing Starts)
- [ ] Feature branch merged to staging build.
- [ ] Database migrations applied cleanly without errors.
- [ ] Programmer unit test suite passing with **>= 80% line and branch coverage**.
- [ ] API endpoints responding to basic healthcheck probes.

### 5.2 Exit Criteria (When Feature Passes QA)
- [ ] 100% of planned test cases executed.
- [ ] 100% of critical and high-priority test cases passing.
- [ ] PM Approval received for Playwright E2E execution.
- [ ] Playwright E2E executed with **100% clean browser console (zero errors, zero warnings)**.
- [ ] Zero open P0 (Blocker) defects; zero open P1 (Critical) defects.
- [ ] QA Sign-off Certificate signed and issued to Project Manager.

---

## 6. Risk Assessment & Mitigation

| Risk | Likelihood | Impact | Mitigation Strategy |
| :--- | :---: | :---: | :--- |
| External SMTP server down during registration tests | Medium | High | Mock SMTP provider with in-memory mailer stub |
| Test database dirty state causing intermittent test failures | High | High | Wrap each test execution in transactional rollback |
| Browser console warnings triggered by third-party scripts | Low | Critical | Isolate test environment; stub non-essential external analytics |
