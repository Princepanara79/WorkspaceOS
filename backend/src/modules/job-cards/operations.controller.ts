import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthContextGuard } from '../auth/auth.guard';
import { CurrentAuth, Roles, type AuthContext } from '../auth/roles.decorator';
import {
  assignOperationSchema,
  reopenOperationSchema,
  startOperationSchema,
  updateOperationSchema,
  type AssignOperationDto,
  type ReopenOperationDto,
  type StartOperationDto,
  type UpdateOperationDto,
} from './job-cards.schema';
import { JobCardsService } from './job-cards.service';

@ApiTags('operations')
@Controller('operations')
@UseGuards(AuthContextGuard)
export class OperationsController {
  constructor(private readonly jobCardsService: JobCardsService) {}

  @Patch(':id')
  @Roles('OWNER', 'SUPERVISOR')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateOperationSchema)) dto: UpdateOperationDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.updateOperation(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/assign')
  @Roles('OWNER', 'SUPERVISOR')
  async assign(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(assignOperationSchema)) dto: AssignOperationDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.assignOperation(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/start')
  @Roles('OWNER', 'SUPERVISOR', 'OPERATOR')
  async start(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(startOperationSchema)) dto: StartOperationDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.startOperation(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      id,
      dto.overrideReason,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/complete')
  @Roles('OWNER', 'SUPERVISOR', 'OPERATOR')
  async complete(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.completeOperation(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      id,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/reopen')
  @Roles('OWNER', 'SUPERVISOR')
  async reopen(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reopenOperationSchema)) dto: ReopenOperationDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.reopenOperation(
      auth.tenantId!,
      auth.userId,
      id,
      dto.reason,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }
}
