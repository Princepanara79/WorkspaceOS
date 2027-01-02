import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MembershipRole, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { addQty, compareQty, formatScaled, parseScaled } from '../../common/decimal';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateProductionLogDto,
  InspectProductionLogDto,
  ListProductionLogsQuery,
} from './production.schema';

@Injectable()
export class ProductionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private computePayloadHash(operationId: string, dto: CreateProductionLogDto): string {
    const canonical = JSON.stringify({
      operationId,
      machineId: dto.machineId ?? null,
      operatorId: dto.operatorId ?? null,
      grossProducedQty: formatScaled(parseScaled(dto.grossProducedQty, 4), 4),
      rejectedQty: formatScaled(parseScaled(dto.rejectedQty, 4), 4),
      reworkQty: formatScaled(parseScaled(dto.reworkQty, 4), 4),
      isReworkCompletion: dto.isReworkCompletion,
      reworkSourceLogId: dto.reworkSourceLogId ?? null,
    });
    return createHash('sha256').update(canonical).digest('hex');
  }

  async recordLog(
    tenantId: string,
    userId: string,
    role: MembershipRole,
    operationId: string,
    dto: CreateProductionLogDto,
    requestId?: string,
  ) {
    const payloadHash = this.computePayloadHash(operationId, dto);

    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      // 1. Check idempotency key first
      const existing = await tx.productionLog.findUnique({
        where: { tenantId_clientUpdateId: { tenantId, clientUpdateId: dto.clientUpdateId } },
      });
      if (existing) {
        if (existing.payloadHash !== payloadHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'clientUpdateId was already used with a different payload',
          });
        }
        return {
          ...existing,
          grossProducedQty: existing.grossProducedQty.toFixed(4),
          rejectedQty: existing.rejectedQty.toFixed(4),
          reworkQty: existing.reworkQty.toFixed(4),
          idempotentReplay: true,
        };
      }

      // 2. Lock operation and validate assignment & sequence
      const lockedOps = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM job_card_operations
        WHERE id = ${operationId}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE
      `;
      if (lockedOps.length === 0) {
        throw new NotFoundException({
          code: 'OPERATION_NOT_FOUND',
          message: 'Operation not found',
        });
      }

      const op = await tx.jobCardOperation.findUniqueOrThrow({
        where: { id: operationId },
        include: { jobCard: true },
      });

      if (op.status === 'cancelled' || op.jobCard.status === 'cancelled') {
        throw new ConflictException({
          code: 'INVALID_OPERATION_STATUS',
          message: 'Cannot log production on a cancelled operation or job card',
        });
      }

      if (role === 'OPERATOR') {
        if (op.assignedUserId !== userId) {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: 'Operators can only log production for their assigned operations',
          });
        }
        if (dto.operatorId && dto.operatorId !== userId) {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: 'Operators cannot log production on behalf of another user',
          });
        }
      }

      const effectiveOperatorId = dto.operatorId ?? userId;
      const effectiveMachineId = dto.machineId ?? op.machineId ?? null;

      if (effectiveMachineId) {
        const machine = await tx.machine.findFirst({
          where: { id: effectiveMachineId, tenantId },
          select: { id: true },
        });
        if (!machine) {
          throw new BadRequestException({
            code: 'MACHINE_NOT_FOUND',
            message: 'Machine does not belong to this workshop',
          });
        }
      }

      const grossStr = formatScaled(parseScaled(dto.grossProducedQty, 4), 4);
      const rejStr = formatScaled(parseScaled(dto.rejectedQty, 4), 4);
      const rewStr = formatScaled(parseScaled(dto.reworkQty, 4), 4);
      const producedAt = dto.producedAt ? new Date(dto.producedAt) : new Date();

      if (dto.isReworkCompletion) {
        if (!dto.reworkSourceLogId) {
          throw new BadRequestException({
            code: 'REWORK_SOURCE_LOG_REQUIRED',
            message: 'reworkSourceLogId is required when logging rework completion',
          });
        }
        const sourceLocked = await tx.$queryRaw<
          Array<{ id: string; is_reversed: boolean; rework_qty: string }>
        >`
          SELECT id, is_reversed, rework_qty::text
          FROM production_logs
          WHERE id = ${dto.reworkSourceLogId}::uuid
            AND tenant_id = ${tenantId}::uuid
            AND operation_id = ${op.id}::uuid
          FOR UPDATE
        `;
        const sourceRow = sourceLocked[0];
        if (!sourceRow || sourceRow.is_reversed) {
          throw new ConflictException({
            code: 'INVALID_REWORK_SOURCE_LOG',
            message: 'Rework source production log not found on this operation or was reversed',
          });
        }
        const sourceInspections = await tx.inspectionRecord.findMany({
          where: { tenantId, productionLogId: dto.reworkSourceLogId },
          select: { reworkQty: true },
        });
        const eligibleRework = addQty([
          parseScaled(sourceRow.rework_qty, 4) > 0n
            ? formatScaled(parseScaled(sourceRow.rework_qty, 4), 4)
            : '0.0000',
          ...sourceInspections.map((i) => i.reworkQty.toFixed(4)),
        ]);
        const priorReworkLogs = await tx.productionLog.findMany({
          where: {
            tenantId,
            reworkSourceLogId: dto.reworkSourceLogId,
            isReworkCompletion: true,
            isReversed: false,
          },
          select: { grossProducedQty: true },
        });
        const completedRework = addQty(priorReworkLogs.map((l) => l.grossProducedQty.toFixed(4)));
        const nextReworkTotal = addQty([completedRework, grossStr]);
        if (compareQty(nextReworkTotal, eligibleRework) > 0) {
          throw new ConflictException({
            code: 'REWORK_QUANTITY_EXCEEDED',
            message: `Rework completion (${nextReworkTotal}) exceeds eligible rework quantity (${eligibleRework})`,
          });
        }
      }

      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO production_logs (
          tenant_id, job_card_id, operation_id, machine_id, operator_id,
          gross_produced_qty, rejected_qty, rework_qty,
          is_rework_completion, rework_source_log_id,
          produced_at, shift, downtime_minutes, downtime_reason, notes,
          client_update_id, payload_hash, created_by
        ) VALUES (
          ${tenantId}::uuid, ${op.jobCardId}::uuid, ${op.id}::uuid,
          ${effectiveMachineId}::uuid, ${effectiveOperatorId}::uuid,
          ${grossStr}::numeric(14,4), ${rejStr}::numeric(14,4), ${rewStr}::numeric(14,4),
          ${dto.isReworkCompletion}, ${dto.reworkSourceLogId ?? null}::uuid,
          ${producedAt}, ${dto.shift ?? null}, ${dto.downtimeMinutes}, ${dto.downtimeReason ?? null}, ${dto.notes ?? null},
          ${dto.clientUpdateId}, ${payloadHash}, ${userId}::uuid
        )
        ON CONFLICT (tenant_id, client_update_id) DO NOTHING
        RETURNING id
      `;

      if (inserted.length === 0) {
        const replay = await tx.productionLog.findUniqueOrThrow({
          where: { tenantId_clientUpdateId: { tenantId, clientUpdateId: dto.clientUpdateId } },
        });
        if (replay.payloadHash !== payloadHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'clientUpdateId was already used with a different payload',
          });
        }
        return {
          ...replay,
          grossProducedQty: replay.grossProducedQty.toFixed(4),
          rejectedQty: replay.rejectedQty.toFixed(4),
          reworkQty: replay.reworkQty.toFixed(4),
          idempotentReplay: true,
        };
      }

      const created = await tx.productionLog.findUniqueOrThrow({
        where: { id: inserted[0]!.id },
      });

      // Transition operation, job card, and order into active production
      const nextOpStatus =
        compareQty(rewStr, '0.0000') > 0 ? 'rework_required' : 'awaiting_inspection';

      await tx.jobCardOperation.update({
        where: { id: op.id },
        data: {
          status: op.status === 'completed' ? 'completed' : nextOpStatus,
          actualStart: op.actualStart ?? new Date(),
          version: { increment: 1 },
        },
      });

      await tx.jobCard.updateMany({
        where: {
          id: op.jobCardId,
          tenantId,
          status: { in: ['not_started', 'in_progress', 'partially_completed'] },
        },
        data: {
          status: compareQty(rewStr, '0.0000') > 0 ? 'rework_required' : 'in_progress',
          updatedBy: userId,
        },
      });

      await tx.order.updateMany({
        where: { id: op.jobCard.orderId, tenantId, status: 'confirmed' },
        data: { status: 'in_production', updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PRODUCTION_LOGGED',
        entityType: 'production_log',
        entityId: created.id,
        after: {
          jobCardId: op.jobCardId,
          operationId: op.id,
          grossProducedQty: grossStr,
          rejectedQty: rejStr,
          reworkQty: rewStr,
          isReworkCompletion: dto.isReworkCompletion,
        },
        requestId,
      });

      return {
        ...created,
        grossProducedQty: created.grossProducedQty.toFixed(4),
        rejectedQty: created.rejectedQty.toFixed(4),
        reworkQty: created.reworkQty.toFixed(4),
        idempotentReplay: false,
      };
    });
  }

  async listLogs(
    tenantId: string,
    userId: string,
    role: MembershipRole,
    query: ListProductionLogsQuery,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const where: Prisma.ProductionLogWhereInput = { tenantId };
      if (query.jobCardId) where.jobCardId = query.jobCardId;
      if (query.operationId) where.operationId = query.operationId;
      if (query.includeReversed !== 'true') where.isReversed = false;
      if (role === 'OPERATOR') where.operatorId = userId;

      const [total, items] = await Promise.all([
        tx.productionLog.count({ where }),
        tx.productionLog.findMany({
          where,
          orderBy: { producedAt: 'desc' },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            jobCard: { select: { id: true, jobCardNumber: true, partNumberSnapshot: true } },
            operation: { select: { id: true, sequenceNumber: true, operationName: true } },
            machine: { select: { id: true, code: true, name: true } },
            inspections: true,
          },
        }),
      ]);

      return {
        items: items.map((l) => ({
          ...l,
          grossProducedQty: l.grossProducedQty.toFixed(4),
          rejectedQty: l.rejectedQty.toFixed(4),
          reworkQty: l.reworkQty.toFixed(4),
          inspections: l.inspections.map((i) => ({
            ...i,
            inspectedQty: i.inspectedQty.toFixed(4),
            acceptedQty: i.acceptedQty.toFixed(4),
            rejectedQty: i.rejectedQty.toFixed(4),
            reworkQty: i.reworkQty.toFixed(4),
          })),
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async reverseLog(
    tenantId: string,
    userId: string,
    logId: string,
    reason: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; is_reversed: boolean }>>`
        SELECT id, is_reversed FROM production_logs
        WHERE id = ${logId}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE
      `;
      const row = locked[0];
      if (!row) {
        throw new NotFoundException({
          code: 'PRODUCTION_LOG_NOT_FOUND',
          message: 'Production log not found',
        });
      }
      if (row.is_reversed) {
        throw new ConflictException({
          code: 'PRODUCTION_LOG_ALREADY_REVERSED',
          message: 'Production log has already been reversed',
        });
      }

      const verifiedInsp = await tx.inspectionRecord.findFirst({
        where: { tenantId, productionLogId: logId, isVerified: true },
        select: { id: true },
      });
      if (verifiedInsp) {
        throw new ConflictException({
          code: 'PRODUCTION_LOG_VERIFIED',
          message: 'Cannot reverse a production log that has already been verified',
        });
      }

      await tx.productionLog.update({
        where: { id: logId },
        data: { isReversed: true },
      });

      const reversal = await tx.productionLogReversal.create({
        data: {
          tenantId,
          originalLogId: logId,
          reason,
          reversedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PRODUCTION_LOG_REVERSED',
        entityType: 'production_log',
        entityId: logId,
        after: { reversalId: reversal.id, reason },
        requestId,
      });

      return reversal;
    });
  }

  async inspectLog(
    tenantId: string,
    userId: string,
    logId: string,
    dto: InspectProductionLogDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM production_logs
        WHERE id = ${logId}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException({
          code: 'PRODUCTION_LOG_NOT_FOUND',
          message: 'Production log not found',
        });
      }
      const log = await tx.productionLog.findFirst({
        where: { id: logId, tenantId },
        include: { inspections: true },
      });
      if (!log) {
        throw new NotFoundException({
          code: 'PRODUCTION_LOG_NOT_FOUND',
          message: 'Production log not found',
        });
      }
      if (log.isReversed) {
        throw new ConflictException({
          code: 'PRODUCTION_LOG_ALREADY_REVERSED',
          message: 'Cannot inspect a reversed production log',
        });
      }

      const inspQty = formatScaled(parseScaled(dto.inspectedQty, 4), 4);
      const accQty = formatScaled(parseScaled(dto.acceptedQty, 4), 4);
      const rejQty = formatScaled(parseScaled(dto.rejectedQty, 4), 4);
      const rewQty = formatScaled(parseScaled(dto.reworkQty, 4), 4);

      const sumOutcomes = addQty([accQty, rejQty, rewQty]);
      if (compareQty(sumOutcomes, inspQty) > 0) {
        throw new BadRequestException({
          code: 'INVALID_INSPECTION_QUANTITIES',
          message: 'Accepted + Rejected + Rework cannot exceed Inspected quantity',
        });
      }

      const alreadyInspected = addQty(log.inspections.map((i) => i.inspectedQty.toFixed(4)));
      const totalInspected = addQty([alreadyInspected, inspQty]);
      if (compareQty(totalInspected, log.grossProducedQty.toFixed(4)) > 0) {
        throw new ConflictException({
          code: 'INSPECTION_EXCEEDS_PRODUCED_QUANTITY',
          message: `Total inspected (${totalInspected}) exceeds produced quantity (${log.grossProducedQty.toFixed(4)})`,
        });
      }

      const record = await tx.inspectionRecord.create({
        data: {
          tenantId,
          productionLogId: log.id,
          jobCardId: log.jobCardId,
          operationId: log.operationId,
          inspectedQty: inspQty,
          acceptedQty: accQty,
          rejectedQty: rejQty,
          reworkQty: rewQty,
          result: dto.result,
          isVerified: dto.verifyImmediately,
          inspectorId: userId,
          verifiedBy: dto.verifyImmediately ? userId : null,
          verifiedAt: dto.verifyImmediately ? new Date() : null,
          notes: dto.notes ?? null,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: dto.verifyImmediately
          ? 'PRODUCTION_INSPECTED_AND_VERIFIED'
          : 'PRODUCTION_INSPECTED',
        entityType: 'inspection_record',
        entityId: record.id,
        after: {
          productionLogId: log.id,
          inspectedQty: inspQty,
          acceptedQty: accQty,
          rejectedQty: rejQty,
          reworkQty: rewQty,
          isVerified: dto.verifyImmediately,
        },
        requestId,
      });

      if (dto.verifyImmediately) {
        await this.syncStatusesAfterVerification(
          tx,
          tenantId,
          userId,
          log.jobCardId,
          log.operationId,
        );
      }

      return {
        ...record,
        inspectedQty: record.inspectedQty.toFixed(4),
        acceptedQty: record.acceptedQty.toFixed(4),
        rejectedQty: record.rejectedQty.toFixed(4),
        reworkQty: record.reworkQty.toFixed(4),
      };
    });
  }

  async verifyLog(tenantId: string, userId: string, logId: string, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM production_logs
        WHERE id = ${logId}::uuid AND tenant_id = ${tenantId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException({
          code: 'PRODUCTION_LOG_NOT_FOUND',
          message: 'Production log not found',
        });
      }
      const log = await tx.productionLog.findFirst({
        where: { id: logId, tenantId },
        include: { inspections: true },
      });
      if (!log) {
        throw new NotFoundException({
          code: 'PRODUCTION_LOG_NOT_FOUND',
          message: 'Production log not found',
        });
      }
      if (log.isReversed) {
        throw new ConflictException({
          code: 'PRODUCTION_LOG_ALREADY_REVERSED',
          message: 'Cannot verify a reversed production log',
        });
      }

      const pending = log.inspections.filter((i) => !i.isVerified);
      if (pending.length === 0) {
        throw new ConflictException({
          code: 'NO_PENDING_INSPECTIONS',
          message: 'No unverified inspection records found for this production log',
        });
      }

      await tx.inspectionRecord.updateMany({
        where: { tenantId, productionLogId: logId, isVerified: false },
        data: { isVerified: true, verifiedBy: userId, verifiedAt: new Date() },
      });

      await this.syncStatusesAfterVerification(
        tx,
        tenantId,
        userId,
        log.jobCardId,
        log.operationId,
      );

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'PRODUCTION_VERIFIED',
        entityType: 'production_log',
        entityId: logId,
        after: { verifiedCount: pending.length },
        requestId,
      });

      return { verified: true, productionLogId: logId, verifiedCount: pending.length };
    });
  }

  private async syncStatusesAfterVerification(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
    jobCardId: string,
    operationId: string,
  ) {
    const op = await tx.jobCardOperation.findUnique({ where: { id: operationId } });
    if (op) {
      const verifiedInsp = await tx.inspectionRecord.findMany({
        where: { tenantId, operationId, isVerified: true },
        select: { acceptedQty: true },
      });
      const verifiedTotal = addQty(verifiedInsp.map((i) => i.acceptedQty.toFixed(4)));
      if (compareQty(verifiedTotal, op.plannedQty.toFixed(4)) >= 0) {
        await tx.jobCardOperation.update({
          where: { id: op.id },
          data: { status: 'completed', actualCompletion: op.actualCompletion ?? new Date() },
        });
      } else if (compareQty(verifiedTotal, '0.0000') > 0 && op.status !== 'completed') {
        await tx.jobCardOperation.update({
          where: { id: op.id },
          data: { status: 'partially_completed' },
        });
      }
    }

    const jc = await tx.jobCard.findUnique({
      where: { id: jobCardId },
      include: { operations: { where: { status: { not: 'cancelled' } } } },
    });
    if (jc) {
      const allOpsDone =
        jc.operations.length > 0 && jc.operations.every((o) => o.status === 'completed');
      if (allOpsDone) {
        await tx.jobCard.update({
          where: { id: jc.id },
          data: { status: 'completed', updatedBy: userId },
        });
      }

      // Check if entire order is ready_to_dispatch
      const order = await tx.order.findUnique({
        where: { id: jc.orderId },
        include: { lines: true },
      });
      if (order && (order.status === 'confirmed' || order.status === 'in_production')) {
        let allLinesReady = true;
        for (const ol of order.lines) {
          const lineJcs = await tx.jobCard.findMany({
            where: { tenantId, orderLineId: ol.id, status: { not: 'cancelled' } },
            include: {
              operations: {
                where: { status: { not: 'cancelled' } },
                orderBy: { sequenceNumber: 'asc' },
              },
            },
          });
          const finalOpIds = lineJcs
            .map((j) => j.operations[j.operations.length - 1]?.id)
            .filter((x): x is string => Boolean(x));
          const verifiedLine =
            finalOpIds.length > 0
              ? await tx.inspectionRecord.findMany({
                  where: { tenantId, operationId: { in: finalOpIds }, isVerified: true },
                  select: { acceptedQty: true },
                })
              : [];
          const verifiedLineQty = addQty(verifiedLine.map((v) => v.acceptedQty.toFixed(4)));
          if (compareQty(verifiedLineQty, ol.orderedQty.toFixed(4)) < 0) {
            allLinesReady = false;
            break;
          }
        }
        if (allLinesReady && order.lines.length > 0) {
          await tx.order.update({
            where: { id: order.id },
            data: { status: 'ready_to_dispatch', updatedBy: userId },
          });
        }
      }
    }
  }

  async getDashboard(tenantId: string, userId: string, role: MembershipRole) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const jcWhere: Prisma.JobCardWhereInput = { tenantId, status: { not: 'cancelled' } };
      if (role === 'OPERATOR') {
        jcWhere.operations = { some: { assignedUserId: userId } };
      }

      const jobCards = await tx.jobCard.findMany({
        where: jcWhere,
        include: {
          operations: { orderBy: { sequenceNumber: 'asc' } },
        },
      });

      const now = new Date();
      const activeJobs = jobCards.filter((j) =>
        ['in_progress', 'partially_completed'].includes(j.status),
      ).length;
      const awaitingInspection = jobCards.filter((j) =>
        j.operations.some((o) => o.status === 'awaiting_inspection'),
      ).length;
      const onHold = jobCards.filter((j) => j.status === 'on_hold').length;
      const reworkRequired = jobCards.filter(
        (j) =>
          j.status === 'rework_required' ||
          j.operations.some((o) => o.status === 'rework_required'),
      ).length;
      const delayedJobs = jobCards.filter(
        (j) => j.targetCompletionDate && j.targetCompletionDate < now && j.status !== 'completed',
      ).length;

      const machines = await tx.machine.findMany({
        where: { tenantId, status: 'active' },
        select: { id: true, code: true, name: true },
      });
      const activeOps = await tx.jobCardOperation.findMany({
        where: {
          tenantId,
          status: { in: ['in_progress', 'awaiting_inspection', 'rework_required'] },
        },
        select: { machineId: true },
      });
      const machineLoadMap = new Map<string, number>();
      for (const op of activeOps) {
        if (!op.machineId) continue;
        machineLoadMap.set(op.machineId, (machineLoadMap.get(op.machineId) ?? 0) + 1);
      }

      return {
        summary: {
          totalActiveJobCards: jobCards.filter((j) => j.status !== 'completed').length,
          activeJobs,
          awaitingInspection,
          onHold,
          reworkRequired,
          delayedJobs,
        },
        machineWorkload: machines.map((m) => ({
          id: m.id,
          code: m.code,
          name: m.name,
          activeOperationsCount: machineLoadMap.get(m.id) ?? 0,
        })),
      };
    });
  }
}
