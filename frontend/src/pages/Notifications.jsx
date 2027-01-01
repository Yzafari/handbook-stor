import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, RefreshCw } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { useAuth } from '../hooks/useAuth.js';
import { subscribeRealtime, subscribeRoom, unsubscribeRoom } from '../utils/realtime.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { fetchNotifications, markNotificationRead } from '../services/notifications.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';
import { useNotificationsEnabled } from '../hooks/useNotificationsEnabled.js';

export default function Notifications() {
  const toast = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notificationsEnabled] = useNotificationsEnabled();
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [markingId, setMarkingId] = useState(null);

  const load = useCallback(async (targetPage) => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchNotifications({ page: targetPage, limit: 20 });
      setItems(data.items);
      setMeta(data.meta);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت اعلان‌ها ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(page);
  }, [load, page]);

  useEffect(() => {
    if (!user?.id) return;
    subscribeRoom(`user:${user.id}`);
    const unsubscribe = subscribeRealtime((event) => {
      if (event === 'notification.created' || event === 'realtime.reconnected') {
        load(page);
      } else if (event === 'notification.read') {
        load(page);
      }
    });
    return () => {
      unsubscribe();
      unsubscribeRoom(`user:${user.id}`);
    };
  }, [user?.id, page, load]);

  const resolveTargetType = (item) => {
    if (item?.targetType) return item.targetType;
    const type = String(item?.type || '').toUpperCase();
    if (type.includes('CHAT') || type === 'PUBLIC_CHAT_MESSAGE' || type === 'CHAT_MESSAGE') return 'PUBLIC_CHAT';
    if (type.includes('TICKET')) return 'TICKET';
    if (type.includes('ORDER')) return 'MARKET_ORDER';
    if (type.includes('SAFETY')) return 'SAFETY_VIDEO';
    if (type.includes('PAYMENT')) return 'PAYMENT';
    if (type === 'TARGETED_ALERT' || type === 'ADMIN_BROADCAST') return 'TARGETED_ALERT';
    return 'GENERAL';
  };

  const navigateToTarget = (item) => {
    const targetType = resolveTargetType(item);
    const targetId = item?.targetId;
    const meta = item?.metadata || {};
    if (targetType === 'PUBLIC_CHAT') {
      navigate('/chat', targetId ? { state: { highlightMessageId: targetId } } : undefined);
    } else if (targetType === 'PRIVATE_CHAT') {
      navigate(meta.projectId ? `/projects/${meta.projectId}` : '/projects', targetId ? { state: { highlightMessageId: targetId } } : undefined);
    } else if (targetType === 'TICKET') {
      navigate(targetId ? `/tickets/${targetId}` : '/tickets');
    } else if (targetType === 'AD_REQUEST') {
      navigate('/opportunities');
    } else if (targetType === 'MARKET_ORDER') {
      navigate(targetId ? `/user/orders/${targetId}` : '/market/orders');
    } else if (targetType === 'SAFETY_VIDEO') {
      navigate('/safety');
    } else if (targetType === 'PAYMENT') {
      navigate('/profile');
    } else if (targetType === 'TARGETED_ALERT' || targetType === 'ADMIN_BROADCAST') {
      navigate('/notifications');
    } else {
      navigate('/notifications');
    }
  };

  const handleOpen = async (item, event) => {
    if (event) event.stopPropagation();
    if (markingId === item.id) return;
    const unread = !item.readAt && !item.isRead;

    if (unread) {
      setMarkingId(item.id);
      const previousReadAt = item.readAt;
      setItems((current) => current.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString(), isRead: true } : n)));
      try {
        const updated = await markNotificationRead(item.id);
        setItems((current) => current.map((n) => (n.id === item.id ? { ...n, ...updated, readAt: updated?.readAt ?? n.readAt, isRead: true } : n)));
        const nextCount = Number(updated?.unreadCount);
        if (Number.isFinite(nextCount)) {
          window.dispatchEvent(new CustomEvent('notification-unread-changed', { detail: nextCount }));
        } else {
          window.dispatchEvent(new CustomEvent('notification-unread-changed', { detail: -1 }));
        }
      } catch (err) {
        setItems((current) => current.map((n) => (n.id === item.id ? { ...n, readAt: previousReadAt, isRead: !!previousReadAt } : n)));
        toast.error(getErrorMessage(err, 'علامت‌گذاری اعلان ناموفق بود.'));
        setMarkingId(null);
        return;
      } finally {
        setMarkingId(null);
      }
    }

    navigateToTarget(item);
  };

  const totalPages = Math.max(1, Number(meta.totalPages) || 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">اعلان‌ها</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {toPersianDigits(meta.total || 0)} اعلان ثبت شده است.
          </p>
        </div>
        <Button type="button" variant="outline" loading={loading} onClick={() => load(page)}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      {!notificationsEnabled && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          اعلان‌ها غیرفعال است. برای فعال‌کردن، به پروفایل و تنظیمات بروید.
        </div>
      )}

      {loading ? (
        <LoadingState label="در حال دریافت اعلان‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(page)} />
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} title="اعلانی وجود ندارد" description="اعلان‌های جدید در این صفحه نمایش داده می‌شوند." />
      ) : (
        <>
          <div className="space-y-2">
            {items.map((item) => {
              const unread = !item.readAt && !item.isRead;
              return (
                <article
                  key={item.id}
                  onClick={() => handleOpen(item)}
                  className={`cursor-pointer rounded-2xl border p-4 transition hover:opacity-95 ${unread
                    ? 'border-violet-200 bg-violet-50/60 dark:border-violet-900/60 dark:bg-violet-950/20'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {item.title}
                        {unread && <span className="ms-2 inline-block size-2 rounded-full bg-violet-600 align-middle" />}
                      </p>
                      {item.body && <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{item.body}</p>}
                      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {formatJalaliDate(item.createdAt)}
                        {item.type ? ` · ${item.type}` : ''}
                      </p>
                    </div>
                    {unread && (
                      <Button
                        type="button"
                        variant="outline"
                        className="text-xs"
                        loading={markingId === item.id}
                        onClick={(e) => handleOpen(item, e)}
                      >
                        <Check className="size-3.5" /> خوانده شد
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>صفحه قبل</Button>
              <span className="text-xs text-slate-500">صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}</span>
              <Button type="button" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>صفحه بعد</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}