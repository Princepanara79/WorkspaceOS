import { z } from 'zod';
import { MIN_PASSWORD_LENGTH } from '../../common/password';

export const createOperatorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,40}$/, 'Username must be 3-40 lowercase letters, numbers, or underscores'),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128),
});

export type CreateOperatorDto = z.infer<typeof createOperatorSchema>;

export const updateMembershipRoleSchema = z.object({
  role: z.enum(['OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR']),
  version: z.number().int().positive(),
});

export type UpdateMembershipRoleDto = z.infer<typeof updateMembershipRoleSchema>;
