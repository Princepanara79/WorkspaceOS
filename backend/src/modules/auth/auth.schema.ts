import { z } from 'zod';
import { MIN_PASSWORD_LENGTH } from '../../common/password';

export const registerOwnerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128),
  workshopName: z.string().trim().min(2).max(150),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
});

export type RegisterOwnerDto = z.infer<typeof registerOwnerSchema>;

export const selectTenantSchema = z.object({
  tenantId: z.string().uuid(),
});

export type SelectTenantDto = z.infer<typeof selectTenantSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128),
});

export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
