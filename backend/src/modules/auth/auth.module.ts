import { Global, Module } from '@nestjs/common';
import { MailerService } from '../../common/mailer.service';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthController } from './auth.controller';
import { AuthContextGuard, BETTER_AUTH_TOKEN } from './auth.guard';
import { AuthService } from './auth.service';
import { createBetterAuth } from './better-auth';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    MailerService,
    AuditService,
    {
      provide: BETTER_AUTH_TOKEN,
      inject: [PrismaService, MailerService],
      useFactory: (prisma: PrismaService, mailer: MailerService) =>
        createBetterAuth(prisma, mailer),
    },
    AuthService,
    AuthContextGuard,
  ],
  exports: [BETTER_AUTH_TOKEN, AuthContextGuard, MailerService, AuditService],
})
export class AuthModule {}
