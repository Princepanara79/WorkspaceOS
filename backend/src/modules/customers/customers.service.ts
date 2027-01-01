import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { MembershipRole, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateContactDto,
  CreateCustomerDto,
  ListCustomersQuery,
  UpdateContactDto,
  UpdateCustomerDto,
} from './customers.schema';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private projectCustomer<
    T extends {
      id: string;
      customerCode: string;
      name: string;
      legalName: string | null;
      gstin: string | null;
      phone: string | null;
      email: string | null;
      billingAddress: string | null;
      shippingAddress: string | null;
      city: string | null;
      state: string | null;
      pincode: string | null;
      notes: string | null;
      isActive: boolean;
      version: number;
      createdAt: Date;
      updatedAt: Date;
    },
  >(customer: T, role: MembershipRole) {
    if (role === 'SUPERVISOR') {
      return {
        id: customer.id,
        customerCode: customer.customerCode,
        name: customer.name,
        city: customer.city,
        state: customer.state,
        isActive: customer.isActive,
      };
    }
    return customer;
  }

  async list(tenantId: string, userId: string, role: MembershipRole, query: ListCustomersQuery) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const where: Prisma.CustomerWhereInput = { tenantId };
      if (query.isActive === 'true') where.isActive = true;
      if (query.isActive === 'false') where.isActive = false;

      if (query.q) {
        const q = query.q;
        where.OR = [
          { name: { contains: q, mode: 'insensitive' } },
          { customerCode: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
          {
            contacts: {
              some: { name: { contains: q, mode: 'insensitive' } },
            },
          },
        ];
      }

      const orderBy: Prisma.CustomerOrderByWithRelationInput =
        query.sort === 'name_desc'
          ? { name: 'desc' }
          : query.sort === 'code_asc'
            ? { customerCode: 'asc' }
            : query.sort === 'created_desc'
              ? { createdAt: 'desc' }
              : { name: 'asc' };

      const [total, items] = await Promise.all([
        tx.customer.count({ where }),
        tx.customer.findMany({
          where,
          orderBy,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ]);

      return {
        items: items.map((c) => this.projectCustomer(c, role)),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getById(tenantId: string, userId: string, role: MembershipRole, id: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id, tenantId },
        include:
          role === 'SUPERVISOR'
            ? undefined
            : {
                contacts: { orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }] },
              },
      });
      if (!customer) {
        throw new NotFoundException({
          code: 'CUSTOMER_NOT_FOUND',
          message: 'Customer not found',
        });
      }
      if (role === 'SUPERVISOR') {
        return this.projectCustomer(customer, role);
      }
      return customer;
    });
  }

  async create(tenantId: string, userId: string, dto: CreateCustomerDto, requestId?: string) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.customer.findUnique({
        where: { tenantId_customerCode: { tenantId, customerCode: dto.customerCode } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          code: 'CUSTOMER_CODE_ALREADY_EXISTS',
          message: `Customer code ${dto.customerCode} already exists`,
          fields: { customerCode: ['Customer code already exists'] },
        });
      }

      const created = await tx.customer.create({
        data: {
          tenantId,
          customerCode: dto.customerCode,
          name: dto.name,
          legalName: dto.legalName ?? null,
          gstin: dto.gstin ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          billingAddress: dto.billingAddress ?? null,
          shippingAddress: dto.shippingAddress ?? null,
          city: dto.city ?? null,
          state: dto.state ?? null,
          pincode: dto.pincode ?? null,
          notes: dto.notes ?? null,
          isActive: true,
          createdBy: userId,
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CUSTOMER_CREATED',
        entityType: 'customer',
        entityId: created.id,
        after: { customerCode: created.customerCode, name: created.name },
        requestId,
      });

      return created;
    });
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    dto: UpdateCustomerDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.customer.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' });
      }
      if (existing.version !== dto.version) {
        throw new ConflictException({
          code: 'VERSION_CONFLICT',
          message: 'Customer record was modified by another user',
        });
      }

      if (dto.customerCode && dto.customerCode !== existing.customerCode) {
        const dup = await tx.customer.findUnique({
          where: { tenantId_customerCode: { tenantId, customerCode: dto.customerCode } },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException({
            code: 'CUSTOMER_CODE_ALREADY_EXISTS',
            message: `Customer code ${dto.customerCode} already exists`,
            fields: { customerCode: ['Customer code already exists'] },
          });
        }
      }

      const { version: _v, ...rest } = dto;
      const updated = await tx.customer.update({
        where: { id: existing.id },
        data: {
          ...rest,
          version: { increment: 1 },
          updatedBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CUSTOMER_UPDATED',
        entityType: 'customer',
        entityId: updated.id,
        before: { name: existing.name, customerCode: existing.customerCode },
        after: { name: updated.name, customerCode: updated.customerCode },
        requestId,
      });

      return updated;
    });
  }

  async setActive(
    tenantId: string,
    userId: string,
    id: string,
    isActive: boolean,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.customer.findFirst({ where: { id, tenantId } });
      if (!existing) {
        throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' });
      }
      const updated = await tx.customer.update({
        where: { id: existing.id },
        data: { isActive, version: { increment: 1 }, updatedBy: userId },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: isActive ? 'CUSTOMER_RESTORED' : 'CUSTOMER_ARCHIVED',
        entityType: 'customer',
        entityId: updated.id,
        before: { isActive: existing.isActive },
        after: { isActive },
        requestId,
      });

      return updated;
    });
  }

  async addContact(
    tenantId: string,
    userId: string,
    customerId: string,
    dto: CreateContactDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
        select: { id: true },
      });
      if (!customer) {
        throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found' });
      }

      if (dto.isPrimary) {
        await tx.customerContact.updateMany({
          where: { tenantId, customerId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      const contact = await tx.customerContact.create({
        data: {
          tenantId,
          customerId,
          name: dto.name,
          designation: dto.designation ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          isPrimary: dto.isPrimary,
          createdBy: userId,
        },
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CUSTOMER_CONTACT_CREATED',
        entityType: 'customer_contact',
        entityId: contact.id,
        after: { customerId, name: contact.name, isPrimary: contact.isPrimary },
        requestId,
      });

      return contact;
    });
  }

  async updateContact(
    tenantId: string,
    userId: string,
    customerId: string,
    contactId: string,
    dto: UpdateContactDto,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.customerContact.findFirst({
        where: { id: contactId, customerId, tenantId },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact not found' });
      }

      if (dto.isPrimary) {
        await tx.customerContact.updateMany({
          where: { tenantId, customerId, isPrimary: true, id: { not: contactId } },
          data: { isPrimary: false },
        });
      }

      const updated = await tx.customerContact.update({
        where: { id: existing.id },
        data: dto,
      });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CUSTOMER_CONTACT_UPDATED',
        entityType: 'customer_contact',
        entityId: updated.id,
        before: { name: existing.name, isPrimary: existing.isPrimary },
        after: { name: updated.name, isPrimary: updated.isPrimary },
        requestId,
      });

      return updated;
    });
  }

  async deleteContact(
    tenantId: string,
    userId: string,
    customerId: string,
    contactId: string,
    requestId?: string,
  ) {
    return this.prisma.runInTenantContext(tenantId, userId, async (tx) => {
      const existing = await tx.customerContact.findFirst({
        where: { id: contactId, customerId, tenantId },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'CONTACT_NOT_FOUND', message: 'Contact not found' });
      }

      await tx.customerContact.delete({ where: { id: existing.id } });

      await this.audit.logInTx(tx, {
        tenantId,
        actorUserId: userId,
        action: 'CUSTOMER_CONTACT_DELETED',
        entityType: 'customer_contact',
        entityId: existing.id,
        before: { customerId, name: existing.name },
        requestId,
      });

      return { deleted: true, id: existing.id };
    });
  }
}
