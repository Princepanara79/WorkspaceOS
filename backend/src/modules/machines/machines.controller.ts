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
  createMachineSchema,
  listMachinesQuerySchema,
  updateMachineSchema,
  type CreateMachineDto,
  type ListMachinesQuery,
  type UpdateMachineDto,
} from './machines.schema';
import { MachinesService } from './machines.service';

@ApiTags('machines')
@Controller('machines')
@UseGuards(AuthContextGuard)
export class MachinesController {
  constructor(private readonly machinesService: MachinesService) {}

  @Get()
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async list(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(listMachinesQuerySchema)) query: ListMachinesQuery,
  ) {
    const data = await this.machinesService.list(auth.tenantId!, auth.userId, auth.role!, query);
    return { success: true, data };
  }

  @Post()
  @Roles('OWNER', 'SUPERVISOR')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createMachineSchema)) dto: CreateMachineDto,
    @Req() req: Request,
  ) {
    const data = await this.machinesService.create(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }

  @Get(':id')
  @Roles('OWNER', 'OFFICE', 'SUPERVISOR', 'OPERATOR')
  async getById(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const data = await this.machinesService.getById(auth.tenantId!, auth.userId, auth.role!, id);
    return { success: true, data };
  }

  @Patch(':id')
  @Roles('OWNER', 'SUPERVISOR')
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateMachineSchema)) dto: UpdateMachineDto,
    @Req() req: Request,
  ) {
    const data = await this.machinesService.update(
      auth.tenantId!,
      auth.userId,
      auth.role!,
      id,
      dto,
      req.requestId,
    );
    return { success: true, data, meta: { requestId: req.requestId } };
  }
}
