import pino from 'pino';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'password',
      'token',
      'tokenHash',
      'secret',
      'authorization',
      'cookie',
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-csrf-token"]',
      '*.password',
      '*.token',
      '*.newPassword',
      '*.currentPassword',
    ],
    censor: '[REDACTED]',
  },
});
