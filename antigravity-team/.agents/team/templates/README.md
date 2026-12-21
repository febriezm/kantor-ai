# Operational Document Templates Directory

## Overview
This directory contains standard, production-ready document templates designed for the development team operating on the **PHP 8+ and Phalcon Framework** stack. Every technical deliverable produced during the Software Development Life Cycle (SDLC) must utilize these templates to maintain consistency, rigor, and auditability.

---

## Template Directory Index

### 1. Architecture Templates (`architecture/`)
- **[ADR Template](architecture/adr-template.md)** (`architecture/adr-template.md`): Template for documenting significant architectural decisions, alternatives evaluated, trade-offs, and consequences.
- **[System Design Document Template](architecture/system-design-template.md)** (`architecture/system-design-template.md`): Comprehensive system design template incorporating C4 models, relational DB schemas, OpenAPI specs, sequence diagrams, and NFRs.

### 2. Development Templates (`development/`)
- **[Pull Request Template](development/pr-template.md)** (`development/pr-template.md`): Standard PR submission form requiring change classification, architecture/DB compliance checks, and automated PHPUnit test evidence (>= 80% coverage).
- **[Code Review Checklist](development/code-review-checklist.md)** (`development/code-review-checklist.md`): Exhaustive checklist for peer code reviews covering functional correctness, PSR-12, DI, PHQL parameter binding, security, and test quality within a <= 24h review SLA.

### 3. QA Templates (`qa/`)
- **[Test Plan Template](qa/test-plan-template.md)** (`qa/test-plan-template.md`): Strategy document for feature milestones, incorporating unit, API, integration, and **Playwright E2E browser testing (governed by the mandatory PM approval gate and 100% clean browser console mandate)**.
- **[Test Case Template](qa/test-case-template.md)** (`qa/test-case-template.md`): Detailed test case specification with preconditions, step-by-step actions, input payloads, expected outcomes, negative variations, and clean console assertions.
- **[Bug Report Template](qa/bug-report-template.md)** (`qa/bug-report-template.md`): Actionable defect report template structured by severity (P0-P3), reproduction steps, Playwright console audit logs, server stack traces, and retest criteria.

### 4. Documentation Templates (`documentation/`)
- **[API Reference Template](documentation/api-reference-template.md)** (`documentation/api-reference-template.md`): REST endpoint reference layout specifying HTTP methods, headers, schemas, response codes, and concrete cURL & PHP client code examples.
- **[User Guide / Manual Guide Template](documentation/user-guide-template.md)** (`documentation/user-guide-template.md`): Step-by-step end-user and administrator manual guide produced post-UAT sign-off.
- **[Release Notes Template](documentation/release-notes-template.md)** (`documentation/release-notes-template.md`): Official release notes following Keep a Changelog and SemVer 2.0.0, summarizing highlights, changelogs, database migrations, and QA sign-off certification.
