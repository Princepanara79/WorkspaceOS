import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthContextGuard } from '../auth/auth.guard';
import { CurrentAuth, Roles, type AuthContext } from '../auth/roles.decorator';
import { updateWorkshopSchema, type UpdateWorkshopDto } from './workshop.schema';
import { WorkshopService } from './workshop.service';

@ApiTags('workshop')
@Controller('workshop')
@UseGuards(AuthContextGuard)
export class WorkshopController {
  constructor(private readonly workshopService: WorkshopService) {}

  @Get()
  async getSettings(@CurrentAuth() auth: AuthContext) {
    const data = await this.workshopService.getSettings(auth.tenantId!, auth.userId);
    return { success: true, data };
  }

  @Patch()
  @Roles('OWNER')
  async updateSettings(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(updateWorkshopSchema)) dto: UpdateWorkshopDto,
    @Req() req: Request,
  ) {
    const data = await this.workshopService.updateSettings(
      auth.tenantId!,
      auth.userId,
      dto,
      req.requestId,
    );
    return { success: true, data };
  }
}
