-- Phase 3: Machines, Job Cards, Operation Routing, Production Logs & Inspection

CREATE TYPE "MachineStatus" AS ENUM ('active', 'maintenance', 'retired');
CREATE TYPE "JobCardPriority" AS ENUM ('low', 'normal', 'high', 'urgent');
CREATE TYPE "ProductionStatus" AS ENUM (
  'not_started',
  'in_progress',
  'partially_completed',
  'awaiting_inspection',
  'rework_required',
  'completed',
  'on_hold',
  'cancelled'
);
CREATE TYPE "InspectionResult" AS ENUM ('approved', 'partial', 'rework', 'rejected');

CREATE TABLE "machines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "machine_type" TEXT NOT NULL,
  "hourly_rate" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "rate_includes_labour" BOOLEAN NOT NULL DEFAULT false,
  "status" "MachineStatus" NOT NULL DEFAULT 'active',
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "machines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "machines_hourly_rate_non_negative" CHECK ("hourly_rate" >= 0)
);

CREATE TABLE "job_cards" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "job_card_number" TEXT NOT NULL,
  "order_id" UUID NOT NULL,
  "order_line_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "part_id" UUID NOT NULL,
  "part_revision_id" UUID,
  "part_number_snapshot" TEXT NOT NULL,
  "part_name_snapshot" TEXT NOT NULL,
  "drawing_revision_snapshot" TEXT,
  "unit_snapshot" "PartUnit" NOT NULL,
  "planned_qty" DECIMAL(14,4) NOT NULL,
  "planned_start_date" TIMESTAMPTZ(6),
  "target_completion_date" TIMESTAMPTZ(6),
  "priority" "JobCardPriority" NOT NULL DEFAULT 'normal',
  "status" "ProductionStatus" NOT NULL DEFAULT 'not_started',
  "notes" TEXT,
  "cancellation_reason" TEXT,
  "cancelled_at" TIMESTAMPTZ(6),
  "cancelled_by" UUID,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  CONSTRAINT "job_cards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "job_cards_planned_qty_positive" CHECK ("planned_qty" > 0)
);

CREATE TABLE "job_card_operations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "job_card_id" UUID NOT NULL,
  "sequence_number" INTEGER NOT NULL,
  "operation_name" TEXT NOT NULL,
  "operation_type" TEXT NOT NULL,
  "instructions" TEXT,
  "machine_id" UUID,
  "assigned_user_id" UUID,
  "planned_qty" DECIMAL(14,4) NOT NULL,
  "planned_setup_minutes" INTEGER NOT NULL DEFAULT 0,
  "planned_cycle_minutes" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "planned_start" TIMESTAMPTZ(6),
  "planned_completion" TIMESTAMPTZ(6),
  "actual_start" TIMESTAMPTZ(6),
  "actual_completion" TIMESTAMPTZ(6),
  "status" "ProductionStatus" NOT NULL DEFAULT 'not_started',
  "notes" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  CONSTRAINT "job_card_operations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "job_card_operations_planned_qty_positive" CHECK ("planned_qty" > 0)
);

CREATE TABLE "operation_assignment_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "operation_id" UUID NOT NULL,
  "previous_machine_id" UUID,
  "new_machine_id" UUID,
  "previous_user_id" UUID,
  "new_user_id" UUID,
  "reason" TEXT,
  "changed_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "operation_assignment_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "production_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "job_card_id" UUID NOT NULL,
  "operation_id" UUID NOT NULL,
  "machine_id" UUID,
  "operator_id" UUID NOT NULL,
  "gross_produced_qty" DECIMAL(14,4) NOT NULL,
  "rejected_qty" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "rework_qty" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "is_rework_completion" BOOLEAN NOT NULL DEFAULT false,
  "rework_source_log_id" UUID,
  "produced_at" TIMESTAMPTZ(6) NOT NULL,
  "shift" TEXT,
  "downtime_minutes" INTEGER NOT NULL DEFAULT 0,
  "downtime_reason" TEXT,
  "notes" TEXT,
  "client_update_id" TEXT NOT NULL,
  "payload_hash" TEXT NOT NULL,
  "is_reversed" BOOLEAN NOT NULL DEFAULT false,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "production_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "production_logs_non_negative_qtys" CHECK (
    "gross_produced_qty" >= 0 AND "rejected_qty" >= 0 AND "rework_qty" >= 0
  )
);

