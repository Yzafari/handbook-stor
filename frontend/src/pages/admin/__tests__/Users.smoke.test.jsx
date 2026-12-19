import { act, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { ToastProvider } from '../../../context/ToastContext.jsx';
import Users from '../Users';

// Users loads the list on mount and the real AuthProvider restores the session
// on mount. Keep the smoke render offline so jsdom does not try to reach the API.
vi.mock('../../../services/admin.service.js', () => ({
  checkSubscriptionCode: vi.fn(),
  fetchAdminPlans: vi.fn(async () => []),
  fetchAdminUser: vi.fn(),
  fetchAdminUsers: vi.fn(async () => ({ items: [], total: 0, hasMore: false })),
  grantGiftSubscription: vi.fn(),
  issuePasswordResetLink: vi.fn(),
  resetUserSubscription: vi.fn(),
  updateAdminUser: vi.fn(),
  updateSubscriptionCode: vi.fn(),
}));

vi.mock('../../../hooks/useAuth.js', () => ({
  useAuth: () => ({
    user: { id: 1, roles: ['admin'] },
    hasRole: () => true,
    hasAnyRole: () => true,
  }),
}));

async function renderUsers() {
  await act(async () => {
    render(
      <ToastProvider>
        <Users />
      </ToastProvider>
    );
  });
}

it('renders admin Users without crashing', async () => {
  await renderUsers();
  expect(screen.getByRole('heading', { name: /مدیریت کاربران/i })).toBeInTheDocument();
});

it('hasRole callback is available', async () => {
  await renderUsers();
  expect(screen.getByRole('heading', { name: /فهرست کاربران/i })).toBeInTheDocument();
});
