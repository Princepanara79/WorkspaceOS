import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { getEnv } from '../../config/env';
import { AuthContextGuard } from './auth.guard';
import {
  changePasswordSchema,
  registerOwnerSchema,
  selectTenantSchema,
  type ChangePasswordDto,
  type RegisterOwnerDto,
  type SelectTenantDto,
} from './auth.schema';
import { AuthService } from './auth.service';
import {
  AllowNoTenant,
  AllowPasswordChangePending,
  CurrentAuth,
  type AuthContext,
} from './roles.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('csrf')
  getCsrf(@Res({ passthrough: true }) res: Response) {
    const env = getEnv();
    const token = this.authService.generateCsrfToken();
    res.cookie('wos_csrf', token, {
      httpOnly: false,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      path: '/',
    });
    return { success: true, data: { csrfToken: token } };
  }

  @Post('register-owner')
  async registerOwner(
    @Body(new ZodValidationPipe(registerOwnerSchema)) dto: RegisterOwnerDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.registerOwner(dto, {
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
      requestId: req.requestId,
    });

    for (const cookie of result.setCookies) {
      res.append('Set-Cookie', cookie);
    }

    return {
      success: true,
      data: {
        user: result.user,
        tenant: result.tenant,
        role: result.role,
      },
    };
  }

  @Get('me')
  @UseGuards(AuthContextGuard)
  @AllowNoTenant()
  @AllowPasswordChangePending()
  async getMe(@CurrentAuth() auth: AuthContext) {
    const data = await this.authService.getMe(auth.userId, auth.tenantId);
    return { success: true, data };
  }

  @Post('select-tenant')
  @UseGuards(AuthContextGuard)
  @AllowNoTenant()
  async selectTenant(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(selectTenantSchema)) dto: SelectTenantDto,
  ) {
    const data = await this.authService.selectTenant(auth.userId, auth.sessionId, dto.tenantId);
    return { success: true, data };
  }

  @Post('change-password')
  @UseGuards(AuthContextGuard)
  @AllowNoTenant()
  @AllowPasswordChangePending()
  async changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    const data = await this.authService.changePassword(
      auth.userId,
      auth.sessionId,
      dto.currentPassword,
      dto.newPassword,
      auth.tenantId,
      req.requestId,
    );
    return { success: true, data };
  }
}
