import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  Film,
  Heart,
  MapPin,
  MessageSquare,
  Play,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import {
  listMySafetyMessages,
  saveSafetyMessageRecord,
  sendSafetyMessageToBale,
} from '../services/safety.service.js';
import { getErrorMessage } from '../utils/api.js';

import { createAparatService } from '../features/safety/aparat.service.ts';
import { createSafetyService, createWebSafetyStorage } from '../features/safety/safetyService.ts';
import { SAFETY_CHECKLIST, SAFETY_RULES, SAFETY_TITLES } from '../features/safety/safetyContent.ts';
import { getSafetyMessage } from '../features/safety/safetyMessageService.ts';
import { buildSafetyPrintHtml } from '../features/safety/safetyPrintHtml.ts';
import { printInBrowser } from '../features/safety/printSafetySheet.ts';
import {
  MAX_LOCATION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_TEXT_LENGTH,
  formatDuration,
  formatRelativeTime,
  toFaDigits,
  validateCommentInput,
  validateMessageInput,
} from '../features/safety/safetyText.ts';
import { isHttpUrl } from '../features/safety/safetyVideoSource.ts';

const APARAT_API_URL =
  'https://www.aparat.com/etc/api/videoByUser/username/DistributionNetwork_electric_ira';
const APARAT_CACHE_TTL_MS = 60 * 60 * 1000;
const CHECKLIST_KEY_PREFIX = '@handbook/safety-checklist/';

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

