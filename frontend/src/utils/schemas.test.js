import { describe, it, expect } from 'vitest';
import { loginSchema } from './schemas.js';

describe('loginSchema', () => {
  it('accepts an email and password', () => {
    expect(loginSchema.safeParse({ identifier: 'User@Example.com', password: 'secret' }).success).toBe(true);
  });

  it('accepts an Iranian mobile number as identifier', () => {
    for (const phone of ['09121234567', '+989121234567', '00989121234567', '۰۹۱۲۱۲۳۴۵۶۷']) {
      expect(loginSchema.safeParse({ identifier: phone, password: 'secret' }).success).toBe(true);
    }
  });

  it('rejects a non-email, non-phone identifier', () => {
    expect(loginSchema.safeParse({ identifier: 'not-valid', password: 'secret' }).success).toBe(false);
  });

  it('rejects an empty identifier', () => {
    expect(loginSchema.safeParse({ identifier: '   ', password: 'secret' }).success).toBe(false);
  });
});
