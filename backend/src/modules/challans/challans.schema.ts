import { z } from 'zod';
import { parseScaled } from '../../common/decimal';

const positiveQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseScaled(v, 4) > 0n, {
    message: 'Quantity must be greater than 0 (max 4 decimals)',
  });

export const challanLineInputSchema = z
  .object({
    partId: z.string().uuid(),
    orderLineId: z.string().uuid().optional().nullable(),
    quantity: positiveQtySchema,
    notes: z.string().trim().max(400).optional().nullable(),
  })
  .strict();

export type ChallanLineInputDto = z.infer<typeof challanLineInputSchema>;

export const createChallanSchema = z
  .object({
    direction: z.enum(['inward', 'outward']),
    challanDate: z.string().datetime(),
    customerId: z.string().uuid(),
    orderId: z.string().uuid().optional().nullable(),
    externalRef: z.string().trim().max(100).optional().nullable(),
    vehicleNo: z.string().trim().max(40).optional().nullable(),
    acknowledgedBy: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
    lines: z.array(challanLineInputSchema).min(1, 'At least one challan line is required'),
  })
  .strict();

export type CreateChallanDto = z.infer<typeof createChallanSchema>;

export const updateChallanSchema = z
  .object({
    challanDate: z.string().datetime().optional(),
    orderId: z.string().uuid().optional().nullable(),
    externalRef: z.string().trim().max(100).optional().nullable(),
    vehicleNo: z.string().trim().max(40).optional().nullable(),
    acknowledgedBy: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
    lines: z.array(challanLineInputSchema).min(1).optional(),
    version: z.number().int().positive(),
  })
  .strict();

export type UpdateChallanDto = z.infer<typeof updateChallanSchema>;

export const reverseChallanSchema = z
  .object({
    reason: z.string().trim().min(3, 'Reversal reason is required').max(400),
  })
  .strict();

export type ReverseChallanDto = z.infer<typeof reverseChallanSchema>;

export const listChallansQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    direction: z.enum(['inward', 'outward', 'all']).default('all'),
    status: z.enum(['draft', 'posted', 'reversed', 'all']).default('all'),
    customerId: z.string().uuid().optional(),
    orderId: z.string().uuid().optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type ListChallansQuery = z.infer<typeof listChallansQuerySchema>;
