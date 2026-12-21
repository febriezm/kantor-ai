# Peer Code Review Checklist

## Overview
This checklist guides reviewers through a comprehensive, rigorous peer review of Pull Requests. Reviewers must verify each section before providing an **Approved** review.

**Review SLA**: First review feedback must be submitted within **24 hours** of PR creation.

---

## 1. Functional Correctness & Scope
- [ ] **Acceptance Criteria**: Does the implementation satisfy all acceptance criteria specified in the ticket/PRD?
- [ ] **Edge Cases**: Are boundary values, empty inputs, null states, and error scenarios properly handled?
- [ ] **No Scope Creep**: Are changes strictly confined to the scope of the ticket without unrelated refactoring?
- [ ] **Backward Compatibility**: If API or schema contracts are altered, is backward compatibility preserved or documented as a `BREAKING CHANGE`?

---

## 2. Architecture & Phalcon Framework Discipline
- [ ] **PSR-12 Compliance**: Does the code adhere to PSR-12 formatting rules?
- [ ] **Strict Typing**: Is `declare(strict_types=1);` present at the top of every PHP file?
- [ ] **Phalcon DI Container**: Are all service and component dependencies injected via constructor or the DI container (`$di->getShared()`), with zero static global dependencies?
- [ ] **Thin Controllers**: Do controllers delegate business domain logic to dedicated Services, handling only HTTP parsing and response formatting?
- [ ] **Model Behaviors**: Are Phalcon model behaviors (`Timestampable`, `SoftDelete`) configured in `initialize()`?
- [ ] **Transaction Boundaries**: Are multi-table write operations safely wrapped in a `Phalcon\Mvc\Model\Transaction\Manager` block?

---

## 3. Database & Persistence Standards
- [ ] **Parameterized Queries**: Are all PHQL and PDO queries using bound parameters (`:email:`, `:id:`)? **Zero string concatenation allowed in queries.**
- [ ] **Indexes Supporting Queries**: Are new queries supported by appropriate database indexes on foreign keys, filter columns, and sort keys?
- [ ] **Reversible Migrations**: Does the PR include both `up.sql` and `down.sql` migrations?
- [ ] **N+1 Prevention**: Does the code avoid iterating through model entities while issuing queries in a loop?

---

## 4. Security & Error Handling
- [ ] **Zero Hardcoded Secrets**: Are API keys, DB passwords, and JWT secret tokens retrieved solely from environment variables?
- [ ] **Password Security**: Are passwords hashed using `Phalcon\Security` with Argon2id or bcrypt?
- [ ] **Input Sanitization & Validation**: Are inputs validated at the boundary using `Phalcon\Filter\Validation` before domain processing?
- [ ] **Exception Handling**: Are semantic domain exceptions thrown? Are there any forbidden empty `catch` blocks?
- [ ] **Information Disclosure**: Are internal database exceptions and stack traces masked from public HTTP responses?

---

## 5. Automated Testing Quality
- [ ] **Coverage Threshold**: Does the automated test suite achieve **>= 80% line and branch coverage** on modified domain logic?
- [ ] **Test Realism**: Do tests assert real behavioral outputs, side effects, and state mutations rather than trivial tautologies?
- [ ] **Isolation**: Are external network boundaries and slow third-party services mocked using test doubles?
- [ ] **Database Test Rollback**: Do integration tests roll back transactions to maintain test database hygiene?

---

## 6. Reviewer Verdict
- [ ] **Approved**: Meets all criteria; ready to merge.
- [ ] **Request Changes**: Blocking issues identified (must cite specific policy/standard).
- [ ] **Comment**: Non-blocking suggestions or clarifying questions (`nit:`, `suggestion:`).
