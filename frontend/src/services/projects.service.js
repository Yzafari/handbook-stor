import api from '../utils/api.js';

export async function listProjects({ cursor, limit = 20 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  const response = await api.get('/v1/projects', { params });
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? {},
  };
}

export async function createProject(input) {
  const response = await api.post('/v1/projects', input);
  return response?.data?.data;
}

export async function getProjectDetail(projectId) {
  const response = await api.get(`/v1/projects/${encodeURIComponent(projectId)}`);
  return response?.data?.data;
}

export async function listProjectMembers(projectId) {
  const response = await api.get(`/v1/projects/${encodeURIComponent(projectId)}/members`);
  return response?.data?.data ?? [];
}

export async function addProjectMember(projectId, input) {
  const response = await api.post(
    `/v1/projects/${encodeURIComponent(projectId)}/members`,
    input,
  );
  return response?.data?.data;
}

export async function getConversationMessages(projectId, { cursor, limit = 30 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  const response = await api.get(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/messages`,
    { params },
  );
  return {
    items: response?.data?.data ?? [],
    meta: response?.data?.meta ?? { hasMore: false, nextCursor: null },
  };
}

export async function sendConversationMessage(projectId, contentOrPayload) {
  const payload =
    typeof contentOrPayload === 'string' ? { content: contentOrPayload } : contentOrPayload;
  const response = await api.post(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/messages`,
    payload,
  );
  return response?.data?.data;
}

export async function editConversationMessage(projectId, messageId, content) {
  const response = await api.patch(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/messages/${encodeURIComponent(messageId)}`,
    { content },
  );
  return response?.data?.data;
}

export async function deleteConversationMessage(projectId, messageId) {
  const response = await api.delete(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/messages/${encodeURIComponent(messageId)}`,
  );
  return response?.data?.data;
}

export async function getConversationMembership(projectId) {
  const response = await api.get(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/membership`,
  );
  return response?.data?.data;
}

export async function leaveProjectConversation(projectId) {
  const response = await api.post(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/leave`,
  );
  return response?.data?.data;
}

export async function rejoinProjectConversation(projectId) {
  const response = await api.post(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/rejoin`,
  );
  return response?.data?.data;
}

export async function removeProjectMember(projectId, userId) {
  const response = await api.delete(
    `/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
  );
  return response?.data?.data;
}

export async function closeProjectConversation(projectId) {
  const response = await api.post(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/close`,
  );
  return response?.data?.data;
}

export async function openProjectConversation(projectId) {
  const response = await api.post(
    `/v1/projects/${encodeURIComponent(projectId)}/conversation/open`,
  );
  return response?.data?.data;
}
