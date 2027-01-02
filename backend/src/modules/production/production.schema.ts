import { z } from 'zod';
import { parseScaled } from '../../common/decimal';

const nonNegativeQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseScaled(v, 4) >= 0n, {
    message: 'Quantity must be >= 0 (max 4 decimals)',
  });

const positiveQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseScaled(v, 4) > 0n, {
    message: 'Quantity must be > 0 (max 4 decimals)',
  });

export const createProductionLogSchema = z
  .object({
    machineId: z.string().uuid().optional().nullable(),
    operatorId: z.string().uuid().optional(),
    grossProducedQty: nonNegativeQtySchema,
    rejectedQty: nonNegativeQtySchema.default('0.0000'),
    reworkQty: nonNegativeQtySchema.default('0.0000'),
    isReworkCompletion: z.boolean().default(false),
    reworkSourceLogId: z.string().uuid().optional().nullable(),
    producedAt: z.string().datetime().optional(),
    shift: z.string().trim().max(40).optional().nullable(),
    downtimeMinutes: z.number().int().min(0).default(0),
    downtimeReason: z.string().trim().max(300).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    clientUpdateId: z.string().trim().min(8).max(120),
  })
  .strict()
  .refine(
    (d) =>
      parseScaled(d.grossProducedQty, 4) > 0n ||
      parseScaled(d.rejectedQty, 4) > 0n ||
      parseScaled(d.reworkQty, 4) > 0n,
    { message: 'At least one quantity (gross, rejected, or rework) must be > 0' },
  );

export type CreateProductionLogDto = z.infer<typeof createProductionLogSchema>;

export const reverseProductionLogSchema = z
  .object({
    reason: z.string().trim().min(3).max(400),
  })
  .strict();

export type ReverseProductionLogDto = z.infer<typeof reverseProductionLogSchema>;

export const inspectProductionLogSchema = z
  .object({
    inspectedQty: positiveQtySchema,
    acceptedQty: nonNegativeQtySchema,
    rejectedQty: nonNegativeQtySchema.default('0.0000'),
    reworkQty: nonNegativeQtySchema.default('0.0000'),
    result: z.enum(['approved', 'partial', 'rework', 'rejected']),
    notes: z.string().trim().max(500).optional().nullable(),
    verifyImmediately: z.boolean().default(false),
  })
  .strict();

export type InspectProductionLogDto = z.infer<typeof inspectProductionLogSchema>;

export const listProductionLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    jobCardId: z.string().uuid().optional(),
    operationId: z.string().uuid().optional(),
    includeReversed: z.enum(['true', 'false']).default('false'),
  })
  .strict();

export type ListProductionLogsQuery = z.infer<typeof listProductionLogsQuerySchema>;
