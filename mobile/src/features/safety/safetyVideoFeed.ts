import { api } from '../../core/network/api';

export type SafetyVideoFeedItem = {
  id: string;
  title: string;
  description?: string;
  videoUrl: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  duration?: number;
  durationLabel?: string;
  publishedAt?: string | null;
  viewCount?: number;
  channelName?: string;
  source?: string;
  isTeaserAvailable?: boolean;
};

export type SafetyVideoFeed = { updatedAt: string | null; videos: SafetyVideoFeedItem[] };

export async function fetchSafetyVideoFeed(): Promise<SafetyVideoFeed> {
  const response = await api.get('/safety/safety-videos.json');
  const data = response.data?.data ?? response.data;
  return {
    updatedAt: data?.updatedAt ?? null,
    videos: Array.isArray(data?.videos) ? data.videos : [],
  };
}