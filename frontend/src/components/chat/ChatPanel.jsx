import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, FileText, Link2, MapPin, Paperclip, Send, Trash2, X } from 'lucide-react';

import Button from '../ui/Button.jsx';
import { LoadingState } from '../common/PageState.jsx';
import { useToast } from '../../hooks/useToast.js';
import { getErrorMessage } from '../../utils/api.js';
import { prepareChatFile, requestCurrentLocation } from '../../utils/chatUpload.js';
import { uploadChatFile } from '../../services/chat.service.js';
import * as chatService from '../../services/chat.service.js';
import * as projectsService from '../../services/projects.service.js';
import { subscribeRealtime, subscribeRoom, unsubscribeRoom } from '../../utils/realtime.js';

const TOPIC_LABELS = {
  NETWORK_BASE_EQUIPMENT: 'پایه و تجهیزات شبکه',
  TRANSFORMER: 'ترانسفورماتور',
  FEEDER: 'فیدر',
  LINE_ROUTE: 'مسیر خط',
  TECHNICAL_CALCULATIONS: 'محاسبات فنی',
  REPORTS_DOCUMENTS: 'گزارش‌ها و اسناد پروژه',
};

function formatTime(value) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleString('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} مگابایت`;
  if (n >= 1024) return `${Math.round(n / 1024)} کیلوبایت`;
  return `${n} بایت`;
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white';

export default function ChatPanel({
  scope = 'public',
  projectId,
  conversationId,
  currentUser,
  room,
  members = [],
  topics = [],
  isClosed = false,
  canModerate = false,
  canWrite = true,
  onMessagesChanged,
  highlightMessageId,
}) {
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);

  const [draft, setDraft] = useState('');
  const [topic, setTopic] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [attachGeo, setAttachGeo] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [mentionIds, setMentionIds] = useState([]);
  const [mentionQuery, setMentionQuery] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

  const fileInputRef = useRef(null);
  const listRef = useRef(null);

  const loadMessages = useCallback(
    async (cursor) => {
      if (scope === 'public') {
        const data = await chatService.getPublicMessages({ cursor, limit: 30 });
        return {
          items: data.items,
          nextCursor: data.meta?.nextCursor ?? null,
          hasMore: Boolean(data.meta?.hasMore),
        };
      }
      const data = await projectsService.getConversationMessages(projectId, { cursor, limit: 30 });
      return {
        items: data.items,
        nextCursor: data.meta?.nextCursor ?? null,
        hasMore: Boolean(data.meta?.hasMore),
      };
    },
    [scope, projectId]
  );

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      if (!silent) setError('');
      try {
        const data = await loadMessages();
        setMessages(data.items);
        setNextCursor(data.nextCursor);
        setHasMore(data.hasMore);
      } catch (err) {
        if (!silent) setError(getErrorMessage(err, 'دریافت پیام‌ها ناموفق بود.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [loadMessages]
  );

  useEffect(() => {
    setMessages([]);
    setNextCursor(null);
    setHasMore(false);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!room) return undefined;
    subscribeRoom(room);
    const unsubscribe = subscribeRealtime((event, payload) => {
      if (!payload || payload.conversationId !== conversationId) {
        if (event === 'realtime.reconnected') void refresh({ silent: true });
        return;
      }
      if (event === 'chat.message.created' && payload.message) {
        setMessages((current) => {
          if (current.some((item) => item.id === payload.message.id)) return current;
          return [...current, payload.message];
        });
        onMessagesChanged?.();
      } else if (event === 'chat.message.updated' && payload.message) {
        setMessages((current) =>
          current.map((item) => (item.id === payload.message.id ? payload.message : item))
        );
      } else if (event === 'chat.message.deleted' && payload.message) {
        setMessages((current) =>
          current.map((item) => (item.id === payload.message.id ? payload.message : item))
        );
      } else if (event === 'realtime.reconnected') {
        void refresh({ silent: true });
      }
    });
    return () => {
      unsubscribe();
      unsubscribeRoom(room);
    };
  }, [room, conversationId, refresh, onMessagesChanged]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (!highlightMessageId || !listRef.current) return;
    const target = listRef.current.querySelector(`[data-message-id="${highlightMessageId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const timer = window.setTimeout(() => {
        target.classList.remove('ring-2', 'ring-amber-400');
      }, 3000);
      return () => window.clearTimeout(timer);
    }
  }, [messages, highlightMessageId]);

  const loadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await loadMessages(nextCursor);
      setMessages((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...data.items.filter((item) => !ids.has(item.id)), ...current];
      });
      setNextCursor(data.nextCursor);
      setHasMore(data.hasMore);
    } catch (err) {
      toast.error(getErrorMessage(err, 'دریافت پیام‌های قدیمی‌تر ناموفق بود.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handlePickFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    try {
      const prepared = [];
      for (const file of files) {
        prepared.push(await prepareChatFile(file));
      }
      setAttachments((current) => [...current, ...prepared].slice(0, 3));
    } catch (err) {
      toast.error(err?.message || 'فایل انتخاب‌شده معتبر نیست.');
    }
  };

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return members
      .filter((member) => member.id !== currentUser?.id)
      .filter((member) => {
        const name = String(member.name || '').toLowerCase();
        const alias = String(member.chatAlias || '').toLowerCase();
        return !q || name.includes(q) || alias.includes(q);
      })
      .slice(0, 6);
  }, [mentionQuery, members, currentUser?.id]);

  const handleDraftChange = (value) => {
    setDraft(value);
    const match = /(?:^|\s)@([^\s@]*)$/.exec(value);
    setMentionQuery(match ? match[1] : null);
  };

  const pickMention = (member) => {
    const label = member.chatAlias || member.name || 'همکار';
    const next = draft.replace(/@([^\s@]*)$/, `@${label} `);
    setDraft(next);
    setMentionQuery(null);
    setMentionIds((current) => (current.includes(member.id) ? current : [...current, member.id]));
  };

  const resetComposer = () => {
    setDraft('');
    setTopic('');
    setAttachments([]);
    setAttachGeo(false);
    setLinkMode(false);
    setLinkUrl('');
    setMentionIds([]);
    setMentionQuery(null);
  };

  const handleSend = async (event) => {
    event?.preventDefault?.();
    if (sending || !canWrite) return;
    const text = draft.trim();
    if (!text && !attachments.length && !(linkMode && linkUrl.trim())) {
      return;
    }
    setSending(true);
    setError('');
    try {
      const uploaded = [];
      for (const file of attachments) {
        uploaded.push(await uploadChatFile(file));
      }
      const metadata = {};
      if (linkMode && linkUrl.trim()) metadata.url = linkUrl.trim();
      if (attachGeo) {
        const coords = await requestCurrentLocation();
        if (coords) {
          metadata.latitude = coords.latitude;
          metadata.longitude = coords.longitude;
        }
      }
      const payload = {
        content: text || undefined,
        attachments: uploaded.length ? uploaded : undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
        topic: scope === 'project' && topic ? topic : undefined,
        mentionedUserIds: mentionIds.length ? mentionIds : undefined,
      };
      if (linkMode && linkUrl.trim()) payload.type = 'LINK';
      else if (uploaded.length) {
        payload.type = uploaded[0].mimeType?.startsWith('image/') ? 'IMAGE' : 'FILE';
      }

      const message =
        scope === 'public'
          ? await chatService.sendPublicMessage(payload)
          : await projectsService.sendConversationMessage(projectId, payload);

      setMessages((current) =>
        current.some((item) => item.id === message.id) ? current : [...current, message]
      );
      resetComposer();
    } catch (err) {
      const textMessage = getErrorMessage(err, 'ارسال پیام ناموفق بود.');
      setError(textMessage);
      toast.error(textMessage);
    } finally {
      setSending(false);
    }
  };

  const handleSendLocation = async () => {
    if (sending || !canWrite) return;
    setSending(true);
    setError('');
    try {
      // The browser asks the user for permission before sharing GPS.
      const coords = await requestCurrentLocation();
      if (!coords) {
        throw new Error('دسترسی به موقعیت مکانی داده نشد. ارسال موقعیت انجام نشد.');
      }
      const payload = {
        type: 'LOCATION',
        topic: scope === 'project' && topic ? topic : undefined,
        metadata: { latitude: coords.latitude, longitude: coords.longitude },
      };
      const message =
        scope === 'public'
          ? await chatService.sendPublicMessage(payload)
          : await projectsService.sendConversationMessage(projectId, payload);
      setMessages((current) =>
        current.some((item) => item.id === message.id) ? current : [...current, message]
      );
    } catch (err) {
      const textMessage = getErrorMessage(err, 'ارسال موقعیت ناموفق بود.');
      setError(textMessage);
      toast.error(textMessage);
    } finally {
      setSending(false);
    }
  };

  const handleEditSave = async (messageId) => {
    const content = editText.trim();
    if (!content) return;
    try {
      const message =
        scope === 'public'
          ? await chatService.editPublicMessage(messageId, content)
          : await projectsService.editConversationMessage(projectId, messageId, content);
      setMessages((current) => current.map((item) => (item.id === message.id ? message : item)));
      setEditingId(null);
      setEditText('');
    } catch (err) {
      toast.error(getErrorMessage(err, 'ویرایش پیام ناموفق بود.'));
    }
  };

  const handleDelete = async (messageId) => {
    if (typeof window !== 'undefined' && !window.confirm('این پیام حذف شود؟')) return;
    try {
      const message =
        scope === 'public'
          ? await chatService.deletePublicMessage(messageId)
          : await projectsService.deleteConversationMessage(projectId, messageId);
      setMessages((current) => current.map((item) => (item.id === message.id ? message : item)));
    } catch (err) {
      toast.error(getErrorMessage(err, 'حذف پیام ناموفق بود.'));
    }
  };

  const readOnly = !canWrite || isClosed;

  return (
    <div className="space-y-3">
      {isClosed && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          این گفت‌وگو توسط مدیر بسته شده است. فقط مدیر می‌تواند پیام ارسال کند و سایر اعضا تماشاگر هستند.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {hasMore && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" loading={loadingOlder} onClick={loadOlder}>
            دریافت پیام‌های قدیمی‌تر
          </Button>
        </div>
      )}

      <div
        ref={listRef}
        className="max-h-[440px] space-y-3 overflow-y-auto rounded-xl border border-slate-100 p-3 dark:border-slate-800"
      >
        {loading && messages.length === 0 ? (
          <LoadingState label="در حال دریافت پیام‌ها..." />
        ) : messages.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            هنوز پیامی ثبت نشده است. اولین پیام را ارسال کنید.
          </p>
        ) : (
          messages.map((message) => {
            const mine = message.sender?.id === currentUser?.id;
            const highlighted = highlightMessageId && message.id === highlightMessageId;
            const deleted = message.isDeleted || message.deletedAt;
            const attachmentList = Array.isArray(message.attachments) ? message.attachments : [];
            const isMentioned = currentUser?.id && (message.mentions || []).includes(currentUser.id);
            return (
              <div
                key={message.id}
                data-message-id={message.id}
                className={`rounded-xl p-3 ${
                  highlighted
                    ? 'bg-amber-50 ring-2 ring-amber-400 dark:bg-amber-950/30'
                    : isMentioned
                      ? 'bg-violet-50 dark:bg-violet-950/30'
                      : 'bg-slate-50 dark:bg-slate-800/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {message.sender?.avatarUrl ? (
                      <img
                        src={message.sender.avatarUrl}
                        alt=""
                        className="size-7 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex size-7 items-center justify-center rounded-full bg-violet-100 text-xs font-black text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                        {(message.sender?.name || 'کاربر').trim().charAt(0)}
                      </span>
                    )}
                    <div>
                      <p className="text-base font-bold text-slate-800 dark:text-slate-100">
                        {message.sender?.name || 'کاربر بدون نام'}
                        {mine ? ' (شما)' : ''}
                      </p>
                      {message.sender?.jobRole && (
                        <p className="text-[13px] text-slate-500 dark:text-slate-400">
                          {message.sender.jobRole}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-[13px] text-slate-500 dark:text-slate-400">
                    {formatTime(message.createdAt)}
                  </span>
                </div>

                {message.topic && (
                  <span className="mt-2 inline-block rounded-lg bg-emerald-50 px-2 py-0.5 text-[13px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    موضوع: {TOPIC_LABELS[message.topic] || message.topic}
                  </span>
                )}

                {editingId === message.id ? (
                  <div className="mt-2 space-y-2">
                    <textarea
                      rows={2}
                      className={inputClass}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button type="button" className="text-xs" onClick={() => handleEditSave(message.id)}>
                        ذخیره
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="text-xs"
                        onClick={() => setEditingId(null)}
                      >
                        انصراف
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-base leading-7 text-slate-700 dark:text-slate-200">
                    {deleted ? 'این پیام حذف شده است.' : message.content}
                  </p>
                )}

                {!deleted && attachmentList.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {attachmentList.map((file) => (
                      <div key={file.url} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                        {String(file.mimeType || '').startsWith('image/') ? (
                          <a href={file.url} target="_blank" rel="noopener noreferrer">
                            <img
                              src={file.url}
                              alt={file.name || 'تصویر'}
                              className="max-h-96 w-full object-contain bg-slate-100 dark:bg-slate-900"
                            />
                          </a>
                        ) : (
                          <a
                            href={file.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 bg-white p-2.5 text-xs font-semibold text-violet-700 dark:bg-slate-900 dark:text-violet-300"
                          >
                            <FileText className="size-4" />
                            <span className="truncate">{file.name || 'فایل پیوست'}</span>
                            <span className="ms-auto text-slate-400">{formatSize(file.size)}</span>
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {!deleted && message.metadata?.url && (
                  <a
                    href={message.metadata.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-violet-600 hover:underline dark:text-violet-300"
                    dir="ltr"
                  >
                    <Link2 className="size-3.5" /> {message.metadata.url}
                  </a>
                )}

                {!deleted && message.metadata?.latitude != null && message.metadata?.longitude != null && (
                  <a
                    href={`https://www.google.com/maps?q=${message.metadata.latitude},${message.metadata.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                  >
                    <MapPin className="size-3.5" /> مشاهده موقعیت روی نقشه
                    <span dir="ltr" className="text-slate-400">
                      ({message.metadata.latitude.toFixed(5)}, {message.metadata.longitude.toFixed(5)})
                    </span>
                  </a>
                )}

                {message.editedAt && !deleted && (
                  <p className="mt-1 text-[13px] text-slate-400">ویرایش‌شده</p>
                )}

                {!deleted && (
                  <div className="mt-2 flex gap-3 text-[13px]">
                    {mine && editingId !== message.id && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-violet-600 dark:text-slate-400"
                        onClick={() => {
                          setEditingId(message.id);
                          setEditText(message.content || '');
                        }}
                      >
                        <Edit3 className="size-3.5" /> ویرایش
                      </button>
                    )}
                    {(mine || canModerate) && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 font-semibold text-red-500 hover:text-red-600"
                        onClick={() => handleDelete(message.id)}
                      >
                        <Trash2 className="size-3.5" /> حذف
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {readOnly ? (
        <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
          ارسال پیام برای شما در این گفت‌وگو غیرفعال است.
        </p>
      ) : (
        <form onSubmit={handleSend} className="space-y-2">
          {scope === 'project' && topics.length > 0 && (
            <select
              className={inputClass}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              aria-label="موضوع پیام"
            >
              <option value="">بدون موضوع</option>
              {topics.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          )}

          {linkMode && (
            <input
              className={inputClass}
              dir="ltr"
              placeholder="https://example.com"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
            />
          )}

          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((file, index) => (
                <span
                  key={`${file.name}-${index}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] dark:bg-slate-800"
                >
                  {file.name}
                  <button
                    type="button"
                    aria-label="حذف فایل"
                    onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {attachments.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={attachGeo}
                onChange={(e) => setAttachGeo(e.target.checked)}
              />
              ثبت موقعیت مکانی (GPS) همراه با پیام — فقط با اجازه شما
            </label>
          )}

          {mentionCandidates.length > 0 && (
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 p-2 dark:border-slate-700">
              {mentionCandidates.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => pickMention(member)}
                  className="rounded-lg bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                >
                  @{member.chatAlias || member.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              rows={2}
              maxLength={10000}
              className={`${inputClass} flex-1`}
              placeholder="پیام خود را بنویسید... برای صدا زدن همکار از @نام‌اختصاری استفاده کنید"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
            />
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept="image/*,application/pdf,.doc,.docx"
                onChange={handlePickFiles}
              />
              <button
                type="button"
                title="ارسال تصویر یا فایل (حداکثر ۲ مگابایت)"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Paperclip className="size-4" />
              </button>
              <button
                type="button"
                title="ارسال لینک"
                onClick={() => setLinkMode((v) => !v)}
                className={`rounded-xl border p-2.5 ${
                  linkMode
                    ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Link2 className="size-4" />
              </button>
              <button
                type="button"
                title="ارسال موقعیت مکانی (با اجازه شما)"
                onClick={handleSendLocation}
                className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <MapPin className="size-4" />
              </button>
              <Button type="submit" loading={sending}>
                <Send className="size-4" /> ارسال
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

export { TOPIC_LABELS };
