import { describe, it, expect } from 'vitest';
import { resolveReturnPath } from './navigation';

describe('resolveReturnPath', () => {
  it('accepts the plain path that PlanCards/PaymentResult store', () => {
    expect(resolveReturnPath('/checkout/p1')).toBe('/checkout/p1');
    expect(resolveReturnPath('/payment/result?status=success&paymentId=9')).toBe(
      '/payment/result?status=success&paymentId=9',
    );
  });

  it('accepts a location-like object', () => {
    expect(resolveReturnPath({ pathname: '/profile', search: '?tab=security', hash: '' })).toBe(
      '/profile?tab=security',
    );
  });

  it('uses the fallback for missing or unusable values', () => {
    expect(resolveReturnPath(undefined, '/dashboard')).toBe('/dashboard');
    expect(resolveReturnPath('', '/admin')).toBe('/admin');
    expect(resolveReturnPath(null)).toBe('/dashboard');
    expect(resolveReturnPath(42)).toBe('/dashboard');
  });

  it('refuses external and protocol-relative destinations', () => {
    expect(resolveReturnPath('https://evil.example')).toBe('/dashboard');
    expect(resolveReturnPath('//evil.example')).toBe('/dashboard');
    expect(resolveReturnPath({ pathname: '//evil.example' })).toBe('/dashboard');
  });

  it('refuses to loop back to the login page', () => {
    expect(resolveReturnPath('/login')).toBe('/dashboard');
    expect(resolveReturnPath('/login?next=/profile', '/pricing')).toBe('/pricing');
  });
});
