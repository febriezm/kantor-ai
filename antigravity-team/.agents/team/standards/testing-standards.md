# Engineering Standards: Testing & Quality Assurance Standards

## 1. Overview and Core Philosophy
Software testing provides empirical proof that code behaves correctly, securely, and reliably under both normal and adverse conditions. This standard defines test stratification, automation tooling (PHPUnit and Codeception for Phalcon), test coverage requirements, test double rules, and the mandatory **Playwright E2E browser console clean protocol and PM approval gate**.

The core tenets are:
- **Test Behavior, Not Implementation**: Verify that inputs produce expected domain outputs and state transitions without coupling tests to private implementation details.
- **Deterministic & Idempotent**: Tests must produce identical results regardless of execution order, machine environment, or execution count.
- **Fast Feedback**: Unit test suites must run in seconds; slow tests undermine developer agility.
- **Strict Approval & Clean Console Mandate**: End-to-end browser tests must be formally approved by the PM and exhibit a 100% clean browser console.

---

## 2. Test Pyramid & Stratification

The organization enforces a standard 3-tier testing hierarchy:

```
        / \
       /   \        10% End-to-End (E2E) Browser Tests
      / E2E \       (Playwright - Approved by PM, 100% Clean Console)
     /-------\
    /         \     20% Integration & API Tests
   /  API/INT  \    (PHPUnit API, Codeception Phalcon Module)
  /-------------\
 /               \  70% Unit Tests
/   UNIT TESTS    \ (PHPUnit - Pure Domain, Mocks, Coverage >= 80%)
-------------------
```

### 2.1 Tier Definitions and Responsibilities

| Tier | Primary Framework | Focus Area | Responsible Role | Minimum Coverage |
| :--- | :--- | :--- | :--- | :--- |
| **Unit Testing** | PHPUnit 10+ | Domain services, validation logic, calculation models, value objects, utility functions. | Programmer | **>= 80% Line & Branch Coverage** |
| **API / Integration** | PHPUnit / Codeception | HTTP routing, controller handling, Phalcon DI resolution, database transactions, foreign key constraints. | Programmer & QA | 100% of public endpoints & error codes |
| **E2E Browser Testing** | Playwright | Full user journey in web browser, UI rendering, frontend-backend integration, session flows. | QA / Tester | Critical user happy & unhappy paths |

---

## 3. Unit Testing with PHPUnit (Coverage >= 80%)

### 3.1 Test Class & Method Naming Conventions
- Test classes must reside in the `tests/Unit/` directory, mirroring the namespace and class name of the target being tested with a `Test` suffix:
  - Source: `app/Services/UserService.php`
  - Test: `tests/Unit/Services/UserServiceTest.php`
- Test methods must be named descriptively following the pattern `test_should_[expectedBehavior]_when_[condition]`:
  ```php
  public function test_should_register_user_successfully_when_valid_payload_provided(): void;
  public function test_should_throw_validation_exception_when_email_format_is_invalid(): void;
  public function test_should_throw_conflict_exception_when_email_already_exists(): void;
  ```

### 3.2 The Arrange-Act-Assert (AAA) Pattern
Every test method must clearly separate the three test phases with empty lines or comments:
```php
declare(strict_types=1);

namespace Tests\Unit\Services;

use PHPUnit\Framework\TestCase;
use App\Services\UserService;
use App\Models\User;
use Phalcon\Security;
use InvalidArgumentException;

final class UserServiceTest extends TestCase
{
    private Security $securityMock;
    private UserService $userService;

    protected function setUp(): void
    {
        parent::setUp();
        $this->securityMock = $this->createMock(Security::class);
        $this->userService = new UserService($this->securityMock);
    }

    public function test_should_hash_password_and_return_user_instance(): void
    {
        // 1. Arrange
        $email = 'john.doe@example.com';
        $plainPassword = 'SecretPassword123!';
        $hashedPassword = '$argon2id$v=19$m=65536,t=4,p=1$...';

        $this->securityMock
            ->expects($this->once())
            ->method('hash')
            ->with($plainPassword)
            ->willReturn($hashedPassword);

        // 2. Act
        $user = $this->userService->register($email, $plainPassword, 'John Doe');

        // 3. Assert
        $this->assertInstanceOf(User::class, $user);
        $this->assertSame($email, $user->email);
        $this->assertSame($hashedPassword, $user->password_hash);
    }
}
```

### 3.3 Test Double Guidelines
- **Use Mocks / Stubs** to isolate unit tests from slow or non-deterministic external dependencies (external HTTP APIs, payment gateways, mailers).
- **Avoid Over-Mocking**: Do not mock pure domain Value Objects or simple data-transfer models; instantiate real objects where state is trivial.
- **Never Test Mock Behavior**: Ensure assertions verify domain outputs, not internal mock plumbing.

