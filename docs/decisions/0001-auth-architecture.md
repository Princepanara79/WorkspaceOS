# ADR-0001: Authentication Architecture (Better Auth + NestJS)

- **Status:** Accepted
- **Date:** 2026-12-31
- **Phase:** Phase 1 — Foundation & Security

## Context

WorkshopOS requires:
- Email + password login (owners, office, supervisors) and username + password login (shop-floor operators).
- Argon2id password hashing with a minimum 10-character password policy.
- HTTP-only, `SameSite=Lax` (`Secure` in production) cookie sessions.
- CSRF protection on state-changing requests.
- Rate limiting on authentication endpoints.
- Immediate session invalidation on user/membership deactivation and password reset.
- Multi-workshop membership (`OWNER`, `OFFICE`, `SUPERVISOR`, `OPERATOR`) with safe tenant selection after authentication.

## Evaluation: Better Auth vs Custom Auth

| Criterion | Better Auth (`1.7.32`) | Custom Session Auth |
| --- | --- | --- |
| Protocol maturity | Maintained library with built-in signed HTTP-only cookies, token rotation, CSRF/Origin checks, password reset, and `username` plugin | High risk of subtle security bugs |
| Argon2id support | Built-in `emailAndPassword.password.hash` and `verify` hooks | Manual wiring |
| Prisma + PostgreSQL | Official `prismaAdapter(prisma, { provider: 'postgresql' })` | Manual queries |
| NestJS integration | Cleanly mounted via `better-auth/node` (`toNodeHandler`) on `/api/v1/auth/*` without needing fragile third-party NestJS wrappers | Native NestJS controllers |

## Decision

Use **Better Auth (`1.7.32`)** with:
1. **`prismaAdapter`** backed by PostgreSQL (`users`, `sessions`, `accounts`, `verifications`).
2. **Custom `argon2` (`Argon2id`)** password hashing and verification via Better Auth's `emailAndPassword.password` configuration, plus a minimum 10-character password validator.
3. **`username` plugin** (`better-auth/plugins`) so shop-floor operators can sign in with `username` + password without requiring an email address.
4. **NestJS Auth Bridge & Tenant Context Guard**:
   - Better Auth handles `/api/v1/auth/sign-in/*`, `/api/v1/auth/sign-out`, `/api/v1/auth/get-session`, `/api/v1/auth/request-password-reset`, `/api/v1/auth/reset-password`, etc.
   - Custom transactional NestJS endpoints handle:
     - `POST /api/v1/auth/register-owner`: validates input with Zod, creates user + Argon2id credential account, creates `tenants` row, creates `OWNER` `memberships` row, seeds `number_sequences`, writes `audit_logs`, and creates a Better Auth session with `activeTenantId` in one atomic transaction.
     - `POST /api/v1/auth/select-tenant`: verifies the user has an active `memberships` row for the requested `tenantId` and updates `sessions.activeTenantId`.
     - `POST /api/v1/auth/change-password`: allows operators with `mustChangePassword = true` (or any authenticated user) to update their password and clears `mustChangePassword`.
   - Every protected tenant endpoint runs `SessionGuard` + `TenantContextGuard` + `RolesGuard`:
     - Reads the Better Auth session cookie via `auth.api.getSession({ headers })`.
     - Verifies `user.active === true` and `user.mustChangePassword === false` (except on `/auth/change-password` and `/auth/logout`).
     - Resolves `activeTenantId` from `session.activeTenantId` (or auto-selects if the user has exactly one active membership).
     - Verifies an active `memberships` row exists for `(userId, tenantId)`.
     - Opens a Prisma transaction via `TenantDatabaseService.runInTenantContext(tenantId, userId, fn)` which sets `app.tenant_id` and `app.user_id` using `set_config(..., true)`.
5. **CSRF Protection**:
   - Same-origin `/api` proxy from Next.js + `SameSite=Lax` HTTP-only cookies.
   - Double-submit / custom-header + Origin/Referer verification middleware on all state-changing (`POST`, `PUT`, `PATCH`, `DELETE`) requests: requires either a matching `Origin`/`Referer` and a non-empty `X-CSRF-Token` matching the `wos_csrf` cookie (issued on session/CSRF endpoint).

## Consequences & Trade-offs

- Global auth tables (`users`, `sessions`, `accounts`, `verifications`) are **not** tenant-RLS-scoped because authentication happens before tenant resolution and users may belong to multiple workshops.
- NestJS disables the global body parser only for the Better Auth handler path (or mounts Better Auth before `express.json()`), keeping standard NestJS JSON parsing and Zod validation for all `/api/v1/*` routes.
