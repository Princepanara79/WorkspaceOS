import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
  createProductionLogSchema,
  inspectProductionLogSchema,
  listProductionLogsQuerySchema,
  reverseProductionLogSchema,
  type CreateProductionLogDto,
  type InspectProductionLogDto,
  type ListProductionLogsQuery,
  type ReverseProductionLogDto,
} from './production.schema';
import { ProductionService } from './production.service';

@ApiTags('production')
@Controller()
@UseGuards(AuthContextGuard)
export class ProductionController {
  constructor(private readonly productionService: ProductionService) {}

  @Post('operations/:id/production-logs')
  @Roles('OWNER', 'SUPERVISOR', 'OPERATOR')
  async recordLog(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) operationId: string,
    @Body(new ZodValidationPipe(createProductionLogSchema)) dto: CreateProductionLogDto,
    @Req() req: Request,
  ) {
    const data = await this.productionService.recordLog(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      operationId,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get('operations/:id/production-logs')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async listOperationLogs(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) operationId: string,
    @Query(new ZodValidationPipe(listProductionLogsQuerySchema)) query: ListProductionLogsQuery,
  ) {
    const data = await this.productionService.listLogs(auth.tenantId!, auth.userId, auth.role!, {
      ...query,
      operationId,
    });
    return { success: true, data };
  }

  @Get('production/logs')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async listLogs(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listProductionLogsQuerySchema)) query: ListProductionLogsQuery,
  ) {
    const data = await this.productionService.listLogs(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      query,
    );
    return { success: true, data };
  }

  @Post('production/logs/:id/reverse')
  @Roles('OWNER', 'SUPERVISOR')
  async reverseLog(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reverseProductionLogSchema)) dto: ReverseProductionLogDto,
    @Req() req: Request,
  ) {
    const data = await this.productionService.reverseLog(
      auth.tenantId!,
      auth.userId,
      id,
      dto.reason,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post('production/logs/:id/inspect')
  @Roles('OWNER', 'SUPERVISOR')
  async inspectLog(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(inspectProductionLogSchema)) dto: InspectProductionLogDto,
    @Req() req: Request,
  ) {
    const data = await this.productionService.inspectLog(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post('production/logs/:id/verify')
  @Roles('OWNER', 'SUPERVISOR')
  async verifyLog(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.productionService.verifyLog(
      auth.tenantId!,
      auth.userId,
      id,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get('production/dashboard')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async getDashboard(@CurrentAuth() auth: AuthContext) {
    const data = await this.productionService.getDashboard(auth.tenantId!, auth.userId, auth.role!);
    return { success: true, data };
  }
}
