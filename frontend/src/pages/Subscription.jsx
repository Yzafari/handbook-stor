import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, RefreshCw } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import PlanCards from '../components/common/PlanCards.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { fetchMySubscription } from '../services/subscription.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';

export default function Subscription() {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchMySubscription();
      setSubscription(data);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت وضعیت اشتراک ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="در حال دریافت وضعیت اشتراک..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">وضعیت اشتراک</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">مدیریت طرح فعلی و تمدید اشتراک.</p>
        </div>
        <Button type="button" variant="outline" loading={loading} onClick={load}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      {!subscription ? (
        <EmptyState
          icon={CreditCard}
          title="اشتراک فعالی ندارید"
          description="برای دسترسی به امکانات ویژه، یک طرح خریداری کنید."
          action={<Link to="/pricing" className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white">مشاهده طرح‌ها</Link>}
        />
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">طرح فعلی</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xl font-black text-slate-900 dark:text-white">
                {subscription.plan?.name || subscription.planName || 'طرح اشتراک'}
                {subscription.isGift && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">اشتراک هدیه</span>
                )}
              </p>
            </div>
            <StatusBadge status={subscription.status || 'UNKNOWN'} />
          </div>

          <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500 dark:text-slate-400">روزهای باقی‌مانده</dt>
              <dd className="mt-1 text-lg font-black text-violet-700 dark:text-violet-300">
                {toPersianDigits(subscription.daysRemaining ?? 0)} روز
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500 dark:text-slate-400">تاریخ پایان</dt>
              <dd className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">
                {formatJalaliDate(subscription.expiresAt ?? subscription.endsAt, { hour: '2-digit', minute: '2-digit' })}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500 dark:text-slate-400">تاریخ شروع</dt>
              <dd className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">{formatJalaliDate(subscription.startedAt || subscription.startsAt)}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500 dark:text-slate-400">تمدید خودکار</dt>
              <dd className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">
                {subscription.autoRenew === true ? 'فعال' : subscription.autoRenew === false ? 'غیرفعال' : '—'}
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/pricing" className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700">
              تمدید یا ارتقای طرح
            </Link>
            <Link to="/profile" className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              پروفایل و پرداخت‌های من
            </Link>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-black text-slate-900 dark:text-white">پلن‌های اشتراک</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">پلن یک‌ماهه، شش‌ماهه یا یک‌ساله را انتخاب و خریداری کنید.</p>
        </div>
        <PlanCards />
      </section>
    </div>
  );
}
