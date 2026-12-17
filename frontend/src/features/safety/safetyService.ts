/**
 * Web adapter for the safety feature's local-only data (likes, comments).
 * Uses the same storage keys and validation as the mobile app so both
 * clients behave the same way.
 */
import type { CommentInput, SafetyComment, SafetyMessage, SafetyVideo } from './safetyTypes.ts';
import { validateCommentInput, validateMessageInput } from './safetyText.ts';

export type SafetyStorage = {
  read<T>(area: string, fallback: T): Promise<T>;
  write<T>(area: string, value: T): Promise<void>;
};

export type VideoLikeState = { liked: boolean; count: number };

export type SafetyService = {
  listVideos(source: SafetyVideo[]): Promise<SafetyVideo[]>;
  setLike(videoId: string, liked: boolean, baseLikes?: number): Promise<VideoLikeState>;
  listComments(videoId: string): Promise<SafetyComment[]>;
  addComment(videoId: string, input: CommentInput): Promise<SafetyComment>;
  listMessages(): Promise<SafetyMessage[]>;
  sendMessage(input: CommentInput & { location?: string }): Promise<SafetyMessage>;
};

const MAX_STORED_ITEMS = 200;

const scopedKey = (area: string, owner: string) => `@handbook/${area}/${owner}`;

/** Async storage backed by window.localStorage, scoped per signed-in user. */
export function createWebSafetyStorage(owner: string): SafetyStorage {
  return {
    async read<T>(area: string, fallback: T): Promise<T> {
      try {
        const raw = window.localStorage.getItem(scopedKey(area, owner));
        return raw ? (JSON.parse(raw) as T) : fallback;
      } catch {
        return fallback;
      }
    },
    async write<T>(area: string, value: T): Promise<void> {
      window.localStorage.setItem(scopedKey(area, owner), JSON.stringify(value));
    },
  };
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asRecord(value: unknown): Record<string, VideoLikeState> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, VideoLikeState>) : {};
}

function newestFirst<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

const LIKES = 'safety-video-likes';
const COMMENTS = 'safety-video-comments';
const MESSAGES = 'safety-messages';

export function createSafetyService(storage: SafetyStorage): SafetyService {
  const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    async listVideos(source) {
      const [storedLikes, storedComments] = await Promise.all([
        storage.read<unknown>(LIKES, {}),
        storage.read<unknown>(COMMENTS, []),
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
      const stored = asRecord(await storage.read<unknown>(LIKES, {}));
      const current = stored[videoId] ?? { liked: false, count: baseLikes };
      if (current.liked === liked) return current;
      const next = { liked, count: Math.max(0, current.count + (liked ? 1 : -1)) };
      await storage.write(LIKES, { ...stored, [videoId]: next });
      return next;
    },

    async listComments(videoId) {
      const stored = asArray<SafetyComment>(await storage.read<unknown>(COMMENTS, []));
      return newestFirst(stored.filter((comment) => comment.videoId === videoId));
    },

    async addComment(videoId, input) {
      const result = validateCommentInput(input);
      if (!result.ok) throw new Error(result.error);
      const stored = asArray<SafetyComment>(await storage.read<unknown>(COMMENTS, []));
      const comment: SafetyComment = {
        id: createId(),
        videoId,
        authorName: result.value.authorName,
        text: result.value.text,
        createdAt: new Date().toISOString(),
      };
      await storage.write(COMMENTS, [comment, ...stored].slice(0, MAX_STORED_ITEMS));
      return comment;
    },

    async listMessages() {
      const stored = asArray<SafetyMessage>(await storage.read<unknown>(MESSAGES, []));
      return newestFirst(stored);
    },

    async sendMessage(input) {
      const result = validateMessageInput(input);
      if (!result.ok) throw new Error(result.error);
      const stored = asArray<SafetyMessage>(await storage.read<unknown>(MESSAGES, []));
      const message: SafetyMessage = {
        id: createId(),
        authorName: result.value.authorName,
        location: result.value.location,
        text: result.value.text,
        createdAt: new Date().toISOString(),
      };
      await storage.write(MESSAGES, [message, ...stored].slice(0, MAX_STORED_ITEMS));
      return message;
    },
  };
}
