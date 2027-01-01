# ADR-0003: Phase 2 Commercial Workflow Architecture

- **Status:** Accepted
- **Date:** 2027-01-01
- **Phase:** Phase 2 — Customers, Parts, Orders & Challans

## 1. Decimal & Monetary Arithmetic
- All quantities use `NUMERIC(14,4)` and all rates/totals use `NUMERIC(14,2)` in PostgreSQL, serialized as decimal strings in JSON.
- Server-side calculations (`ordered_qty × unit_rate`, line sums, dispatched sums) use exact `BigInt` scaled integer arithmetic in `backend/src/common/decimal.ts` — never IEEE-754 JavaScript `number` floats.

## 2. Composite Tenant-Safe Foreign Keys & Forced RLS
- Every Phase 2 table (`customers`, `customer_contacts`, `parts`, `part_revisions`, `orders`, `order_lines`, `challans`, `challan_lines`) has `tenant_id UUID NOT NULL`, `UNIQUE (tenant_id, id)`, `ENABLE ROW LEVEL SECURITY`, and `FORCE ROW LEVEL SECURITY`.
- Cross-table foreign keys use composite `(tenant_id, <entity>_id)` constraints so PostgreSQL itself rejects any cross-tenant link even before application checks.

## 3. Private Drawing Storage (`part_revisions`)
- Local development uses a private directory (`STORAGE_LOCAL_DIR` / `backend/storage/drawings/<tenantId>/<partId>/<uuid>.<ext>`), never exposed under `public/` or static routes.
- Uploads validate file size (max 10 MB), extension (`.pdf`, `.png`, `.jpg`, `.jpeg`), and actual file magic bytes (`%PDF-`, PNG, JPEG) rather than trusting client `Content-Type`.
- Production deployments should replace `LocalDrawingStorageAdapter` with a private object-storage adapter (e.g., S3/R2/GCS) using the same `DrawingStoragePort` interface.

## 4. Challan Numbering & Outward Dispatch Boundary
- `number_sequences` is locked with `SELECT ... FOR UPDATE` per `(tenant_id, doc_type)` using `ORDER`, `CHALLAN_INWARD` (`CH-IN-`), and `CHALLAN_OUTWARD` (`CH-OUT-`).
- Outward challan posting queries `DispatchVerificationService.getVerifiedDispatchableQty(tx, tenantId, orderLineId)`. In Phase 2 (before Phase 3/4 production logs), this returns `null`, causing `POST /api/v1/challans/:id/post` for outward challans to fail closed with `409 DISPATCH_QUANTITY_NOT_VERIFIED` while allowing drafts and A4 draft print previews.
- Inward challan posting records the customer receipt document and is explicitly documented as a pre-inventory receipt record until Phase 3 adds the `stock_movements` ledger.
