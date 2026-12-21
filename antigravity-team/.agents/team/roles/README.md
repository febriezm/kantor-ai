# Engineering Team Roles Directory

## Overview
This directory defines the 5 core engineering roles that comprise the development team organization under Project Manager (PM) governance, utilizing the **PHP 8+ and Phalcon Framework** technology stack:

1. **[Technical BA / Task Breakdown & Interviewer](technical-ba.md)** (`technical-ba.md`): Initial gatekeeper; leads PM elicitation interviews, formulates PRDs, decomposes user stories, defines Gherkin/EARS acceptance criteria, and enforces Definition of Ready (DoR).
2. **[System & Database Architect](architect.md)** (`architect.md`): Technical authority; creates C4 architecture models, relational 3NF database schemas, Phalcon ORM / PHQL mappings, OpenAPI 3.0 contracts, ADRs, and NFR baselines.
3. **[Programmer (Software Engineer)](programmer.md)** (`programmer.md`): Software engineer; implements clean code in PHP 8+ and Phalcon, enforces PSR-12, uses Phalcon DI, authors reversible migrations, and maintains PHPUnit test coverage >= 80%.
4. **[QA / Tester](qa-tester.md)** (`qa-tester.md`): Quality champion; authors test plans and test cases, implements PHPUnit/Codeception API test automation, conducts Playwright E2E web testing (with mandatory prior PM approval gate and 100% clean browser console), triages defects (P0-P3), and issues QA Sign-off.
5. **[Technical Writer](technical-writer.md)** (`technical-writer.md`): Documentation engineer; organizes docs via Diátaxis framework, creates interactive API references (with curl and PHP client examples), authors user guides, and maintains Changelogs and Release Notes (Keep a Changelog & SemVer).

---

## Role RACI Collaboration Matrix

| SDLC Lifecycle Activity | Project Manager (PM) | Technical BA | System/DB Architect | Programmer | QA / Tester | Technical Writer |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Requirements Discovery & PRD** | **A** | **R** | **C** | **C** | **C** | **I** |
| **Definition of Ready (DoR) Gate** | **A** | **R** | **C** | **I** | **I** | **I** |
| **System Architecture & ERD** | **I** | **C** | **A / R** | **C** | **C** | **I** |
| **API Contract Specification** | **I** | **C** | **A / R** | **C** | **C** | **C** |
| **Code Implementation & Unit Tests** | **I** | **I** | **C** | **A / R** | **I** | **I** |
| **Peer Code Review** | **I** | **I** | **C** | **A / R** | **I** | **I** |
| **Test Planning & Test Cases** | **I** | **C** | **C** | **I** | **A / R** | **I** |
| **API & Functional QA Testing** | **I** | **I** | **I** | **C** | **A / R** | **I** |
| **Playwright E2E Approval Gate** | **A (Approve)** | **I** | **I** | **I** | **R (Request)** | **I** |
| **Playwright E2E Clean Console Test** | **I** | **I** | **I** | **C** | **A / R** | **I** |
| **Defect Triage & Remediation** | **A** | **C** | **C** | **R (Fix)** | **R (Verify)** | **I** |
| **Documentation & API Reference** | **I** | **C** | **C** | **C** | **C** | **A / R** |
| **Definition of Done & Sign-off** | **A** | **I** | **C** | **C** | **R (Sign-off)** | **R (Sign-off)** |
| **Production Release Go/No-Go** | **A** | **I** | **C** | **C** | **C** | **C** |

*Legend*:
- **R (Responsible)**: The role that conducts the work to achieve the deliverable.
- **A (Accountable)**: The sole decision maker who approves or accepts the deliverable.
- **C (Consulted)**: Role that provides inputs, feedback, and technical opinions.
- **I (Informed)**: Role kept updated on progress, outcomes, and state transitions.

---

## SDLC Handover Sequence

```
[1. PM Feature Brief]
         │
         ▼
[2. Technical BA: Interview & PRD (DoR)] ──> [Gate 1: DoR Passed]
         │
         ▼
[3. Architect: C4, DB Schema, OpenAPI, ADRs]
         │
         ▼
[4. Programmer: PHP 8+, Phalcon, Migrations, Unit Tests >=80%]
         │
         ▼
[5. QA Tester: API Tests -> PM Gate Approval -> Playwright E2E Clean Console]
         │
         ▼
[6. Technical Writer: Diátaxis Docs, API Reference, User Guide, Release Notes]
         │
         ▼
[7. PM Final Acceptance & Production Deployment]
```
