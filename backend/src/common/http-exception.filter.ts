import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { logger } from './logger';

interface ErrorPayload {
  code?: string;
  message?: string;
  fields?: Record<string, string[]>;
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = req.requestId ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let fields: Record<string, string[]> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resp = exception.getResponse();

      if (typeof resp === 'string') {
        message = resp;
        code = this.statusToCode(status);
      } else if (typeof resp === 'object' && resp !== null) {
        const payload = resp as ErrorPayload & { message?: string | string[] };
        code = payload.code ?? this.statusToCode(status);
        message = Array.isArray(payload.message)
          ? payload.message.join(', ')
          : (payload.message ?? exception.message);
        fields = payload.fields ?? {};
      }
    } else if (exception instanceof Error) {
      logger.error({ err: exception.message, requestId }, 'Unhandled error');
    }

    res.status(status).json({
      success: false,
      error: {
        code,
        message,
        fields,
        requestId,
      },
    });
  }

  private statusToCode(status: number): string {
    switch (status) {
      case 400:
        return 'BAD_REQUEST';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 429:
        return 'RATE_LIMITED';
      default:
        return 'INTERNAL_ERROR';
    }
  }
}
