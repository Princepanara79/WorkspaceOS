-- Phase 2: Commercial Workflow (Customers, Parts, Orders, Challans)

CREATE TYPE "PartUnit" AS ENUM ('pcs', 'kg', 'meter', 'set', 'lot');
CREATE TYPE "OrderStatus" AS ENUM ('draft', 'confirmed', 'in_production', 'ready_to_dispatch', 'partially_dispatched', 'dispatched', 'cancelled');
CREATE TYPE "ChallanDirection" AS ENUM ('inward', 'outward');
CREATE TYPE "ChallanStatus" AS ENUM ('draft', 'posted', 'reversed');

CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legal_name" TEXT,
    "gstin" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "billing_address" TEXT,
    "shipping_address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "pincode" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    CONSTRAINT "customer_contacts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "parts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "part_number" TEXT NOT NULL,
    "part_name" TEXT NOT NULL,
    "description" TEXT,
    "unit" "PartUnit" NOT NULL,
    "material_specification" TEXT,
    "drawing_number" TEXT,
    "current_revision_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    CONSTRAINT "parts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "part_revisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "part_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "revision_label" TEXT NOT NULL,
    "drawing_file_key" TEXT,
    "drawing_file_name" TEXT,
    "drawing_mime_type" TEXT,
    "drawing_size_bytes" INTEGER,
    "drawing_sha256" TEXT,
    "revision_notes" TEXT NOT NULL,
    "effective_date" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    CONSTRAINT "part_revisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "order_number" TEXT NOT NULL,
    "customer_po_number" TEXT,
    "order_date" TIMESTAMPTZ(6) NOT NULL,
    "due_date" TIMESTAMPTZ(6) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "OrderStatus" NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by" UUID,
    "cancellation_reason" TEXT,
    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "order_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "part_id" UUID NOT NULL,
    "part_revision_id" UUID,
    "description_snapshot" TEXT NOT NULL,
    "part_number_snapshot" TEXT NOT NULL,
    "unit_snapshot" "PartUnit" NOT NULL,
    "ordered_qty" DECIMAL(14,4) NOT NULL,
    "unit_rate" DECIMAL(14,2) NOT NULL,
    "line_total" DECIMAL(14,2) NOT NULL,
    "due_date" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_lines_ordered_qty_positive" CHECK ("ordered_qty" > 0),
    CONSTRAINT "order_lines_unit_rate_non_negative" CHECK ("unit_rate" >= 0)
);

CREATE TABLE "challans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "direction" "ChallanDirection" NOT NULL,
    "challan_number" TEXT NOT NULL,
    "challan_date" TIMESTAMPTZ(6) NOT NULL,
    "customer_id" UUID NOT NULL,
    "order_id" UUID,
    "external_ref" TEXT,
    "vehicle_no" TEXT,
    "status" "ChallanStatus" NOT NULL DEFAULT 'draft',
    "acknowledged_by" TEXT,
    "notes" TEXT,
    "reverses_challan_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "posted_at" TIMESTAMPTZ(6),
    "posted_by" UUID,
    "reversed_at" TIMESTAMPTZ(6),
    "reversed_by" UUID,
    "reversal_reason" TEXT,
    CONSTRAINT "challans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "challan_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "challan_id" UUID NOT NULL,
    "order_line_id" UUID,
    "part_id" UUID NOT NULL,
    "description_snapshot" TEXT NOT NULL,
    "part_number_snapshot" TEXT NOT NULL,
    "unit_snapshot" "PartUnit" NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "challan_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "challan_lines_quantity_positive" CHECK ("quantity" > 0)
);

-- Unique & Search Indexes
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "customers"("tenant_id", "id");
CREATE UNIQUE INDEX "customers_tenant_id_customer_code_key" ON "customers"("tenant_id", "customer_code");
CREATE INDEX "customers_tenant_id_is_active_name_idx" ON "customers"("tenant_id", "is_active", "name");
CREATE INDEX "customers_tenant_id_phone_idx" ON "customers"("tenant_id", "phone");

CREATE UNIQUE INDEX "customer_contacts_tenant_id_id_key" ON "customer_contacts"("tenant_id", "id");
CREATE INDEX "customer_contacts_tenant_id_customer_id_idx" ON "customer_contacts"("tenant_id", "customer_id");

CREATE UNIQUE INDEX "parts_tenant_id_id_key" ON "parts"("tenant_id", "id");
CREATE UNIQUE INDEX "parts_tenant_id_customer_id_part_number_key" ON "parts"("tenant_id", "customer_id", "part_number");
CREATE INDEX "parts_tenant_id_is_active_part_name_idx" ON "parts"("tenant_id", "is_active", "part_name");

