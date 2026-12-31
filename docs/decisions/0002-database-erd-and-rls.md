# ADR-0002: Phase 1 Database ERD, Roles, and Row-Level Security (RLS)

- **Status:** Accepted
- **Date:** 2026-12-31
- **Phase:** Phase 1 — Foundation & Security

## 1. Table Classification: Global vs Tenant-Scoped

### Global Tables (No Tenant RLS)
- `users`: Global user identity (`id`, `name`, `email` nullable unique, `username` nullable unique, `active`, `must_change_password`, `created_at`, `updated_at`).
- `sessions`: Better Auth sessions (`id`, `user_id`, `token`, `expires_at`, `active_tenant_id`, `ip_address`, `user_agent`, `created_at`, `updated_at`).
- `accounts`: Better Auth credential/provider accounts (`id`, `user_id`, `account_id`, `provider_id`, `password` Argon2id hash, `created_at`, `updated_at`).
- `verifications`: Better Auth password reset / verification tokens (`id`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`).
- `tenants`: Workshop master record (`id`, `name`, `address`, `phone`, `currency`, `timezone`, `at_risk_days`, `default_language`, `doc_prefixes`, `active`, `version`, `created_at`, `updated_at`).

### Tenant-Scoped Tables (Forced RLS)
All tenant-scoped tables have `id UUID`, `tenant_id UUID`, `created_at`, `created_by`, and `UNIQUE (tenant_id, id)`:
- `memberships`: Connects `users` and `tenants` (`id`, `tenant_id`, `user_id`, `role` [`OWNER` | `OFFICE` | `SUPERVISOR` | `OPERATOR`], `active`, `version`, `created_at`, `created_by`, `updated_at`).
- `invitations`: Single-use 72h email invitations (`id`, `tenant_id`, `email`, `role` [`OFFICE` | `SUPERVISOR`], `token_hash`, `expires_at`, `used_at`, `accepted_by`, `created_at`, `created_by`).
- `audit_logs`: Immutable security/admin audit trail (`id`, `tenant_id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `before`, `after`, `request_id`, `created_at`, `created_by`).
- `number_sequences`: Per-tenant document numbering (`id`, `tenant_id`, `doc_type`, `prefix`, `next_value`, `padding`, `created_at`, `created_by`, `updated_at`).

## 2. Phase 1 Entity-Relationship Diagram

```mermaid
erDiagram
  users ||--o{ sessions : "has"
  users ||--o{ accounts : "has"
  users ||--o{ memberships : "belongs to"
  tenants ||--o{ memberships : "has"
  tenants ||--o{ invitations : "issues"
  tenants ||--o{ audit_logs : "records"
  tenants ||--o{ number_sequences : "owns"
  users ||--o{ audit_logs : "actors"
```

## 3. PostgreSQL Database Roles

- **`migrator`**: Owns tables, runs Prisma migrations and RLS DDL. Never used by the NestJS runtime.
- **`app`**: Runtime application role (`NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`, non-owner). Granted `SELECT, INSERT, UPDATE, DELETE` on application tables (and `SELECT, INSERT` only on `audit_logs` where immutability is desired).

## 4. Row-Level Security (RLS) Policy Design

Every tenant-scoped table enables and forces RLS:
```sql
ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <table> FORCE ROW LEVEL SECURITY;
```

### Standard Tenant Policy (`invitations`, `audit_logs`, `number_sequences`)
```sql
CREATE POLICY tenant_isolation_select ON <table>
  FOR SELECT USING (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );

CREATE POLICY tenant_isolation_insert ON <table>
  FOR INSERT WITH CHECK (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );

CREATE POLICY tenant_isolation_update ON <table>
  FOR UPDATE USING (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  ) WITH CHECK (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );

CREATE POLICY tenant_isolation_delete ON <table>
  FOR DELETE USING (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );
```

### `memberships` Policy (Supports Pre-Tenant Login & Tenant Switching)
`memberships` allows `SELECT` when EITHER:
1. `tenant_id` matches `app.tenant_id` (normal tenant-scoped operations), OR
2. `user_id` matches `app.user_id` AND `app.tenant_id` is unset/empty (so login and `select-tenant` can discover a user's active workshops before `app.tenant_id` is bound).

`INSERT`, `UPDATE`, and `DELETE` on `memberships` strictly require `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid`.

### Empty / Missing Context Behavior
When `app.tenant_id` is unset or `''`, `NULLIF(current_setting('app.tenant_id', true), '')::uuid` evaluates to `NULL`. Since `tenant_id = NULL` is never true in SQL, **queries without tenant context return zero rows** and writes fail RLS checks.
