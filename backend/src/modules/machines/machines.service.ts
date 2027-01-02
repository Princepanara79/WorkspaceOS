import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MembershipRole, Prisma } from '@prisma/client';
import { formatScaled, parseScaled } from '../../common/decimal';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateMachineDto, ListMachinesQuery, UpdateMachineDto } from './machines.schema';

@Injectable()
export class MachinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private projectMachine<
    T extends {
      id: string;
      code: string;
      name: string;
      machineType: string;
      hourlyRate: Prisma.Decimal;
      rateIncludesLabour: boolean;
      status: string;
      notes: string | null;
      version: number;
      createdAt: Date;
      updatedAt: Date;
    },
  >(m: T, role: MembershipRole) {
    if (role === 'OPERATOR') {
      return {
        id: m.id,
        code: m.code,
        name: m.name,
        machineType: m.machineType,
        status: m.status,
      };
    }
    if (role === 'SUPERVISOR') {
      return {
        id: m.id,
        code: m.code,
        name: m.name,
        machineType: m.machineType,
        status: m.status,
        notes: m.notes,
        version: m.version,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      };
    }
    return {
      ...m,
      hourlyRate: m.hourlyRate.toFixed(2),
    };
  }

  async list(tenantId: string, userId: string, role: MembershipRole, query: ListMachinesQuery) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const where: Prisma.MachineWhereInput = { tenantId };
      if (query.status !== 'all') where.status = query.status;
      if (query.q) {
        where.OR = [
          { code: { contains: query.q, mode: 'insensitive' } },
          { name: { contains: query.q, mode: 'insensitive' } },
          { machineType: { contains: query.q, mode: 'insensitive' } },
        ];
      }

      const [total, items] = await Promise.all([
        tx.machine.count({ where }),
        tx.machine.findMany({
          where,
          orderBy: { code: 'asc' },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ]);

      return {
        items: items.map((m) => this.projectMachine(m, role)),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getById(tenantId: string, userId: string, role: MembershipRole, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const machine = await tx.machine.findFirst({ where: { id, tenantId } });
      if (!machine) {
        throw new NotFoundException({ code: 'MACHINE_NOT_FOUND', message: 'Machine not found' });
      }
      return this.projectMachine(machine, role);
    });
  }

  async create(
    tenantId: string,
    userId: string,
    role: MembershipRole,
    dto: CreateMachineDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const dup = await tx.machine.findUnique({
        where: { tenantId_code: { tenantId, code: dto.code } },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          code: 'MACHINE_CODE_ALREADY_EXISTS',
          message: `Machine code ${dto.code} already exists`,
          fields: { code: ['Machine code already exists'] },
        });
      }

      const hourlyRate =
        role === 'SUPERVISOR' ? '0.00' : formatScaled(parseScaled(dto.hourlyRate, 2), 2);

      const created = await tx.machine.create({
        data: {
          tenantId,
          code: dto.code,
          name: dto.name,
          machineType: dto.machineType,
          hourlyRate,
          rateIncludesLabour: role === 'SUPERVISOR' ? false : dto.rateIncludesLabour,
          status: dto.status,
          notes: dto.notes ?? null,
          createdBy: userId,
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'MACHINE_CREATED',
        entityType: 'machine',
        entityId: created.id,
        after: { code: created.code, name: created.name, status: created.status },
        requestId,
      });

      return this.projectMachine(created, role);
    });
  }

  async update(
    tenantId: string,
    userId: string,
    role: MembershipRole,
    id: string,
    dto: UpdateMachineDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.machine.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'MACHINE_NOT_FOUND', message: 'Machine not found' });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Machine was modified by another user',
        });
      }

      const updated = await tx.machine.update({
        where: { id: existing.id },
        data: {
          code: dto.code ?? existing.code,
          name: dto.name ?? existing.name,
          machineType: dto.machineType ?? existing.machineType,
          hourlyRate:
            role !== 'SUPERVISOR' && dto.hourlyRate !== undefined
              ? formatScaled(parseScaled(dto.hourlyRate, 2), 2)
              : existing.hourlyRate,
          rateIncludesLabour:
            role !== 'SUPERVISOR' && dto.rateIncludesLabour !== undefined
              ? dto.rateIncludesLabour
              : existing.rateIncludesLabour,
          status: dto.status ?? existing.status,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          version: { increment: 1 },
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'MACHINE_UPDATED',
        entityType: 'machine',
        entityId: updated.id,
        before: { status: existing.status, name: existing.name },
        after: { status: updated.status, name: updated.name },
        requestId,
      });

      return this.projectMachine(updated, role);
    });
  }
}
