import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/server/auth';

describe('passwords', () => {
  it('stores PBKDF2 hashes that verify only the right password', async () => {
    const stored = await hashPassword('correct horse 1');
    expect(stored).toMatch(/^pbkdf2\$210000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/);
    expect(await verifyPassword('correct horse 1', stored)).toBe(true);
    expect(await verifyPassword('correct horse 2', stored)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  it('treats malformed stored values as a mismatch instead of throwing', async () => {
    for (const stored of ['', 'plain', 'pbkdf2$abc$x$y', 'bcrypt$10$aaa$bbb', 'pbkdf2$99999999$AAAA$AAAA']) {
      expect(await verifyPassword('x', stored)).toBe(false);
    }
  });
});
