import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  CreditCard,
  FileText,
  Folder,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Store,
  Wrench,
} from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { LoadingState, ErrorState } from '../components/common/PageState.jsx';
import api, { getErrorMessage } from '../utils/api.js';
import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import { useSubscriptionStatus } from '../hooks/useSubscriptionStatus.js';
import { formatJalaliDate, formatToman, toPersianDigits } from '../utils/format.js';

const QUICK_ACCESS = [
  { to: '/bill-payment', title: 'پرداخت قبض', description: 'محاسبه تقریبی و راهنمای پرداخت', icon: ReceiptText, tone: 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300' },
  { to: '/standards', title: 'استانداردها و اسناد', description: 'مشاهده PDF و جست‌وجوی اسناد', icon: FileText, tone: 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300' },
  { to: '/tools', title: 'ابزارهای فنی', description: 'محاسبات مهندسی شبکه توزیع', icon: Wrench, tone: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300' },
  { to: '/projects', title: 'پروژه‌های من', description: 'اعضا، نقش‌ها و گفت‌وگو', icon: Folder, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300' },
  { to: '/notebook', title: 'دفترچه فنی', description: 'یادداشت‌های همگام‌شده', icon: BookOpen, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300' },
  { to: '/safety', title: 'ایمنی', description: 'اصول ایمنی و ارسال پیام', icon: ShieldCheck, tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300' },
  { to: '/market', title: 'فروشگاه', description: 'مشاهده محصولات و فروشندگان', icon: Store, tone: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300' },
  { to: '/market/cart', title: 'سبد خرید', description: 'ثبت درخواست خرید', icon: ShoppingCart, tone: 'bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-300' },
];

export default function Dashboard() {
  const { user, hasAnyRole } = useAuth();
  const subscriptionStatus = useSubscriptionStatus();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [notifications, setNotifications] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, notifRes] = await Promise.all([
        api.get('/v1/users/me/dashboard'),
        api.get('/v1/users/me/notifications', { params: { limit: 5 } }),
      ]);
      setData(dashRes?.data?.data ?? null);
      const payload = notifRes?.data?.data;
      setNotifications(Array.isArray(payload) ? payload : payload?.items ?? []);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت اطلاعات داشبورد ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRead = async (id) => {
    try {
      await api.patch(`/v1/users/me/notifications/${encodeURIComponent(id)}/read`);
      setNotifications((current) => current.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)));
    } catch (err) {
      toast.error(getErrorMessage(err, 'علامت‌گذاری اعلان ناموفق بود.'));
    }
  };

  if (loading) return <LoadingState label="در حال دریافت اطلاعات داشبورد..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const { subscription, stats, unreadNotifications } = data || {};
  const daysRemaining = stats?.daysRemaining ?? subscription?.daysRemaining ?? 0;
  const displayName = user?.fullName || user?.name || 'کاربر';
  const isAdmin = hasAnyRole('ADMIN', 'SUPER_ADMIN');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">سلام، {displayName}</h1>
            {subscriptionStatus.isTrial && (
              <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                نسخه آزمایشی
              </span>
            )}
          </div>
          {subscriptionStatus.isExpired && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-rose-600 dark:text-rose-300">اشتراک منقضی شده است</span>
              <Link to="/pricing" className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-extrabold text-slate-950">
                رفتن به فروشگاه
              </Link>
            </div>
          )}
          {subscriptionStatus.showCountdown && (
            <p className="mt-1.5 text-sm font-bold text-amber-700 dark:text-amber-300">{subscriptionStatus.countdownText}</p>
          )}
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">نمای کلی حساب و دسترسی سریع به بخش‌های برنامه.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Link to="/admin" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700">
              ورود به پنل مدیریت
            </Link>
          )}
          <Button type="button" variant="outline" onClick={load}>
            <RefreshCw className="size-4" /> بروزرسانی
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">کل پرداخت‌های اشتراک</p>
          <p className="mt-2 text-2xl font-black text-slate-900 dark:text-white">{toPersianDigits(stats?.totalPayments || 0)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">مجموع هزینه اشتراک</p>
          <p className="mt-2 text-2xl font-black text-slate-900 dark:text-white">{formatToman(stats?.totalSpentToman || 0)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">روزهای باقی‌مانده اشتراک</p>
          <p className="mt-2 text-2xl font-black text-violet-700 dark:text-violet-300">{toPersianDigits(daysRemaining)} روز</p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <CreditCard className="size-4" /> وضعیت اشتراک
            </h2>
            {subscription ? (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                طرح: <strong>{subscription.plan?.name || 'طرح اشتراک'}</strong> · پایان: {formatJalaliDate(subscription.endsAt)}
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">اشتراک فعالی ندارید.</p>
            )}
          </div>
          {subscription ? <StatusBadge status={subscription.status} /> : <StatusBadge status="EXPIRED" />}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/pricing" className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700">تمدید / خرید اشتراک</Link>
          <Link to="/subscription" className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200">جزئیات اشتراک</Link>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-bold text-slate-900 dark:text-white">دسترسی سریع</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_ACCESS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{item.description}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Bell className="size-4" /> اعلان‌های اخیر
            {unreadNotifications > 0 && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                {toPersianDigits(unreadNotifications)} خوانده‌نشده
              </span>
            )}
          </h2>
          <Link to="/notifications" className="text-xs font-bold text-violet-600">همه اعلان‌ها</Link>
        </div>
        {notifications.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">اعلانی وجود ندارد.</p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((item) => (
              <div key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.title}</p>
                  {item.body && <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{item.body}</p>}
                  <p className="mt-1 text-[11px] text-slate-400">{formatJalaliDate(item.createdAt)}</p>
                </div>
                {!item.readAt && (
                  <button type="button" onClick={() => handleRead(item.id)} className="text-xs font-bold text-violet-600">
                    خوانده شد
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
