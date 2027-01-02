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
  cancelOrderSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  orderLineInputSchema,
  updateOrderLineSchema,
  updateOrderSchema,
  type CancelOrderDto,
  type CreateOrderDto,
  type ListOrdersQuery,
  type OrderLineInputDto,
  type UpdateOrderDto,
  type UpdateOrderLineDto,
} from './orders.schema';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller('orders')
@UseGuards(AuthContextGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listOrdersQuerySchema)) query: ListOrdersQuery,
  ) {
    const data = await this.ordersService.list(auth.tenantId!, auth.userId, auth.role!, query);
    return { success: true, data };
  }

  @Post()
  @Roles('OWNER', 'OFFICE')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createOrderSchema)) dto: CreateOrderDto,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.create(auth.tenantId!, auth.userId, dto, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async getById(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.ordersService.getById(auth.tenantId!, auth.userId, auth.role!, id);
    return { success: true, data };
  }

  @Patch(':id')
  @Roles('OWNER', 'OFFICE')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateOrderSchema)) dto: UpdateOrderDto,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.update(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/confirm')
  @Roles('OWNER', 'OFFICE')
  async confirm(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.confirm(auth.tenantId!, auth.userId, id, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/cancel')
  @Roles('OWNER', 'OFFICE')
  async cancel(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancelOrderSchema)) dto: CancelOrderDto,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.cancel(
      auth.tenantId!,
      auth.userId,
      id,
      dto.reason,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id/lines')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async listLines(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.ordersService.listLines(auth.tenantId!, auth.userId, auth.role!, id);
    return { success: true, data };
  }

  @Get(':id/production-progress')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async getProductionProgress(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const order = await this.ordersService.getById(auth.tenantId!, auth.userId, auth.role!, id);
    return {
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        lines: order.lines,
      },
    };
  }

  @Post(':id/lines')
  @Roles('OWNER', 'OFFICE')
  async addLine(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(orderLineInputSchema)) dto: OrderLineInputDto,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.addLine(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Patch(':id/lines/:lineId')
  @Roles('OWNER', 'OFFICE')
  async updateLine(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodValidationPipe(updateOrderLineSchema)) dto: UpdateOrderLineDto,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.updateLine(
      auth.tenantId!,
      auth.userId,
      id,
      lineId,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Delete(':id/lines/:lineId')
  @Roles('OWNER', 'OFFICE')
  async deleteLine(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Req() req: Request,
  ) {
    const data = await this.ordersService.deleteLine(
      auth.tenantId!,
      auth.userId,
      id,
      lineId,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }
}
