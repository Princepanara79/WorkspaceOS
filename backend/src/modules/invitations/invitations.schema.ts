import { z } from 'zod';
import { MIN_PASSWORD_LENGTH } from '../../common/password';

export const createInvitationSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(['OFFICE', 'SUPERVISOR']),
});

export type CreateInvitationDto = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().min(16),
  name: z.string().trim().min(2).max(120),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128),
});

export type AcceptInvitationDto = z.infer<typeof acceptInvitationSchema>;
