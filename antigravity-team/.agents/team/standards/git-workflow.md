# Engineering Standards: Git Workflow, Branching & Code Review

## 1. Overview and Core Philosophy
A disciplined version control workflow ensures traceable, reproducible, and conflict-free collaboration across the engineering team. This standard establishes branching strategies, Conventional Commit specifications, Pull Request (PR) requirements, and peer review expectations.

The core principles are:
- **Traceability**: Every commit and PR must map to an identifiable ticket, issue, or requirement.
- **Linear & Clean History**: Clean commit messages and minimal branch pollution.
- **Strict Quality Gates**: Zero unreviewed code merges into shared branches.
- **Fast Feedback Loop**: Code reviews conducted within defined SLAs to eliminate delivery bottlenecks.

---

## 2. Branching Strategy

The repository follows a standardized **GitFlow / Feature Branch** workflow:

```
main (Production Releases) ───────●─────────────● (v1.0.0 Tag)
                                 ▲             ▲
                                 │ Release PR  │ Hotfix PR
develop (Active Integration) ────●──────●──────┼─────────────
                                 ▲      ▲      │
                                 │ PR   │ PR   │
feat/AUTH-101-user-login ────────┘      │      │
                                        │      │
fix/AUTH-102-token-expiry ──────────────┘      │
                                               │
hotfix/SEC-201-jwt-key-leak ───────────────────┘
```

### 2.1 Branch Taxonomy and Naming Conventions

| Branch Type | Base Branch | Merge Target | Naming Pattern | Example |
| :--- | :--- | :--- | :--- | :--- |
| **Main / Production** | — | — | `main` | `main` |
| **Development** | `main` | `main` | `develop` | `develop` |
| **Feature** | `develop` | `develop` | `feat/[ticket-id]-[kebab-desc]` | `feat/US-1-user-registration` |
| **Bug Fix** | `develop` | `develop` | `fix/[ticket-id]-[kebab-desc]` | `fix/DEF-12-password-hash-salt` |
| **Hotfix** | `main` | `main` & `develop`| `hotfix/[ticket-id]-[kebab-desc]` | `hotfix/SEC-01-sanitize-token` |
| **Release Candidate**| `develop`| `main` & `develop`| `release/v[SemVer]` | `release/v1.0.0` |

### 2.2 Branch Lifecycle Rules
- Direct pushes to `main` and `develop` are **strictly blocked** via branch protection rules.
- Feature and bug fix branches must be deleted immediately after their PR is merged.
- Feature branches should be kept short-lived (ideally merged within 2 to 4 days) to prevent massive merge divergences.

---

## 3. Commit Message Standards (Conventional Commits)

All commit messages must follow the **Conventional Commits v1.0.0** specification:

```
<type>(<optional scope>): <subject in imperative present tense>

[optional body explaining 'why' and context]

[optional footer(s): Breaking changes, issue references]
```

### 3.1 Allowed Commit Types
- `feat`: A new user-facing or system feature.
- `fix`: A bug fix for existing behavior.
- `refactor`: Code change that neither fixes a bug nor adds a feature.
- `test`: Adding missing tests or correcting existing tests.
- `docs`: Documentation-only changes (README, API docs, inline comments).
- `perf`: A code change that improves execution performance.
- `chore`: Changes to build process, dependency updates, or auxiliary tools.
- `ci`: Changes to CI configuration files and automation scripts.

### 3.2 Commit Formatting Rules
1. **Subject Line**:
   - Limit to 72 characters.
   - Use lowercase imperative mood: *"add user model"* (NOT *"added user model"* or *"adds user model"*).
   - Do NOT end the subject line with a period (`.`).
2. **Body**:
   - Separate from subject with a blank line.
   - Explain the motivation for the change and contrast it with previous behavior.
3. **Breaking Changes**:
   - Any commit introducing backward-incompatible API or schema changes must start the footer with `BREAKING CHANGE: <description>` or append a `!` after the type (e.g. `feat!: change authentication response format`).
4. **Issue Tracking Reference**:
   - Reference ticket IDs in the footer: `Refs: #104` or `Closes: #104`.

### 3.3 Commit Examples
```git
feat(auth): implement jwt token issuance and validation

Implement JWT token generation using Argon2id password verification and
HS256 signature. Register TokenService in Phalcon DI container.

Closes: #42
```

```git
fix(model): resolve soft delete flag ignore in user find query

Ensure SoftDelete behavior is honored by default in Phalcon model queries
unless explicitly bypassed with withDeleted() scope.

Fixes: #58
```

---

## 4. Pull Request (PR) Requirements & Gates

Every code change must pass through a Pull Request before entering `develop` or `main`.

### 4.1 PR Mandatory Checklist
Before marking a PR as "Ready for Review", the author must verify:
- [ ] PR title adheres to Conventional Commits format.
- [ ] PR description completed using `team/templates/development/pr-template.md`.
- [ ] Related Jira/GitHub issue ticket linked.
- [ ] All automated unit and integration tests pass (PHPUnit).
- [ ] Code coverage requirement satisfied (**>= 80% line and branch coverage**).
- [ ] Code formatted and linted according to PSR-12 with zero warnings.
- [ ] Database migration included (with valid `down.sql` rollback script) if schema altered.
- [ ] No merge conflicts with the target branch (`develop` / `main`).

---

## 5. Peer Code Review Guidelines

Code reviews are a collective quality safeguard and knowledge sharing mechanism, not an adversarial interrogation.

### 5.1 Review SLAs & Expectations
- **Review Turnaround SLA**: Maximum **24 hours** from PR submission to first review.
- **Approvals Required**: At least **1 Senior Peer Review** (or Architect review for schema/architectural changes) is required before merging.
- **Reviewer Focus Areas**:
  1. *Correctness*: Does the implementation faithfully fulfill the acceptance criteria?
  2. *Security*: Are inputs sanitized? Are parameterized queries used? Are secrets protected?
  3. *Architecture*: Does it follow established DI and domain separation patterns?
  4. *Performance*: Are there unindexed queries, N+1 iterations, or memory leak risks?
  5. *Test Quality*: Do tests assert real behavioral outcomes, or do they merely test trivial setters?

### 5.2 Constructive Feedback Standards
- Use the **Conventional Comments** prefix format:
  - `nit:` Minor cosmetic improvement (non-blocking).
  - `suggestion:` Alternative approach (non-blocking unless agreed upon).
  - `question:` Clarification inquiry (requires response before merge).
  - `issue:` Defect, security risk, or standards violation (blocking; must be resolved).
- Always explain the technical reasoning behind an objection:
  - *Bad*: "Don't write this query like this."
  - *Good*: "*issue: This query performs a raw string concatenation on `$email`, creating an SQL injection vector. Please use PHQL parameter binding `:email:` as per database standards.*"

### 5.3 Merge Strategy
- PRs into `develop` and `main` must use **Squash and Merge** (or Rebase Merge) to maintain a clean, linear git history.
- The squash commit message must be edited to provide a clean Conventional Commit summary of the feature.
