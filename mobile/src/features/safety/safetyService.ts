/**
 * لایهٔ سرویس بخش ایمنی: لایک‌ها، دیدگاه‌ها و پیام‌های همکاران.
 *
 * این نسخه mock است و روی storage تزریقی کار می‌کند (localStorage در وب و
 * AsyncStorage در موبایل). فهرست ویدیوها از کانال آپارات می‌آید و به این سرویس داده
 * می‌شود تا لایک و دیدگاه‌های ذخیره‌شده روی آن سوار شود. برای اتصال به API واقعی کافی
 * است متدهای هم‌نام با endpointهای زیر جایگزین شوند؛ کامپوننت‌ها تغییر نمی‌کنند:
 *
 *   POST /api/safety/videos/:id/like
 *   GET  /api/safety/videos/:id/comments
 *   POST /api/safety/videos/:id/comments
 *   POST /api/safety/messages
 *
 * Pure module (بدون import از react-native) تا با node --test قابل تست باشد.
 */
import type { CommentInput, MessageInput, SafetyComment, SafetyMessage, SafetyVideo } from './safetyTypes.ts';
import { validateCommentInput, validateMessageInput } from './safetyText.ts';

/** کلیدهای ذخیره‌سازی محلی؛ در localStore با پیشوند @handbook/<area>/<owner> ذخیره می‌شوند. */
export const SAFETY_STORAGE_AREAS = {
  likes: 'safety-video-likes',
  comments: 'safety-video-comments',
  messages: 'safety-messages',
} as const;

export type SafetyStorage = {
  read<T>(area: string, fallback: T): Promise<T>;
  write<T>(area: string, value: T): Promise<void>;
};

export type VideoLikeState = { liked: boolean; count: number };

type StoredLikes = Record<string, VideoLikeState>;

export type SafetyServiceOptions = {
  /** تأخیر مصنوعی برای دیده‌شدن حالت loading. */
  latencyMs?: number;
  /** اگر true باشد همهٔ نوشتن‌ها خطا می‌دهند (برای تست rollback و حالت خطا). */
  failWrites?: boolean;
  now?: () => Date;
  createId?: () => string;
};

export type SafetyService = {
  /** لایک‌ها و دیدگاه‌های ذخیره‌شده را روی فهرست ویدیوهای داده‌شده سوار می‌کند. */
  listVideos(source: SafetyVideo[]): Promise<SafetyVideo[]>;
  /**
   * لایک ویدیو را روی وضعیت دلخواه می‌گذارد و وضعیت نهایی را برمی‌گرداند.
   * `baseLikes` شمارندهٔ اولیه در نبود سابقهٔ ذخیره‌شده است.
   */
  setLike(videoId: string, liked: boolean, baseLikes?: number): Promise<VideoLikeState>;
  listComments(videoId: string): Promise<SafetyComment[]>;
  addComment(videoId: string, input: CommentInput): Promise<SafetyComment>;
  listMessages(): Promise<SafetyMessage[]>;
  sendMessage(input: MessageInput): Promise<SafetyMessage>;
};

/** سقف تعداد رکوردهای ذخیره‌شده تا حافظهٔ محلی بی‌رویه پر نشود. */
const MAX_STORED_ITEMS = 200;

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asRecord(value: unknown): Record<string, VideoLikeState> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as StoredLikes) : {};
}

function newestFirst<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

export function createSafetyService(storage: SafetyStorage, options: SafetyServiceOptions = {}): SafetyService {
  const latencyMs = options.latencyMs ?? 0;
  const failWrites = options.failWrites ?? false;
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const wait = () =>
    latencyMs > 0 ? new Promise<void>((resolve) => setTimeout(resolve, latencyMs)) : Promise.resolve();

  async function read<T>(area: string, fallback: T): Promise<T> {
    await wait();
    return storage.read(area, fallback);
  }

  async function write(area: string, value: unknown): Promise<void> {
    await wait();
    if (failWrites) throw new Error('سرویس آزمایشی در حالت خطا است.');
    await storage.write(area, value);
  }

  return {
    async listVideos(source) {
      const [storedLikes, storedComments] = await Promise.all([
        read<unknown>(SAFETY_STORAGE_AREAS.likes, {}),
        read<unknown>(SAFETY_STORAGE_AREAS.comments, []),
      ]);
      const likes = asRecord(storedLikes);
      const comments = asArray<SafetyComment>(storedComments);

      return source.map((video) => {
        const like = likes[video.id] ?? { liked: false, count: video.likes };
        return {
          ...video,
          likes: like.count,
          likedByMe: like.liked,
          comments: newestFirst(comments.filter((comment) => comment.videoId === video.id)),
        };
      });
    },

    async setLike(videoId, liked, baseLikes = 0) {
      const stored = asRecord(await read<unknown>(SAFETY_STORAGE_AREAS.likes, {}));
      const current = stored[videoId] ?? { liked: false, count: baseLikes };
      if (current.liked === liked) return current;

      const next: VideoLikeState = {
        liked,
        count: Math.max(0, current.count + (liked ? 1 : -1)),
      };
      await write(SAFETY_STORAGE_AREAS.likes, { ...stored, [videoId]: next });
      return next;
    },

    async listComments(videoId) {
      const stored = asArray<SafetyComment>(await read<unknown>(SAFETY_STORAGE_AREAS.comments, []));
      return newestFirst(stored.filter((comment) => comment.videoId === videoId));
    },

    async addComment(videoId, input) {
      const result = validateCommentInput(input);
      if (!result.ok) throw new Error(result.error);

      const stored = asArray<SafetyComment>(await read<unknown>(SAFETY_STORAGE_AREAS.comments, []));
      const comment: SafetyComment = {
        id: createId(),
        videoId,
        authorName: result.value.authorName,
        text: result.value.text,
        createdAt: now().toISOString(),
      };
      await write(SAFETY_STORAGE_AREAS.comments, [comment, ...stored].slice(0, MAX_STORED_ITEMS));
      return comment;
    },

    async listMessages() {
      const stored = asArray<SafetyMessage>(await read<unknown>(SAFETY_STORAGE_AREAS.messages, []));
      return newestFirst(stored);
    },

    async sendMessage(input) {
      const result = validateMessageInput(input);
      if (!result.ok) throw new Error(result.error);

      const stored = asArray<SafetyMessage>(await read<unknown>(SAFETY_STORAGE_AREAS.messages, []));
      const message: SafetyMessage = {
        id: createId(),
        authorName: result.value.authorName,
        location: result.value.location,
        text: result.value.text,
        createdAt: now().toISOString(),
      };
      await write(SAFETY_STORAGE_AREAS.messages, [message, ...stored].slice(0, MAX_STORED_ITEMS));
      return message;
    },
  };
}
