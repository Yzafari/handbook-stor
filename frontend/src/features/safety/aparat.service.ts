/**
 * سرویس دریافت ویدیوهای کانال آپارات.
 *
 * پاسخ API آپارات (`videobyuser`) به مدل اپ تبدیل می‌شود و در حافظهٔ محلی کش می‌گردد:
 *  - تا وقتی کش تازه باشد هیچ درخواستی به آپارات ارسال نمی‌شود.
 *  - اگر درخواست شکست بخورد، آخرین کش (هرچند قدیمی) برگردانده می‌شود.
 *
 * برای تست‌پذیری، دریافت شبکه و storage تزریقی هستند و هیچ import از react-native ندارد.
 */
import { isHttpUrl } from './safetyVideoSource.ts';

export type AparatVideo = {
  /** شناسهٔ یکتای ویدیو در آپارات (uid). */
  id: string;
  title: string;
  /** عکس کاور (big_poster). */
  poster: string;
  /** لینک مستقیم پخش (file_link). */
  videoUrl: string;
  /** مدت ویدیو به ثانیه، اگر API برگرداند. */
  duration?: number;
  /** تاریخ انتشار نمایشی، اگر API برگرداند. */
  date?: string;
};

export type AparatCacheEntry = { videos: AparatVideo[]; fetchedAt: number };

export type AparatCacheStorage = {
  read(area: string): Promise<AparatCacheEntry | null>;
  write(area: string, entry: AparatCacheEntry): Promise<void>;
};

export type AparatServiceOptions = {
  apiUrl: string;
  fetchJson: (url: string) => Promise<unknown>;
  storage: AparatCacheStorage;
  /** مدت اعتبار کش به میلی‌ثانیه. */
  ttlMs: number;
  now?: () => number;
};

export type AparatVideosResult = {
  videos: AparatVideo[];
  /**
   * cache: کش تازه، network: پاسخ تازهٔ آپارات،
   * stale-cache: کش قدیمی پس از شکست درخواست.
   */
  source: 'cache' | 'network' | 'stale-cache';
  fetchedAt: number;
};

/** کلید ذخیرهٔ کش در حافظهٔ محلی. */
export const APARAT_CACHE_AREA = 'safety-aparat-videos';

type RawRecord = Record<string, unknown>;

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** لینک بدون پروتکل یا http را به https تبدیل می‌کند؛ لینک نامعتبر خالی برمی‌گردد. */
export function normalizeMediaUrl(value: unknown): string {
  const raw = asText(value);
  if (!raw) return '';

  const withProtocol = raw.startsWith('//') ? `https:${raw}` : raw.replace(/^http:\/\//i, 'https://');
  return isHttpUrl(withProtocol) ? withProtocol : '';
}

/**
 * لینک مستقیم پخش را از فیلد `file_link` (یا `file_link_all`) استخراج می‌کند.
 * این فیلد در پاسخ آپارات ممکن است رشته، آرایه‌ای از رشته‌ها یا آرایه‌ای از کیفیت‌ها
 * (`[{ profile, urls }]`) باشد؛ در حالت آرایه، آخرین کیفیت (بالاترین) انتخاب می‌شود.
 */
export function pickFileLink(value: unknown): string {
  if (typeof value === 'string') return normalizeMediaUrl(value);
  if (!Array.isArray(value)) return '';

  for (let index = value.length - 1; index >= 0; index -= 1) {
    const entry = value[index];
    if (typeof entry === 'string') {
      const url = normalizeMediaUrl(entry);
      if (url) return url;
      continue;
    }
    if (entry && typeof entry === 'object') {
      const url = pickFileLink((entry as RawRecord).urls);
      if (url) return url;
    }
  }
  return '';
}

/** پاسخ API آپارات را به فهرست ویدیوهای قابل پخش تبدیل می‌کند. */
export function parseAparatVideos(payload: unknown): AparatVideo[] {
  const raw = payload && typeof payload === 'object' ? (payload as RawRecord).videobyuser : undefined;
  if (!Array.isArray(raw)) throw new Error('پاسخ آپارات ساختار مورد انتظار را ندارد.');

  const videos: AparatVideo[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as RawRecord;

    const id = asText(record.uid) || asText(record.id);
    const videoUrl = pickFileLink(record.file_link) || pickFileLink(record.file_link_all);
    if (!id || !videoUrl || seen.has(id)) continue;
    seen.add(id);

    const duration = Number(asText(record.duration));
    videos.push({
      id,
      title: asText(record.title) || 'بدون عنوان',
      poster: normalizeMediaUrl(record.big_poster) || normalizeMediaUrl(record.small_poster),
      videoUrl,
      duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : undefined,
      date: asText(record.send_date) || undefined,
    });
  }

  return videos;
}

export function createAparatService(options: AparatServiceOptions) {
  const now = options.now ?? (() => Date.now());

  async function readCache(): Promise<AparatCacheEntry | null> {
    try {
      const entry = await options.storage.read(APARAT_CACHE_AREA);
      if (!entry || !Array.isArray(entry.videos) || typeof entry.fetchedAt !== 'number') return null;
      return entry;
    } catch {
      return null;
    }
  }

  return {
    /**
     * فهرست ویدیوهای کانال را برمی‌گرداند. با `force` کش نادیده گرفته می‌شود
     * (برای دریافت لینک تازه پس از خطای پخش).
     */
    async getChannelVideos({ force = false }: { force?: boolean } = {}): Promise<AparatVideosResult> {
      const cached = await readCache();
      const cacheUsable = cached !== null && cached.videos.length > 0;
      if (!force && cacheUsable && now() - cached.fetchedAt < options.ttlMs) {
        return { videos: cached.videos, source: 'cache', fetchedAt: cached.fetchedAt };
      }

      try {
        const videos = parseAparatVideos(await options.fetchJson(options.apiUrl));
        const fetchedAt = now();
        if (videos.length > 0) {
          // شکست در نوشتن کش نباید نتیجهٔ تازه را از بین ببرد؛ دفعهٔ بعد دوباره درخواست می‌رود.
          try {
            await options.storage.write(APARAT_CACHE_AREA, { videos, fetchedAt });
          } catch {
            /* کش نوشته نشد */
          }
        }
        return { videos, source: 'network', fetchedAt };
      } catch (error) {
        if (cacheUsable) return { videos: cached.videos, source: 'stale-cache', fetchedAt: cached.fetchedAt };
        throw error;
      }
    },
  };
}

export type AparatService = ReturnType<typeof createAparatService>;