CREATE TABLE "production_log_reversals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "original_log_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "reversed_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "production_log_reversals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "inspection_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "production_log_id" UUID NOT NULL,
  "job_card_id" UUID NOT NULL,
  "operation_id" UUID NOT NULL,
  "inspected_qty" DECIMAL(14,4) NOT NULL,
  "accepted_qty" DECIMAL(14,4) NOT NULL,
  "rejected_qty" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "rework_qty" DECIMAL(14,4) NOT NULL DEFAULT 0,
  "result" "InspectionResult" NOT NULL,
  "is_verified" BOOLEAN NOT NULL DEFAULT false,
  "inspector_id" UUID NOT NULL,
  "inspected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verified_by" UUID,
  "verified_at" TIMESTAMPTZ(6),
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inspection_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inspection_records_qty_bounds" CHECK (
    "inspected_qty" > 0
    AND "accepted_qty" >= 0
    AND "rejected_qty" >= 0
    AND "rework_qty" >= 0
    AND ("accepted_qty" + "rejected_qty" + "rework_qty") <= "inspected_qty"
  )
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "machines_tenant_id_id_key" ON "machines"("tenant_id", "id");
CREATE UNIQUE INDEX "machines_tenant_id_code_key" ON "machines"("tenant_id", "code");
CREATE INDEX "machines_tenant_id_status_idx" ON "machines"("tenant_id", "status");

CREATE UNIQUE INDEX "job_cards_tenant_id_id_key" ON "job_cards"("tenant_id", "id");
CREATE UNIQUE INDEX "job_cards_tenant_id_job_card_number_key" ON "job_cards"("tenant_id", "job_card_number");
CREATE INDEX "job_cards_tenant_id_order_line_id_idx" ON "job_cards"("tenant_id", "order_line_id");
CREATE INDEX "job_cards_tenant_id_status_target_completion_date_idx" ON "job_cards"("tenant_id", "status", "target_completion_date");

CREATE UNIQUE INDEX "job_card_operations_tenant_id_id_key" ON "job_card_operations"("tenant_id", "id");
CREATE UNIQUE INDEX "job_card_operations_tenant_id_job_card_id_sequence_number_key" ON "job_card_operations"("tenant_id", "job_card_id", "sequence_number");
CREATE INDEX "job_card_operations_tenant_id_assigned_user_id_status_idx" ON "job_card_operations"("tenant_id", "assigned_user_id", "status");
CREATE INDEX "job_card_operations_tenant_id_machine_id_status_idx" ON "job_card_operations"("tenant_id", "machine_id", "status");

CREATE UNIQUE INDEX "operation_assignment_history_tenant_id_id_key" ON "operation_assignment_history"("tenant_id", "id");
CREATE INDEX "operation_assignment_history_tenant_id_operation_id_idx" ON "operation_assignment_history"("tenant_id", "operation_id");

CREATE UNIQUE INDEX "production_logs_tenant_id_id_key" ON "production_logs"("tenant_id", "id");
CREATE UNIQUE INDEX "production_logs_tenant_id_client_update_id_key" ON "production_logs"("tenant_id", "client_update_id");
CREATE INDEX "production_logs_tenant_id_job_card_id_operation_id_idx" ON "production_logs"("tenant_id", "job_card_id", "operation_id");
CREATE INDEX "production_logs_tenant_id_operator_id_produced_at_idx" ON "production_logs"("tenant_id", "operator_id", "produced_at");

CREATE UNIQUE INDEX "production_log_reversals_tenant_id_id_key" ON "production_log_reversals"("tenant_id", "id");
CREATE UNIQUE INDEX "production_log_reversals_tenant_id_original_log_id_key" ON "production_log_reversals"("tenant_id", "original_log_id");

