import api from '../utils/api.js';

export async function fetchNotifications({ page = 1, limit = 20 } = {}) {
  const response = await api.get('/v1/users/me/notifications', { params: { page, limit } });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? { page, limit, total: 0, totalPages: 1 },
  };
}

export async function markNotificationRead(id) {
  const response = await api.patch(`/v1/users/me/notifications/${encodeURIComponent(id)}/read`);
  return response?.data?.data;
}