---

## 4. API & Integration Testing with Codeception / PHPUnit

### 4.1 Database Isolation & Transactions
- Every test interacting with the database must run inside a database transaction that rolls back at the conclusion of the test:
  ```php
  protected function setUp(): void
  {
      $this->db->begin();
  }

  protected function tearDown(): void
  {
      $this->db->rollback();
      parent::tearDown();
  }
  ```
- This ensures tests do not contaminate shared test databases and execute deterministically.

### 4.2 Endpoint Contract Assertion
API tests must validate:
1. Exact HTTP response status code (e.g., `201 Created` for resource creation).
2. Response headers (e.g., `Content-Type: application/json`).
3. JSON response body structure, ensuring required schema fields exist.
4. Correct error envelope structure on validation or authentication failure.

---

## 5. Playwright End-to-End (E2E) Testing Standards

E2E testing automates real browser sessions to validate user journeys. Because E2E tests consume significant resources and simulate real production workloads, they are governed by two mandatory policies:

### 5.1 Mandatory PM Approval Gate (Konfirmasi Wajib PM)
- **POLICY**: Before executing any Playwright E2E test suite against local, staging, or production-like environments, the QA Engineer **MUST request and obtain explicit written confirmation and approval from the Project Manager (PM / User)**.
- **Approval Request Format**:
  > *"All Unit, Integration, and API test suites have completed with 100% pass rate and >=80% coverage. In accordance with testing standards, QA requests PM approval to execute the Playwright End-to-End test suite for [Feature Name / Milestone]."*
- **Audit Requirement**: Execution without recorded PM approval is an automatic compliance violation.

### 5.2 Mandatory 100% Clean Browser Console Mandate (Syarat Mutlak)
- **POLICY**: During and after the execution of any Playwright test scenario, the browser console **MUST BE 100% CLEAN**.
- **Blocking Condition**:
  - **Zero `console.error`** messages.
  - **Zero `console.warn`** messages.
  - **Zero unhandled runtime exceptions (`pageerror`)**.
- Any console error or warning observed during test execution constitutes an **immediate P0/P1 defect** and blocks release sign-off, regardless of whether visual UI elements rendered correctly.

### 5.3 Automated Playwright Console Verification Template
Every Playwright test file must include automated listeners that trap and assert clean console output:

```typescript
import { test, expect } from '@playwright/test';

test.describe('Feature: User Authentication & Profile E2E', () => {
  let consoleErrors: string[] = [];
  let consoleWarnings: string[] = [];

  test.beforeEach(async ({ page }) => {
    consoleErrors = [];
    consoleWarnings = [];

    // Attach listeners to intercept browser console messages
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(`[console.error]: ${msg.text()}`);
      } else if (msg.type() === 'warning') {
        consoleWarnings.push(`[console.warn]: ${msg.text()}`);
      }
    });

    page.on('pageerror', exception => {
      consoleErrors.push(`[uncaught pageerror]: ${exception.message}`);
    });
  });

  test.afterEach(async () => {
    // SYARAT MUTLAK: Browser console must be 100% clean
    expect(consoleErrors, `Expected zero console errors, found: \n${consoleErrors.join('\n')}`).toEqual([]);
    expect(consoleWarnings, `Expected zero console warnings, found: \n${consoleWarnings.join('\n')}`).toEqual([]);
  });

  test('TC-E2E-01: User can login and view profile with 100% clean console', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name="email"]', 'john.doe@example.com');
    await page.fill('input[name="password"]', 'ValidPassword123!');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL('/dashboard');
    await expect(page.locator('.user-profile-name')).toHaveText('John Doe');
  });
});
```

---

## 6. Definition of Done (DoD) Quality Gates

A feature branch or release milestone is considered **Done** only when all of the following quality criteria are met:

- [ ] **Unit Tests**: 100% passing; minimum **80% line and branch coverage** on application domain code.
- [ ] **API Tests**: 100% passing across all endpoints, verifying positive, negative, and boundary inputs.
- [ ] **Static Analysis / Linting**: Zero PHP syntax errors, zero PSR-12 linting violations.
- [ ] **PM E2E Gate**: Written PM approval obtained prior to Playwright execution.
- [ ] **Playwright E2E**: 100% passing with **zero `console.error` and zero `console.warn`**.
- [ ] **Defect Zero-Tolerance**: Zero open P0 (Blocker) defects and zero open P1 (Critical) defects.
- [ ] **QA Sign-Off Certificate**: Issued and signed by QA Engineer.
