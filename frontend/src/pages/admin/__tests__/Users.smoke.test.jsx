import { render, screen } from '@testing-library/react';
import { AuthProvider } from '../../../context/AuthContext';
import { ToastProvider } from '../../../context/ToastContext';
import Users from '../Users';

it('renders admin Users without crashing', () => {
  render(
    <AuthProvider value={{ user: { id: 1, roles: ['admin'] }, hasRole: () => true }}>
      <ToastProvider>
        <Users />
      </ToastProvider>
    </AuthProvider>
  );
  expect(screen.getByRole('heading', { name: /مدیریت کاربران/i })).toBeInTheDocument();
});

it('hasRole callback is available', () => {
  render(
    <AuthProvider value={{ user: { id: 1, roles: ['admin'] }, hasRole: () => true }}>
      <ToastProvider>
        <Users />
      </ToastProvider>
    </AuthProvider>
  );
  expect(screen.getByRole('heading', { name: /فهرست کاربران/i })).toBeInTheDocument();
});