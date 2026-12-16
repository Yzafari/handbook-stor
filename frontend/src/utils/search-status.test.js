import { describe, it, expect } from 'vitest';
import { SEARCH_UNAVAILABLE_MESSAGE, isSearchDegraded } from './search-status.js';

describe('search status helpers', () => {
  it('detects degraded search responses', () => {
    expect(isSearchDegraded({ searchEnabled: false })).toBe(true);
    expect(isSearchDegraded({ searchEnabled: true })).toBe(false);
    expect(isSearchDegraded(undefined)).toBe(false);
  });

  it('has the clear user-facing unavailable message', () => {
    expect(SEARCH_UNAVAILABLE_MESSAGE).toBe(
      'جست‌وجو موقتاً در دسترس نیست، لطفاً چند لحظه بعد دوباره تلاش کنید',
    );
  });
});
