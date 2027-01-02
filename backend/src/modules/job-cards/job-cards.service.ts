import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MembershipRole, Prisma } from '@prisma/client';
import { addQty, compareQty, formatScaled, parseScaled, subtractQty } from '../../common/decimal';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  AssignOperationDto,
  CreateJobCardDto,
  CreateOperationInputDto,
  ListJobCardsQuery,
  UpdateJobCardDto,
  UpdateOperationDto,
} from './job-cards.schema';

@Injectable()
export class JobCardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async allocateJobCardNumber(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
  ): Promise<string> {
    let rows = await tx.$queryRaw<
      Array<{ id: string; prefix: string; next_value: number; padding: number }>
    >`
      SELECT id, prefix, next_value, padding
      FROM number_sequences
      WHERE tenant_id = ${tenantId}::uuid AND doc_type = 'JOB_CARD'
      FOR UPDATE
    `;

    if (rows.length === 0) {
      await tx.numberSequence.create({
        data: {
          tenantId,
          docType: 'JOB_CARD',
          prefix: 'JC-',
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
        WHERE tenant_id = ${tenantId}::uuid AND doc_type = 'JOB_CARD'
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

  async computeJobCardProgressInTx(
    tx: Prisma.TransactionClient,
    tenantId: string,
    jobCardId: string,
  ) {
    const jc = await tx.jobCard.findFirst({
      where: { id: jobCardId, tenantId },
      include: {
        operations: { orderBy: { sequenceNumber: 'asc' } },
      },
    });
    if (!jc) {
      throw new NotFoundException({ code: 'JOB_CARD_NOT_FOUND', message: 'Job card not found' });
    }

    const logs = await tx.productionLog.findMany({
      where: { tenantId, jobCardId, isReversed: false },
    });
    const inspections = await tx.inspectionRecord.findMany({
      where: { tenantId, jobCardId, productionLog: { isReversed: false } },
    });

    const nonCancelledOps = jc.operations.filter((o) => o.status !== 'cancelled');
    const finalOp = nonCancelledOps[nonCancelledOps.length - 1] ?? null;

    // Gross produced on final operation (excludes rework completions so items aren't double-counted across ops or rework)
    const grossProducedQty = addQty(
      logs
        .filter((l) => !l.isReworkCompletion && (!finalOp || l.operationId === finalOp.id))
        .map((l) => l.grossProducedQty.toFixed(4)),
    );

    const logRejected = logs.map((l) => l.rejectedQty.toFixed(4));
    const inspRejected = inspections.map((i) => i.rejectedQty.toFixed(4));
    const rejectedQty = addQty([...logRejected, ...inspRejected]);

    const logRework = logs.map((l) => l.reworkQty.toFixed(4));
    const inspRework = inspections.map((i) => i.reworkQty.toFixed(4));
    const reworkQty = addQty([...logRework, ...inspRework]);

    const acceptedQty = finalOp
      ? addQty(
          inspections
            .filter((i) => i.operationId === finalOp.id)
            .map((i) => i.acceptedQty.toFixed(4)),
        )
      : '0.0000';
    const verifiedGoodQty = finalOp
      ? addQty(
          inspections
            .filter((i) => i.isVerified && i.operationId === finalOp.id)
            .map((i) => i.acceptedQty.toFixed(4)),
        )
      : '0.0000';

    const plannedStr = jc.plannedQty.toFixed(4);
    const remainingQty = subtractQty(plannedStr, verifiedGoodQty);
    const completedOperationCount = nonCancelledOps.filter((o) => o.status === 'completed').length;
    const pendingOperationCount = nonCancelledOps.filter((o) => o.status !== 'completed').length;
    const currentOperation =
      nonCancelledOps.find((o) => o.status !== 'completed') ?? finalOp ?? null;

    return {
      jobCardId: jc.id,
      jobCardNumber: jc.jobCardNumber,
      plannedQty: plannedStr,
      grossProducedQty,
      rejectedQty,
      reworkQty,
      acceptedQty,
      verifiedGoodQty,
      remainingQty: compareQty(remainingQty, '0.0000') < 0 ? '0.0000' : remainingQty,
      completedOperationCount,
      pendingOperationCount,
      currentOperation: currentOperation
        ? {
            id: currentOperation.id,
            sequenceNumber: currentOperation.sequenceNumber,
            operationName: currentOperation.operationName,
            status: currentOperation.status,
          }
        : null,
    };
  }

  async list(tenantId: string, userId: string, role: MembershipRole, query: ListJobCardsQuery) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const where: Prisma.JobCardWhereInput = { tenantId };
      if (query.status !== 'all') where.status = query.status;
      if (query.orderId) where.orderId = query.orderId;
      if (role === 'OPERATOR') {
        where.operations = { some: { assignedUserId: userId } };
      }
      if (query.q) {
        where.OR = [
          { jobCardNumber: { contains: query.q, mode: 'insensitive' } },
          { partNumberSnapshot: { contains: query.q, mode: 'insensitive' } },
          { partNameSnapshot: { contains: query.q, mode: 'insensitive' } },
        ];
      }

      const [total, items] = await Promise.all([
        tx.jobCard.count({ where }),
        tx.jobCard.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            operations: { orderBy: { sequenceNumber: 'asc' } },
          },
        }),
      ]);

      const enriched = [];
      for (const jc of items) {
        const progress = await this.computeJobCardProgressInTx(tx, tenantId, jc.id);
        enriched.push({
          ...jc,
          plannedQty: jc.plannedQty.toFixed(4),
          progress,
        });
      }

      return { items: enriched, total, page: query.page, pageSize: query.pageSize };
    });
  }

  async getById(tenantId: string, userId: string, role: MembershipRole, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const jc = await tx.jobCard.findFirst({
        where: { id, tenantId },
        include: {
          operations: {
            orderBy: { sequenceNumber: 'asc' },
            include: {
              machine: { select: { id: true, code: true, name: true, status: true } },
            },
          },
        },
      });
      if (!jc) {
        throw new NotFoundException({ code: 'JOB_CARD_NOT_FOUND', message: 'Job card not found' });
      }
      if (role === 'OPERATOR' && !jc.operations.some((op) => op.assignedUserId === userId)) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Operators can only access assigned job cards',
        });
      }

      const progress = await this.computeJobCardProgressInTx(tx, tenantId, jc.id);
      return {
        ...jc,
        plannedQty: jc.plannedQty.toFixed(4),
        operations: jc.operations.map((op) => ({
          ...op,
          plannedQty: op.plannedQty.toFixed(4),
          plannedCycleMinutes: op.plannedCycleMinutes.toFixed(2),
        })),
        progress,
      };
    });
  }

  async create(tenantId: string, userId: string, dto: CreateJobCardDto, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const lockedLines = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM order_lines WHERE id = ${dto.orderLineId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE
      `;
      if (lockedLines.length === 0) {
        throw new NotFoundException({
          code: 'ORDER_LINE_NOT_FOUND',
          message: 'Order line not found',
        });
      }

      const line = await tx.orderLine.findUniqueOrThrow({
        where: { id: dto.orderLineId },
        include: {
          order: true,
          part: true,
          partRevision: true,
        },
      });

      const allowedOrderStatuses = new Set([
        'confirmed',
        'in_production',
        'ready_to_dispatch',
        'partially_dispatched',
      ]);
      if (!allowedOrderStatuses.has(line.order.status)) {
        throw new ConflictException({
          code: 'ORDER_NOT_CONFIRMED',
          message: `Job cards can only be issued for confirmed orders (current status: ${line.order.status})`,
        });
      }

      const existingJcs = await tx.jobCard.findMany({
        where: { tenantId, orderLineId: line.id, status: { not: 'cancelled' } },
        select: { plannedQty: true },
      });
      const existingPlanned = addQty(existingJcs.map((j) => j.plannedQty.toFixed(4)));
      const plannedQtyStr = formatScaled(parseScaled(dto.plannedQty, 4), 4);
      const totalPlanned = addQty([existingPlanned, plannedQtyStr]);

      if (compareQty(totalPlanned, line.orderedQty.toFixed(4)) > 0) {
        throw new ConflictException({
          code: 'PLANNED_EXCEEDS_ORDERED_QUANTITY',
          message: `Total planned quantity (${totalPlanned}) exceeds ordered quantity (${line.orderedQty.toFixed(4)})`,
        });
      }

      const jobCardNumber = await this.allocateJobCardNumber(tx, tenantId, userId);

      const jc = await tx.jobCard.create({
        data: {
          tenantId,
          jobCardNumber,
          orderId: line.orderId,
          orderLineId: line.id,
          customerId: line.order.customerId,
          partId: line.partId,
          partRevisionId: line.partRevisionId,
          partNumberSnapshot: line.partNumberSnapshot,
          partNameSnapshot: line.part.partName,
          drawingRevisionSnapshot: line.partRevision?.revisionLabel ?? null,
          unitSnapshot: line.unitSnapshot,
          plannedQty: plannedQtyStr,
          plannedStartDate: dto.plannedStartDate ? new Date(dto.plannedStartDate) : null,
          targetCompletionDate: dto.targetCompletionDate
            ? new Date(dto.targetCompletionDate)
            : null,
          priority: dto.priority,
          status: 'not_started',
          notes: dto.notes ?? null,
          createdBy: userId,
          updatedBy: userId,
        },
      });

      if (dto.operations && dto.operations.length > 0) {
        await tx.jobCardOperation.createMany({
          data: dto.operations.map((op) => ({
            tenantId,
            jobCardId: jc.id,
            sequenceNumber: op.sequenceNumber,
            operationName: op.operationName,
            operationType: op.operationType,
            instructions: op.instructions ?? null,
            machineId: op.machineId ?? null,
            assignedUserId: op.assignedUserId ?? null,
            plannedQty: op.plannedQty
              ? formatScaled(parseScaled(op.plannedQty, 4), 4)
              : plannedQtyStr,
            plannedSetupMinutes: op.plannedSetupMinutes,
            plannedCycleMinutes: formatScaled(parseScaled(op.plannedCycleMinutes, 2), 2),
            plannedStart: op.plannedStart ? new Date(op.plannedStart) : null,
            plannedCompletion: op.plannedCompletion ? new Date(op.plannedCompletion) : null,
            status: 'not_started',
            notes: op.notes ?? null,
            createdBy: userId,
          })),
        });
      }

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'JOB_CARD_CREATED',
        entityType: 'job_card',
        entityId: jc.id,
        after: {
          jobCardNumber: jc.jobCardNumber,
          orderLineId: jc.orderLineId,
          plannedQty: plannedQtyStr,
        },
        requestId,
      });

      return tx.jobCard.findUniqueOrThrow({
        where: { id: jc.id },
        include: { operations: { orderBy: { sequenceNumber: 'asc' } } },
      });
    });
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateJobCardDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.jobCard.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'JOB_CARD_NOT_FOUND', message: 'Job card not found' });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Job card was modified by another user',
        });
      }
      if (existing.status === 'cancelled' || existing.status === 'completed') {
        throw new ConflictException({
          code: 'INVALID_JOB_STATUS',
          message: `Cannot update job card in status ${existing.status}`,
        });
      }

      const updated = await tx.jobCard.update({
        where: { id: existing.id },
        data: {
          plannedStartDate:
            dto.plannedStartDate !== undefined
              ? dto.plannedStartDate
                ? new Date(dto.plannedStartDate)
                : null
              : existing.plannedStartDate,
          targetCompletionDate:
            dto.targetCompletionDate !== undefined
              ? dto.targetCompletionDate
                ? new Date(dto.targetCompletionDate)
                : null
              : existing.targetCompletionDate,
          priority: dto.priority ?? existing.priority,
          status: dto.status ?? existing.status,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          version: { increment: 1 },
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'JOB_CARD_UPDATED',
        entityType: 'job_card',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async cancel(tenantId: string, userId: string, id: string, reason: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.jobCard.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'JOB_CARD_NOT_FOUND', message: 'Job card not found' });
      }
      if (existing.status === 'cancelled') {
        throw new ConflictException({
          code: 'JOB_CARD_ALREADY_CANCELLED',
          message: 'Job card is already cancelled',
        });
      }

      const activeLog = await tx.productionLog.findFirst({
        where: { tenantId, jobCardId: existing.id, isReversed: false },
        select: { id: true },
      });
      if (activeLog) {
        throw new ConflictException({
          code: 'JOB_CARD_HAS_PRODUCTION',
          message: 'Cannot cancel a job card with active production logs',
        });
      }

      const updated = await tx.jobCard.update({
        where: { id: existing.id },
        data: {
          status: 'cancelled',
          cancellationReason: reason,
          cancelledAt: new Date(),
          cancelledBy: userId,
          version: { increment: 1 },
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'JOB_CARD_CANCELLED',
        entityType: 'job_card',
        entityId: updated.id,
        after: { reason },
        requestId,
      });

      return updated;
    });
  }

  async listOperations(tenantId: string, userId: string, role: MembershipRole, jobCardId: string) {
    const jc = await this.getById(tenantId, userId, role, jobCardId);
    return jc.operations;
  }

  async addOperation(
    tenantId: string,
    userId: string,
    jobCardId: string,
    dto: CreateOperationInputDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const jc = await tx.jobCard.findFirst({ where: { id: jobCardId, tenantId } });
      if (!jc) {
        throw new NotFoundException({ code: 'JOB_CARD_NOT_FOUND', message: 'Job card not found' });
      }
      if (jc.status === 'cancelled' || jc.status === 'completed') {
        throw new ConflictException({
          code: 'INVALID_JOB_STATUS',
          message: `Cannot add operation to job card in status ${jc.status}`,
        });
      }

      const created = await tx.jobCardOperation.create({
        data: {
          tenantId,
          jobCardId,
          sequenceNumber: dto.sequenceNumber,
          operationName: dto.operationName,
          operationType: dto.operationType,
          instructions: dto.instructions ?? null,
          machineId: dto.machineId ?? null,
          assignedUserId: dto.assignedUserId ?? null,
          plannedQty: dto.plannedQty
            ? formatScaled(parseScaled(dto.plannedQty, 4), 4)
            : jc.plannedQty,
          plannedSetupMinutes: dto.plannedSetupMinutes,
          plannedCycleMinutes: formatScaled(parseScaled(dto.plannedCycleMinutes, 2), 2),
          plannedStart: dto.plannedStart ? new Date(dto.plannedStart) : null,
          plannedCompletion: dto.plannedCompletion ? new Date(dto.plannedCompletion) : null,
          status: 'not_started',
          notes: dto.notes ?? null,
          createdBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'OPERATION_ADDED',
        entityType: 'job_card_operation',
        entityId: created.id,
        after: {
          jobCardId,
          sequenceNumber: created.sequenceNumber,
          operationName: created.operationName,
        },
        requestId,
      });

      return created;
    });
  }

  async updateOperation(
    tenantId: string,
    userId: string,
    opId: string,
    dto: UpdateOperationDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.jobCardOperation.findFirst({ where: { id: opId, tenantId } });
      if (!existing) {
        throw new NotFoundException({
          code: 'OPERATION_NOT_FOUND',
          message: 'Operation not found',
        });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Operation was modified by another user',
        });
      }
      if (existing.status === 'completed' || existing.status === 'cancelled') {
        throw new ConflictException({
          code: 'INVALID_OPERATION_STATUS',
          message: 'Completed or cancelled operations cannot be edited directly',
        });
      }

      const updated = await tx.jobCardOperation.update({
        where: { id: existing.id },
        data: {
          operationName: dto.operationName ?? existing.operationName,
          operationType: dto.operationType ?? existing.operationType,
          instructions: dto.instructions !== undefined ? dto.instructions : existing.instructions,
          plannedSetupMinutes: dto.plannedSetupMinutes ?? existing.plannedSetupMinutes,
          plannedCycleMinutes:
            dto.plannedCycleMinutes !== undefined
              ? formatScaled(parseScaled(dto.plannedCycleMinutes, 2), 2)
              : existing.plannedCycleMinutes,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          version: { increment: 1 },
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'OPERATION_UPDATED',
        entityType: 'job_card_operation',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async assignOperation(
    tenantId: string,
    userId: string,
    opId: string,
    dto: AssignOperationDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const op = await tx.jobCardOperation.findFirst({ where: { id: opId, tenantId } });
      if (!op) {
        throw new NotFoundException({
          code: 'OPERATION_NOT_FOUND',
          message: 'Operation not found',
        });
      }

      if (dto.machineId) {
        const machine = await tx.machine.findFirst({
          where: { id: dto.machineId, tenantId, status: 'active' },
          select: { id: true },
        });
        if (!machine) {
          throw new BadRequestException({
            code: 'MACHINE_NOT_ACTIVE',
            message: 'Assigned machine must be active in this workshop',
          });
        }
      }

      if (dto.assignedUserId) {
        const member = await tx.membership.findFirst({
          where: { tenantId, userId: dto.assignedUserId, active: true },
          select: { id: true },
        });
        if (!member) {
          throw new BadRequestException({
            code: 'OPERATOR_NOT_ACTIVE',
            message: 'Assigned user must have an active membership in this workshop',
          });
        }
      }

      const updated = await tx.jobCardOperation.update({
        where: { id: op.id },
        data: {
          machineId: dto.machineId !== undefined ? dto.machineId : op.machineId,
          assignedUserId: dto.assignedUserId !== undefined ? dto.assignedUserId : op.assignedUserId,
          version: { increment: 1 },
        },
      });

      await tx.operationAssignmentHistory.create({
        data: {
          tenantId,
          operationId: op.id,
          previousMachineId: op.machineId,
          newMachineId: updated.machineId,
          previousUserId: op.assignedUserId,
          newUserId: updated.assignedUserId,
          reason: dto.reason ?? null,
          changedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'OPERATION_ASSIGNED',
        entityType: 'job_card_operation',
        entityId: op.id,
        before: { machineId: op.machineId, assignedUserId: op.assignedUserId },
        after: {
          machineId: updated.machineId,
          assignedUserId: updated.assignedUserId,
          reason: dto.reason ?? null,
        },
        requestId,
      });

      return updated;
    });
  }

  async startOperation(
    tenantId: string,
    userId: string,
    role: MembershipRole,
    opId: string,
    overrideReason?: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const op = await tx.jobCardOperation.findFirst({ where: { id: opId, tenantId } });
      if (!op) {
        throw new NotFoundException({
          code: 'OPERATION_NOT_FOUND',
          message: 'Operation not found',
        });
      }
      if (role === 'OPERATOR' && op.assignedUserId !== userId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'You are not assigned to this operation',
        });
      }

      const incompletePrior = await tx.jobCardOperation.findFirst({
        where: {
          tenantId,
          jobCardId: op.jobCardId,
          sequenceNumber: { lt: op.sequenceNumber },
          status: { notIn: ['completed', 'cancelled'] },
        },
      });

      if (incompletePrior) {
        if ((role === 'SUPERVISOR' || role === 'OWNER') && overrideReason) {
          await this.audit.logInTx(tx, {
            tenantId,
            actorUserId: userId,
            action: 'OPERATION_SEQUENCE_OVERRIDDEN',
            entityType: 'job_card_operation',
            entityId: op.id,
            after: { priorOperationId: incompletePrior.id, reason: overrideReason },
            requestId,
          });
        } else {
          throw new ConflictException({
            code: 'PREREQUISITE_OPERATION_INCOMPLETE',
            message: `Previous operation #${incompletePrior.sequenceNumber} (${incompletePrior.operationName}) must be completed first`,
          });
        }
      }

      const updated = await tx.jobCardOperation.update({
        where: { id: op.id },
        data: {
          status: 'in_progress',
          actualStart: op.actualStart ?? new Date(),
          version: { increment: 1 },
        },
      });

      await tx.jobCard.updateMany({
        where: { id: op.jobCardId, tenantId, status: 'not_started' },
        data: { status: 'in_progress', updatedBy: userId },
      });

      return updated;
    });
  }

  async completeOperation(
    tenantId: string,
    userId: string,
    role: MembershipRole,
    opId: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const op = await tx.jobCardOperation.findFirst({ where: { id: opId, tenantId } });
      if (!op) {
        throw new NotFoundException({
          code: 'OPERATION_NOT_FOUND',
          message: 'Operation not found',
        });
      }
      if (role === 'OPERATOR' && op.assignedUserId !== userId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'You are not assigned to this operation',
        });
      }
      if (op.status === 'cancelled') {
        throw new ConflictException({
          code: 'INVALID_OPERATION_STATUS',
          message: 'Cancelled operation cannot be completed',
        });
      }

      const updated = await tx.jobCardOperation.update({
        where: { id: op.id },
        data: {
          status: 'completed',
          actualCompletion: new Date(),
          version: { increment: 1 },
        },
      });

      const remaining = await tx.jobCardOperation.count({
        where: {
          tenantId,
          jobCardId: op.jobCardId,
          status: { notIn: ['completed', 'cancelled'] },
        },
      });
      if (remaining === 0) {
        await tx.jobCard.update({
          where: { id: op.jobCardId },
          data: { status: 'completed', updatedBy: userId },
        });
      }

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'OPERATION_COMPLETED',
        entityType: 'job_card_operation',
        entityId: updated.id,
        requestId,
      });

      return updated;
    });
  }

  async reopenOperation(
    tenantId: string,
    userId: string,
    opId: string,
    reason: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const op = await tx.jobCardOperation.findFirst({ where: { id: opId, tenantId } });
      if (!op) {
        throw new NotFoundException({
          code: 'OPERATION_NOT_FOUND',
          message: 'Operation not found',
        });
      }
      if (op.status !== 'completed') {
        throw new ConflictException({
          code: 'INVALID_OPERATION_STATUS',
          message: 'Only completed operations can be reopened',
        });
      }

      const updated = await tx.jobCardOperation.update({
        where: { id: op.id },
        data: { status: 'in_progress', version: { increment: 1 } },
      });

      await tx.jobCard.update({
        where: { id: op.jobCardId },
        data: { status: 'in_progress', updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'OPERATION_REOPENED',
        entityType: 'job_card_operation',
        entityId: updated.id,
        after: { reason },
        requestId,
      });

      return updated;
    });
  }

  async getProgress(tenantId: string, userId: string, role: MembershipRole, jobCardId: string) {
    if (role === 'OPERATOR') {
      await this.getById(tenantId, userId, role, jobCardId);
    }
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) =>
      this.computeJobCardProgressInTx(tx, tenantId, jobCardId),
    );
  }
}
