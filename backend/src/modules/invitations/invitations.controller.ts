import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthContextGuard } from '../auth/auth.guard';
import { CurrentAuth, Roles, type AuthContext } from '../auth/roles.decorator';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  type AcceptInvitationDto,
  type CreateInvitationDto,
} from './invitations.schema';
import { InvitationsService } from './invitations.service';

@ApiTags('invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Get()
  @UseGuards(AuthContextGuard)
  @Roles('OWNER')
  async list(@CurrentAuth() auth: AuthContext) {
    const data = await this.invitationsService.list(auth.tenantId!, auth.userId);
    return { success: true, data };
  }

  @Post()
  @UseGuards(AuthContextGuard)
  @Roles('OWNER')
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createInvitationSchema)) dto: CreateInvitationDto,
    @Req() req: Request,
  ) {
    const data = await this.invitationsService.create(
      auth.tenantId!,
      auth.userId,
      dto,
      req.requestId,
    );
    return { success: true, data };
  }

  @Post('accept')
  async accept(
    @Body(new ZodValidationPipe(acceptInvitationSchema)) dto: AcceptInvitationDto,
    @Req() req: Request,
  ) {
    const data = await this.invitationsService.accept(dto, req.requestId);
    return { success: true, data };
  }
}
