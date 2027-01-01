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
  createChallanSchema,
  listChallansQuerySchema,
  reverseChallanSchema,
  updateChallanSchema,
  type CreateChallanDto,
  type ListChallansQuery,
  type ReverseChallanDto,
  type UpdateChallanDto,
} from './challans.schema';
import { ChallansService } from './challans.service';

@ApiTags('challans')
@Controller('challans')
@UseGuards(AuthContextGuard)
export class ChallansController {
  constructor(private readonly challansService: ChallansService) {}

  @Get()
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listChallansQuerySchema)) query: ListChallansQuery,
  ) {
    const data = await this.challansService.list(auth.tenantId!, auth.userId, query);
    return { success: true, data };
  }

  @Post()
  @Roles('OWNER', 'OFFICE')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createChallanSchema)) dto: CreateChallanDto,
    @Req() req: Request,
  ) {
    const data = await this.challansService.create(auth.tenantId!, auth.userId, dto, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async getById(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.challansService.getById(auth.tenantId!, auth.userId, id);
    return { success: true, data };
  }

  @Patch(':id')
  @Roles('OWNER', 'OFFICE')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateChallanSchema)) dto: UpdateChallanDto,
    @Req() req: Request,
  ) {
    const data = await this.challansService.update(
      auth.tenantId!,
      auth.userId,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/post')
  @Roles('OWNER', 'OFFICE')
  async post(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    const data = await this.challansService.post(auth.tenantId!, auth.userId, id, req.requestId);
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Post(':id/reverse')
  @Roles('OWNER', 'OFFICE')
  async reverse(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reverseChallanSchema)) dto: ReverseChallanDto,
    @Req() req: Request,
  ) {
    const data = await this.challansService.reverse(
      auth.tenantId!,
      auth.userId,
      id,
      dto.reason,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id/print')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR')
  async print(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.challansService.getPrintData(auth.tenantId!, auth.userId, id);
    return { success: true, data };
  }
}
