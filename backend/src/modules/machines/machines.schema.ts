import { z } from 'zod';
import { parseScaled } from '../../common/decimal';

const nonNegativeRateSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && parseScaled(v, 2) >= 0n, {
    message: 'Hourly rate must be >= 0 (max 2 decimals)',
  });

export const createMachineSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(120),
    machineType: z.string().trim().min(2).max(80),
    hourlyRate: nonNegativeRateSchema.default('0.00'),
    rateIncludesLabour: z.boolean().default(false),
    status: z.enum(['active', 'maintenance', 'retired']).default('active'),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .strict();

export type CreateMachineDto = z.infer<typeof createMachineSchema>;

export const updateMachineSchema = createMachineSchema
  .partial()
  .extend({
    version: z.number().int().positive(),
  })
  .strict();

export type UpdateMachineDto = z.infer<typeof updateMachineSchema>;

export const listMachinesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    status: z.enum(['active', 'maintenance', 'retired', 'all']).default('all'),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type ListMachinesQuery = z.infer<typeof listMachinesQuerySchema>;