CREATE UNIQUE INDEX "inspection_records_tenant_id_id_key" ON "inspection_records"("tenant_id", "id");
CREATE INDEX "inspection_records_tenant_id_production_log_id_idx" ON "inspection_records"("tenant_id", "production_log_id");
CREATE INDEX "inspection_records_tenant_id_job_card_id_operation_id_is_verified_idx" ON "inspection_records"("tenant_id", "job_card_id", "operation_id", "is_verified");

-- Composite Tenant-Safe Foreign Keys
ALTER TABLE "machines" ADD CONSTRAINT "machines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "job_cards" ADD CONSTRAINT "job_cards_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_cards" ADD CONSTRAINT "job_cards_tenant_id_order_line_id_fkey" FOREIGN KEY ("tenant_id", "order_line_id") REFERENCES "order_lines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "job_card_operations" ADD CONSTRAINT "job_card_operations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_card_operations" ADD CONSTRAINT "job_card_operations_tenant_id_job_card_id_fkey" FOREIGN KEY ("tenant_id", "job_card_id") REFERENCES "job_cards"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_card_operations" ADD CONSTRAINT "job_card_operations_tenant_id_machine_id_fkey" FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "machines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "operation_assignment_history" ADD CONSTRAINT "operation_assignment_history_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "operation_assignment_history" ADD CONSTRAINT "operation_assignment_history_tenant_id_operation_id_fkey" FOREIGN KEY ("tenant_id", "operation_id") REFERENCES "job_card_operations"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "production_logs" ADD CONSTRAINT "production_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "production_logs" ADD CONSTRAINT "production_logs_tenant_id_job_card_id_fkey" FOREIGN KEY ("tenant_id", "job_card_id") REFERENCES "job_cards"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production_logs" ADD CONSTRAINT "production_logs_tenant_id_operation_id_fkey" FOREIGN KEY ("tenant_id", "operation_id") REFERENCES "job_card_operations"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "production_logs" ADD CONSTRAINT "production_logs_tenant_id_machine_id_fkey" FOREIGN KEY ("tenant_id", "machine_id") REFERENCES "machines"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "production_log_reversals" ADD CONSTRAINT "production_log_reversals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "production_log_reversals" ADD CONSTRAINT "production_log_reversals_tenant_id_original_log_id_fkey" FOREIGN KEY ("tenant_id", "original_log_id") REFERENCES "production_logs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_tenant_id_production_log_id_fkey" FOREIGN KEY ("tenant_id", "production_log_id") REFERENCES "production_logs"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_tenant_id_job_card_id_fkey" FOREIGN KEY ("tenant_id", "job_card_id") REFERENCES "job_cards"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_tenant_id_operation_id_fkey" FOREIGN KEY ("tenant_id", "operation_id") REFERENCES "job_card_operations"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Role Grants & Forced Row-Level Security
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      "machines", "job_cards", "job_card_operations",
      "production_logs", "inspection_records"
    TO app_user;
    GRANT SELECT, INSERT ON
      "operation_assignment_history", "production_log_reversals"
    TO app_user;
  END IF;
END
$$;

ALTER TABLE "machines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "machines" FORCE ROW LEVEL SECURITY;
CREATE POLICY "machines_tenant_isolation" ON "machines"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "job_cards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_cards" FORCE ROW LEVEL SECURITY;
CREATE POLICY "job_cards_tenant_isolation" ON "job_cards"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "job_card_operations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_card_operations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "job_card_operations_tenant_isolation" ON "job_card_operations"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "operation_assignment_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operation_assignment_history" FORCE ROW LEVEL SECURITY;
CREATE POLICY "operation_assignment_history_tenant_isolation" ON "operation_assignment_history"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "production_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "production_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "production_logs_tenant_isolation" ON "production_logs"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "production_log_reversals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "production_log_reversals" FORCE ROW LEVEL SECURITY;
CREATE POLICY "production_log_reversals_tenant_isolation" ON "production_log_reversals"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "inspection_records" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inspection_records" FORCE ROW LEVEL SECURITY;
CREATE POLICY "inspection_records_tenant_isolation" ON "inspection_records"
  FOR ALL USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
