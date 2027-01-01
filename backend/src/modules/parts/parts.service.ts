import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DrawingStorageService } from './drawing-storage.service';
import type {
  CreatePartDto,
  CreatePartRevisionDto,
  ListPartsQuery,
  UpdatePartDto,
} from './parts.schema';

@Injectable()
export class PartsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: DrawingStorageService,
  ) {}

  private sanitizeRevision<
    T extends {
      id: string;
      partId: string;
      revisionNumber: number;
      revisionLabel: string;
      drawingFileKey: string | null;
      drawingFileName: string | null;
      drawingMimeType: string | null;
      drawingSizeBytes: number | null;
      drawingSha256: string | null;
      revisionNotes: string;
      effectiveDate: Date | null;
      createdAt: Date;
    },
  >(rev: T) {
    const { drawingFileKey, ...rest } = rev;
    return {
      ...rest,
      hasDrawing: Boolean(drawingFileKey),
    };
  }

  async list(tenantId: string, userId: string, query: ListPartsQuery) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const where: Prisma.PartWhereInput = { tenantId };
      if (query.isActive === 'true') where.isActive = true;
      if (query.isActive === 'false') where.isActive = false;
      if (query.customerId) where.customerId = query.customerId;
      if (query.q) {
        where.OR = [
          { partNumber: { contains: query.q, mode: 'insensitive' } },
          { partName: { contains: query.q, mode: 'insensitive' } },
          { drawingNumber: { contains: query.q, mode: 'insensitive' } },
        ];
      }

      const orderBy: Prisma.PartOrderByWithRelationInput =
        query.sort === 'part_name_asc'
          ? { partName: 'asc' }
          : query.sort === 'created_desc'
            ? { createdAt: 'desc' }
            : { partNumber: 'asc' };

      const [total, items] = await Promise.all([
        tx.part.count({ where }),
        tx.part.findMany({
          where,
          orderBy,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            customer: { select: { id: true, customerCode: true, name: true } },
            revisions: {
              orderBy: { revisionNumber: 'desc' },
              take: 1,
            },
          },
        }),
      ]);

      return {
        items: items.map((p) => ({
          ...p,
          revisions: p.revisions.map((r) => this.sanitizeRevision(r)),
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getById(tenantId: string, userId: string, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const part = await tx.part.findFirst({
        where: { id, tenantId },
        include: {
          customer: { select: { id: true, customerCode: true, name: true } },
          revisions: { orderBy: { revisionNumber: 'desc' } },
        },
      });
      if (!part) {
        throw new NotFoundException({ code: 'PART_NOT_FOUND', message: 'Part not found' });
      }
      return {
        ...part,
        revisions: part.revisions.map((r) => this.sanitizeRevision(r)),
      };
    });
  }

  async create(tenantId: string, userId: string, dto: CreatePartDto, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, tenantId },
        select: { id: true },
      });
      if (!customer) {
        throw new BadRequestException({
          code: 'INVALID_CUSTOMER_PART_RELATION',
          message: 'Customer does not belong to this workshop',
        });
      }

      const dup = await tx.part.findUnique({
        where: {
          tenantId_customerId_partNumber: {
            tenantId,
            customerId: dto.customerId,
            partNumber: dto.partNumber,
          },
        },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          code: 'PART_NUMBER_ALREADY_EXISTS',
          message: `Part number ${dto.partNumber} already exists for this customer`,
          fields: { partNumber: ['Part number already exists for this customer'] },
        });
      }

      const created = await tx.part.create({
        data: {
          tenantId,
          customerId: dto.customerId,
          partNumber: dto.partNumber,
          partName: dto.partName,
          description: dto.description ?? null,
          unit: dto.unit,
          materialSpecification: dto.materialSpecification ?? null,
          drawingNumber: dto.drawingNumber ?? null,
          isActive: true,
          createdBy: userId,
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PART_CREATED',
        entityType: 'part',
        entityId: created.id,
        after: { customerId: created.customerId, partNumber: created.partNumber },
        requestId,
      });

      return created;
    });
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdatePartDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.part.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'PART_NOT_FOUND', message: 'Part not found' });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Part was modified by another user',
        });
      }

      if (dto.partNumber && dto.partNumber !== existing.partNumber) {
        const dup = await tx.part.findUnique({
          where: {
            tenantId_customerId_partNumber: {
              tenantId,
              customerId: existing.customerId,
              partNumber: dto.partNumber,
            },
          },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException({
            code: 'PART_NUMBER_ALREADY_EXISTS',
            message: `Part number ${dto.partNumber} already exists for this customer`,
          });
        }
      }

      const { version: _v, ...rest } = dto;
      const updated = await tx.part.update({
        where: { id: existing.id },
        data: { ...rest, version: { increment: 1 }, updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PART_UPDATED',
        entityType: 'part',
        entityId: updated.id,
        before: { partNumber: existing.partNumber, partName: existing.partName },
        after: { partNumber: updated.partNumber, partName: updated.partName },
        requestId,
      });

      return updated;
    });
  }

  async archive(tenantId: string, userId: string, id: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.part.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'PART_NOT_FOUND', message: 'Part not found' });
      }
      const updated = await tx.part.update({
        where: { id: existing.id },
        data: { isActive: false, version: { increment: 1 }, updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PART_ARCHIVED',
        entityType: 'part',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async listRevisions(tenantId: string, userId: string, partId: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const part = await tx.part.findFirst({
        where: { id: partId, tenantId },
        select: { id: true },
      });
      if (!part) {
        throw new NotFoundException({ code: 'PART_NOT_FOUND', message: 'Part not found' });
      }
      const revs = await tx.partRevision.findMany({
        where: { tenantId, partId },
        orderBy: { revisionNumber: 'desc' },
      });
      return revs.map((r) => this.sanitizeRevision(r));
    });
  }

  async createRevision(
    tenantId: string,
    userId: string,
    partId: string,
    dto: CreatePartRevisionDto,
    file?: { buffer: Buffer; originalname: string },
    requestId?: string,
  ) {
    // Validate & store drawing file if supplied (before DB write; key is tenant-scoped)
    const stored = file
      ? await this.storage.saveDrawing(tenantId, partId, file.buffer, file.originalname)
      : null;

    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const lockedParts = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM parts WHERE id = ${partId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE
      `;
      if (lockedParts.length === 0) {
        throw new NotFoundException({ code: 'PART_NOT_FOUND', message: 'Part not found' });
      }

      const maxRev = await tx.partRevision.aggregate({
        where: { tenantId, partId },
        _max: { revisionNumber: true },
      });
      const nextNum = (maxRev._max.revisionNumber ?? 0) + 1;

      const rev = await tx.partRevision.create({
        data: {
          tenantId,
          partId,
          revisionNumber: nextNum,
          revisionLabel: dto.revisionLabel,
          drawingFileKey: stored?.fileKey ?? null,
          drawingFileName: stored?.fileName ?? null,
          drawingMimeType: stored?.mimeType ?? null,
          drawingSizeBytes: stored?.sizeBytes ?? null,
          drawingSha256: stored?.sha256 ?? null,
          revisionNotes: dto.revisionNotes,
          effectiveDate: dto.effectiveDate ? new Date(dto.effectiveDate) : null,
          createdBy: userId,
        },
      });

      await tx.part.update({
        where: { id: partId },
        data: { currentRevisionId: rev.id, updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PART_REVISION_CREATED',
        entityType: 'part_revision',
        entityId: rev.id,
        after: {
          partId,
          revisionNumber: rev.revisionNumber,
          revisionLabel: rev.revisionLabel,
          hasDrawing: Boolean(stored),
        },
        requestId,
      });

      return this.sanitizeRevision(rev);
    });
  }

  async getRevision(tenantId: string, userId: string, partId: string, revisionId: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const rev = await tx.partRevision.findFirst({
        where: { id: revisionId, partId, tenantId },
      });
      if (!rev) {
        throw new NotFoundException({
          code: 'PART_REVISION_NOT_FOUND',
          message: 'Part revision not found',
        });
      }
      return this.sanitizeRevision(rev);
    });
  }

  async downloadDrawing(tenantId: string, userId: string, partId: string, revisionId: string) {
    const rev = await this.prisma.runInTenantContext(tenantId, userId, async (tx) =>
      tx.partRevision.findFirst({
        where: { id: revisionId, partId, tenantId },
      }),
    );
    if (!rev || !rev.drawingFileKey) {
      throw new NotFoundException({
        code: 'DRAWING_NOT_FOUND',
        message: 'Drawing file not found for this revision',
      });
    }
    const buffer = await this.storage.readDrawing(rev.drawingFileKey);
    return {
      buffer,
      fileName: rev.drawingFileName ?? `drawing-rev-${rev.revisionNumber}`,
      mimeType: rev.drawingMimeType ?? 'application/octet-stream',
    };
  }
}