/** Local cache for the public Aparat channel list, matching the mobile key. */
const aparatCache = {
  async read(area) {
    try {
      const raw = window.localStorage.getItem(`@handbook/${area}/public`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  async write(area, entry) {
    window.localStorage.setItem(`@handbook/${area}/public`, JSON.stringify(entry));
  },
};

async function fetchAparatJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`پاسخ آپارات: ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function readChecklist(owner) {
  try {
    const raw = window.localStorage.getItem(`${CHECKLIST_KEY_PREFIX}${owner}`);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeChecklist(owner, value) {
  window.localStorage.setItem(`${CHECKLIST_KEY_PREFIX}${owner}`, JSON.stringify(value));
}

export default function Safety() {
  const toast = useToast();
  const { user, hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole('ADMIN', 'SUPER_ADMIN');
  const owner = user?.id ?? 'guest';

  const service = useMemo(() => createSafetyService(createWebSafetyStorage(owner)), [owner]);

  // --- Videos & comments ---
  const [videos, setVideos] = useState([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [videosRefreshing, setVideosRefreshing] = useState(false);
  const [videosError, setVideosError] = useState('');
  const [videosStale, setVideosStale] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [playFailed, setPlayFailed] = useState(false);
  const retriedFor = useRef('');

  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState('');
  const [commentName, setCommentName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState('');

  const loadChannel = useCallback(async (force = false) => {
    if (force) setVideosRefreshing(true);
    else setVideosLoading(true);
    setVideosError('');
    try {
      const aparat = createAparatService({
        apiUrl: APARAT_API_URL,
        fetchJson: fetchAparatJson,
        storage: aparatCache,
        ttlMs: APARAT_CACHE_TTL_MS,
      });
      const result = await aparat.getChannelVideos({ force });
      setVideosStale(result.source === 'stale-cache');
      const source = result.videos.map((video) => ({
        id: video.id,
        title: video.title,
        poster: video.poster,
        videoUrl: video.videoUrl,
        duration: video.duration,
        date: video.date,
        likes: 0,
        comments: [],
      }));
      try {
        setVideos(await service.listVideos(source));
      } catch {
        setVideos(source);
      }
    } catch {
      setVideosError('دریافت ویدیوهای کانال از آپارات انجام نشد.');
    } finally {
      setVideosLoading(false);
      setVideosRefreshing(false);
    }
  }, [service]);

  useEffect(() => {
    void loadChannel(false);
  }, [loadChannel]);

  const selected = videos.find((video) => video.id === selectedId) ?? videos[0] ?? null;
  const selectedVideoId = selected?.id ?? '';

  const loadComments = useCallback(async () => {
    if (!selectedVideoId) {
      setComments([]);
      return;
    }
    setCommentsLoading(true);
    setCommentsError('');
    try {
      setComments(await service.listComments(selectedVideoId));
    } catch {
      setCommentsError('دریافت دیدگاه‌ها انجام نشد.');
    } finally {
      setCommentsLoading(false);
    }
  }, [service, selectedVideoId]);

  useEffect(() => {
    void loadComments();
    setPlayFailed(false);
    setPlaying(false);
    retriedFor.current = '';
  }, [loadComments]);

  const updateSelected = (patch) => {
    setVideos((current) => current.map((video) => (video.id === selectedVideoId ? { ...video, ...patch } : video)));
  };

  const selectVideo = (id) => {
    setSelectedId(id);
    setPlaying(true);
    setLikeError('');
    setCommentError('');
  };

  const handlePlaybackError = () => {
    setPlayFailed(true);
    if (!selected || videosRefreshing || retriedFor.current === selected.id) return;
    retriedFor.current = selected.id;
    void loadChannel(true).then(() => setPlayFailed(false));
  };

  const toggleLike = async () => {
    if (!selected || likeBusy) return;
    const previous = { likes: selected.likes, likedByMe: selected.likedByMe };
    const nextLiked = !selected.likedByMe;
    updateSelected({
      likes: Math.max(0, selected.likes + (nextLiked ? 1 : -1)),
      likedByMe: nextLiked,
    });
    setLikeBusy(true);
    setLikeError('');
    try {
      const state = await service.setLike(selected.id, nextLiked, previous.likes);
      updateSelected({ likes: state.count, likedByMe: state.liked });
    } catch {
      updateSelected(previous);
      setLikeError('ثبت پسندیدن انجام نشد؛ دوباره تلاش کنید.');
    } finally {
      setLikeBusy(false);
    }
  };

  const submitComment = async (event) => {
    event.preventDefault();
    if (!selectedVideoId || commentBusy) return;
    const result = validateCommentInput({ authorName: commentName, text: commentText });
    if (!result.ok) {
      setCommentError(result.error);
      return;
    }
    setCommentBusy(true);
    setCommentError('');
    try {
      const comment = await service.addComment(selectedVideoId, result.value);
      setComments((current) => [comment, ...current]);
      setCommentText('');
    } catch {
      setCommentError('ارسال دیدگاه انجام نشد؛ دوباره تلاش کنید.');
    } finally {
      setCommentBusy(false);
    }
  };

  // --- Safety sheet (record, description, advice, checklist, print) ---
  const [recordNo, setRecordNo] = useState('');
  const [description, setDescription] = useState('');
  const [advice, setAdvice] = useState(null);
  const [adviceLoading, setAdviceLoading] = useState(false);
  const [checked, setChecked] = useState(() => readChecklist(owner));
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setChecked(readChecklist(owner));
  }, [owner]);

  useEffect(() => {
    if (!confirmReset) return undefined;
    const timer = setTimeout(() => setConfirmReset(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmReset]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      if (!description.trim()) {
        setAdvice(null);
        setAdviceLoading(false);
        return;
      }
      setAdviceLoading(true);
      try {
        const result = await getSafetyMessage(description);
        if (active) setAdvice(result);
      } catch {
        if (active) setAdvice(null);
      } finally {
        if (active) setAdviceLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [description]);

  const saveChecklist = (next) => {
    setChecked(next);
    writeChecklist(owner, next);
  };

  const toggleCheck = (item) => {
    saveChecklist(checked.includes(item) ? checked.filter((value) => value !== item) : [...checked, item]);
  };

  const handleResetChecklist = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    saveChecklist([]);
  };

  const handlePrint = () => {
    const html = buildSafetyPrintHtml({
      recordNo,
      description,
      advice,
      rules: SAFETY_RULES,
      checklist: SAFETY_CHECKLIST.map((label) => ({ label, done: checked.includes(label) })),
      printedAt: new Date().toISOString(),
    });
    try {
      printInBrowser(html);
    } catch (err) {
      toast.error(err?.message || 'چاپ برگه انجام نشد.');
    }
  };

  const doneCount = SAFETY_CHECKLIST.filter((item) => checked.includes(item)).length;
  const checklistComplete = doneCount === SAFETY_CHECKLIST.length;

  // --- Send safety message + recent list ---
  const [authorName, setAuthorName] = useState('');
  const [location, setLocation] = useState('');
  const [text, setText] = useState('');
  const [video, setVideo] = useState(null);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [messagesError, setMessagesError] = useState('');

  const loadMessages = useCallback(async () => {
    setMessagesLoading(true);
    setMessagesError('');
    try {
      setMessages(await listMySafetyMessages());
    } catch {
      try {
        setMessages(await service.listMessages());
      } catch {
        setMessagesError('دریافت پیام‌های اخیر انجام نشد.');
      }
    } finally {
      setMessagesLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    const validation = validateMessageInput({ authorName, location, text });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }
    if (video && video.size > 25 * 1024 * 1024) {
      setFormError('حجم ویدیو نباید بیشتر از ۲۵ مگابایت باشد.');
      return;
    }

    setSending(true);
    try {
      const results = await Promise.allSettled([
        sendSafetyMessageToBale({
          authorName: validation.value.authorName,
          location: validation.value.location,
          text: validation.value.text,
          video: video || undefined,
        }),
        saveSafetyMessageRecord({
          text: validation.value.text,
          location: validation.value.location,
        }),
      ]);
      if (results.every((result) => result.status === 'rejected')) {
        throw results[0].reason;
      }
      await service.sendMessage(validation.value).catch(() => {});
      toast.success(video ? 'ویدیو و متن شما ارسال شد.' : 'پیام شما با موفقیت به تیم ایمنی رسید.');
      setAuthorName('');
      setLocation('');
      setText('');
      setVideo(null);
      if (event.target?.reset) event.target.reset();
      await loadMessages();
    } catch (err) {
      setFormError(getErrorMessage(err, 'ارسال پیام ناموفق بود. لطفاً دوباره تلاش کنید.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">{SAFETY_TITLES.screen}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">فیلم‌ها، پیام همکاران و چک‌لیست پیش از عملیات.</p>
        </div>
        {isAdmin && (
          <Link to="/admin/safety-messages" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-violet-600 dark:border-slate-800 dark:bg-slate-900">
            بازبینی پیام‌های ایمنی (مدیر)
          </Link>
        )}
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" />
        ایمنی بر سرعت اولویت دارد. در تردید، کار را متوقف کنید و با مسئول ایمنی هماهنگ کنید.
      </div>

      {/* Videos */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Film className="size-5 text-violet-600" />
          <h2 className="flex-1 font-bold text-slate-900 dark:text-white">{SAFETY_TITLES.videoSection}</h2>
          <Button type="button" variant="outline" loading={videosRefreshing} onClick={() => loadChannel(true)}>
            <RefreshCw className="size-4" /> بروزرسانی
          </Button>
        </div>

        {videosLoading ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">در حال دریافت ویدیوهای کانال…</p>
        ) : !selected ? (
          <div className="py-8 text-center">
            <p className={`text-sm ${videosError ? 'text-red-600 dark:text-red-300' : 'text-slate-500 dark:text-slate-400'}`}>
              {videosError || 'هنوز ویدیویی در این کانال ثبت نشده است.'}
            </p>
            {videosError && (
              <Button type="button" variant="outline" className="mt-3" onClick={() => loadChannel(true)}>
                <RotateCcw className="size-4" /> تلاش دوباره
              </Button>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {(videosError || videosStale) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <span>
                  {videosError
                    ? 'ارتباط با آپارات برقرار نشد؛ آخرین فهرست ذخیره‌شده نمایش داده می‌شود.'
                    : 'فهرست نمایش‌داده‌شده از حافظهٔ محلی است و ممکن است قدیمی باشد.'}
                </span>
                <button type="button" onClick={() => loadChannel(true)} className="font-bold text-violet-700 dark:text-violet-300">
                  تلاش دوباره
                </button>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selected.title}</h3>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  {selected.date && <span>{selected.date}</span>}
                  {selected.duration && <span>{formatDuration(selected.duration)}</span>}
                </div>

                <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
                  {playing && selected.videoUrl && isHttpUrl(selected.videoUrl) && !playFailed ? (
                    <video
                      key={selected.videoUrl}
                      src={selected.videoUrl}
                      poster={isHttpUrl(selected.poster || '') ? selected.poster : undefined}
                      controls
                      autoPlay
                      playsInline
                      preload="auto"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                      onError={handlePlaybackError}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isHttpUrl(selected.videoUrl || '')) return;
                        setPlayFailed(false);
                        setPlaying(true);
                      }}
                      className="relative flex h-full w-full items-center justify-center"
                      aria-label={`پخش ویدیو: ${selected.title}`}
                    >
                      {isHttpUrl(selected.poster || '') && (
                        <img src={selected.poster} alt="" className="absolute inset-0 h-full w-full object-cover" referrerPolicy="no-referrer" />
                      )}
                      <span className="relative flex size-16 items-center justify-center rounded-full bg-violet-600 text-white shadow-lg">
                        <Play className="size-8" />
                      </span>
                    </button>
                  )}
                </div>
                {playFailed && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    <span>{videosRefreshing ? 'در حال دریافت لینک تازه از آپارات…' : 'پخش ویدیو ممکن نشد؛ ممکن است لینک منقضی شده باشد.'}</span>
                    <button type="button" onClick={() => loadChannel(true)} className="font-bold">تلاش دوباره</button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={likeBusy}
                    onClick={toggleLike}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                      selected.likedByMe
                        ? 'border-red-200 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Heart className="size-4" fill={selected.likedByMe ? 'currentColor' : 'none'} />
                    {toFaDigits(selected.likes)} · {selected.likedByMe ? 'پسندیدید' : 'پسندیدن'}
                  </button>
                  {likeError && <span className="text-xs text-red-600 dark:text-red-300">{likeError}</span>}
                </div>

                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <h4 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <MessageSquare className="size-4" /> دیدگاه‌ها ({toFaDigits(comments.length)})
                  </h4>
                  <form onSubmit={submitComment} className="mt-3 space-y-2">
                    <input
                      className={inputClass}
                      maxLength={MAX_NAME_LENGTH}
                      placeholder="نام (اختیاری)"
                      value={commentName}
                      onChange={(e) => setCommentName(e.target.value)}
                    />
                    <textarea
                      rows={2}
                      maxLength={MAX_TEXT_LENGTH}
                      className={inputClass}
                      placeholder="دیدگاه خود را دربارهٔ این ویدیو بنویسید…"
                      value={commentText}
                      onChange={(e) => {
                        setCommentText(e.target.value);
                        if (commentError) setCommentError('');
                      }}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                        {toFaDigits(commentText.length)}/{toFaDigits(MAX_TEXT_LENGTH)}
                      </span>
                      <Button type="submit" loading={commentBusy}>
                        <Send className="size-4" /> ارسال دیدگاه
                      </Button>
                    </div>
                    {commentError && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{commentError}</p>}
                  </form>

                  <div className="mt-3 space-y-2">
                    {commentsLoading ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">در حال دریافت دیدگاه‌ها…</p>
                    ) : commentsError ? (
                      <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-300">
                        <span>{commentsError}</span>
                        <button type="button" onClick={loadComments} className="font-bold text-violet-600">تلاش دوباره</button>
                      </div>
                    ) : comments.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">هنوز دیدگاهی ثبت نشده است. اولین نفر باشید.</p>
                    ) : (
                      comments.map((comment) => (
                        <div key={comment.id} className="border-t border-slate-100 py-2 dark:border-slate-800">
                          <div className="flex items-center gap-2 text-xs">
                            <User className="size-3.5 text-slate-400" />
                            <span className="font-bold text-slate-800 dark:text-slate-100">{comment.authorName || 'همکار ناشناس'}</span>
                            <span className="text-slate-400">{formatRelativeTime(comment.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-sm leading-6 text-slate-700 dark:text-slate-200">{comment.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">
                  ویدیوهای کانال ({toFaDigits(videos.length)})
                </h4>
                <div className="max-h-[520px] space-y-2 overflow-y-auto">
                  {videos.map((item) => {
                    const active = item.id === selected.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectVideo(item.id)}
                        className={`flex w-full items-center gap-2 rounded-xl border p-2 text-right ${
                          active
                            ? 'border-violet-400 bg-violet-50 dark:border-violet-700 dark:bg-violet-950/40'
                            : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60'
                        }`}
                      >
                        <span className="relative block aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-black">
                          {isHttpUrl(item.poster || '') && (
                            <img src={item.poster} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-bold text-slate-800 dark:text-slate-100">{item.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Safety sheet: record, description, advice, rules, checklist, print */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">{SAFETY_TITLES.recordNo}</span>
            <input
              className={inputClass}
              value={recordNo}
              onChange={(e) => setRecordNo(e.target.value)}
              placeholder="مثلاً ۱۴۰۴/۱۲/۰۰۰۱"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">{SAFETY_TITLES.description}</span>
            <input
              className={inputClass}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="نوع عملیات را بنویسید؛ مثلاً «تعویض مقره روی پایه فشار متوسط»"
            />
          </label>
        </div>

        <div className="mt-4">
          <Button type="button" onClick={handlePrint}>
            <Printer className="size-4" /> {SAFETY_TITLES.print}
          </Button>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <ShieldCheck className="size-4" /> {SAFETY_TITLES.rules}
            </h2>
            <ol className="mt-3 space-y-3">
              {SAFETY_RULES.map((rule, index) => (
                <li key={rule.title} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{toFaDigits(index + 1)}. {rule.title}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">{rule.text}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="font-bold text-slate-900 dark:text-white">{SAFETY_TITLES.advice}</h2>
              {adviceLoading && description.trim() ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  در حال تشخیص موضوع ایمنی…
                </p>
              ) : advice ? (
                <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 p-4 dark:border-violet-900/60 dark:bg-violet-950/40">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{advice.title}</p>
                  <span className="mt-2 inline-block rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:bg-slate-900 dark:text-violet-300">
                    {advice.topicLabel}
                  </span>
                  <p className="mt-2 text-xs leading-6 text-slate-700 dark:text-slate-200">{advice.text}</p>
                </div>
              ) : (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  برای دیدن پیام ایمنی متناسب، شرح عملیات را در کادر بالا وارد کنید.
                </p>
              )}
            </div>

            <div>
              <h2 className="font-bold text-slate-900 dark:text-white">{SAFETY_TITLES.checklist}</h2>
              <div className="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {toFaDigits(doneCount)} از {toFaDigits(SAFETY_CHECKLIST.length)} مورد انجام شد
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all"
                    style={{ width: `${(doneCount / SAFETY_CHECKLIST.length) * 100}%` }}
                  />
                </div>
                <ul className="mt-2">
                  {SAFETY_CHECKLIST.map((item) => {
                    const done = checked.includes(item);
                    return (
                      <li key={item}>
                        <label className="flex cursor-pointer items-start gap-2 border-t border-slate-100 py-2.5 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-200">
                          <input
                            type="checkbox"
                            className="mt-1 size-4 accent-violet-600"
                            checked={done}
                            onChange={() => toggleCheck(item)}
                          />
                          <span className={done ? 'text-violet-700 dark:text-violet-300' : ''}>{item}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {checklistComplete && (
                  <p className="mt-2 text-xs font-bold text-violet-700 dark:text-violet-300">همهٔ موارد انجام شد. کار را با رعایت اصول آغاز کنید.</p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={doneCount === 0}
                    onClick={handleResetChecklist}
                    className={`text-xs ${confirmReset ? 'text-red-600 dark:text-red-300' : ''}`}
                  >
                    <RotateCcw className="size-4" /> {confirmReset ? 'تأیید بازنشانی' : 'بازنشانی چک‌لیست'}
                  </Button>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">وضعیت چک‌لیست روی همین دستگاه ذخیره می‌شود.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Send safety message */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-white">{SAFETY_TITLES.sendTab}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          پیام شما روی سرور دریافت و به صورت خصوصی برای تیم ایمنی در پیام‌رسان بله ارسال می‌شود.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نام (اختیاری)</span>
              <input className={inputClass} maxLength={MAX_NAME_LENGTH} value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">محل یا استان (اختیاری)</span>
              <input className={inputClass} maxLength={MAX_LOCATION_LENGTH} value={location} onChange={(e) => setLocation(e.target.value)} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">متن پیام ایمنی</span>
            <textarea rows={4} maxLength={MAX_TEXT_LENGTH} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} placeholder="پیام ایمنی کوتاه خود را برای همکاران بنویسید..." />
            <span className="mt-1 block text-left text-xs text-slate-400" dir="ltr">{toFaDigits(text.length)}/{toFaDigits(MAX_TEXT_LENGTH)}</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">افزودن ویدیو (اختیاری، حداکثر ۲۵ مگابایت)</span>
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/3gpp,video/x-matroska"
              onChange={(e) => setVideo(e.target.files?.[0] ?? null)}
              className="block w-full rounded-xl border border-slate-200 p-2 text-sm dark:border-slate-700"
            />
            {video && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">فایل انتخاب‌شده: {video.name}</span>}
          </label>
          {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{formError}</p>}
          <div className="flex justify-end">
            <Button type="submit" loading={sending}>
              <Send className="size-4" /> ارسال پیام
            </Button>
          </div>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">پیام‌های اخیر شما</h3>
          {messagesLoading ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">در حال دریافت پیام‌ها…</p>
          ) : messagesError ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-red-600 dark:text-red-300">
              <span>{messagesError}</span>
              <button type="button" onClick={loadMessages} className="font-bold text-violet-600">تلاش دوباره</button>
            </div>
          ) : messages.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">هنوز پیامی نفرستاده‌اید. اولین پیام را شما بفرستید.</p>
          ) : (
            <div className="mt-2 space-y-3">
              {messages.map((message) => (
                <div key={message.id} className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <User className="size-3.5" />
                    <span className="font-bold text-slate-800 dark:text-slate-100">{message.authorName || 'همکار ناشناس'}</span>
                    {message.location && (
                      <>
                        <MapPin className="size-3.5" />
                        <span>{message.location}</span>
                      </>
                    )}
                    <span className="ms-auto">{formatRelativeTime(message.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-700 dark:text-slate-200">{message.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs leading-5 text-slate-500 dark:border-slate-700 dark:text-slate-400">
        لایک‌ها و دیدگاه‌های ویدیوها روی همین دستگاه ذخیره می‌شوند و ویدیوها از کانال آپارات خوانده می‌شوند.
        <ExternalLink className="mx-1 inline size-3" /> فهرست «پیام‌های اخیر شما» از سرور مشترک دریافت می‌شود.
      </p>
    </div>
  );
}
