import { z } from 'zod';
import { parseScaled } from '../../common/decimal';

const positiveQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && parseScaled(v, 4) > 0n, {
    message: 'Ordered quantity must be greater than 0 (max 4 decimals)',
  });

const nonNegativeRateSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && parseScaled(v, 2) >= 0n, {
    message: 'Unit rate must be >= 0 (max 2 decimals)',
  });

export const orderLineInputSchema = z
  .object({
    partId: z.string().uuid(),
    partRevisionId: z.string().uuid().optional().nullable(),
    orderedQty: positiveQtySchema,
    unitRate: nonNegativeRateSchema,
    dueDate: z.string().datetime().optional().nullable(),
    notes: z.string().trim().max(400).optional().nullable(),
  })
  .strict();

export type OrderLineInputDto = z.infer<typeof orderLineInputSchema>;

export const createOrderSchema = z
  .object({
    customerId: z.string().uuid(),
    customerPoNumber: z.string().trim().max(80).optional().nullable(),
    orderDate: z.string().datetime(),
    dueDate: z.string().datetime(),
    currency: z.literal('INR').default('INR'),
    notes: z.string().trim().max(1000).optional().nullable(),
    lines: z.array(orderLineInputSchema).min(1, 'At least one order line is required'),
  })
  .strict();

export type CreateOrderDto = z.infer<typeof createOrderSchema>;

export const updateOrderSchema = z
  .object({
    customerPoNumber: z.string().trim().max(80).optional().nullable(),
    orderDate: z.string().datetime().optional(),
    dueDate: z.string().datetime().optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
    version: z.number().int().positive(),
  })
  .strict();

export type UpdateOrderDto = z.infer<typeof updateOrderSchema>;

export const updateOrderLineSchema = orderLineInputSchema.omit({ partId: true }).partial().strict();

export type UpdateOrderLineDto = z.infer<typeof updateOrderLineSchema>;

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().min(3, 'Cancellation reason is required').max(400),
  })
  .strict();

export type CancelOrderDto = z.infer<typeof cancelOrderSchema>;

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().max(100).optional(),
    customerId: z.string().uuid().optional(),
    status: z
      .enum([
        'draft',
        'confirmed',
        'in_production',
        'ready_to_dispatch',
        'partially_dispatched',
        'dispatched',
        'cancelled',
      ])
      .optional(),
    orderDateFrom: z.string().optional(),
    orderDateTo: z.string().optional(),
    dueDateFrom: z.string().optional(),
    dueDateTo: z.string().optional(),
    bucket: z.enum(['all', 'late', 'at_risk']).default('all'),
    sort: z.enum(['due_date_asc', 'order_date_desc', 'number_desc']).default('due_date_asc'),
  })
  .strict();

export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
