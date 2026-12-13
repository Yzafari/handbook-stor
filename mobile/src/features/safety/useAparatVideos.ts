import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readLocal, writeLocal } from '../common/localStore';
import {
  createAparatService,
  type AparatCacheEntry,
  type AparatVideo,
} from './AparatService';
import { APARAT_CHANNEL } from './config';

/** کش کانال عمومی است و به حساب کاربری خاصی تعلق ندارد. */
const CACHE_OWNER = 'public';

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), APARAT_CHANNEL.requestTimeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`پاسخ آپارات: ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export type AparatVideosState = {
  videos: AparatVideo[];
  /** دریافت اولیه در جریان است. */
  loading: boolean;
  /** دریافت دوباره در جریان است. */
  refreshing: boolean;
  /** پیام خطای آخرین درخواست؛ اگر ویدیویی برای نمایش نباشد، صفحه حالت خطا نشان می‌دهد. */
  error: string;
  /** فهرست نمایش‌داده‌شده از کش قدیمی آمده است. */
  stale: boolean;
  /** دریافت دوباره از آپارات، حتی اگر کش تازه باشد. */
  refresh: () => void;
};

/** فهرست ویدیوهای کانال آپارات را با کش محلی مدیریت می‌کند. */
export function useAparatVideos(): AparatVideosState {
  const service = useMemo(
    () =>
      createAparatService({
        apiUrl: APARAT_CHANNEL.apiUrl,
        fetchJson,
        ttlMs: APARAT_CHANNEL.cacheTtlMs,
        storage: {
          read: (area) => readLocal<AparatCacheEntry | null>(area, CACHE_OWNER, null),
          write: (area, entry) => writeLocal(area, CACHE_OWNER, entry),
        },
      }),
    []
  );

  const [videos, setVideos] = useState<AparatVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    (force: boolean) => {
      const id = requestId.current + 1;
      requestId.current = id;
      setRefreshing(true);

      service
        .getChannelVideos({ force })
        .then((result) => {
          if (id !== requestId.current) return;
          setVideos(result.videos);
          setStale(result.source === 'stale-cache');
          setError('');
        })
        .catch(() => {
          if (id !== requestId.current) return;
          setError('دریافت ویدیوهای کانال از آپارات انجام نشد.');
        })
        .finally(() => {
          if (id !== requestId.current) return;
          setLoading(false);
          setRefreshing(false);
        });
    },
    [service]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  return { videos, loading, refreshing, error, stale, refresh };
}
