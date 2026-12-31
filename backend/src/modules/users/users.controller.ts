import {
  Body,
  Controller,
  Get,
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
  createOperatorSchema,
  updateMembershipRoleSchema,
  type CreateOperatorDto,
  type UpdateMembershipRoleDto,
} from './users.schema';
import { UsersService } from './users.service';

@ApiTags('users')
@Controller('users')
@UseGuards(AuthContextGuard)
@Roles('OWNER')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext) {
    const data = await this.usersService.list(auth.tenantId!, auth.userId);
    return { success: true, data };
  }

  @Post('operators')
  async createOperator(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createOperatorSchema)) dto: CreateOperatorDto,
    @Req() req: Request,
  ) {
    const data = await this.usersService.createOperator(
      auth.tenantId!,
      auth.userId,
      dto,
      req.requestId,
    );
    return { success: true, data };
  }

  @Patch(':membershipId/role')
  async updateRole(
    @CurrentAuth() auth: AuthContext,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body(new ZodValidationPipe(updateMembershipRoleSchema)) dto: UpdateMembershipRoleDto,
    @Req() req: Request,
  ) {
    const data = await this.usersService.updateRole(
      auth.tenantId!,
      auth.userId,
      membershipId,
      dto,
      req.requestId,
    );
    return { success: true, data };
  }

  @Post(':membershipId/deactivate')
  async deactivate(
    @CurrentAuth() auth: AuthContext,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() req: Request,
  ) {
    const data = await this.usersService.deactivate(
      auth.tenantId!,
      auth.userId,
      membershipId,
      req.requestId,
    );
    return { success: true, data };
  }
}
