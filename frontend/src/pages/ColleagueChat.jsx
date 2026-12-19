import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCirclePlus, ShieldCheck, Users } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import ChatPanel from '../components/chat/ChatPanel.jsx';
import { LoadingState, ErrorState } from '../components/common/PageState.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import { getErrorMessage } from '../utils/api.js';
import { subscribeRealtime } from '../utils/realtime.js';
import {
  getPublicChat,
  joinPublicChat,
  leavePublicChat,
  getPublicParticipants,
} from '../services/chat.service.js';

export default function ColleagueChat() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase());

  const [info, setInfo] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getPublicChat();
      setInfo(data);
      if (data?.canRead) {
        try {
          setParticipants(await getPublicParticipants());
        } catch {
          setParticipants([]);
        }
      }
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت اطلاعات گفت‌وگوی عمومی ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const unsubscribe = subscribeRealtime((event, payload) => {
      if (event === 'chat.member.updated' && payload?.userId === user?.id) {
        void load();
      }
    });
    return unsubscribe;
  }, [load, user?.id]);

  const handleJoin = async () => {
    setBusy(true);
    try {
      await joinPublicChat();
      toast.success('به گفت‌وگوی عمومی همکاران پیوستید.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'ورود به گفت‌وگو ناموفق بود.'));
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (typeof window !== 'undefined' && !window.confirm('از گفت‌وگوی عمومی خارج شوید؟')) return;
    setBusy(true);
    try {
      await leavePublicChat();
      toast.success('از گفت‌وگوی عمومی خارج شدید.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'خروج از گفت‌وگو ناموفق بود.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState label="در حال دریافت گفت‌وگوی همکاران..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!info) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            <Users className="size-6" /> گفت‌وگوی عمومی همکاران صنعت برق
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            پیام‌ها روی سرور ذخیره می‌شوند و بین وب و موبایل همگام‌سازی می‌شوند. برای صدا زدن همکار از
            @نام‌اختصاری استفاده کنید.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Link
              to="/admin/chat-members"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              <ShieldCheck className="size-4" /> مدیریت اعضای گروه عمومی
            </Link>
          )}
          {info.membership?.isMember && (
            <Button type="button" variant="outline" loading={busy} onClick={handleLeave} className="text-xs">
              خروج از گروه عمومی
            </Button>
          )}
        </div>
      </div>

      {info.membership?.disabledByAdmin ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          عضویت شما در گفت‌وگوی عمومی توسط مدیر غیرفعال شده است. برای فعال‌سازی با مدیر سامانه تماس بگیرید.
        </div>
      ) : !info.membership?.isMember ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            هنوز عضو گفت‌وگوی عمومی همکاران نیستید.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            با عضویت می‌توانید پیام‌ها، تصاویر و فایل‌ها را با همکاران صنعت برق به اشتراک بگذارید.
          </p>
          <Button type="button" loading={busy} onClick={handleJoin} className="mt-4">
            <MessageCirclePlus className="size-4" /> پیوستن به گفت‌وگوی عمومی
          </Button>
        </div>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <ChatPanel
            scope="public"
            conversationId={info.conversationId}
            currentUser={user}
            room={`public:${info.conversationId}`}
            members={participants}
            canWrite={info.canWrite}
            canModerate={isAdmin}
            isClosed={false}
          />
        </section>
      )}
    </div>
  );
}
