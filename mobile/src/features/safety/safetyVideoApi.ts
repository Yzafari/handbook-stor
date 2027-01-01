import { api } from '../../core/network/api';

export type SafetyVideoLikeState = { liked: boolean; count: number };

export async function getSafetyVideoLikeState(videoId: string): Promise<SafetyVideoLikeState> {
  const response = await api.get(`/safety/videos/${encodeURIComponent(videoId)}/likes`);
  const data = response.data?.data ?? response.data;
  return { liked: Boolean(data?.liked), count: Number(data?.count ?? 0) };
}

export async function setSafetyVideoLike(videoId: string, liked: boolean): Promise<SafetyVideoLikeState> {
  const response = await api.post(`/safety/videos/${encodeURIComponent(videoId)}/like`, { liked });
  const data = response.data?.data ?? response.data;
  return { liked: Boolean(data?.liked), count: Number(data?.count ?? 0) };
}

export type SafetyVideoComment = {
  id: string;
  videoId: string;
  authorName: string;
  text: string;
  createdAt: string;
};

export async function listSafetyVideoComments(videoId: string): Promise<SafetyVideoComment[]> {
  const response = await api.get(`/safety/videos/${encodeURIComponent(videoId)}/comments`);
  const data = response.data?.data ?? response.data;
  return Array.isArray(data) ? data : [];
}

export async function addSafetyVideoComment(
  videoId: string,
  input: { authorName?: string; text: string },
): Promise<SafetyVideoComment> {
  const response = await api.post(`/safety/videos/${encodeURIComponent(videoId)}/comments`, {
    authorName: input.authorName,
    text: input.text,
  });
  const data = response.data?.data ?? response.data;
  return data;
}