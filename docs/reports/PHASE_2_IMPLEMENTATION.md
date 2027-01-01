# WorkshopOS — Phase 2 Implementation Report

- **Date:** 2027-01-01
- **Phase:** 2 — Commercial Workflow (Customers, Parts, Orders & Challans)

## 1. Features Implemented
- **Customers (`backend/src/modules/customers/`, `/customers`, `/customers/[id]`):** Customer directory with GSTIN/phone/pincode validation, search by name/code/phone/contact, active/archived filtering, pagination, archive/restore, multi-contact management, and `SUPERVISOR` restricted projection.
- **Parts & Revisions (`backend/src/modules/parts/`, `/parts`, `/parts/[id]`):** Customer-scoped part registry (`pcs`, `kg`, `meter`, `set`, `lot`), immutable revision history, private local drawing storage (`DrawingStorageService`) with magic-byte validation (PDF/PNG/JPEG, 10 MB max, SHA-256) and authorized streaming download.
- **Orders & Order Lines (`backend/src/modules/orders/`, `/orders`, `/orders/new`, `/orders/[id]`):** Multi-line orders with immutable part snapshots, server-side `BigInt` decimal arithmetic (`decimal.ts`), concurrency-safe `ORDER` sequence numbering (`FOR UPDATE`), `draft -> confirmed` & `cancelled` transitions (blocked if posted outward challan exists), late/at-risk classification in tenant timezone, and `SUPERVISOR` financial redaction.
- **Challans (`backend/src/modules/challans/`, `/challans`, `/challans/new`, `/challans/[id]`):** Separate inward (`CH-IN-`) and outward (`CH-OUT-`) sequence numbering, inward receipt posting & auditable reversal, outward draft + `DISPATCH_QUANTITY_NOT_VERIFIED` posting guard (`DispatchVerificationService`), and A4 printable delivery challan with `"Operational Delivery Challan — Not a GST Tax Invoice"`.

## 2. Database Tables & Migrations
- `backend/prisma/migrations/20270101000000_phase2_commercial/migration.sql`
- Tables (all tenant-scoped with `UNIQUE (tenant_id, id)`, composite `(tenant_id, x_id)` FKs, `ENABLE` + `FORCE ROW LEVEL SECURITY`, and `app_user` grants):
  - `customers`, `customer_contacts`, `parts`, `part_revisions`, `orders`, `order_lines`, `challans`, `challan_lines`.

## 3. API Endpoints (`/api/v1`)
- `GET|POST /customers`, `GET|PATCH /customers/:id`, `POST /customers/:id/archive|restore`, `POST /customers/:id/contacts`, `PATCH|DELETE /customers/:id/contacts/:contactId`
- `GET|POST /parts`, `GET|PATCH /parts/:id`, `POST /parts/:id/archive`, `GET|POST /parts/:id/revisions`, `GET /parts/:id/revisions/:revisionId`, `GET /parts/:id/revisions/:revisionId/drawing`
- `GET|POST /orders`, `GET|PATCH /orders/:id`, `POST /orders/:id/confirm|cancel`, `GET|POST /orders/:id/lines`, `PATCH|DELETE /orders/:id/lines/:lineId`
- `GET|POST /challans`, `GET|PATCH /challans/:id`, `POST /challans/:id/post|reverse`, `GET /challans/:id/print`

## 4. Known Limitations
- Outward challan posting fails closed with `DISPATCH_QUANTITY_NOT_VERIFIED` until Phase 3/4 production tracking supplies verified good quantities.
- Inward challan posting records the receipt document only; stock balance ledger updates are deferred to Phase 3.
