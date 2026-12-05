import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, Store } from 'lucide-react';
import { fetchAdminMarketStores } from '../../services/market.service.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useToast } from '../../hooks/useToast.js';
import { useAuth } from '../../hooks/useAuth.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../../utils/format.js';
import Button from '../../components/ui/Button';
import { Modal } from '../../components/common/Modal.jsx';
import Pagination from '../../components/common/Pagination.jsx';

const PAGE_SIZE = 20;
const STATUS_OPTIONS = [
  ['', 'همه وضعیت‌ها'],
  ['PENDING', 'در انتظار بررسی'],
  ['UNDER_REVIEW', 'در حال بررسی'],
  ['APPROVED', 'تأییدشده'],
  ['REJECTED', 'ردشده'],
  ['SUSPENDED', 'تعلیق‌شده'],
  ['RESTRICTED', 'محدودشده'],
  ['CLOSED', 'بسته‌شده']
];
const STATUS_LABELS = Object.fromEntries(STATUS_OPTIONS);

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  UNDER_REVIEW: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  REJECTED: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
  SUSPENDED: 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300',
  RESTRICTED: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300',
  CLOSED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
};

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status] ?? STATUS_STYLES.PENDING}`}>
      {STATUS_LABELS[status] ?? status ?? 'نامشخص'}
    </span>
  );
}

export default function MarketStores() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const mountedRef = useRef(false);
  const requestSequence = useRef(0);
  const pendingRequestSequence = useRef(0);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({});
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [retryKey, setRetryKey] = useState(0);
  const [selectedStore, setSelectedStore] = useState(null);
  const debouncedQuery = useDebounce(query, 400);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      requestSequence.current += 1;
      pendingRequestSequence.current += 1;
    };
  }, []);

  const loadStores = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError('');

    try {
      const result = await fetchAdminMarketStores({
        page,
        limit: PAGE_SIZE,
        status: status || undefined,
        q: debouncedQuery || undefined
      });

      if (!mountedRef.current || requestId !== requestSequence.current) return;
      setItems(result.items);
      setMeta(result.meta);
    } catch (requestError) {
      if (!mountedRef.current || requestId !== requestSequence.current) return;
      const message = getErrorMessage(requestError, 'دریافت فهرست فروشگاه‌ها ناموفق بود');
      setError(message);
      showToast(message, 'error');
    } finally {
      if (mountedRef.current && requestId === requestSequence.current) {
        setLoading(false);
      }
    }
  }, [debouncedQuery, page, showToast, status]);

  useEffect(() => {
    void loadStores();
  }, [loadStores, retryKey]);

  useEffect(() => {
    const requestId = ++pendingRequestSequence.current;

    fetchAdminMarketStores({ status: 'PENDING', limit: 1 })
      .then((result) => {
        if (!mountedRef.current || requestId !== pendingRequestSequence.current) return;
        setPendingCount(Number(result.meta?.total) || 0);
      })
      .catch((requestError) => {
        if (!mountedRef.current || requestId !== pendingRequestSequence.current) return;
        showToast(getErrorMessage(requestError, 'دریافت تعداد درخواست‌های در انتظار ناموفق بود'), 'error');
      });
  }, [retryKey, showToast]);

  const totalPages = Math.max(1, Math.ceil((Number(meta.total) || 0) / PAGE_SIZE));

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">مدیریت فروشگاه‌ها</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            بررسی درخواست‌ها و مدیریت فروشگاه‌های بازار
            {user?.role ? ` · ${user.role === 'SUPER_ADMIN' ? 'مدیر ارشد' : 'مدیر'}` : ''}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          <Store aria-hidden="true" className="size-4" />
          <span>در انتظار بررسی</span>
          <span className="rounded-full bg-white px-2 py-0.5 dark:bg-slate-900">
            {toPersianDigits(pendingCount)}
          </span>
        </div>
      </div>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-[1fr_220px]">
        <label className="relative">
          <span className="sr-only">جستجوی فروشگاه</span>
          <Search className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="جستجو بر اساس نام، کد یا مالک فروشگاه..."
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-10 pl-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </label>
        <label>
          <span className="sr-only">فیلتر وضعیت فروشگاه</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value || 'all'} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : error ? (
          <div className="p-12 text-center">
            <p role="alert" className="font-semibold text-red-600 dark:text-red-300">{error}</p>
            <Button className="mt-4" onClick={() => setRetryKey((current) => current + 1)}>
              تلاش دوباره
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <Store className="mx-auto size-9 text-slate-300" aria-hidden="true" />
            <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">درخواستی یافت نشد</p>
            <Button variant="secondary" className="mt-4" onClick={() => setRetryKey((current) => current + 1)}>
              بارگذاری دوباره
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">کد</th>
                  <th className="px-4 py-3">نام فروشگاه</th>
                  <th className="px-4 py-3">مالک</th>
                  <th className="px-4 py-3">استان</th>
                  <th className="px-4 py-3">شهر</th>
                  <th className="px-4 py-3">وضعیت</th>
                  <th className="px-4 py-3">تاریخ ثبت</th>
                  <th className="px-4 py-3">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-4 font-mono text-xs text-slate-600 dark:text-slate-300">{item.code || '—'}</td>
                    <td className="px-4 py-4 font-bold text-slate-800 dark:text-slate-100">{item.name || '—'}</td>
                    <td className="px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                      <p>{item.owner?.fullName || item.owner?.name || '—'}</p>
                      <p className="mt-1" dir="ltr">{item.owner?.email || '—'}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">{item.province || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">{item.city || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-4"><StatusBadge status={item.status} /></td>
                    <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">{formatJalaliDate(item.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-4">
                      <Button variant="secondary" onClick={() => setSelectedStore(item)}>
                        بررسی
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        )}
      </section>

      <Modal
        open={Boolean(selectedStore)}
        onClose={() => setSelectedStore(null)}
        title="بررسی درخواست فروشگاه"
        description="جزئیات درخواست فروشگاه در این بخش نمایش داده خواهد شد."
      >
        {selectedStore && (
          <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            <p><span className="font-semibold">نام فروشگاه:</span> {selectedStore.name || '—'}</p>
            <p><span className="font-semibold">کد فروشگاه:</span> {selectedStore.code || '—'}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
