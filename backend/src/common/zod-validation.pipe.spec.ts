import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const schema = z.object({
    name: z.string().min(2),
    age: z.number().int().positive(),
  });

  it('returns parsed data when valid', () => {
    const pipe = new ZodValidationPipe(schema);
    expect(pipe.transform({ name: 'Aarav', age: 30 })).toEqual({ name: 'Aarav', age: 30 });
  });

  it('throws BadRequestException with VALIDATION_ERROR and fields map when invalid', () => {
    const pipe = new ZodValidationPipe(schema);
    try {
      pipe.transform({ name: 'A', age: -1 });
      expect.fail('Expected BadRequestException');
    } catch (err) {
      expect(err).toBeInstanceOf(BadRequestException);
      const resp = (err as BadRequestException).getResponse() as {
        code: string;
        fields: Record<string, string[]>;
      };
      expect(resp.code).toBe('VALIDATION_ERROR');
      expect(resp.fields.name).toBeDefined();
      expect(resp.fields.age).toBeDefined();
    }
  });
});
