import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const env = getEnv();
    const origin = req.header('origin');
    const referer = req.header('referer');

    // Verify Origin or Referer if provided by browser
    if (origin && origin !== env.APP_ORIGIN) {
      throw new ForbiddenException({
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Invalid request origin',
      });
    }
    if (!origin && referer && !referer.startsWith(env.APP_ORIGIN)) {
      throw new ForbiddenException({
        code: 'CSRF_REFERER_MISMATCH',
        message: 'Invalid request referer',
      });
    }

    // Double-submit CSRF cookie + header check
    const csrfCookie = req.cookies?.['wos_csrf'] as string | undefined;
    const csrfHeader = req.header('x-csrf-token');

    if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
      throw new ForbiddenException({
        code: 'CSRF_TOKEN_INVALID',
        message: 'Missing or invalid CSRF token',
      });
    }

    next();
  }
}
