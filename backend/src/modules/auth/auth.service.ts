import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import { hashPassword, verifyPassword } from '../../common/password';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BETTER_AUTH_TOKEN } from './auth.guard';
import type { BetterAuthInstance } from './better-auth';
import type { RegisterOwnerDto } from './auth.schema';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(BETTER_AUTH_TOKEN) private readonly auth: BetterAuthInstance,
  ) {}

  async registerOwner(
    dto: RegisterOwnerDto,
    meta: { ipAddress?: string; userAgent?: string; requestId?: string },
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_EXISTS',
        message: 'An account with this email already exists',
        fields: { email: ['Email is already registered'] },
      });
    }

    const passwordHash = await hashPassword(dto.password);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          emailVerified: false,
          active: true,
          mustChangePassword: false,
        },
      });

      await tx.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: 'credential',
          password: passwordHash,
        },
      });

      const tenant = await tx.tenant.create({
        data: {
          name: dto.workshopName,
          phone: dto.phone ?? null,
          address: dto.address ?? null,
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          atRiskDays: 3,
          defaultLanguage: 'en',
        },
      });

      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true), set_config('app.user_id', ${user.id}, true)`;

      const membership = await tx.membership.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          role: 'OWNER',
          active: true,
          createdBy: user.id,
        },
      });

      const defaultSequences = [
        { docType: 'ORDER', prefix: 'ORD-' },
        { docType: 'JOB_CARD', prefix: 'JC-' },
        { docType: 'CHALLAN', prefix: 'CH-' },
      ];
      for (const seq of defaultSequences) {
        await tx.numberSequence.create({
          data: {
            tenantId: tenant.id,
            docType: seq.docType,
            prefix: seq.prefix,
            nextValue: 1,
            padding: 4,
            createdBy: user.id,
          },
        });
      }

      await this.audit.logInTx(tx, {
        tenantId: tenant.id,
        actorUserId: user.id,
        action: 'OWNER_REGISTERED',
        entityType: 'tenant',
        entityId: tenant.id,
        after: {
          workshopName: tenant.name,
          ownerEmail: user.email,
          membershipId: membership.id,
        },
        requestId: meta.requestId,
      });

      return { user, tenant, membership };
    });

    // Sign in via Better Auth to issue signed session cookie
    const signInRes = await this.auth.api.signInEmail({
      body: {
        email: dto.email,
        password: dto.password,
      },
      asResponse: true,
    });

    // Bind activeTenantId on the newly created session
    await this.prisma.session.updateMany({
      where: { userId: created.user.id, activeTenantId: null },
      data: { activeTenantId: created.tenant.id },
    });

    return {
      user: {
        id: created.user.id,
        name: created.user.name,
        email: created.user.email,
      },
      tenant: {
        id: created.tenant.id,
        name: created.tenant.name,
      },
      role: created.membership.role,
      setCookies: signInRes.headers.getSetCookie(),
    };
  }

  async getMe(userId: string, activeTenantId: string | null) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        active: true,
        mustChangePassword: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'User not found' });
    }

    const memberships = await this.prisma.runWithUserContext(userId, async (tx) =>
      tx.membership.findMany({
        where: { userId, active: true, tenant: { active: true } },
        select: {
          id: true,
          tenantId: true,
          role: true,
          tenant: {
            select: {
              id: true,
              name: true,
              defaultLanguage: true,
              currency: true,
              timezone: true,
              atRiskDays: true,
            },
          },
        },
      }),
    );

    const activeMembership =
      memberships.find((m) => m.tenantId === activeTenantId) ??
      (memberships.length === 1 ? memberships[0] : null);

    return {
      user,
      activeTenantId: activeMembership?.tenantId ?? null,
      activeRole: activeMembership?.role ?? null,
      memberships: memberships.map((m) => ({
        id: m.id,
        tenantId: m.tenantId,
        role: m.role,
        workshopName: m.tenant.name,
        defaultLanguage: m.tenant.defaultLanguage,
      })),
    };
  }

  async selectTenant(userId: string, sessionId: string, tenantId: string) {
    const membership = await this.prisma.runWithUserContext(userId, async (tx) =>
      tx.membership.findFirst({
        where: { userId, tenantId, active: true, tenant: { active: true } },
        select: { id: true, role: true, tenantId: true },
      }),
    );

    if (!membership) {
      throw new ForbiddenException({
        code: 'NO_ACTIVE_MEMBERSHIP',
        message: 'You do not have active access to this workshop',
      });
    }

    await this.prisma.session.update({
      where: { id: sessionId },
      data: { activeTenantId: tenantId },
    });

    return {
      tenantId: membership.tenantId,
      role: membership.role,
    };
  }

  async changePassword(
    userId: string,
    sessionId: string,
    currentPassword: string,
    newPassword: string,
    tenantId: string | null,
    requestId?: string,
  ) {
    const account = await this.prisma.account.findFirst({
      where: { userId, providerId: 'credential' },
    });
    if (!account || !account.password) {
      throw new BadRequestException({
        code: 'NO_CREDENTIAL_ACCOUNT',
        message: 'Password login is not enabled for this account',
      });
    }

    const valid = await verifyPassword(account.password, currentPassword);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    const newHash = await hashPassword(newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: { id: account.id },
        data: { password: newHash },
      });

      await tx.user.update({
        where: { id: userId },
        data: { mustChangePassword: false },
      });

      // Invalidate all other sessions on password change
      await tx.session.deleteMany({
        where: { userId, id: { not: sessionId } },
      });

      if (tenantId) {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true), set_config('app.user_id', ${userId}, true)`;
        await this.audit.logInTx(tx, {
          tenantId,
          actorUserId: userId,
          action: 'PASSWORD_CHANGED',
          entityType: 'user',
          entityId: userId,
          requestId,
        });
      }
    });

    return { changed: true };
  }

  generateCsrfToken(): string {
    return `${randomUUID()}.${randomBytes(16).toString('hex')}`;
  }
}
