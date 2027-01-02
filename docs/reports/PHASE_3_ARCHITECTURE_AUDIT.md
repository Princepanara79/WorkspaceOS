# WorkshopOS — Phase 3 Architecture Audit

- **Date:** 2027-01-02
- **Baseline:** Phase 2 verified (`38a4c09`)

## 1. Existing Reusable Components
- **Tenancy & RLS:** `PrismaService.runInTenantContext(tenantId, userId, fn)` setting `app.tenant_id` / `app.user_id` via `set_config(..., true)`.
- **Auth & RBAC:** `AuthContextGuard`, `@Roles(...)`, `@CurrentAuth()`, `UsersModule`, Better Auth sessions.
- **Audit & Sequences:** `AuditService.logInTx(tx, ...)` (append-only `audit_logs`), `number_sequences` (`JOB_CARD` -> `JC-` already seeded on workshop registration).
- **Exact Decimals:** `backend/src/common/decimal.ts` (`BigInt` scaled arithmetic for `NUMERIC(14,4)` and `NUMERIC(14,2)`).
- **Dispatch Hook:** `DispatchVerificationService.getVerifiedDispatchableQty(tx, tenantId, orderLineId)` and `OrdersService.projectLine(...)` quantity fields (`plannedQty`, `grossProducedQty`, `rejectedQty`, `acceptedGoodQty`, `dispatchedQty`, `remainingQty`).

## 2. Phase 3 Schema Additions (Tenant-Scoped, Forced RLS)
1. `machines`: Workshop machine registry (`code`, `name`, `machine_type`, `hourly_rate`, `rate_includes_labour`, `status`, `notes`, `version`). `hourly_rate` is redacted for `SUPERVISOR` and `OPERATOR`.
2. `job_cards`: Issued from confirmed `order_lines` with immutable part/drawing snapshots, `planned_qty`, `status`, and `FOR UPDATE` sequence numbering (`JC-0001`).
3. `job_card_operations`: Sequential routing steps per job card (`sequence_number`, `operation_name`, `operation_type`, `machine_id`, `assigned_user_id`, `planned_setup_minutes`, `planned_cycle_minutes`, `status`).
4. `operation_assignment_history`: Immutable log of machine/operator reassignments.
5. `production_logs`: Append-only production events with `client_update_id` (`UNIQUE (tenant_id, client_update_id)`), `payload_hash`, `is_rework_completion`, and `is_reversed`.
6. `production_log_reversals`: Compensating reversal records (`UNIQUE (tenant_id, original_log_id)`).
7. `inspection_records`: Supervisor/inspector quality verification (`inspected_qty`, `accepted_qty`, `rejected_qty`, `rework_qty`, `is_verified`, `inspector_id`, `verified_by`).

## 3. Quantity & Dispatch Integration Rules
- **No double-counting:** Rework completions (`is_rework_completion = true`) do not add to `gross_produced_qty`; reversed logs (`is_reversed = true`) are excluded from all totals.
- **Authoritative dispatchable quantity:** For an `order_line`, `verified_good_qty` is the sum of `accepted_qty` on verified `inspection_records` for the **final non-cancelled operation** of each non-cancelled `job_card` on that line.
- **Fail closed:** `DispatchVerificationService.getVerifiedDispatchableQty` returns `null` when no verified inspection records exist, preserving `409 DISPATCH_QUANTITY_NOT_VERIFIED` on unverified outward challans.
- **Inventory boundary:** Inward challans remain receipt-only; no stock ledger is fabricated in Phase 3.

## 4. Security & RBAC
- All 7 new tables enforce `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, composite `(tenant_id, x_id)` foreign keys, and `app_user` grants.
- `OPERATOR` can view only their assigned operations/job cards, submit production logs for themselves, and never see commercial rates or machine hourly rates.
- `SUPERVISOR` can assign operations, record/inspect/verify/reverse production, and never sees machine `hourly_rate` or order financial values.
