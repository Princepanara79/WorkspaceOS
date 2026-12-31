import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { username } from 'better-auth/plugins';
import type { PrismaClient } from '@prisma/client';
import { getEnv } from '../../config/env';
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from '../../common/password';
import type { MailerService } from '../../common/mailer.service';

export function createBetterAuth(prisma: PrismaClient, mailer: MailerService) {
  const env = getEnv();

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/v1/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_ORIGIN],
    database: prismaAdapter(prisma, {
      provider: 'postgresql',
    }),
    user: {
      modelName: 'User',
      additionalFields: {
        active: {
          type: 'boolean',
          defaultValue: true,
          input: false,
        },
        mustChangePassword: {
          type: 'boolean',
          defaultValue: false,
          input: false,
        },
      },
    },
    session: {
      modelName: 'Session',
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24,
      additionalFields: {
        activeTenantId: {
          type: 'string',
          required: false,
          input: false,
        },
      },
    },
    account: {
      modelName: 'Account',
    },
    verification: {
      modelName: 'Verification',
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      password: {
        hash: (password) => hashPassword(password),
        verify: ({ hash, password }) => verifyPassword(hash, password),
      },
      async sendResetPassword({ user, url }) {
        if (!user.email) return;
        const resetUrl = `${env.APP_ORIGIN}/reset-password?token=${encodeURIComponent(
          new URL(url).searchParams.get('token') ?? '',
        )}`;
        await mailer.sendMail({
          to: user.email,
          subject: 'Reset your WorkshopOS password',
          text: `Reset your password using this link: ${resetUrl}`,
          html: `<p>Reset your WorkshopOS password:</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        });
      },
    },
    plugins: [username()],
    advanced: {
      database: {
        generateId: 'uuid',
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
      },
    },
    rateLimit: {
      enabled: env.NODE_ENV !== 'test',
      window: 60,
      max: 20,
    },
  });
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;
