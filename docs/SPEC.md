# WorkshopOS V1: Coding Agent Build Specification

Phases 1–7 and release · 31 December 2026 · Self-contained

## 0. Instructions to the coding agent

- Build WorkshopOS phase by phase, in the order below. Do not start a phase until the previous one’s acceptance tests pass.
- At the start of each phase, show a task plan and wait for approval.
- Finish each feature end to end: migration, API, screen and tests.
- Check current stable library versions in official docs, then pin them.
- Report real test results. Never skip or weaken a test.
- Ask when something is unclear. Do not add features.
- Ask before spending money, deploying to production or deleting data.

**Product:** a multi-tenant web app for small machining and job-work workshops. It shows where each order is, whether it is late and whether each job made money.

**Out of scope:** AI, scheduling optimisation, ML, IoT, accounting, payroll, GST invoicing, full offline sync.

**Defaults (keep easy to change):** INR, `Asia/Kolkata`, at-risk window 3 days, multi-workshop membership supported via `memberships`, English and Gujarati on shop screens.

## 1. Global rules

- **Stack:** two separate projects in one repository, `frontend/` (Next.js, Tailwind) and `backend/` (NestJS REST under `/api/v1`), each with its own `package.json` and pnpm lockfile. PostgreSQL, Prisma, TypeScript strict, Vitest, Playwright, Docker, GitHub Actions. The backend publishes OpenAPI and the frontend generates its API types from it. No Redis or microservices.
- **Web and API:** serve both on one origin by proxying `/api` from Next.js. Use HTTP-only secure cookie sessions and CSRF protection on writes.
- **Data:**
  - Every tenant table has `id` UUID, `tenant_id`, `created_at`, `created_by` and `UNIQUE (tenant_id, id)`.
  - Foreign keys between tenant tables are composite: `(tenant_id, x_id)`.
  - Money is `numeric(14,2)`; quantities and unit costs are `numeric(14,4)`. Never use floating point.
  - Editable records have `version`; a stale update returns `409`.
  - Archive records with history; do not delete them.
- **API:** validate every request with Zod schemas in the backend. Lists take `page`, `pageSize` (25, max 100), `q` and `sort`. Errors are `{ success: false, error: { code, message, fields, requestId } }`. Use `400`, `401`, `403`, `404` (also for another tenant’s record), `409` and `429`.

### Roles

| Area | Owner | Office | Supervisor | Operator |
| --- | --- | --- | --- | --- |
| Users, settings | Manage | None | None | None |
| Customers, orders | Manage | Manage | None | None |
| Parts | Manage | Manage | View | None |
| Machines | Manage | View | Manage, no rates | Names only |
| Challans | Manage | Manage | None | None |
| Job cards, logs | Manage | View | Manage | Assigned only |
| Stock quantities | Manage | Manage | View | None |
| Costs, margin | Manage | None | None | None |

Supervisor job screens show the order number, customer name, part, quantity and due date, never rates. Stock unit costs are visible to owner and office only. Enforce all of this in the API, not only the screen.

## Phase 1: Foundation and security

**Goal:** people can sign in, and workshops cannot see each other’s data.

- **Tables:** `tenants`, `users` (name, email nullable, username nullable), `memberships` (role, active), `invitations` (email, role, token hash, expires, used), auth library tables, `audit_logs` (actor, action, entity, before, after), `number_sequences`.
- **Tasks:**
  1. Monorepo, linting, Docker Compose PostgreSQL, CI running typecheck, lint and tests.
  2. Two database roles: a `migrator` that owns tables, and an `app` role without ownership or `BYPASSRLS`.
  3. Force Row-Level Security on every tenant table. Each request runs in one transaction that calls `set_config('app.tenant_id', $1, true)` and `set_config('app.user_id', $2, true)`.
  4. Give `memberships` a select policy on the user’s own rows, so login works before the tenant is known.
  5. Use a maintained auth library (evaluate Better Auth) with Argon2id. Passwords need 10+ characters. Rate-limit login.
  6. Owner sign-up creates the workshop and membership in one transaction.
  7. Email invitations (single use, 72 hours) for office and supervisors. Owner-created username accounts for operators, with forced password change.
  8. Deactivation and password reset end sessions. The last owner cannot be removed.
  9. Workshop settings: name, address, phone, number prefixes, at-risk days, language.
- **Screens:** `/register`, `/login`, `/reset-password`, `/accept-invite`, `/users`, `/settings`, role-based navigation.
- **API:** `/api/v1/auth/*`, `/api/v1/invitations`, `/api/v1/users`, `/api/v1/workshop`.
- **Accept when:**
  - A new owner signs up and invites each role.
  - With two workshops, A cannot read, change or link to B’s rows.
  - A query without tenant context returns no business rows.
  - Each role gets 403 on forbidden routes.

*(Phases 2–7 and Section 8–9 remain as defined in `WorkshopOS V1 Coding Agent Build Specification.pdf`.)*
