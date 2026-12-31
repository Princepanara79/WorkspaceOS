import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MembershipRole } from '@prisma/client';
import { hashPassword } from '../../common/password';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateOperatorDto, UpdateMembershipRoleDto } from './users.schema';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, actorUserId: string) {
    return this.prisma.runInTenantContext(tenantId, actorUserId, async (tx) => {
      const memberships = await tx.membership.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          role: true,
          active: true,
          version: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              username: true,
              active: true,
              mustChangePassword: true,
            },
          },
        },
      });
      return memberships;
    });
  }

  async createOperator(
    tenantId: string,
    actorUserId: string,
    dto: CreateOperatorDto,
    requestId?: string,
  ) {
    const existing = await this.prisma.user.findUnique({
      where: { username: dto.username },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'USERNAME_EXISTS',
        message: 'Username is already taken',
        fields: { username: ['Username is already taken'] },
      });
    }

    const passwordHash = await hashPassword(dto.password);

    return this.prisma.runInTenantContext(tenantId, actorUserId, async (tx) => {
      const user = await tx.user.create({
        data: {
          name: dto.name,
          username: dto.username,
          displayUsername: dto.username,
          active: true,
          mustChangePassword: true,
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

      const membership = await tx.membership.create({
        data: {
          tenantId,
          userId: user.id,
          role: 'OPERATOR',
          active: true,
          createdBy: actorUserId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId,
        action: 'OPERATOR_CREATED',
        entityType: 'user',
        entityId: user.id,
        after: {
          username: user.username,
          role: 'OPERATOR',
          mustChangePassword: true,
        },
        requestId,
      });

      return {
        membershipId: membership.id,
        userId: user.id,
        name: user.name,
        username: user.username,
        role: membership.role,
        mustChangePassword: user.mustChangePassword,
      };
    });
  }

  async updateRole(
    tenantId: string,
    actorUserId: string,
    membershipId: string,
    dto: UpdateMembershipRoleDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, actorUserId, async (tx) => {
      // Lock all active OWNER rows for this tenant to prevent concurrent last-owner removal
      const activeOwners = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM memberships
        WHERE tenant_id = ${tenantId}::uuid
          AND role = 'OWNER'
          AND active = true
        FOR UPDATE
      `;

      const target = await tx.membership.findFirst({
        where: { id: membershipId, tenantId },
      });
      if (!target) {
        throw new NotFoundException({
          code: 'MEMBERSHIP_NOT_FOUND',
          message: 'Workshop member not found',
        });
      }
      if (target.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Member record was modified by another request',
        });
      }

      if (
        target.role === 'OWNER' &&
        target.active &&
        dto.role !== 'OWNER' &&
        activeOwners.length <= 1
      ) {
        throw new ConflictException({
          code: 'LAST_OWNER_PROTECTED',
          message: 'Cannot remove or demote the last active owner of a workshop',
        });
      }

      const updated = await tx.membership.update({
        where: { id: target.id },
        data: {
          role: dto.role as MembershipRole,
          version: { increment: 1 },
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId,
        action: 'MEMBERSHIP_ROLE_CHANGED',
        entityType: 'membership',
        entityId: target.id,
        before: { role: target.role },
        after: { role: updated.role },
        requestId,
      });

      return updated;
    });
  }

  async deactivate(
    tenantId: string,
    actorUserId: string,
    membershipId: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, actorUserId, async (tx) => {
      // Lock all active OWNER rows for this tenant to prevent concurrent last-owner removal
      const activeOwners = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM memberships
        WHERE tenant_id = ${tenantId}::uuid
          AND role = 'OWNER'
          AND active = true
        FOR UPDATE
      `;

      const target = await tx.membership.findFirst({
        where: { id: membershipId, tenantId },
      });
      if (!target) {
        throw new NotFoundException({
          code: 'MEMBERSHIP_NOT_FOUND',
          message: 'Workshop member not found',
        });
      }

      if (target.role === 'OWNER' && target.active && activeOwners.length <= 1) {
        throw new ConflictException({
          code: 'LAST_OWNER_PROTECTED',
          message: 'Cannot deactivate the last active owner of a workshop',
        });
      }

      const updated = await tx.membership.update({
        where: { id: target.id },
        data: { active: false, version: { increment: 1 } },
      });

      // If user has no remaining active memberships, deactivate global user flag
      const remaining = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM memberships
        WHERE user_id = ${target.userId}::uuid
          AND active = true
        LIMIT 1
      `;
      if (remaining.length === 0) {
        await tx.user.update({
          where: { id: target.userId },
          data: { active: false },
        });
      }

      // Immediately invalidate all active sessions for this user
      await tx.session.deleteMany({
        where: { userId: target.userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId,
        action: 'MEMBER_DEACTIVATED',
        entityType: 'membership',
        entityId: target.id,
        before: { active: target.active, role: target.role },
        after: { active: false, role: target.role },
        requestId,
      });

      return updated;
    });
  }
}
