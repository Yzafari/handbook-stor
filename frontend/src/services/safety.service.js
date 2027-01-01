import api from '../utils/api.js';

// Sends a safety message to the server; the server forwards it to Bale as a
// private message. The bot token never reaches the browser.
export async function sendSafetyMessageToBale({ authorName, location, text, video }) {
  const form = new FormData();
  form.append('text', text);
  if (authorName) form.append('authorName', authorName);
  if (location) form.append('location', location);
  if (video) form.append('video', video);

  const response = await api.post('/v1/safety/send-bale-pv', form, { timeout: 60000 });
  return response?.data;
}

export async function saveSafetyMessageRecord({ text, recordNo, location, videoUrl }) {
  const payload = { text };
  if (recordNo) payload.recordNo = recordNo;
  if (location) payload.location = location;
  if (videoUrl) payload.videoUrl = videoUrl;
  const response = await api.post('/v1/safety/messages', payload);
  return response?.data?.data;
}

export async function getSafetyVideoLikeState(videoId) {
  const response = await api.get(`/v1/safety/videos/${encodeURIComponent(videoId)}/likes`);
  const data = response?.data?.data ?? response?.data;
  return { liked: Boolean(data?.liked), count: Number(data?.count ?? 0) };
}

export async function setSafetyVideoLike(videoId, liked) {
  const response = await api.post(`/v1/safety/videos/${encodeURIComponent(videoId)}/like`, { liked });
  const data = response?.data?.data ?? response?.data;
  return { liked: Boolean(data?.liked), count: Number(data?.count ?? 0) };
}

export async function listSafetyVideoComments(videoId) {
  const response = await api.get(`/v1/safety/videos/${encodeURIComponent(videoId)}/comments`);
  const data = response?.data?.data ?? response?.data;
  return Array.isArray(data) ? data : [];
}

export async function addSafetyVideoComment(videoId, input) {
  const response = await api.post(`/v1/safety/videos/${encodeURIComponent(videoId)}/comments`, {
    authorName: input?.authorName,
    text: input?.text,
  });
  return response?.data?.data ?? response?.data;
}

export async function listMySafetyMessages() {
  const response = await api.get('/v1/safety/messages/mine');
  const data = response?.data?.data;
  return Array.isArray(data) ? data : [];
}

export async function listSafetyMessages(status) {
  const params = status ? { status } : undefined;
  const response = await api.get('/v1/safety-messages', { params });
  const data = response?.data?.data;
  return Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
}

export async function approveSafetyMessage(id, reviewNote) {
  const response = await api.patch(
    `/v1/safety-messages/${encodeURIComponent(id)}/approve`,
    { reviewNote },
  );
  return response?.data?.data;
}

export async function rejectSafetyMessage(id, reviewNote) {
  const response = await api.patch(
    `/v1/safety-messages/${encodeURIComponent(id)}/reject`,
    { reviewNote },
  );
  return response?.data?.data;
}
