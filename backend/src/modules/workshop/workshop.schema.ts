import { z } from 'zod';

export const updateWorkshopSchema = z.object({
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().max(300).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  atRiskDays: z.number().int().min(1).max(30),
  defaultLanguage: z.enum(['en', 'gu']),
  timezone: z.string().trim().min(2).max(60),
  version: z.number().int().positive(),
  prefixes: z
    .object({
      ORDER: z.string().trim().min(1).max(12).optional(),
      JOB_CARD: z.string().trim().min(1).max(12).optional(),
      CHALLAN: z.string().trim().min(1).max(12).optional(),
    })
    .optional(),
});

export type UpdateWorkshopDto = z.infer<typeof updateWorkshopSchema>;
