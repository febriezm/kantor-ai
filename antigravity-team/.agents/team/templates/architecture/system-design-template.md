# System Design Document (SDD) Template

# System Design: [Feature / System Name]

- **Document Version**: 1.0.0
- **Author**: [System & Database Architect]
- **Target Release**: [Sprint / Milestone / Version]
- **Status**: [ Draft | Under Review | Approved | Frozen ]
- **Reviewers**: [Tech Lead, Programmer Lead, QA Lead, Technical BA, PM]

---

## 1. Executive Summary & Business Objectives
*Provide a concise summary of the system or feature, business intent, and primary user value.*

### 1.1 In-Scope Capabilities
- [Capability 1: E.g., User Registration & Credential Verification]
- [Capability 2: E.g., JWT Authentication & Session Token Issuance]
- [Capability 3: E.g., Authenticated Profile Management]

### 1.2 Explicitly Out-of-Scope
- [Out-of-scope item 1: E.g., Social OAuth logins - deferred to v2.0]
- [Out-of-scope item 2: E.g., Two-Factor SMS Authentication]

---

## 2. C4 Architecture Models

### 2.1 Level 1: System Context Diagram
```mermaid
graph TD
    User([End User / Client App]) -->|HTTPS REST API| API[Aurora PHP Phalcon System]
    Admin([System Administrator]) -->|HTTPS Web Console| API
    API -->|Sends Transactional Email| MailService[External SMTP / Mailgun]
```

### 2.2 Level 2: Container Diagram
```mermaid
graph TD
    Client([Client Browser / App]) -->|HTTPS| Nginx[Nginx Web Server :80/443]
    Nginx -->|FastCGI| PhalconApp[PHP 8+ Phalcon Engine :9000]
    PhalconApp -->|PDO SQL| DB[(PostgreSQL / MySQL Database :5432)]
    PhalconApp -->|Redis Protocol| Cache[(Redis Cache & Session Store :6379)]
```

### 2.3 Level 3: Component Diagram (Phalcon Internal Architecture)
```mermaid
graph TD
    Router[Phalcon Router] --> Middleware[Auth & Validation Middleware]
    Middleware --> Controller[AuthController / UserController]
    Controller --> DI[Phalcon DI Container]
    Controller --> Service[UserService / TokenService]
    Service --> Security[Phalcon Security Component]
    Service --> Model[Phalcon Models / PHQL Engine]
    Model --> DB[(Relational Database)]
```

---

## 3. Relational Database Schema & Data Models

### 3.1 Entity Relationship Diagram (ERD)
```mermaid
erDiagram
    USERS ||--o{ USER_TOKENS : owns
    USERS ||--o{ AUDIT_LOGS : triggers

    USERS {
        bigint id PK
        string email UK
        string password_hash
        string full_name
        string role
        int is_active
        int is_deleted
        timestamp created_at
        timestamp updated_at
    }

    USER_TOKENS {
        bigint id PK
        bigint user_id FK
        string refresh_token_hash
        timestamp expires_at
        int is_revoked
        timestamp created_at
    }

    AUDIT_LOGS {
        bigint id PK
        bigint user_id FK
        string action
        string ip_address
        timestamp created_at
    }
```

### 3.2 Physical DDL Specification
```sql
CREATE TABLE users (
    id BIGSERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'user',
    is_active SMALLINT NOT NULL DEFAULT 1,
    is_deleted SMALLINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uk_users_email ON users(email) WHERE is_deleted = 0;
CREATE INDEX idx_users_role ON users(role);

CREATE TABLE user_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    refresh_token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    is_revoked SMALLINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_user_tokens_users FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_user_tokens_user ON user_tokens(user_id);
```

---

## 4. Sequence & Data Flow Specification

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Router as Phalcon Router
    participant Ctrl as AuthController
    participant Svc as UserService
    participant Sec as Phalcon\Security
    participant DB as Database

    Client->>Router: POST /api/v1/auth/login (email, password)
    Router->>Ctrl: invoke loginAction()
    Ctrl->>Svc: authenticate(email, password)
    Svc->>DB: Query User by email (PHQL bound param)
    DB-->>Svc: User record
    Svc->>Sec: checkHash(password, user.password_hash)
    Sec-->>Svc: true (valid)
    Svc->>Svc: generateJwtToken(user)
    Svc-->>Ctrl: SessionToken payload
    Ctrl-->>Client: HTTP 200 OK (token, user details)
```

---

## 5. API Interface Contract Summary

| Method | Endpoint | Auth | Purpose | Success Status | Error Statuses |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | None | Register new user account | `201 Created` | `400`, `409`, `422` |
| `POST` | `/api/v1/auth/login` | None | Login & receive JWT | `200 OK` | `400`, `401`, `422` |
| `GET` | `/api/v1/user/profile` | Bearer | Get authenticated profile | `200 OK` | `401`, `404` |
| `PUT` | `/api/v1/user/profile` | Bearer | Update profile info | `200 OK` | `400`, `401`, `422` |

---

## 6. Non-Functional Requirements (NFRs)

- **Latency SLAs**:
  - Read endpoints: p95 < 100ms; p99 < 200ms under 500 RPS.
  - Write endpoints: p95 < 200ms; p99 < 350ms under 200 RPS.
- **Availability**: 99.9% uptime target.
- **Concurrency**: Stateless PHP-FPM execution supporting horizontal scaling.
- **Data Integrity**: ACID transactions enclosing multi-table updates.

---

## 7. Security & Compliance Architecture

- **Password Hashing**: Argon2id via `Phalcon\Security` with configured work factor.
- **JWT Protection**: Signed with asymmetric `RS256` or symmetric `HS256` secret stored in environment variables.
- **Injection Mitigation**: Strictly parameterized queries and PHQL; zero raw SQL interpolation.
- **Rate Limiting**: IP-based and user-based throttling (e.g., maximum 5 failed login attempts per minute).
