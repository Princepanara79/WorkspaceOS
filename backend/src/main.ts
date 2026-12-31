import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { toNodeHandler } from 'better-auth/node';
import cookieParser from 'cookie-parser';
import * as express from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/http-exception.filter';
import { logger } from './common/logger';
import { getEnv } from './config/env';
import { BETTER_AUTH_TOKEN } from './modules/auth/auth.guard';
import type { BetterAuthInstance } from './modules/auth/better-auth';

const CUSTOM_AUTH_ROUTES = new Set([
  '/api/v1/auth/csrf',
  '/api/v1/auth/register-owner',
  '/api/v1/auth/me',
  '/api/v1/auth/select-tenant',
  '/api/v1/auth/change-password',
]);

export async function createConfiguredApp() {
  const env = getEnv();
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.use(helmet());
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({ requestId: (req as Request).requestId }),
    }),
  );

  app.enableCors({
    origin: env.APP_ORIGIN,
    credentials: true,
  });

  const betterAuth = app.get<BetterAuthInstance>(BETTER_AUTH_TOKEN);
  const betterAuthHandler = toNodeHandler(betterAuth);

  // Route Better Auth native endpoints before express.json()
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/v1/auth/') && !CUSTOM_AUTH_ROUTES.has(req.path)) {
      betterAuthHandler(req, res).catch(next);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('WorkshopOS API')
    .setDescription('WorkshopOS V1 REST API')
    .setVersion('1.0.0')
    .addCookieAuth('better-auth.session_token')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  return { app, document, env };
}

async function bootstrap() {
  const { app, env } = await createConfiguredApp();
  await app.listen(env.BACKEND_PORT);
  logger.info({ port: env.BACKEND_PORT }, 'WorkshopOS backend listening');
}

if (require.main === module) {
  bootstrap().catch((err) => {
    logger.fatal({ err }, 'Failed to start WorkshopOS backend');
    process.exit(1);
  });
}
