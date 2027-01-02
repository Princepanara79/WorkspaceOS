import { z } from 'zod';
import { parseScaled } from '../../common/decimal';

const positiveQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseScaled(v, 4) > 0n, {
    message: 'Quantity must be greater than 0 (max 4 decimals)',
  });

const nonNegativeDec2Schema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && parseScaled(v, 2) >= 0n, {
    message: 'Value must be >= 0 (max 2 decimals)',
  });

export const createOperationInputSchema = z
  .object({
    sequenceNumber: z.number().int().positive(),
    operationName: z.string().trim().min(2).max(120),
    operationType: z.string().trim().min(2).max(80),
    instructions: z.string().trim().max(1000).optional().nullable(),
    machineId: z.string().uuid().optional().nullable(),
    assignedUserId: z.string().uuid().optional().nullable(),
    plannedQty: positiveQtySchema.optional(),
    plannedSetupMinutes: z.number().int().min(0).default(0),
    plannedCycleMinutes: nonNegativeDec2Schema.default('0.00'),
    plannedStart: z.string().datetime().optional().nullable(),
    plannedCompletion: z.string().datetime().optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export type CreateOperationInputDto = z.infer<typeof createOperationInputSchema>;

export const createJobCardSchema = z
  .object({
    orderLineId: z.string().uuid(),
    plannedQty: positiveQtySchema,
    plannedStartDate: z.string().datetime().optional().nullable(),
    targetCompletionDate: z.string().datetime().optional().nullable(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
    notes: z.string().trim().max(1000).optional().nullable(),
    operations: z.array(createOperationInputSchema).optional(),
  })
  .strict();

export type CreateJobCardDto = z.infer<typeof createJobCardSchema>;

export const updateJobCardSchema = z
  .object({
    plannedStartDate: z.string().datetime().optional().nullable(),
    targetCompletionDate: z.string().datetime().optional().nullable(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    status: z.enum(['on_hold', 'in_progress']).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
    version: z.number().int().positive(),
  })
  .strict();

export type UpdateJobCardDto = z.infer<typeof updateJobCardSchema>;

export const cancelJobCardSchema = z
  .object({
    reason: z.string().trim().min(3).max(400),
  })
  .strict();

export type CancelJobCardDto = z.infer<typeof cancelJobCardSchema>;

export const updateOperationSchema = createOperationInputSchema
  .partial()
  .extend({
    version: z.number().int().positive(),
  })
  .strict();

export type UpdateOperationDto = z.infer<typeof updateOperationSchema>;

export const assignOperationSchema = z
  .object({
    machineId: z.string().uuid().optional().nullable(),
    assignedUserId: z.string().uuid().optional().nullable(),
    reason: z.string().trim().max(300).optional().nullable(),
  })
  .strict();

export type AssignOperationDto = z.infer<typeof assignOperationSchema>;

export const startOperationSchema = z
  .object({
    overrideReason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export type StartOperationDto = z.infer<typeof startOperationSchema>;

export const reopenOperationSchema = z
  .object({
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

export type ReopenOperationDto = z.infer<typeof reopenOperationSchema>;

export const listJobCardsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    status: z
      .enum([
        'not_started',
        'in_progress',
        'partially_completed',
        'awaiting_inspection',
        'rework_required',
        'completed',
        'on_hold',
        'cancelled',
        'all',
      ])
      .default('all'),
    orderId: z.string().uuid().optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type ListJobCardsQuery = z.infer<typeof listJobCardsQuerySchema>;
