import { describe, it, expect } from 'vitest';
import { getErrorMessage } from './api';

describe('getErrorMessage', () => {
  it('prefers the API envelope message', () => {
    const error = { response: { data: { error: { message: 'پیام سرور' } } } };
    expect(getErrorMessage(error, 'پیام محلی')).toBe('پیام سرور');
  });

  it('accepts the legacy message field', () => {
    const error = { response: { data: { message: 'پیام قدیمی' } } };
    expect(getErrorMessage(error, 'پیام محلی')).toBe('پیام قدیمی');
  });

  it('honours the caller fallback when the server sent no message', () => {
    // This is the regression: the second argument used to be ignored, so every
    // admin screen showed the generic text instead of its own message.
    expect(getErrorMessage(new Error('Network Error'), 'دریافت فهرست کاربران انجام نشد.')).toBe(
      'دریافت فهرست کاربران انجام نشد.',
    );
  });

  it('ignores a blank fallback', () => {
    expect(getErrorMessage({}, '   ')).toBe('خطایی رخ داد. لطفاً دوباره تلاش کنید.');
  });

  it('keeps the network hint when the caller passes no fallback', () => {
    const error = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
    expect(getErrorMessage(error)).toContain('ارتباط با سرور برقرار نشد');
  });

  it('falls back to the error message and then to the default text', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage(undefined)).toBe('خطایی رخ داد. لطفاً دوباره تلاش کنید.');
  });
});
