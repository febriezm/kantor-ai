# Engineering Standards: Database & Persistence Standards

## 1. Overview and Core Philosophy
Data is the most critical persistent asset of the organization. This standard governs relational database design, naming conventions, migration management, indexing strategies, and **Phalcon ORM / PHQL** integration.

The fundamental goals are:
- **Relational Integrity**: Enforcing data validity at the database engine level through primary keys, foreign keys, and constraints.
- **Predictable Performance**: Optimizing access paths through disciplined indexing and query planning.
- **Reversibility**: Managing all schema evolutions through automated, bidirectional migration scripts.
- **ORM Discipline**: Ensuring safe, leak-free object-relational mapping without N+1 query traps or injection vectors.

---

## 2. Relational Database Design Principles

### 2.1 Normalization Baseline
- All relational tables must be normalized to at least **Third Normal Form (3NF)**:
  - **1NF**: Atomic column values, unique rows, distinct primary key.
  - **2NF**: In 1NF and all non-key attributes fully depend on the entire primary key.
  - **3NF**: In 2NF and no non-key attribute transitively depends on another non-key attribute.
- Denormalization is permitted only when backed by empirical query benchmarking, documented in an approved ADR, and maintained via automated transactional synchronization.

### 2.2 Primary Keys and Identity
- Every table must possess a surrogate primary key column named `id`.
- Permitted primary key types:
  - `BIGSERIAL` / `BIGINT AUTO_INCREMENT` (unsigned 64-bit integer) for high-performance internal joins.
  - `UUIDv7` or binary UUID (16-byte) where distributed generation and non-guessable identifiers are required.
- Do not use natural keys (such as email addresses or national IDs) as primary keys, as natural keys may change or trigger massive cascading updates.

### 2.3 Referential Integrity & Foreign Keys
- Explicit foreign key constraints are **mandatory** on all relational references.
- Foreign key constraint rules:
  - Use `ON DELETE RESTRICT` (or `NO ACTION`) by default to prevent accidental orphaned data deletion.
  - Use `ON DELETE CASCADE` only when child entities are strictly owned and lifecycle-bound to the parent (e.g., deleting an invoice automatically cascades to invoice items).
  - Use `ON DELETE SET NULL` only when foreign key columns are explicitly nullable and logical disconnection is valid.

### 2.4 Character Set & Collation Standard (MySQL utf8mb4_general_ci)
Sesuai mandat mutlak standar rekayasa basis data Aurora:
- **Default Engine & Collation**: Seluruh pembuatan tabel baru (`CREATE TABLE`) dan modifikasi tabel (`ALTER TABLE`) **WAJIB** mendefinisikan character set `utf8mb4` dengan collation `utf8mb4_general_ci`:
  ```sql
  ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
  ```
- **Header Wajib pada Skrip Migrasi & Seeder**: Setiap berkas migrasi SQL (`database/migrations/*.sql`) dan data seeder SQL (`database/seeds/*.sql`) **WAJIB DIAWALI** dengan instruksi eksplisit:
  ```sql
  SET NAMES utf8mb4 COLLATE utf8mb4_general_ci;
  SET CHARACTER SET utf8mb4;
  ```
- **Larangan Collation Campuran**: Dilarang keras menggunakan atau mencampuradukkan collation lain (seperti `utf8mb4_unicode_ci`, `utf8mb4_0900_ai_ci`, atau `latin1`) demi mencegah fatal error MySQL:
  `Error 1267 (HY000): Illegal mix of collations (utf8mb4_unicode_ci,IMPLICIT) and (utf8mb4_general_ci,IMPLICIT) for operation '='`
- **Konversi Kolom Teks**: Setiap penambahan atau perubahan kolom bertipe string (`VARCHAR`, `TEXT`, `LONGTEXT`, `ENUM`) wajib mewarisi atau mendefinisikan secara eksplisit `COLLATE utf8mb4_general_ci`.

---

## 3. Database Naming Conventions

| Entity | Convention | Example | Prohibited |
| :--- | :--- | :--- | :--- |
| **Tables** | `snake_case`, plural noun | `users`, `order_items`, `user_tokens` | `User`, `tbl_user`, `OrderItem` |
| **Primary Key** | `id` | `id` | `user_id`, `ID`, `id_user` |
| **Foreign Keys** | `singular_table_id` | `user_id`, `order_id`, `customer_id` | `fk_user`, `userId`, `id_user` |
| **Timestamps** | `created_at`, `updated_at` | `created_at`, `updated_at`, `deleted_at` | `create_time`, `dateCreated` |
| **Booleans / Flags**| `is_` or `has_` prefix | `is_active`, `is_deleted`, `has_verified` | `active`, `delete_flag`, `status` |
| **Indexes** | `idx_<table>_<columns>` | `idx_users_email`, `idx_orders_user_status` | `user_idx`, `index1` |
| **Unique Indexes**| `uk_<table>_<columns>` | `uk_users_email`, `uk_tenants_domain` | `unique_email` |
| **Foreign Keys** | `fk_<table>_<ref_table>` | `fk_orders_users`, `fk_order_items_orders`| `fk1`, `user_fk` |

