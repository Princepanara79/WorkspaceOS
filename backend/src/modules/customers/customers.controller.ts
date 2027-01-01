import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthContextGuard } from '../auth/auth.guard';
import { CurrentAuth, Roles, type AuthContext } from '../auth/roles.decorator';
import {
  createContactSchema,
  createCustomerSchema,
  listCustomersQuerySchema,
  updateContactSchema,
  updateCustomerSchema,
  type CreateContactDto,
  type CreateCustomerDto,
  type ListCustomersQuery,
  type UpdateContactDto,
  type UpdateCustomerDto,
} from './customers.schema';
import { CustomersService } from './customers.service';

@ApiTags('customers')
@Controller('customers')
@UseGuards(AuthContextGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listCustomersQuerySchema)) query: ListCustomersQuery,
  ) {
    const data = await this.customersService.list(auth.tenantId!, auth.userId, auth.role!, query);
    return { success: true, data, meta: { requestId: '' } };
  }

  @Post()
  @Roles('OWNER', 'OFFICE')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createCustomerSchema)) dto: CreateCustomerDto,
    @Req() req: Request,
  ) {
    const data = await this.customersService.create(
      auth.tenantId!,
      auth.userId,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async getById(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.customersService.getById(auth.tenantId!, auth.userId, auth.role!, id);
    return { success: true, data };
  }

  @Patch(':id')
  @Roles('OWNER', 'OFFICE')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCustomerSchema)) dto: UpdateCustomerDto,
    @Req() req: Request,
  ) {
    const data = await this.customersService.update(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/archive')
  @Roles('OWNER', 'OFFICE')
  async archive(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.customersService.setActive(
      auth.tenantId!,
      auth.userId,
      id,
      false,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/restore')
  @Roles('OWNER', 'OFFICE')
  async restore(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.customersService.setActive(
      auth.tenantId!,
      auth.userId,
      id,
      true,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/contacts')
  @Roles('OWNER', 'OFFICE')
  async addContact(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createContactSchema)) dto: CreateContactDto,
    @Req() req: Request,
  ) {
    const data = await this.customersService.addContact(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Patch(':id/contacts/:contactId')
  @Roles('OWNER', 'OFFICE')
  async updateContact(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body(new ZodValidationPipe(updateContactSchema)) dto: UpdateContactDto,
    @Req() req: Request,
  ) {
    const data = await this.customersService.updateContact(
      auth.tenantId!,
      auth.userId,
      id,
      contactId,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Delete(':id/contacts/:contactId')
  @Roles('OWNER', 'OFFICE')
  async deleteContact(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Req() req: Request,
  ) {
    const data = await this.customersService.deleteContact(
      auth.tenantId!,
      auth.userId,
      id,
      contactId,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }
}
