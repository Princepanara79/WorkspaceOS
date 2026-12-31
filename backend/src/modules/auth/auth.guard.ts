import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { MembershipRole } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';
import type { BetterAuthInstance } from './better-auth';
import {
  ALLOW_NO_TENANT_KEY,
  ALLOW_PASSWORD_CHANGE_PENDING_KEY,
  ROLES_KEY,
} from './roles.decorator';

export const BETTER_AUTH_TOKEN = Symbol('BETTER_AUTH_TOKEN');

@Injectable()
export class AuthContextGuard implements CanActivate {
  constructor(
    @Inject(BETTER_AUTH_TOKEN) private readonly auth: BetterAuthInstance,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();

    const headers = new Headers();
    for (const [key, val] of Object.entries(req.headers)) {
      if (typeof val === 'string') {
        headers.set(key, val);
      } else if (Array.isArray(val)) {
        headers.set(key, val.join(', '));
      }
    }

    const sessionResult = await this.auth.api.getSession({ headers });
    if (!sessionResult || !sessionResult.user || !sessionResult.session) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
    }

    const userRecord = await this.prisma.user.findUnique({
      where: { id: sessionResult.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        username: true,
        active: true,
        mustChangePassword: true,
      },
    });

    if (!userRecord || !userRecord.active) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DEACTIVATED',
        message: 'Account is inactive',
      });
    }

    const allowPwPending = this.reflector.getAllAndOverride<boolean>(
      ALLOW_PASSWORD_CHANGE_PENDING_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (userRecord.mustChangePassword && !allowPwPending) {
      throw new ForbiddenException({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your password before continuing',
      });
    }

    const allowNoTenant = this.reflector.getAllAndOverride<boolean>(ALLOW_NO_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const memberships = await this.prisma.runWithUserContext(userRecord.id, async (tx) =>
      tx.membership.findMany({
        where: { userId: userRecord.id, active: true, tenant: { active: true } },
        select: { tenantId: true, role: true },
      }),
    );

    const sessionActiveTenantId =
      (sessionResult.session as { activeTenantId?: string | null }).activeTenantId ?? null;

    let resolvedTenantId: string | null = null;
    let resolvedRole: MembershipRole | null = null;

    if (sessionActiveTenantId) {
      const match = memberships.find((m) => m.tenantId === sessionActiveTenantId);
      if (match) {
        resolvedTenantId = match.tenantId;
        resolvedRole = match.role;
      }
    } else if (memberships.length === 1 && memberships[0]) {
      resolvedTenantId = memberships[0].tenantId;
      resolvedRole = memberships[0].role;
    }

    if (!allowNoTenant && (!resolvedTenantId || !resolvedRole)) {
      throw new ForbiddenException({
        code: 'NO_ACTIVE_MEMBERSHIP',
        message: 'Active workshop membership required',
      });
    }

    req.authContext = {
      userId: userRecord.id,
      sessionId: sessionResult.session.id,
      name: userRecord.name,
      email: userRecord.email,
      username: userRecord.username,
      mustChangePassword: userRecord.mustChangePassword,
      tenantId: resolvedTenantId,
      role: resolvedRole,
    };

    const requiredRoles = this.reflector.getAllAndOverride<MembershipRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredRoles && requiredRoles.length > 0) {
      if (!resolvedRole || !requiredRoles.includes(resolvedRole)) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_ROLE',
          message: 'You do not have permission to perform this action',
        });
      }
    }

    return true;
  }
}