---

## 4. Indexing Strategy & Performance Rules

### 4.1 Index Selection Rules
1. **Index Foreign Keys**: Every foreign key column must have a supporting B-Tree index to avoid full table scans during join operations and cascade checks.
2. **Filter & Sort Indexing**: Create composite indexes for queries filtering on multiple columns or combining `WHERE` filters with `ORDER BY`:
   - Formula: `(Equality Columns, Range Columns, Sort Columns)`.
3. **Leftmost Prefix Rule**: In composite indexes `(col_a, col_b, col_c)`, queries will only utilize the index if `col_a` is present in the `WHERE` clause.
4. **Avoid Over-Indexing**: Indexes speed up reads but penalize `INSERT`, `UPDATE`, and `DELETE` operations. Evaluate index utility regularly using execution plan tools (`EXPLAIN ANALYZE`).

### 4.2 Prohibited Indexing Patterns
- Do not index low-cardinality boolean columns alone (e.g. indexing `is_active` where 95% of rows are `1`). Use a partial/filtered index if supported by the database engine:
  ```sql
  CREATE INDEX idx_users_unverified ON users(email) WHERE is_active = 0;
  ```
- Do not apply functions to indexed columns in `WHERE` clauses (e.g. `WHERE LOWER(email) = '...'`), as this prevents index usage unless a functional/expression index is explicitly defined.

---

## 5. Migration Management Standard

### 5.1 Reversible Migration Protocol
- All database schema and data modifications must be executed through automated, version-controlled migration scripts.
- Manual schema edits in staging or production environments are strictly prohibited.
- Every migration must consist of two complementary parts:
  1. **Up Script (`up.sql`)**: Applies the schema change or forward data migration.
  2. **Down Script (`down.sql`)**: Accurately reverts the changes, returning the schema to the exact previous state.

### 5.2 Migration File Naming Convention
```text
migrations/
├── 20261105080000_create_users_table.up.sql
├── 20261105080000_create_users_table.down.sql
├── 20261105081500_create_user_tokens_table.up.sql
└── 20261105081500_create_user_tokens_table.down.sql
```

### 5.3 Data vs. Schema Migration Separation
- Structural DDL (`CREATE TABLE`, `ALTER TABLE`, `DROP INDEX`) must never be combined in the same migration file with bulk DML (`INSERT INTO`, `UPDATE`).
- Schema migrations run first; data transformations run as distinct, idempotent secondary migrations.

---

## 6. Phalcon Models & PHQL Integration Rules

### 6.1 Parameter Binding in PHQL & Queries
Direct interpolation or concatenation of variables into PHQL or SQL is a **severe security violation**:
```php
// STRICTLY FORBIDDEN (Vulnerable to SQL Injection):
$phql = "SELECT * FROM App\Models\User WHERE email = '" . $email . "'";

// COMPLIANT (Secure Parameter Binding):
$phql = 'SELECT * FROM App\Models\User WHERE email = :email: AND is_deleted = 0';
$user = $this->modelsManager->executeQuery($phql, [
    'email' => $email,
])->getFirst();
```

### 6.2 Model Relationships & Eager Loading Discipline
- Explicitly declare relationship cardinalities in `initialize()` using aliases:
  ```php
  $this->hasMany('id', Order::class, 'user_id', [
      'alias' => 'Orders',
      'foreignKey' => [
          'message' => 'Cannot delete user because active orders exist.',
      ],
  ]);
  ```
- **N+1 Query Avoidance**: When rendering collections with child relationships, do not loop through models invoking child queries individually. Use the Query Builder to perform an explicit `INNER JOIN` or fetch child IDs in a single batch query.

### 6.3 Transaction Management (`Phalcon\Mvc\Model\Transaction\Manager`)
Operations touching multiple records or multiple tables must be wrapped in a transaction:
```php
use Phalcon\Mvc\Model\Transaction\Manager as TxManager;
use Phalcon\Mvc\Model\Transaction\Failed as TxFailed;

$txManager = new TxManager();
$transaction = $txManager->get();

try {
    $user->setTransaction($transaction);
    if (!$user->save()) {
        $transaction->rollback('Failed to save user.');
    }

    $token->setTransaction($transaction);
    $token->user_id = $user->id;
    if (!$token->save()) {
        $transaction->rollback('Failed to save authentication token.');
    }

    $transaction->commit();
} catch (TxFailed $e) {
    throw new DatabaseTransactionException('Transaction rolled back: ' . $e->getMessage());
}
```
