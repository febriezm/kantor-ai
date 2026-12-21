# Architecture Decision Record (ADR) Template

# ADR-[NUMBER]: [Short, Descriptive Title of Decision]

- **Status**: [ Proposed | Accepted | Rejected | Deprecated | Superseded by ADR-XXX ]
- **Date**: YYYY-MM-DD
- **Author(s)**: [System & Database Architect Name]
- **Deciders**: [Architect, Technical Lead, PM]
- **Consulted**: [Programmer Lead, QA Lead, Technical BA]
- **Informed**: [Engineering Team, Stakeholders]

---

## 1. Context and Problem Statement
*Describe the technical context, business driver, or architectural challenge. What problem are we trying to solve? What forces (functional, non-functional, organizational) influence this decision?*

Example:
> We need to select an authentication mechanism for the PHP 8+ Phalcon REST API backend. The system must support stateless authentication across multiple horizontally-scaled server instances, enforce token expiration, minimize database lookup overhead on every authenticated request, and comply with OWASP security guidelines.

---

## 2. Decision Drivers & Evaluation Criteria
- **Driver 1 (Performance)**: Minimal latency penalty on read-heavy API requests (target < 5ms auth verification).
- **Driver 2 (Scalability)**: Stateless operation without requiring centralized session replication across PHP-FPM workers.
- **Driver 3 (Security)**: Resilient against token tampering, replay attacks, and token revocation capability.
- **Driver 4 (Framework Alignment)**: Native compatibility with Phalcon security components and PSR standards.

---

## 3. Considered Options
- **Option 1**: Server-Side Sessions with Centralized Redis Cache
- **Option 2**: Self-Contained JWT (JSON Web Tokens) with Asymmetric/Symmetric Signing
- **Option 3**: OAuth 2.0 / OpenID Connect Delegation to Third-Party Identity Provider (Auth0 / Keycloak)

---

## 4. Decision Outcome
- **Chosen Option**: **Option 2 — Self-Contained JWT (JSON Web Tokens)**
- **Rationale**:
  - JWT tokens allow fully stateless verification in the Phalcon API middleware using cryptographic signatures.
  - Zero database or Redis roundtrips required for standard token validation, satisfying the latency SLA (< 5ms).
  - Integrates cleanly with `Phalcon\Security` and standard PHP JWT libraries (e.g., `firebase/php-jwt`).
  - Short-lived access tokens (15 minutes) coupled with database-backed refresh tokens provide both performance and immediate revocation capabilities.

---

## 5. Pros and Cons of the Options

### Option 1: Server-Side Redis Sessions
- **Positive**: Immediate revocation on user logout; easy session invalidation.
- **Negative**: Adds network hop and dependency on Redis cluster; introduces single point of failure if Redis is unreachable.

### Option 2: Self-Contained JWT (Chosen)
- **Positive**: High throughput, fully stateless across distributed nodes, standard cross-platform format.
- **Negative**: Token revocation before expiration requires a distributed blacklist; slightly larger payload size in HTTP headers.

### Option 3: OAuth 2.0 / IdP Delegation
- **Positive**: Enterprise SSO support, offloads credential management.
- **Negative**: High operational complexity, third-party licensing cost, overkill for current system scope.

---

## 6. Consequences & Implementation Impact
- **Architecture**: A new JWT Authentication Middleware (`App\Middleware\AuthMiddleware`) will intercept incoming requests and validate the `Authorization: Bearer <token>` header.
- **Database Schema**: A new `user_tokens` table must be created to store hashed refresh tokens for session prolongation.
- **Security**: Secret keys must be loaded exclusively via environment variables (`JWT_SECRET_KEY`) and never committed to source control.
- **Testing**: QA must test expired tokens, malformed signatures, and refresh token rotation.

---

## 7. Compliance & Security Notes
- Signature algorithm: `HS256` (minimum) or `RS256`.
- Symmetric secrets must be at least 256 bits (32 bytes) of cryptographically secure random entropy.
- Tokens must include standard claims: `iss` (issuer), `sub` (user_id), `iat` (issued at), and `exp` (expiration).
