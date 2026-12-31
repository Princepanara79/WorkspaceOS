import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateWorkshopDto } from './workshop.schema';

@Injectable()
export class WorkshopService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getSettings(tenantId: string, userId: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          currency: true,
          timezone: true,
          atRiskDays: true,
          defaultLanguage: true,
          version: true,
        },
      });
      if (!tenant) {
        throw new NotFoundException({ code: 'TENANT_NOT_FOUND', message: 'Workshop not found' });
      }

      const sequences = await tx.numberSequence.findMany({
        where: { tenantId },
        select: { docType: true, prefix: true, nextValue: true, padding: true },
      });

      const prefixes: Record<string, string> = {};
      for (const s of sequences) {
        prefixes[s.docType] = s.prefix;
      }

      return { ...tenant, prefixes };
    });
  }

  async updateSettings(
    tenantId: string,
    actorUserId: string,
    dto: UpdateWorkshopDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, actorUserId, async (tx) => {
      const existing = await tx.tenant.findUnique({ where: { id: tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'TENANT_NOT_FOUND', message: 'Workshop not found' });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Workshop settings were updated by another user',
        });
      }

      const updated = await tx.tenant.update({
        where: { id: tenantId },
        data: {
          name: dto.name,
          address: dto.address ?? null,
          phone: dto.phone ?? null,
          atRiskDays: dto.atRiskDays,
          defaultLanguage: dto.defaultLanguage,
          timezone: dto.timezone,
          version: { increment: 1 },
        },
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          currency: true,
          timezone: true,
          atRiskDays: true,
          defaultLanguage: true,
          version: true,
        },
      });

      if (dto.prefixes) {
        for (const [docType, prefix] of Object.entries(dto.prefixes)) {
          if (!prefix) continue;
          await tx.numberSequence.upsert({
            where: { tenantId_docType: { tenantId, docType } },
            update: { prefix },
            create: {
              tenantId,
              docType,
              prefix,
              nextValue: 1,
              padding: 4,
              createdBy: actorUserId,
            },
          });
        }
      }

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId,
        action: 'WORKSHOP_SETTINGS_UPDATED',
        entityType: 'tenant',
        entityId: tenantId,
        before: {
          name: existing.name,
          atRiskDays: existing.atRiskDays,
          defaultLanguage: existing.defaultLanguage,
        },
        after: {
          name: updated.name,
          atRiskDays: updated.atRiskDays,
          defaultLanguage: updated.defaultLanguage,
        },
        requestId,
      });

      const sequences = await tx.numberSequence.findMany({
        where: { tenantId },
        select: { docType: true, prefix: true },
      });
      const prefixes: Record<string, string> = {};
      for (const s of sequences) {
        prefixes[s.docType] = s.prefix;
      }

      return { ...updated, prefixes };
    });
  }
}
