import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { MembershipRole } from '@prisma/client';
import type { Request } from 'express';

export const ROLES_KEY = 'wos_roles';
export const ALLOW_NO_TENANT_KEY = 'wos_allow_no_tenant';
export const ALLOW_PASSWORD_CHANGE_PENDING_KEY = 'wos_allow_pw_change_pending';

export const Roles = (...roles: MembershipRole[]) => SetMetadata(ROLES_KEY, roles);
export const AllowNoTenant = () => SetMetadata(ALLOW_NO_TENANT_KEY, true);
export const AllowPasswordChangePending = () =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING_KEY, true);

export interface AuthContext {
  userId: string;
  sessionId: string;
  name: string;
  email: string | null;
  username: string | null;
  mustChangePassword: boolean;
  tenantId: string | null;
  role: MembershipRole | null;
}

export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!req.authContext) {
      throw new Error('AuthContext missing on request');
    }
    return req.authContext;
  },
);
