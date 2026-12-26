import { act, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../context/ToastContext.jsx';
import { ThemeProvider } from '../../context/ThemeContext.jsx';

vi.mock('../../hooks/useAuth.js', () => ({
  useAuth: () => ({ user: { fullName: 'مدیر', email: 'a@b.com', role: 'ADMIN' }, logout: vi.fn() }),
}));
vi.mock('../../utils/api.js', () => ({
  default: { get: vi.fn(async () => ({ data: { data: { unread: 0 } } })) },
}));
vi.mock('../../services/market.service.js', () => ({
  fetchAdminAlerts: vi.fn(async () => ({ unread_vendor_applications_count: 0 })),
}));

import AdminLayout from './AdminLayout.jsx';

describe('AdminLayout polling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', writable: true, configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('skips ticks while hidden and runs on visible', async () => {
    await act(async () => {
      render(
        <MemoryRouter>
          <ThemeProvider>
            <ToastProvider>
              <AdminLayout />
            </ToastProvider>
          </ThemeProvider>
        </MemoryRouter>
      );
    });
    // initial calls
    const api = (await import('../../utils/api.js')).default;
    const initialCalls = api.get.mock.calls.length;
    // hide
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', writable: true, configurable: true });
    await act(async () => { vi.advanceTimersByTime(20000); });
    // no new calls while hidden (ticket interval skipped)
    expect(api.get.mock.calls.length).toBe(initialCalls);
    // become visible -> catch-up both
    Object.defineProperty(document, 'visibilityState', { value: 'visible', writable: true, configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(api.get.mock.calls.length).toBeGreaterThan(initialCalls);
  });
});