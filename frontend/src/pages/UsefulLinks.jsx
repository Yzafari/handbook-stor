import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Link as LinkIcon, Search } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { listUsefulServices, listServiceCategories, trackServiceUse } from '../services/services.service.js';
import { getErrorMessage } from '../utils/api.js';
import { filterUsefulItems, resolveActiveCategoryId, usefulEmptyMessage } from '../features/useful-links/model.js';

export default function UsefulLinks({ dir = 'rtl' }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [svc, cats] = await Promise.all([listUsefulServices(), listServiceCategories()]);
      setItems(svc);
      setCategories(cats);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت لینک‌های مفید ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // The first category is derived during render, so the first render that has
  // data already has a selected tab and never shows a momentary empty state.
  const activeCategoryId = resolveActiveCategoryId(categories, selectedCategoryId);

  const visible = useMemo(
    () => filterUsefulItems(items, categories, selectedCategoryId, searchQuery),
    [items, categories, selectedCategoryId, searchQuery],
  );

  const selectTab = (catId) => {
    setSelectedCategoryId(catId);
    setSearchQuery('');
  };

  const handleOpen = (item) => {
    const target = item.url || item.endpoint;
    if (!item.isActive || !target) return;
    trackServiceUse(item.id);
    window.open(target, '_blank', 'noopener,noreferrer');
  };

  return (
    <div dir={dir} className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <div>
        <h1 className="text-[21px] font-black text-[#020617] dark:text-white">لینک‌های مفید</h1>
        <p className="mt-1.5 text-[13.5px] font-semibold leading-7 text-[#334155] dark:text-slate-300">
          دسترسی سریع به سامانه‌های دولتی، مهندسی، مالی، حقوقی، پستی، تحصیلی، خودرو و خدمات استعلام.
        </p>
      </div>

      <div className="relative flex items-center lg:max-w-md">
        <Search className="pointer-events-none absolute end-3.5 size-4 text-[#334155] dark:text-slate-300" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="جستجو در لینک‌ها و خدمات..."
          aria-label="جستجو در لینک‌ها و خدمات"
          className="h-12 w-full rounded-[14px] border border-[#cbd5e1] bg-white px-4 pe-11 text-[14.5px] font-bold text-[#0f172a] outline-none placeholder:font-semibold placeholder:text-[#475569] focus:border-[#10b981] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />
      </div>

      <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {categories.map((cat) => {
          const active = activeCategoryId === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              aria-pressed={active}
              onClick={() => selectTab(cat.key)}
              className={`flex-none whitespace-nowrap rounded-full border px-4 py-2.5 text-[13.5px] transition-colors ${
                active
                  ? 'border-[#10b981] bg-[#10b981] font-extrabold text-white'
                  : 'border-[#cbd5e1] bg-white font-bold text-[#1e293b] hover:border-[#10b981] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <LoadingState label="در حال دریافت لینک‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : visible.length === 0 ? (
        <EmptyState icon={LinkIcon} title={usefulEmptyMessage(items.length, searchQuery)} />
      ) : (
        <div className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((it) => (
            <article
              key={it.id}
              className="flex flex-col gap-3.5 rounded-2xl border border-[#e2e8f0] bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-[15.5px] font-extrabold text-[#020617] dark:text-white">{it.title}</h2>
              <div className="mt-auto flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-extrabold ${
                    it.isActive ? 'bg-[#d1fae5] text-[#047857]' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <span className={`inline-block size-[7px] rounded-full ${it.isActive ? 'bg-[#059669]' : 'bg-slate-400'}`} />
                  {it.isActive ? 'فعال' : 'غیرفعال'}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpen(it)}
                  disabled={!it.isActive || !(it.url || it.endpoint)}
                  aria-label={`اجرای ${it.title}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#6d28d9] px-4 py-2 text-[13.5px] font-extrabold text-white transition hover:bg-violet-800 disabled:opacity-40"
                >
                  <ExternalLink className="size-3.5" /> اجرا
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
