import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ChallanDirection, Prisma } from '@prisma/client';
import { addQty, compareQty, formatScaled, parseScaled } from '../../common/decimal';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  ChallanLineInputDto,
  CreateChallanDto,
  ListChallansQuery,
  UpdateChallanDto,
} from './challans.schema';
import { DispatchVerificationService } from './dispatch-verification.service';

@Injectable()
export class ChallansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly dispatchVerification: DispatchVerificationService,
  ) {}

  private async allocateChallanNumber(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
    direction: ChallanDirection,
  ): Promise<string> {
    const docType = direction === 'inward' ? 'CHALLAN_INWARD' : 'CHALLAN_OUTWARD';
    const defaultPrefix = direction === 'inward' ? 'CH-IN-' : 'CH-OUT-';

    let rows = await tx.$queryRaw<
      Array<{ id: string; prefix: string; next_value: number; padding: number }>
    >`
      SELECT id, prefix, next_value, padding
      FROM number_sequences
      WHERE tenant_id = ${tenantId}::uuid AND doc_type = ${docType}
      FOR UPDATE
    `;

    if (rows.length === 0) {
      await tx.numberSequence.create({
        data: {
          tenantId,
          docType,
          prefix: defaultPrefix,
          nextValue: 1,
          padding: 4,
          createdBy: userId,
        },
      });
      rows = await tx.$queryRaw<
        Array<{ id: string; prefix: string; next_value: number; padding: number }>
      >`
        SELECT id, prefix, next_value, padding
        FROM number_sequences
        WHERE tenant_id = ${tenantId}::uuid AND doc_type = ${docType}
        FOR UPDATE
      `;
    }

    const seq = rows[0]!;
    const formatted = `${seq.prefix}${String(seq.next_value).padStart(seq.padding, '0')}`;
    await tx.numberSequence.update({
      where: { id: seq.id },
      data: { nextValue: seq.next_value + 1 },
    });
    return formatted;
  }

  private async buildChallanLines(
    tx: Prisma.TransactionClient,
    tenantId: string,
    customerId: string,
    orderId: string | null,
    lines: ChallanLineInputDto[],
  ) {
    const result = [];
    for (const l of lines) {
      const part = await tx.part.findFirst({ where: { id: l.partId, tenantId } });
      if (!part || part.customerId !== customerId) {
        throw new BadRequestException({
          code: 'INVALID_CUSTOMER_PART_RELATION',
          message: 'Part does not belong to the selected customer in this workshop',
        });
      }

      if (l.orderLineId) {
        const orderLine = await tx.orderLine.findFirst({
          where: { id: l.orderLineId, tenantId },
          include: { order: { select: { id: true, customerId: true } } },
        });
        if (
          !orderLine ||
          orderLine.order.customerId !== customerId ||
          (orderId && orderLine.orderId !== orderId) ||
          orderLine.partId !== part.id
        ) {
          throw new BadRequestException({
            code: 'INVALID_ORDER_LINE_RELATION',
            message: 'Order line does not match the selected order, customer, and part',
          });
        }
      }

      const quantity = formatScaled(parseScaled(l.quantity, 4), 4);
      result.push({
        tenantId,
        partId: part.id,
        orderLineId: l.orderLineId ?? null,
        descriptionSnapshot: part.description
          ? `${part.partName} — ${part.description}`
          : part.partName,
        partNumberSnapshot: part.partNumber,
        unitSnapshot: part.unit,
        quantity,
        notes: l.notes ?? null,
      });
    }
    return result;
  }

  async list(tenantId: string, userId: string, query: ListChallansQuery) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const where: Prisma.ChallanWhereInput = { tenantId };
      if (query.direction !== 'all') where.direction = query.direction;
      if (query.status !== 'all') where.status = query.status;
      if (query.customerId) where.customerId = query.customerId;
      if (query.orderId) where.orderId = query.orderId;
      if (query.q) {
        where.OR = [
          { challanNumber: { contains: query.q, mode: 'insensitive' } },
          { externalRef: { contains: query.q, mode: 'insensitive' } },
          { customer: { name: { contains: query.q, mode: 'insensitive' } } },
        ];
      }

      const [total, items] = await Promise.all([
        tx.challan.count({ where }),
        tx.challan.findMany({
          where,
          orderBy: [{ challanDate: 'desc' }, { createdAt: 'desc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            customer: { select: { id: true, customerCode: true, name: true } },
            order: { select: { id: true, orderNumber: true } },
            _count: { select: { lines: true } },
          },
        }),
      ]);

      return { items, total, page: query.page, pageSize: query.pageSize };
    });
  }

  async getById(tenantId: string, userId: string, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const challan = await tx.challan.findFirst({
        where: { id, tenantId },
        include: {
          customer: {
            select: {
              id: true,
              customerCode: true,
              name: true,
              billingAddress: true,
              shippingAddress: true,
              city: true,
              state: true,
            },
          },
          order: { select: { id: true, orderNumber: true, customerPoNumber: true } },
          lines: { orderBy: { createdAt: 'asc' } },
          reversesChallan: { select: { id: true, challanNumber: true } },
          reversedByEntry: { select: { id: true, challanNumber: true, createdAt: true } },
        },
      });
      if (!challan) {
        throw new NotFoundException({ code: 'CHALLAN_NOT_FOUND', message: 'Challan not found' });
      }
      return challan;
    });
  }

  async create(tenantId: string, userId: string, dto: CreateChallanDto, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, tenantId, isActive: true },
        select: { id: true },
      });
      if (!customer) {
        throw new BadRequestException({
          code: 'CUSTOMER_NOT_FOUND',
          message: 'Active customer not found in this workshop',
        });
      }

      if (dto.orderId) {
        const order = await tx.order.findFirst({
          where: { id: dto.orderId, tenantId, customerId: dto.customerId },
          select: { id: true },
        });
        if (!order) {
          throw new BadRequestException({
            code: 'ORDER_NOT_FOUND',
            message: 'Order does not belong to the selected customer',
          });
        }
      }

      const challanNumber = await this.allocateChallanNumber(tx, tenantId, userId, dto.direction);
      const linePayloads = await this.buildChallanLines(
        tx,
        tenantId,
        dto.customerId,
        dto.orderId ?? null,
        dto.lines,
      );

      const createdChallan = await tx.challan.create({
        data: {
          tenantId,
          direction: dto.direction,
          challanNumber,
          challanDate: new Date(dto.challanDate),
          customerId: dto.customerId,
          orderId: dto.orderId ?? null,
          externalRef: dto.externalRef ?? null,
          vehicleNo: dto.vehicleNo ?? null,
          status: 'draft',
          acknowledgedBy: dto.acknowledgedBy ?? null,
          notes: dto.notes ?? null,
          createdBy: userId,
        },
      });

      await tx.challanLine.createMany({
        data: linePayloads.map((lp) => ({
          ...lp,
          challanId: createdChallan.id,
        })),
      });

      const created = await tx.challan.findUniqueOrThrow({
        where: { id: createdChallan.id },
        include: { lines: true },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CHALLAN_CREATED',
        entityType: 'challan',
        entityId: created.id,
        after: {
          direction: created.direction,
          challanNumber: created.challanNumber,
          lineCount: created.lines.length,
        },
        requestId,
      });

      return created;
    });
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateChallanDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.challan.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'CHALLAN_NOT_FOUND', message: 'Challan not found' });
      }
      if (existing.status !== 'draft') {
        throw new ConflictException({
          code: 'CHALLAN_ALREADY_POSTED',
          message: 'Posted or reversed challans cannot be edited',
        });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Challan was modified by another user',
        });
      }

      const nextOrderId = dto.orderId !== undefined ? dto.orderId : existing.orderId;
      if (dto.lines) {
        const linePayloads = await this.buildChallanLines(
          tx,
          tenantId,
          existing.customerId,
          nextOrderId,
          dto.lines,
        );
        await tx.challanLine.deleteMany({ where: { challanId: existing.id, tenantId } });
        await tx.challanLine.createMany({
          data: linePayloads.map((lp) => ({ ...lp, challanId: existing.id })),
        });
      }

      const updated = await tx.challan.update({
        where: { id: existing.id },
        data: {
          challanDate: dto.challanDate ? new Date(dto.challanDate) : existing.challanDate,
          orderId: nextOrderId,
          externalRef: dto.externalRef !== undefined ? dto.externalRef : existing.externalRef,
          vehicleNo: dto.vehicleNo !== undefined ? dto.vehicleNo : existing.vehicleNo,
          acknowledgedBy:
            dto.acknowledgedBy !== undefined ? dto.acknowledgedBy : existing.acknowledgedBy,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          version: { increment: 1 },
        },
        include: { lines: true },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CHALLAN_UPDATED',
        entityType: 'challan',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async post(tenantId: string, userId: string, id: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; status: string; direction: ChallanDirection; order_id: string | null }>
      >`
        SELECT id, status::text, direction, order_id
        FROM challans
        WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE
      `;
      const row = locked[0];
      if (!row) {
        throw new NotFoundException({ code: 'CHALLAN_NOT_FOUND', message: 'Challan not found' });
      }
      if (row.status === 'posted') {
        throw new ConflictException({
          code: 'CHALLAN_ALREADY_POSTED',
          message: 'Challan is already posted',
        });
      }
      if (row.status === 'reversed') {
        throw new ConflictException({
          code: 'CHALLAN_ALREADY_REVERSED',
          message: 'Reversed challan cannot be posted',
        });
      }

      const lines = await tx.challanLine.findMany({ where: { challanId: id, tenantId } });

      if (row.direction === 'outward') {
        if (row.order_id) {
          await tx.$queryRaw`
            SELECT id FROM orders WHERE id = ${row.order_id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE
          `;
        }
        const orderLineIds = lines
          .map((l) => l.orderLineId)
          .filter((olId): olId is string => Boolean(olId));
        if (orderLineIds.length > 0) {
          await tx.$queryRaw`
            SELECT id FROM order_lines
            WHERE id = ANY(${orderLineIds}::uuid[]) AND tenant_id = ${tenantId}::uuid
            FOR UPDATE
          `;
        }
        for (const line of lines) {
          const verifiedQty = line.orderLineId
            ? await this.dispatchVerification.getVerifiedDispatchableQty(
                tx,
                tenantId,
                line.orderLineId,
              )
            : null;
          const prevLines = line.orderLineId
            ? await tx.challanLine.findMany({
                where: {
                  tenantId,
                  orderLineId: line.orderLineId,
                  challan: { direction: 'outward', status: 'posted' },
                },
                select: { quantity: true },
              })
            : [];
          const prevQty = addQty(prevLines.map((p) => p.quantity.toFixed(4)));
          const orderLine = line.orderLineId
            ? await tx.orderLine.findUnique({ where: { id: line.orderLineId } })
            : null;

          this.dispatchVerification.validateDispatchLimits({
            orderedQty: orderLine ? orderLine.orderedQty.toFixed(4) : '0.0000',
            previouslyDispatchedQty: prevQty,
            newDispatchQty: line.quantity.toFixed(4),
            verifiedDispatchableQty: verifiedQty,
          });
        }
      }

      const posted = await tx.challan.update({
        where: { id },
        data: {
          status: 'posted',
          postedAt: new Date(),
          postedBy: userId,
          version: { increment: 1 },
        },
        include: { lines: true },
      });

      if (row.direction === 'outward' && row.order_id) {
        await this.recalculateOrderDispatchStatus(tx, tenantId, userId, row.order_id);
      }

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CHALLAN_POSTED',
        entityType: 'challan',
        entityId: posted.id,
        after: {
          direction: posted.direction,
          challanNumber: posted.challanNumber,
          inventoryEffect:
            posted.direction === 'inward'
              ? 'RECORDED_RECEIPT_ONLY_PHASE_2'
              : 'OUTWARD_DISPATCH_POSTED',
        },
        requestId,
      });

      return posted;
    });
  }

  async reverse(tenantId: string, userId: string, id: string, reason: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status::text
        FROM challans
        WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE
      `;
      const row = locked[0];
      if (!row) {
        throw new NotFoundException({ code: 'CHALLAN_NOT_FOUND', message: 'Challan not found' });
      }
      if (row.status === 'reversed') {
        throw new ConflictException({
          code: 'CHALLAN_ALREADY_REVERSED',
          message: 'Challan has already been reversed',
        });
      }
      if (row.status !== 'posted') {
        throw new ConflictException({
          code: 'CHALLAN_NOT_POSTED',
          message: 'Only posted challans can be reversed',
        });
      }

      const original = await tx.challan.findUnique({
        where: { id },
        include: { lines: true },
      });
      if (!original) {
        throw new NotFoundException({ code: 'CHALLAN_NOT_FOUND', message: 'Challan not found' });
      }

      const reversalNumber = await this.allocateChallanNumber(
        tx,
        tenantId,
        userId,
        original.direction,
      );

      await tx.challan.update({
        where: { id: original.id },
        data: {
          status: 'reversed',
          reversedAt: new Date(),
          reversedBy: userId,
          reversalReason: reason,
          version: { increment: 1 },
        },
      });

      const createdReversal = await tx.challan.create({
        data: {
          tenantId,
          direction: original.direction,
          challanNumber: `${reversalNumber}-REV`,
          challanDate: new Date(),
          customerId: original.customerId,
          orderId: original.orderId,
          externalRef: original.challanNumber,
          vehicleNo: original.vehicleNo,
          status: 'reversed',
          reversesChallanId: original.id,
          reversalReason: reason,
          reversedAt: new Date(),
          reversedBy: userId,
          notes: `Reversal of ${original.challanNumber}: ${reason}`,
          createdBy: userId,
        },
      });

      await tx.challanLine.createMany({
        data: original.lines.map((l) => ({
          tenantId,
          challanId: createdReversal.id,
          orderLineId: l.orderLineId,
          partId: l.partId,
          descriptionSnapshot: l.descriptionSnapshot,
          partNumberSnapshot: l.partNumberSnapshot,
          unitSnapshot: l.unitSnapshot,
          quantity: l.quantity,
          notes: l.notes,
        })),
      });

      const reversalEntry = await tx.challan.findUniqueOrThrow({
        where: { id: createdReversal.id },
        include: { lines: true },
      });

      if (original.direction === 'outward' && original.orderId) {
        await this.recalculateOrderDispatchStatus(tx, tenantId, userId, original.orderId);
      }

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CHALLAN_REVERSED',
        entityType: 'challan',
        entityId: original.id,
        after: {
          originalNumber: original.challanNumber,
          reversalChallanId: reversalEntry.id,
          reversalNumber: reversalEntry.challanNumber,
          reason,
        },
        requestId,
      });

      return reversalEntry;
    });
  }

  private async recalculateOrderDispatchStatus(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
    orderId: string,
  ) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { lines: true },
    });
    if (!order || order.status === 'cancelled') return;

    let anyDispatched = false;
    let allDispatched = order.lines.length > 0;

    for (const ol of order.lines) {
      const postedLines = await tx.challanLine.findMany({
        where: {
          tenantId,
          orderLineId: ol.id,
          challan: { direction: 'outward', status: 'posted' },
        },
        select: { quantity: true },
      });
      const dispQty = addQty(postedLines.map((p) => p.quantity.toFixed(4)));
      if (compareQty(dispQty, '0.0000') > 0) {
        anyDispatched = true;
      }
      if (compareQty(dispQty, ol.orderedQty.toFixed(4)) < 0) {
        allDispatched = false;
      }
    }

    const nextStatus = allDispatched
      ? 'dispatched'
      : anyDispatched
        ? 'partially_dispatched'
        : 'ready_to_dispatch';

    await tx.order.update({
      where: { id: order.id },
      data: { status: nextStatus, updatedBy: userId },
    });
  }

  async getPrintData(tenantId: string, userId: string, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const [tenant, challan] = await Promise.all([
        tx.tenant.findUnique({
          where: { id: tenantId },
          select: { name: true, address: true, phone: true },
        }),
        tx.challan.findFirst({
          where: { id, tenantId },
          include: {
            customer: {
              select: {
                customerCode: true,
                name: true,
                billingAddress: true,
                shippingAddress: true,
                city: true,
                state: true,
                pincode: true,
              },
            },
            order: { select: { orderNumber: true, customerPoNumber: true } },
            lines: { orderBy: { createdAt: 'asc' } },
          },
        }),
      ]);

      if (!challan || !tenant) {
        throw new NotFoundException({ code: 'CHALLAN_NOT_FOUND', message: 'Challan not found' });
      }

      return {
        workshop: tenant,
        challan,
        disclaimer: 'Operational Delivery Challan — Not a GST Tax Invoice',
      };
    });
  }
}
