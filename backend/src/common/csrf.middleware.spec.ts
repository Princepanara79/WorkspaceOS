import { ForbiddenException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CsrfMiddleware } from './csrf.middleware';

describe('CsrfMiddleware', () => {
  beforeAll(() => {
    process.env.DATABASE_URL = 'postgresql://app_user:pw@localhost:5432/workshopos';
    process.env.BETTER_AUTH_SECRET = 'test_secret_at_least_32_characters_long_1234';
    process.env.APP_ORIGIN = 'http://localhost:3000';
  });

  it('allows safe GET requests without CSRF header', () => {
    const mw = new CsrfMiddleware();
    const next = vi.fn() as unknown as NextFunction;
    mw.use({ method: 'GET', header: () => undefined } as unknown as Request, {} as Response, next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('blocks POST without matching wos_csrf cookie and x-csrf-token header', () => {
    const mw = new CsrfMiddleware();
    const next = vi.fn() as unknown as NextFunction;
    const req = {
      method: 'POST',
      cookies: { wos_csrf: 'token-a' },
      header: (name: string) => (name === 'x-csrf-token' ? 'token-b' : undefined),
    } as unknown as Request;

    expect(() => mw.use(req, {} as Response, next)).toThrow(ForbiddenException);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows POST when wos_csrf cookie and x-csrf-token header match', () => {
    const mw = new CsrfMiddleware();
    const next = vi.fn() as unknown as NextFunction;
    const req = {
      method: 'POST',
      cookies: { wos_csrf: 'token-match' },
      header: (name: string) => {
        if (name === 'x-csrf-token') return 'token-match';
        if (name === 'origin') return 'http://localhost:3000';
        return undefined;
      },
    } as unknown as Request;

    mw.use(req, {} as Response, next);
    expect(next).toHaveBeenCalledOnce();
  });
});
