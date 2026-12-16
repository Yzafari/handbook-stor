import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { listCalculationHistory } from '../services/calculation-history.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';

export default function ToolHistory() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ hasMore: false, nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (cursor) => {
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const result = await listCalculationHistory({ limit: 30, cursor });
      setItems((current) => (cursor ? [...current, ...result.items] : result.items));
      setPagination(result.pagination);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت تاریخچه محاسبات ناموفق بود.'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/tools" className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600">
            <ArrowRight className="size-4" /> فهرست ابزارها
          </Link>
          <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">تاریخچه محاسبات</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            محاسبات ذخیره‌شده برای حساب شما در سرور.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={() => load()}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </div>

      {loading ? (
        <LoadingState label="در حال دریافت تاریخچه محاسبات..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : items.length === 0 ? (
        <EmptyState title="محاسبه‌ای ثبت نشده است" description="پس از انجام محاسبه در هر ابزار، دکمه «ذخیره در تاریخچه» را بزنید." />
      ) : (
        <>
          <div className="space-y-3">
            {items.map((item) => (
              <article key={item.id ?? item.clientId} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-slate-900 dark:text-white" dir="ltr">{item.toolId}</p>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatJalaliDate(item.createdAt)} · نسخه {toPersianDigits(item.toolVersion ?? '—')}
                  </span>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">ورودی‌ها</p>
                    <pre className="max-h-40 overflow-auto rounded-lg bg-slate-50 p-2 text-[11px] leading-5 text-slate-600 dark:bg-slate-950 dark:text-slate-300" dir="ltr">
                      {JSON.stringify(item.inputData, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">نتیجه</p>
                    <pre className="max-h-40 overflow-auto rounded-lg bg-slate-50 p-2 text-[11px] leading-5 text-slate-600 dark:bg-slate-950 dark:text-slate-300" dir="ltr">
                      {JSON.stringify(item.outputData, null, 2)}
                    </pre>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {pagination?.hasMore && (
            <div className="flex justify-center">
              <Button type="button" variant="outline" loading={loadingMore} onClick={() => load(pagination.nextCursor)}>
                نمایش بیشتر
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
