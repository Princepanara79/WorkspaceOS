import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MembershipRole } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { MailerService } from '../../common/mailer.service';
import { hashPassword } from '../../common/password';
import { getEnv } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AcceptInvitationDto, CreateInvitationDto } from './invitations.schema';

interface LookedUpInvitation {
  id: string;
  tenant_id: string;
  email: string;
  role: MembershipRole;
  expires_at: Date;
  used_at: Date | null;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, userId: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) =>
      tx.invitation.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          usedAt: true,
          createdAt: true,
        },
      }),
    );
  }

  async create(
    tenantId: string,
    actorUserId: string,
    dto: CreateInvitationDto,
    requestId?: string,
  ) {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    const invitation = await this.prisma.runInTenantContext(tenantId, actorUserId, async (tx) => {
      const created = await tx.invitation.create({
        data: {
          tenantId,
          email: dto.email,
          role: dto.role,
          tokenHash,
          expiresAt,
          createdBy: actorUserId,
        },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId,
        action: 'INVITATION_CREATED',
        entityType: 'invitation',
        entityId: created.id,
        after: { email: created.email, role: created.role },
        requestId,
      });

      return created;
    });

    const env = getEnv();
    const acceptUrl = `${env.APP_ORIGIN}/accept-invite?token=${encodeURIComponent(rawToken)}`;
    await this.mailer.sendMail({
      to: dto.email,
      subject: 'You are invited to WorkshopOS',
      text: `You have been invited as ${dto.role}. Accept within 72 hours: ${acceptUrl}`,
      html: `<p>You have been invited to WorkshopOS as <strong>${dto.role}</strong>.</p><p><a href="${acceptUrl}">Accept Invitation</a> (expires in 72 hours)</p>`,
    });

    return {
      ...invitation,
      // Returned in non-production for automated verification alongside Mailcatcher
      ...(env.NODE_ENV !== 'production' ? { token: rawToken } : {}),
    };
  }

  async accept(dto: AcceptInvitationDto, requestId?: string) {
    const tokenHash = hashToken(dto.token);
    const rows = await this.prisma.$queryRaw<LookedUpInvitation[]>`
      SELECT id, tenant_id, email, role, expires_at, used_at
      FROM lookup_invitation_by_token_hash(${tokenHash})
    `;
    const inv = rows[0];
    if (!inv) {
      throw new NotFoundException({
        code: 'INVITATION_NOT_FOUND',
        message: 'Invitation token is invalid',
      });
    }
    if (inv.used_at) {
      throw new ConflictException({
        code: 'INVITATION_ALREADY_USED',
        message: 'This invitation has already been used',
      });
    }
    if (new Date(inv.expires_at).getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'INVITATION_EXPIRED',
        message: 'This invitation has expired',
      });
    }

    const passwordHash = await hashPassword(dto.password);

    return this.prisma.$transaction(async (tx) => {
      // Find or create global user
      let user = await tx.user.findUnique({ where: { email: inv.email } });
      if (!user) {
        user = await tx.user.create({
          data: {
            name: dto.name,
            email: inv.email,
            emailVerified: true,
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
      }

      // Bind tenant context for RLS writes
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${inv.tenant_id}, true), set_config('app.user_id', ${user.id}, true)`;

      // Atomically claim the invitation (prevents concurrent reuse)
      const claimed = await tx.invitation.updateMany({
        where: { id: inv.id, tenantId: inv.tenant_id, usedAt: null },
        data: { usedAt: new Date(), acceptedBy: user.id },
      });
      if (claimed.count !== 1) {
        throw new ConflictException({
          code: 'INVITATION_ALREADY_USED',
          message: 'This invitation has already been used',
        });
      }

      const existingMembership = await tx.membership.findUnique({
        where: { tenantId_userId: { tenantId: inv.tenant_id, userId: user.id } },
      });

      const membership = existingMembership
        ? await tx.membership.update({
            where: { id: existingMembership.id },
            data: { role: inv.role, active: true, version: { increment: 1 } },
          })
        : await tx.membership.create({
            data: {
              tenantId: inv.tenant_id,
              userId: user.id,
              role: inv.role,
              active: true,
              createdBy: user.id,
            },
          });

      await this.audit.logInTx(tx, {
        tenantId: inv.tenant_id,
        actorUserId: user.id,
        action: 'INVITATION_ACCEPTED',
        entityType: 'invitation',
        entityId: inv.id,
        after: { userId: user.id, email: inv.email, role: inv.role },
        requestId,
      });

      return {
        userId: user.id,
        email: inv.email,
        tenantId: inv.tenant_id,
        role: membership.role,
      };
    });
  }
}
