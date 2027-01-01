import { z } from 'zod';

export const PART_UNITS = ['pcs', 'kg', 'meter', 'set', 'lot'] as const;

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : (v ?? null)));

export const createPartSchema = z
  .object({
    customerId: z.string().uuid(),
    partNumber: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .transform((v) => v.toUpperCase()),
    partName: z.string().trim().min(2).max(160),
    description: optionalTrimmed(500),
    unit: z.enum(PART_UNITS),
    materialSpecification: optionalTrimmed(200),
    drawingNumber: optionalTrimmed(100),
  })
  .strict();

export type CreatePartDto = z.infer<typeof createPartSchema>;

export const updatePartSchema = createPartSchema
  .omit({ customerId: true })
  .partial()
  .extend({
    version: z.number().int().positive(),
  })
  .strict();

export type UpdatePartDto = z.infer<typeof updatePartSchema>;

export const listPartsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().max(100).optional(),
    customerId: z.string().uuid().optional(),
    isActive: z.enum(['true', 'false', 'all']).default('true'),
    sort: z.enum(['part_number_asc', 'part_name_asc', 'created_desc']).default('part_number_asc'),
  })
  .strict();

export type ListPartsQuery = z.infer<typeof listPartsQuerySchema>;

export const createPartRevisionSchema = z
  .object({
    revisionLabel: z.string().trim().min(1).max(32),
    revisionNotes: z.string().trim().min(2).max(500),
    effectiveDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective date must be YYYY-MM-DD')
      .optional()
      .nullable(),
  })
  .strict();

export type CreatePartRevisionDto = z.infer<typeof createPartRevisionSchema>;
