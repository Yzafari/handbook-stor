import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Login from '../Login';

const mockAuth = { current: { isAuthenticated: true, isLoading: false, user: { role: 'USER' } } };

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuth.current,
}));

vi.mock('../../components/auth/LoginForm', () => ({ default: () => <div>login form</div> }));
vi.mock('../../components/ui/Toast', () => ({ default: () => null }));

function renderLogin(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/checkout/:planId" element={<div>checkout probe</div>} />
        <Route path="/dashboard" element={<div>dashboard probe</div>} />
        <Route path="/admin" element={<div>admin probe</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Login return path', () => {
  beforeEach(() => {
    mockAuth.current = { isAuthenticated: true, isLoading: false, user: { role: 'USER' } };
  });

  it('returns to the checkout plan the user picked before signing in', async () => {
    renderLogin({ from: '/checkout/p1' });
    expect(await screen.findByText('checkout probe')).toBeInTheDocument();
  });

  it('also accepts a location-like state.from', async () => {
    renderLogin({ from: { pathname: '/checkout/p2', search: '' } });
    expect(await screen.findByText('checkout probe')).toBeInTheDocument();
  });

  it('falls back to the dashboard when no destination was recorded', async () => {
    renderLogin(undefined);
    expect(await screen.findByText('dashboard probe')).toBeInTheDocument();
  });

  it('sends admins to the admin area by default', async () => {
    mockAuth.current = { isAuthenticated: true, isLoading: false, user: { role: 'ADMIN' } };
    renderLogin(undefined);
    expect(await screen.findByText('admin probe')).toBeInTheDocument();
  });
});
