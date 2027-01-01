import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

/**
 * Static, cached JSON feed of safety videos for the mobile/web clients.
 *
 * The videos themselves are hosted on Aparat's CDN; this file only stores
 * metadata + links. Traffic for the video files never goes through our host.
 */

const FEED_FILENAME = 'safety-videos.json';

function feedPath() {
  return path.resolve(process.cwd(), 'public', FEED_FILENAME);
}

const EMPTY_FEED = { updatedAt: null, videos: [] };

export async function readSafetyVideosFeed() {
  try {
    const raw = await fs.readFile(feedPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.videos)) return { ...EMPTY_FEED };
    return {
      updatedAt: parsed.updatedAt ?? null,
      videos: parsed.videos,
    };
  } catch {
    return { ...EMPTY_FEED };
  }
}

export async function writeSafetyVideosFeed(videos, updatedAt = new Date().toISOString()) {
  const dir = path.dirname(feedPath());
  await fs.mkdir(dir, { recursive: true });
  const payload = { updatedAt, videos: Array.isArray(videos) ? videos : [] };
  const tmp = `${feedPath()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(payload), 'utf8');
  await fs.rename(tmp, feedPath());
  return payload;
}

export function normalizeSafetyVideo(item = {}) {
  return {
    id: String(item.id ?? item.uid ?? '').trim(),
    title: String(item.title ?? '').trim() || 'بدون عنوان',
    description: String(item.description ?? item.desc ?? '').trim(),
    videoUrl: String(item.videoUrl ?? item.file_link ?? item.directUrl ?? '').trim(),
    embedUrl: String(item.embedUrl ?? item.embed ?? '').trim(),
    thumbnailUrl: String(item.thumbnailUrl ?? item.poster ?? item.big_poster ?? '').trim(),
    duration: Number.isFinite(Number(item.duration)) ? Number(item.duration) : 0,
    durationLabel: String(item.durationLabel ?? '').trim(),
    publishedAt: item.publishedAt ?? item.send_date ?? null,
    viewCount: Number.isFinite(Number(item.viewCount)) ? Number(item.viewCount) : 0,
    channelName: String(item.channelName ?? item.channel ?? 'DistributionNetwork_electric_ira').trim(),
    source: 'aparat',
    isTeaserAvailable: item.isTeaserAvailable !== false,
  };
}

export async function getSafetyVideosJson() {
  const feed = await readSafetyVideosFeed();
  return {
    updatedAt: feed.updatedAt,
    videos: (feed.videos || []).map(normalizeSafetyVideo),
  };
}

const APARAT_CHANNEL_URL =
  'https://www.aparat.com/etc/api/videoByUser/username/DistributionNetwork_electric_ira';

function pickAparatFileLink(value) {
  if (typeof value === 'string') return value.trim();
  if (!Array.isArray(value)) return '';
  for (let i = value.length - 1; i >= 0; i -= 1) {
    const entry = value[i];
    if (typeof entry === 'string') {
      const url = entry.trim();
      if (url) return url;
      continue;
    }
    if (entry && typeof entry === 'object') {
      const url = pickAparatFileLink(entry.urls);
      if (url) return url;
    }
  }
  return '';
}

function toHttps(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const withProto = raw.startsWith('//') ? `https:${raw}` : raw.replace(/^http:\/\//i, 'https://');
  return /^https?:\/\//i.test(withProto) ? withProto : '';
}

export async function refreshSafetyVideosFromAparat() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let payload;
  try {
    const response = await fetch(APARAT_CHANNEL_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Aparat responded ${response.status}`);
    payload = await response.json();
  } finally {
    clearTimeout(timer);
  }

  const raw = payload && typeof payload === 'object' ? payload.videobyuser : undefined;
  if (!Array.isArray(raw)) throw new Error('Unexpected Aparat response shape');

  const videos = [];
  const seen = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.uid || item.id || '').trim();
    const videoUrl = toHttps(pickAparatFileLink(item.file_link) || pickAparatFileLink(item.file_link_all));
    if (!id || !videoUrl || seen.has(id)) continue;
    seen.add(id);
    const duration = Number(item.duration);
    videos.push(
      normalizeSafetyVideo({
        id,
        title: item.title,
        description: '',
        videoUrl,
        embedUrl: '',
        thumbnailUrl: toHttps(item.big_poster || item.small_poster),
        duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0,
        durationLabel: '',
        publishedAt: item.send_date,
        viewCount: 0,
        channelName: 'DistributionNetwork_electric_ira',
        source: 'aparat',
        isTeaserAvailable: true,
      })
    );
  }

  if (videos.length === 0) return { updatedAt: null, videos: [] };
  return writeSafetyVideosFeed(videos);
}