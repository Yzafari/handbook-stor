import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, UserPlus } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate } from '../../utils/format.js';
import {
  addPublicMember,
  closePublicChat,
  getPublicChat,
  listPublicMembers,
  openPublicChat,
  setPublicMemberStatus,
} from '../../services/chat.service.js';

const STATUS_LABELS = { ACTIVE: 'فعال', LEFT: 'خارج‌شده', DISABLED: 'غیرفعال‌شده توسط مدیر' };
const STATUS_STYLES = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  LEFT: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  DISABLED: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white';

export default function PublicChatMembers() {
  const toast = useToast();
  const [members, setMembers] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [adding, setAdding] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  const [chatClosed, setChatClosed] = useState(false);
  const [chatToggleBusy, setChatToggleBusy] = useState(false);

  const loadChatStatus = useCallback(async () => {
    try {
      const data = await getPublicChat();
      setChatClosed(Boolean(data?.isClosed));
    } catch {
      // Keep the member list usable even if chat status cannot be loaded.
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listPublicMembers({ search: search.trim() || undefined, status: status || undefined });
      setMembers(data.items);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت اعضای گروه عمومی ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    void load();
    void loadChatStatus();
  }, [load, loadChatStatus]);

  const handleToggleChat = async () => {
    setChatToggleBusy(true);
    try {
      if (chatClosed) {
        await openPublicChat();
        toast.success('گفت‌وگوی عمومی فعال شد.');
      } else {
        await closePublicChat();
        toast.success('گفت‌وگوی عمومی غیرفعال شد.');
      }
      setChatClosed((value) => !value);
    } catch (err) {
      toast.error(getErrorMessage(err, 'تغییر وضعیت گفت‌وگوی عمومی ناموفق بود.'));
    } finally {
      setChatToggleBusy(false);
    }
  };

  const changeStatus = async (member, nextStatus) => {
    setPendingId(member.userId);
    try {
      await setPublicMemberStatus(member.userId, nextStatus);
      toast.success('وضعیت عضویت به‌روزرسانی شد.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'به‌روزرسانی وضعیت ناموفق بود.'));
    } finally {
      setPendingId(null);
    }
  };

  const handleAdd = async (event) => {
    event.preventDefault();
    const value = identifier.trim();
    if (!value) return;
    setAdding(true);
    try {
      const body = value.includes('@')
        ? { email: value }
        : /^\+?\d{6,}$/.test(value)
          ? { phoneNumber: value }
          : { userId: value };
      await addPublicMember(body);
      toast.success('کاربر به گروه عمومی اضافه شد.');
      setIdentifier('');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'افزودن کاربر ناموفق بود.'));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">مدیریت اعضای گفت‌وگوی عمومی</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            عضویت کاربران را فعال، غیرفعال یا حذف کنید. کاربر غیرفعال‌شده نمی‌تواند وارد گروه عمومی شود.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              chatClosed
                ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
            }`}
          >
            {chatClosed ? 'گفت‌وگوی عمومی غیرفعال' : 'گفت‌وگوی عمومی فعال'}
          </span>
          <Button type="button" variant={chatClosed ? 'primary' : 'danger'} loading={chatToggleBusy} onClick={handleToggleChat}>
            {chatClosed ? 'فعال‌سازی کل چت' : 'غیرفعال‌سازی کل چت'}
          </Button>
        </div>
      </div>

      <form
        onSubmit={handleAdd}
        className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row"
      >
        <input
          className={`${inputClass} flex-1`}
          placeholder="ایمیل، شماره تلفن یا شناسه کاربر برای افزودن"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <Button type="submit" loading={adding}>
          <UserPlus className="size-4" /> افزودن / فعال‌سازی
        </Button>
      </form>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          className={`${inputClass} sm:max-w-xs`}
          placeholder="جست‌وجوی نام، ایمیل، تلفن..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className={`${inputClass} sm:max-w-xs`}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label="فیلتر وضعیت"
        >
          <option value="">همه وضعیت‌ها</option>
          <option value="ACTIVE">فعال</option>
          <option value="LEFT">خارج‌شده</option>
          <option value="DISABLED">غیرفعال‌شده</option>
        </select>
        <Button type="button" variant="secondary" loading={loading} onClick={load}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-3">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          عضوی یافت نشد.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">کاربر</th>
                  <th className="px-4 py-3">نام اختصاری (پانچ)</th>
                  <th className="px-4 py-3">وضعیت</th>
                  <th className="px-4 py-3">تاریخ عضویت</th>
                  <th className="px-4 py-3">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((member) => (
                  <tr key={member.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">
                        {member.user?.name || 'کاربر بدون نام'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                        {member.user?.email || member.user?.phoneNumber || member.userId}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                      {member.user?.chatAlias || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[member.status] || STATUS_STYLES.LEFT}`}>
                        {STATUS_LABELS[member.status] || member.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {formatJalaliDate(member.joinedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {member.status !== 'ACTIVE' && (
                          <Button
                            type="button"
                            className="text-xs"
                            loading={pendingId === member.userId}
                            onClick={() => changeStatus(member, 'ACTIVE')}
                          >
                            فعال‌سازی
                          </Button>
                        )}
                        {member.status === 'ACTIVE' && (
                          <Button
                            type="button"
                            variant="danger"
                            className="text-xs"
                            loading={pendingId === member.userId}
                            onClick={() => changeStatus(member, 'DISABLED')}
                          >
                            غیرفعال‌سازی عضویت
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
