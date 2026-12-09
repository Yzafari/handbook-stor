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