CREATE UNIQUE INDEX "part_revisions_tenant_id_id_key" ON "part_revisions"("tenant_id", "id");
CREATE UNIQUE INDEX "part_revisions_tenant_id_part_id_revision_number_key" ON "part_revisions"("tenant_id", "part_id", "revision_number");
CREATE INDEX "part_revisions_tenant_id_part_id_idx" ON "part_revisions"("tenant_id", "part_id");

CREATE UNIQUE INDEX "orders_tenant_id_id_key" ON "orders"("tenant_id", "id");
CREATE UNIQUE INDEX "orders_tenant_id_order_number_key" ON "orders"("tenant_id", "order_number");
CREATE INDEX "orders_tenant_id_status_due_date_idx" ON "orders"("tenant_id", "status", "due_date");
CREATE INDEX "orders_tenant_id_customer_id_idx" ON "orders"("tenant_id", "customer_id");

CREATE UNIQUE INDEX "order_lines_tenant_id_id_key" ON "order_lines"("tenant_id", "id");
CREATE INDEX "order_lines_tenant_id_order_id_idx" ON "order_lines"("tenant_id", "order_id");
CREATE INDEX "order_lines_tenant_id_part_id_idx" ON "order_lines"("tenant_id", "part_id");

CREATE UNIQUE INDEX "challans_tenant_id_id_key" ON "challans"("tenant_id", "id");
CREATE UNIQUE INDEX "challans_tenant_id_direction_challan_number_key" ON "challans"("tenant_id", "direction", "challan_number");
CREATE UNIQUE INDEX "challans_tenant_id_reverses_challan_id_key" ON "challans"("tenant_id", "reverses_challan_id");
CREATE INDEX "challans_tenant_id_direction_status_challan_date_idx" ON "challans"("tenant_id", "direction", "status", "challan_date");
CREATE INDEX "challans_tenant_id_customer_id_idx" ON "challans"("tenant_id", "customer_id");
CREATE INDEX "challans_tenant_id_order_id_idx" ON "challans"("tenant_id", "order_id");

CREATE UNIQUE INDEX "challan_lines_tenant_id_id_key" ON "challan_lines"("tenant_id", "id");
CREATE INDEX "challan_lines_tenant_id_challan_id_idx" ON "challan_lines"("tenant_id", "challan_id");
CREATE INDEX "challan_lines_tenant_id_order_line_id_idx" ON "challan_lines"("tenant_id", "order_line_id");

-- Composite Tenant-Safe Foreign Keys
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "parts" ADD CONSTRAINT "parts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "parts" ADD CONSTRAINT "parts_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "part_revisions" ADD CONSTRAINT "part_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "part_revisions" ADD CONSTRAINT "part_revisions_tenant_id_part_id_fkey" FOREIGN KEY ("tenant_id", "part_id") REFERENCES "parts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_tenant_id_part_id_fkey" FOREIGN KEY ("tenant_id", "part_id") REFERENCES "parts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_tenant_id_part_revision_id_fkey" FOREIGN KEY ("tenant_id", "part_revision_id") REFERENCES "part_revisions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_reverses_challan_id_fkey" FOREIGN KEY ("tenant_id", "reverses_challan_id") REFERENCES "challans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "challan_lines" ADD CONSTRAINT "challan_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challan_lines" ADD CONSTRAINT "challan_lines_tenant_id_challan_id_fkey" FOREIGN KEY ("tenant_id", "challan_id") REFERENCES "challans"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "challan_lines" ADD CONSTRAINT "challan_lines_tenant_id_order_line_id_fkey" FOREIGN KEY ("tenant_id", "order_line_id") REFERENCES "order_lines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "challan_lines" ADD CONSTRAINT "challan_lines_tenant_id_part_id_fkey" FOREIGN KEY ("tenant_id", "part_id") REFERENCES "parts"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Role Grants & Forced Row-Level Security
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "customers", "customer_contacts", "parts", "part_revisions",
      "orders", "order_lines", "challans", "challan_lines"
    TO app_user;
  END IF;
END
$$;

ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
CREATE POLICY "customers_tenant_isolation" ON "customers"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "customer_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_contacts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "customer_contacts_tenant_isolation" ON "customer_contacts"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "parts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "parts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "parts_tenant_isolation" ON "parts"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "part_revisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "part_revisions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "part_revisions_tenant_isolation" ON "part_revisions"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "orders" FORCE ROW LEVEL SECURITY;
CREATE POLICY "orders_tenant_isolation" ON "orders"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "order_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_lines" FORCE ROW LEVEL SECURITY;
CREATE POLICY "order_lines_tenant_isolation" ON "order_lines"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "challans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "challans" FORCE ROW LEVEL SECURITY;
CREATE POLICY "challans_tenant_isolation" ON "challans"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "challan_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "challan_lines" FORCE ROW LEVEL SECURITY;
CREATE POLICY "challan_lines_tenant_isolation" ON "challan_lines"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
