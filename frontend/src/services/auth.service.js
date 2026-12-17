import api, { unwrap } from '../utils/api.js';

export const register = (payload) =>
  unwrap(api.post('/auth/register', payload));

export const login = (email, password) =>
  unwrap(api.post('/auth/login', { email, password }));

export const fetchCsrfToken = () => unwrap(api.get('/auth/csrf-token'));

export const refreshSession = (csrfToken) =>
  unwrap(
    api.post('/auth/refresh', {}, { headers: { 'X-CSRF-Token': csrfToken } })
  );

export const logout = (csrfToken) =>
  unwrap(
    api.post('/auth/logout', {}, { headers: { 'X-CSRF-Token': csrfToken } })
  );

export const changePassword = (currentPassword, newPassword) =>
  unwrap(
    api.post('/auth/change-password', {
      currentPassword,
      newPassword
    })
  );

// Password recovery without SMS. The server answer never reveals whether the
// account or the phone number exists.
export const getPasswordRecoveryStatus = () =>
  unwrap(api.get('/auth/password-recovery/status'));

export const requestPasswordReset = (identifier) =>
  unwrap(api.post('/auth/forgot-password', { identifier }));

export const resetPassword = (token, newPassword) =>
  unwrap(api.post('/auth/reset-password', { token, newPassword }));
