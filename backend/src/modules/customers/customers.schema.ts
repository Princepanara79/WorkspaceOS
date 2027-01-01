import { z } from 'zod';

const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const phoneRegex = /^[+\d\s()-]{7,20}$/;

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : (v ?? null)));

export const createCustomerSchema = z
  .object({
    customerCode: z
      .string()
      .trim()
      .min(2)
      .max(32)
      .transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(160),
    legalName: optionalTrimmed(200),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(gstinRegex, 'Invalid 15-character Indian GSTIN')
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    phone: z
      .string()
      .trim()
      .regex(phoneRegex, 'Invalid phone number')
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    email: z
      .string()
      .trim()
      .email()
      .toLowerCase()
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    billingAddress: optionalTrimmed(400),
    shippingAddress: optionalTrimmed(400),
    city: optionalTrimmed(100),
    state: optionalTrimmed(100),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Pincode must be 6 digits')
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    notes: optionalTrimmed(1000),
  })
  .strict();

export type CreateCustomerDto = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = createCustomerSchema
  .partial()
  .extend({
    version: z.number().int().positive(),
  })
  .strict();

export type UpdateCustomerDto = z.infer<typeof updateCustomerSchema>;

export const listCustomersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().max(100).optional(),
    isActive: z.enum(['true', 'false', 'all']).default('true'),
    sort: z.enum(['name_asc', 'name_desc', 'code_asc', 'created_desc']).default('name_asc'),
  })
  .strict();

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

export const createContactSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    designation: optionalTrimmed(100),
    phone: z
      .string()
      .trim()
      .regex(phoneRegex, 'Invalid phone number')
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    email: z
      .string()
      .trim()
      .email()
      .toLowerCase()
      .optional()
      .nullable()
      .or(z.literal('').transform(() => null)),
    isPrimary: z.boolean().default(false),
  })
  .strict();

export type CreateContactDto = z.infer<typeof createContactSchema>;

export const updateContactSchema = createContactSchema.partial().strict();
export type UpdateContactDto = z.infer<typeof updateContactSchema>;
