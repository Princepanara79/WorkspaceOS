import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MembershipRole, OrderStatus, Prisma } from '@prisma/client';
import {
  addMoney,
  addQty,
  formatScaled,
  multiplyQtyByRate,
  parseScaled,
  subtractQty,
} from '../../common/decimal';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateOrderDto,
  ListOrdersQuery,
  OrderLineInputDto,
  UpdateOrderDto,
  UpdateOrderLineDto,
} from './orders.schema';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private formatDateInTimezone(date: Date, timeZone: string): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }

  private computeScheduleFlag(
    dueDate: Date,
    status: OrderStatus,
    timeZone: string,
    atRiskDays: number,
  ): 'late' | 'at_risk' | 'on_track' {
    if (status === 'dispatched' || status === 'cancelled') {
      return 'on_track';
    }
    const todayStr = this.formatDateInTimezone(new Date(), timeZone);
    const dueStr = this.formatDateInTimezone(dueDate, timeZone);
    if (dueStr < todayStr) {
      return 'late';
    }
    const atRiskDate = new Date();
    atRiskDate.setUTCDate(atRiskDate.getUTCDate() + atRiskDays);
    const atRiskStr = this.formatDateInTimezone(atRiskDate, timeZone);
    if (dueStr <= atRiskStr) {
      return 'at_risk';
    }
    return 'on_track';
  }

  private async allocateOrderNumber(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
  ): Promise<string> {
    let rows = await tx.$queryRaw<
      Array<{ id: string; prefix: string; next_value: number; padding: number }>
    >`
      SELECT id, prefix, next_value, padding
      FROM number_sequences
      WHERE tenant_id = ${tenantId}::uuid AND doc_type = 'ORDER'
      FOR UPDATE
    `;

    if (rows.length === 0) {
      await tx.numberSequence.create({
        data: {
          tenantId,
          docType: 'ORDER',
          prefix: 'ORD-',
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
        WHERE tenant_id = ${tenantId}::uuid AND doc_type = 'ORDER'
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

  private async getDispatchedMap(
    tx: Prisma.TransactionClient,
    tenantId: string,
    orderLineIds: string[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (orderLineIds.length === 0) return map;

    const lines = await tx.challanLine.findMany({
      where: {
        tenantId,
        orderLineId: { in: orderLineIds },
        challan: {
          direction: 'outward',
          status: 'posted',
        },
      },
      select: {
        orderLineId: true,
        quantity: true,
      },
    });

    const grouped = new Map<string, string[]>();
    for (const l of lines) {
      if (!l.orderLineId) continue;
      const arr = grouped.get(l.orderLineId) ?? [];
      arr.push(l.quantity.toFixed(4));
      grouped.set(l.orderLineId, arr);
    }

    for (const [lineId, qtys] of grouped.entries()) {
      map.set(lineId, addQty(qtys));
    }
    return map;
  }

  private async getProductionProgressMap(
    tx: Prisma.TransactionClient,
    tenantId: string,
    orderLineIds: string[],
  ): Promise<
    Map<
      string,
      {
        plannedQty: string;
        grossProducedQty: string;
        rejectedQty: string;
        acceptedGoodQty: string;
        verifiedGoodQty: string;
      }
    >
  > {
    const map = new Map<
      string,
      {
        plannedQty: string;
        grossProducedQty: string;
        rejectedQty: string;
        acceptedGoodQty: string;
        verifiedGoodQty: string;
      }
    >();
    if (orderLineIds.length === 0) return map;

    const jobCards = await tx.jobCard.findMany({
      where: { tenantId, orderLineId: { in: orderLineIds }, status: { not: 'cancelled' } },
      include: {
        operations: {
          where: { status: { not: 'cancelled' } },
          orderBy: { sequenceNumber: 'asc' },
          select: { id: true },
        },
        productionLogs: { where: { isReversed: false } },
        inspections: { where: { productionLog: { isReversed: false } } },
      },
    });

    for (const lineId of orderLineIds) {
      const lineJcs = jobCards.filter((j) => j.orderLineId === lineId);
      const plannedQty = addQty(lineJcs.map((j) => j.plannedQty.toFixed(4)));
      const finalOpIds = new Set(
        lineJcs
          .map((j) => j.operations[j.operations.length - 1]?.id)
          .filter((x): x is string => Boolean(x)),
      );
      const logs = lineJcs.flatMap((j) => j.productionLogs);
      const inspections = lineJcs.flatMap((j) => j.inspections);

      const grossProducedQty = addQty(
        logs
          .filter((l) => !l.isReworkCompletion && finalOpIds.has(l.operationId))
          .map((l) => l.grossProducedQty.toFixed(4)),
      );
      const rejectedQty = addQty([
        ...logs.map((l) => l.rejectedQty.toFixed(4)),
        ...inspections.map((i) => i.rejectedQty.toFixed(4)),
      ]);
      const acceptedGoodQty = addQty(
        inspections
          .filter((i) => finalOpIds.has(i.operationId))
          .map((i) => i.acceptedQty.toFixed(4)),
      );
      const verifiedGoodQty = addQty(
        inspections
          .filter((i) => i.isVerified && finalOpIds.has(i.operationId))
          .map((i) => i.acceptedQty.toFixed(4)),
      );

      map.set(lineId, {
        plannedQty,
        grossProducedQty,
        rejectedQty,
        acceptedGoodQty,
        verifiedGoodQty,
      });
    }
    return map;
  }

  private projectLine(
    line: {
      id: string;
      orderId: string;
      partId: string;
      partRevisionId: string | null;
      descriptionSnapshot: string;
      partNumberSnapshot: string;
      unitSnapshot: string;
      orderedQty: Prisma.Decimal;
      unitRate: Prisma.Decimal;
      lineTotal: Prisma.Decimal;
      dueDate: Date | null;
      notes: string | null;
      createdAt: Date;
      updatedAt: Date;
    },
    dispatchedQty: string,
    role: MembershipRole,
    prod?: {
      plannedQty: string;
      grossProducedQty: string;
      rejectedQty: string;
      acceptedGoodQty: string;
      verifiedGoodQty: string;
    },
  ) {
    const orderedStr = line.orderedQty.toFixed(4);
    const remainingStr = subtractQty(orderedStr, dispatchedQty);
    const base = {
      id: line.id,
      orderId: line.orderId,
      partId: line.partId,
      partRevisionId: line.partRevisionId,
      descriptionSnapshot: line.descriptionSnapshot,
      partNumberSnapshot: line.partNumberSnapshot,
      unitSnapshot: line.unitSnapshot,
      orderedQty: orderedStr,
      plannedQty: prod?.plannedQty ?? '0.0000',
      grossProducedQty: prod?.grossProducedQty ?? '0.0000',
      rejectedQty: prod?.rejectedQty ?? '0.0000',
      acceptedGoodQty: prod?.acceptedGoodQty ?? '0.0000',
      verifiedGoodQty: prod?.verifiedGoodQty ?? '0.0000',
      dispatchedQty,
      remainingQty: remainingStr,
      dueDate: line.dueDate,
      notes: line.notes,
      createdAt: line.createdAt,
      updatedAt: line.updatedAt,
    };

    if (role === 'SUPERVISOR') {
      return base;
    }

    return {
      ...base,
      unitRate: line.unitRate.toFixed(2),
      lineTotal: line.lineTotal.toFixed(2),
    };
  }

  async list(tenantId: string, userId: string, role: MembershipRole, query: ListOrdersQuery) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { timezone: true, atRiskDays: true },
      });
      const timeZone = tenant?.timezone ?? 'Asia/Kolkata';
      const atRiskDays = tenant?.atRiskDays ?? 3;

      const where: Prisma.OrderWhereInput = { tenantId };
      if (query.customerId) where.customerId = query.customerId;
      if (query.status) where.status = query.status;
      if (query.orderDateFrom || query.orderDateTo) {
        where.orderDate = {
          ...(query.orderDateFrom ? { gte: new Date(query.orderDateFrom) } : {}),
          ...(query.orderDateTo ? { lte: new Date(query.orderDateTo) } : {}),
        };
      }
      if (query.dueDateFrom || query.dueDateTo) {
        where.dueDate = {
          ...(query.dueDateFrom ? { gte: new Date(query.dueDateFrom) } : {}),
          ...(query.dueDateTo ? { lte: new Date(query.dueDateTo) } : {}),
        };
      }
      if (query.q) {
        where.OR = [
          { orderNumber: { contains: query.q, mode: 'insensitive' } },
          { customerPoNumber: { contains: query.q, mode: 'insensitive' } },
          { customer: { name: { contains: query.q, mode: 'insensitive' } } },
        ];
      }

      const orderBy: Prisma.OrderOrderByWithRelationInput =
        query.sort === 'order_date_desc'
          ? { orderDate: 'desc' }
          : query.sort === 'number_desc'
            ? { orderNumber: 'desc' }
            : { dueDate: 'asc' };

      const all = await tx.order.findMany({
        where,
        orderBy,
        include: {
          customer: { select: { id: true, customerCode: true, name: true } },
          lines: true,
        },
      });

      const allLineIds = all.flatMap((o) => o.lines.map((l) => l.id));
      const [dispatchedMap, prodMap] = await Promise.all([
        this.getDispatchedMap(tx, tenantId, allLineIds),
        this.getProductionProgressMap(tx, tenantId, allLineIds),
      ]);

      const enriched = all
        .map((o) => {
          const scheduleFlag = this.computeScheduleFlag(o.dueDate, o.status, timeZone, atRiskDays);
          const projectedLines = o.lines.map((l) =>
            this.projectLine(l, dispatchedMap.get(l.id) ?? '0.0000', role, prodMap.get(l.id)),
          );
          const orderTotal = addMoney(o.lines.map((l) => l.lineTotal.toFixed(2)));
          return {
            id: o.id,
            customerId: o.customerId,
            customer: o.customer,
            orderNumber: o.orderNumber,
            customerPoNumber: o.customerPoNumber,
            orderDate: o.orderDate,
            dueDate: o.dueDate,
            currency: o.currency,
            status: o.status,
            scheduleFlag,
            lineCount: o.lines.length,
            version: o.version,
            createdAt: o.createdAt,
            ...(role === 'SUPERVISOR' ? {} : { orderTotal }),
            lines: projectedLines,
          };
        })
        .filter((o) => {
          if (query.bucket === 'late') return o.scheduleFlag === 'late';
          if (query.bucket === 'at_risk') return o.scheduleFlag === 'at_risk';
          return true;
        });

      const total = enriched.length;
      const start = (query.page - 1) * query.pageSize;
      const items = enriched.slice(start, start + query.pageSize);

      return { items, total, page: query.page, pageSize: query.pageSize };
    });
  }

  async getById(tenantId: string, userId: string, role: MembershipRole, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, tenantId },
        include: {
          customer: {
            select: { id: true, customerCode: true, name: true, city: true, state: true },
          },
          lines: { orderBy: { createdAt: 'asc' } },
          challans: {
            orderBy: { challanDate: 'desc' },
            select: {
              id: true,
              direction: true,
              challanNumber: true,
              challanDate: true,
              status: true,
            },
          },
        },
      });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }

      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { timezone: true, atRiskDays: true },
      });
      const lineIds = order.lines.map((l) => l.id);
      const [dispatchedMap, prodMap] = await Promise.all([
        this.getDispatchedMap(tx, tenantId, lineIds),
        this.getProductionProgressMap(tx, tenantId, lineIds),
      ]);
      const orderTotal = addMoney(order.lines.map((l) => l.lineTotal.toFixed(2)));

      return {
        id: order.id,
        customerId: order.customerId,
        customer: order.customer,
        orderNumber: order.orderNumber,
        customerPoNumber: order.customerPoNumber,
        orderDate: order.orderDate,
        dueDate: order.dueDate,
        currency: order.currency,
        status: order.status,
        scheduleFlag: this.computeScheduleFlag(
          order.dueDate,
          order.status,
          tenant?.timezone ?? 'Asia/Kolkata',
          tenant?.atRiskDays ?? 3,
        ),
        notes: order.notes,
        version: order.version,
        cancelledAt: order.cancelledAt,
        cancellationReason: order.cancellationReason,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        ...(role === 'SUPERVISOR' ? {} : { orderTotal }),
        lines: order.lines.map((l) =>
          this.projectLine(l, dispatchedMap.get(l.id) ?? '0.0000', role, prodMap.get(l.id)),
        ),
        challans: order.challans,
      };
    });
  }

  private async validateAndBuildLineData(
    tx: Prisma.TransactionClient,
    tenantId: string,
    customerId: string,
    line: OrderLineInputDto,
  ) {
    const part = await tx.part.findFirst({
      where: { id: line.partId, tenantId },
    });
    if (!part || part.customerId !== customerId) {
      throw new BadRequestException({
        code: 'INVALID_CUSTOMER_PART_RELATION',
        message: 'Part does not belong to the selected customer in this workshop',
      });
    }

    const revisionId = line.partRevisionId ?? part.currentRevisionId ?? null;
    if (revisionId) {
      const rev = await tx.partRevision.findFirst({
        where: { id: revisionId, partId: part.id, tenantId },
        select: { id: true },
      });
      if (!rev) {
        throw new BadRequestException({
          code: 'PART_REVISION_NOT_FOUND',
          message: 'Selected part revision is invalid',
        });
      }
    }

    const orderedQty = formatScaled(parseScaled(line.orderedQty, 4), 4);
    const unitRate = formatScaled(parseScaled(line.unitRate, 2), 2);
    const lineTotal = multiplyQtyByRate(orderedQty, unitRate);

    return {
      tenantId,
      partId: part.id,
      partRevisionId: revisionId,
      descriptionSnapshot: part.description
        ? `${part.partName} — ${part.description}`
        : part.partName,
      partNumberSnapshot: part.partNumber,
      unitSnapshot: part.unit,
      orderedQty,
      unitRate,
      lineTotal,
      dueDate: line.dueDate ? new Date(line.dueDate) : null,
      notes: line.notes ?? null,
    };
  }

  async create(tenantId: string, userId: string, dto: CreateOrderDto, requestId?: string) {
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

      const orderNumber = await this.allocateOrderNumber(tx, tenantId, userId);

      const linePayloads = [];
      for (const l of dto.lines) {
        linePayloads.push(await this.validateAndBuildLineData(tx, tenantId, dto.customerId, l));
      }

      const createdOrder = await tx.order.create({
        data: {
          tenantId,
          customerId: dto.customerId,
          orderNumber,
          customerPoNumber: dto.customerPoNumber ?? null,
          orderDate: new Date(dto.orderDate),
          dueDate: new Date(dto.dueDate),
          currency: dto.currency,
          status: 'draft',
          notes: dto.notes ?? null,
          createdBy: userId,
          updatedBy: userId,
        },
      });

      await tx.orderLine.createMany({
        data: linePayloads.map((lp) => ({
          ...lp,
          orderId: createdOrder.id,
        })),
      });

      const order = await tx.order.findUniqueOrThrow({
        where: { id: createdOrder.id },
        include: { lines: true },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_CREATED',
        entityType: 'order',
        entityId: order.id,
        after: {
          orderNumber: order.orderNumber,
          customerId: order.customerId,
          lineCount: order.lines.length,
        },
        requestId,
      });

      return order;
    });
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateOrderDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.order.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Order was modified by another user',
        });
      }
      if (existing.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS_TRANSITION',
          message: 'Only draft orders can be edited directly',
        });
      }

      const updated = await tx.order.update({
        where: { id: existing.id },
        data: {
          customerPoNumber:
            dto.customerPoNumber !== undefined ? dto.customerPoNumber : existing.customerPoNumber,
          orderDate: dto.orderDate ? new Date(dto.orderDate) : existing.orderDate,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : existing.dueDate,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          version: { increment: 1 },
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_UPDATED',
        entityType: 'order',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async confirm(tenantId: string, userId: string, id: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id, tenantId },
        include: { lines: { select: { id: true } } },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }
      if (existing.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS_TRANSITION',
          message: `Cannot confirm order in status ${existing.status}`,
        });
      }
      if (existing.lines.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_ORDER_QUANTITY',
          message: 'Cannot confirm an order with no lines',
        });
      }

      const updated = await tx.order.update({
        where: { id: existing.id },
        data: { status: 'confirmed', version: { increment: 1 }, updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_CONFIRMED',
        entityType: 'order',
        entityId: updated.id,
        before: { status: existing.status },
        after: { status: 'confirmed' },
        requestId,
      });

      return updated;
    });
  }

  async cancel(tenantId: string, userId: string, id: string, reason: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.order.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }
      if (existing.status === 'cancelled') {
        throw new ConflictException({
          code: 'ORDER_ALREADY_CANCELLED',
          message: 'Order is already cancelled',
        });
      }
      if (existing.status !== 'draft' && existing.status !== 'confirmed') {
        throw new ConflictException({
          code: 'ORDER_CANNOT_BE_CANCELLED',
          message: `Order in status ${existing.status} cannot be cancelled`,
        });
      }

      const postedOutward = await tx.challan.findFirst({
        where: { tenantId, orderId: existing.id, direction: 'outward', status: 'posted' },
        select: { id: true, challanNumber: true },
      });
      if (postedOutward) {
        throw new ConflictException({
          code: 'ORDER_CANNOT_BE_CANCELLED',
          message: `Cannot cancel order with posted outward challan ${postedOutward.challanNumber}`,
        });
      }

      const updated = await tx.order.update({
        where: { id: existing.id },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          cancelledBy: userId,
          cancellationReason: reason,
          version: { increment: 1 },
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_CANCELLED',
        entityType: 'order',
        entityId: updated.id,
        before: { status: existing.status },
        after: { status: 'cancelled', reason },
        requestId,
      });

      return updated;
    });
  }

  async listLines(tenantId: string, userId: string, role: MembershipRole, orderId: string) {
    const order = await this.getById(tenantId, userId, role, orderId);
    return order.lines;
  }

  async addLine(
    tenantId: string,
    userId: string,
    orderId: string,
    dto: OrderLineInputDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, tenantId } });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }
      if (order.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS_TRANSITION',
          message: 'Lines can only be added to draft orders',
        });
      }

      const data = await this.validateAndBuildLineData(tx, tenantId, order.customerId, dto);
      const created = await tx.orderLine.create({
        data: { ...data, orderId: order.id },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_LINE_ADDED',
        entityType: 'order_line',
        entityId: created.id,
        after: {
          orderId: order.id,
          partNumber: created.partNumberSnapshot,
          orderedQty: created.orderedQty.toFixed(4),
        },
        requestId,
      });

      return created;
    });
  }

  async updateLine(
    tenantId: string,
    userId: string,
    orderId: string,
    lineId: string,
    dto: UpdateOrderLineDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, tenantId } });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }
      if (order.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS_TRANSITION',
          message: 'Lines can only be edited on draft orders',
        });
      }
      const existing = await tx.orderLine.findFirst({ where: { id: lineId, orderId, tenantId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'ORDER_LINE_NOT_FOUND',
          message: 'Order line not found',
        });
      }

      const orderedQty = dto.orderedQty
        ? formatScaled(parseScaled(dto.orderedQty, 4), 4)
        : existing.orderedQty.toFixed(4);
      const unitRate = dto.unitRate
        ? formatScaled(parseScaled(dto.unitRate, 2), 2)
        : existing.unitRate.toFixed(2);
      const lineTotal = multiplyQtyByRate(orderedQty, unitRate);

      const updated = await tx.orderLine.update({
        where: { id: existing.id },
        data: {
          orderedQty,
          unitRate,
          lineTotal,
          dueDate:
            dto.dueDate !== undefined
              ? dto.dueDate
                ? new Date(dto.dueDate)
                : null
              : existing.dueDate,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_LINE_UPDATED',
        entityType: 'order_line',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async deleteLine(
    tenantId: string,
    userId: string,
    orderId: string,
    lineId: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId },
        include: { lines: { select: { id: true } } },
      });
      if (!order) {
        throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'Order not found' });
      }
      if (order.status !== 'draft') {
        throw new ConflictException({
          code: 'INVALID_ORDER_STATUS_TRANSITION',
          message: 'Lines can only be deleted from draft orders',
        });
      }
      if (order.lines.length <= 1) {
        throw new ConflictException({
          code: 'INVALID_ORDER_QUANTITY',
          message: 'An order must have at least one line',
        });
      }

      const existing = await tx.orderLine.findFirst({ where: { id: lineId, orderId, tenantId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'ORDER_LINE_NOT_FOUND',
          message: 'Order line not found',
        });
      }

      await tx.orderLine.delete({ where: { id: existing.id } });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'ORDER_LINE_DELETED',
        entityType: 'order_line',
        entityId: existing.id,
        requestId,
      });

      return { deleted: true, id: existing.id };
    });
  }
}
