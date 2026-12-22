import api from '../utils/api.js';

export async function getPublicChat() {
  const response = await api.get('/v1/chat/public');
  return response?.data?.data;
}

export async function joinPublicChat() {
  const response = await api.post('/v1/chat/public/join');
  return response?.data?.data;
}

export async function leavePublicChat() {
  const response = await api.post('/v1/chat/public/leave');
  return response?.data?.data;
}

export async function getPublicParticipants() {
  const response = await api.get('/v1/chat/public/participants');
  return response?.data?.data ?? [];
}

export async function getPublicMessages({ cursor, limit = 30 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  const response = await api.get('/v1/chat/public/messages', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? { hasMore: false, nextCursor: null },
  };
}

export async function sendPublicMessage(payload) {
  const response = await api.post('/v1/chat/public/messages', payload);
  return response?.data?.data;
}

export async function editPublicMessage(messageId, content) {
  const response = await api.patch(
    `/v1/chat/public/messages/${encodeURIComponent(messageId)}`,
    { content }
  );
  return response?.data?.data;
}

export async function deletePublicMessage(messageId) {
  const response = await api.delete(
    `/v1/chat/public/messages/${encodeURIComponent(messageId)}`
  );
  return response?.data?.data;
}

export async function listPublicMembers({ search, status } = {}) {
  const params = {};
  if (search) params.search = search;
  if (status) params.status = status;
  const response = await api.get('/v1/chat/public/members', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {},
  };
}

export async function addPublicMember(identifier) {
  const response = await api.post('/v1/chat/public/members', identifier);
  return response?.data?.data;
}

export async function setPublicMemberStatus(userId, status) {
  const response = await api.post(
    `/v1/chat/public/members/${encodeURIComponent(userId)}/status`,
    { status }
  );
  return response?.data?.data;
}

export async function closePublicChat() {
  const response = await api.post('/v1/chat/public/close');
  return response?.data?.data;
}

export async function openPublicChat() {
  const response = await api.post('/v1/chat/public/open');
  return response?.data?.data;
}

export async function updatePublicChatStatus(payload = {}) {
  const response = await api.patch('/v1/chat/public/status', payload);
  return response?.data?.data;
}

export async function uploadChatFile(file) {
  const form = new FormData();
  form.append('file', file);
  const response = await api.post('/v1/chat/uploads', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response?.data?.data;
}
