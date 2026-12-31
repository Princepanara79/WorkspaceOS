import { describe, expect, it } from 'vitest';
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from './password';

describe('password helper (Argon2id)', () => {
  it('hashes with argon2id and verifies matching password', async () => {
    const hash = await hashPassword('StrongPass123!');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'StrongPass123!')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass123!')).toBe(false);
  });

  it('rejects passwords shorter than minimum length', async () => {
    const short = 'a'.repeat(MIN_PASSWORD_LENGTH - 1);
    await expect(hashPassword(short)).rejects.toThrow(/at least 10 characters/);
  });
});
