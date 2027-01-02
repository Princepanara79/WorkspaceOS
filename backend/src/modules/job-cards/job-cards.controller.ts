import {
  Body,
  Controller,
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
  cancelJobCardSchema,
  createJobCardSchema,
  createOperationInputSchema,
  listJobCardsQuerySchema,
  updateJobCardSchema,
  type CancelJobCardDto,
  type CreateJobCardDto,
  type CreateOperationInputDto,
  type ListJobCardsQuery,
  type UpdateJobCardDto,
} from './job-cards.schema';
import { JobCardsService } from './job-cards.service';

@ApiTags('job-cards')
@Controller('job-cards')
@UseGuards(AuthContextGuard)
export class JobCardsController {
  constructor(private readonly jobCardsService: JobCardsService) {}

  @Get()
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listJobCardsQuerySchema)) query: ListJobCardsQuery,
  ) {
    const data = await this.jobCardsService.list(auth.tenantId!, auth.userId, auth.role!, query);
    return { success: true, data };
  }

  @Post()
  @Roles('OWNER', 'OFFICE')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createJobCardSchema)) dto: CreateJobCardDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.create(auth.tenantId!, auth.userId, dto, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async getById(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.jobCardsService.getById(auth.tenantId!, auth.userId, auth.role!, id);
    return { success: true, data };
  }

  @Patch(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateJobCardSchema)) dto: UpdateJobCardDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.update(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/cancel')
  @Roles('OWNER')
  async cancel(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(cancelJobCardSchema)) dto: CancelJobCardDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.cancel(
      auth.tenantId!,
      auth.userId,
      id,
      dto.reason,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id/operations')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async listOperations(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.jobCardsService.listOperations(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      id,
    );
    return { success: true, data };
  }

  @Post(':id/operations')
  @Roles('OWNER', 'SUPERVISOR')
  async addOperation(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createOperationInputSchema)) dto: CreateOperationInputDto,
    @Req() req: Request,
  ) {
    const data = await this.jobCardsService.addOperation(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id/progress')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async getProgress(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.jobCardsService.getProgress(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      id,
    );
    return { success: true, data };
  }
}
