import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Link as LinkIcon, Search, Star } from 'lucide-react';

import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { listUsefulServices, listServiceCategories, trackServiceUse } from '../services/services.service.js';
import { getErrorMessage } from '../utils/api.js';

const FAVORITES_KEY = 'useful-links-favorites';

function readFavorites() {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function UsefulLinks() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [showFavorites, setShowFavorites] = useState(false);
  const [favorites, setFavorites] = useState(() => readFavorites());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [svc, cats] = await Promise.all([
        listUsefulServices({ category: category || undefined, search: search.trim() || undefined }),
        listServiceCategories(),
      ]);
      setItems(svc);
      setCategories(cats);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت لینک‌های مفید ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);

  const toggleFavorite = (id) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const visible = useMemo(() => {
    if (!showFavorites) return items;
    return items.filter((it) => favorites.includes(it.id));
  }, [items, showFavorites, favorites]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const it of visible) {
      if (!map.has(it.category)) map.set(it.category, []);
      map.get(it.category).push(it);
    }
    return [...map.entries()];
  }, [visible]);

  const popular = useMemo(() => {
    return [...items].sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0)).slice(0, 6);
  }, [items]);

  const handleOpen = (item) => {
    trackServiceUse(item.id);
    const target = item.url || item.endpoint;
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  };

  const categoryLabel = (key) => {
    const found = categories.find((c) => c.key === key);
    return found?.label || key;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">لینک‌های مفید و خدمات الکترونیکی</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          دسترسی سریع به سامانه‌های دولتی، مهندسی، مالی، حقوقی، پستی، تحصیلی، خودرو و خدمات استعلام.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در لینک‌ها و خدمات..."
            className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pe-10 ps-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">همه دسته‌ها</option>
          {categories.map((c) => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setShowFavorites((v) => !v)}
          className={`min-h-10 rounded-xl border px-3 text-sm font-semibold ${showFavorites ? 'border-amber-400 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950'}`}
        >
          <Star className="inline size-4 me-1" /> علاقه‌مندی‌ها
        </button>
      </div>

      {popular.length > 0 && !search && !category && !showFavorites && (
        <section>
          <h2 className="mb-2 text-sm font-bold text-slate-700 dark:text-slate-200">سرویس‌های پرکاربرد</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {popular.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => handleOpen(it)}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-right text-xs font-semibold transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <LinkIcon className="size-4 text-violet-600" />
                <span className="line-clamp-2">{it.title}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {loading ? (
        <LoadingState label="در حال دریافت لینک‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : visible.length === 0 ? (
        <EmptyState icon={LinkIcon} title="موردی یافت نشد" description="فیلترها را تغییر دهید." />
      ) : (
        <div className="space-y-6">
          {grouped.map(([cat, list]) => (
            <section key={cat}>
              <h2 className="mb-3 text-base font-black text-slate-900 dark:text-white">{categoryLabel(cat)}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((it) => {
                  const isFav = favorites.includes(it.id);
                  return (
                    <article
                      key={it.id}
                      className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white">{it.title}</p>
                          {it.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{it.description}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(it.id)}
                          aria-label="علاقه‌مندی"
                          className={`shrink-0 ${isFav ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
                        >
                          <Star className="size-4" fill={isFav ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${it.isActive ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 text-slate-500'}`}>
                          <span className={`size-1.5 rounded-full ${it.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                          {it.isActive ? 'فعال' : 'غیرفعال'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpen(it)}
                          disabled={!it.isActive}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-violet-700 disabled:opacity-40"
                        >
                          <ExternalLink className="size-3.5" /> اجرا
                        </button>
                      </div>
                      {it.kind === 'API' && (
                        <p className="mt-2 text-[10px] text-slate-400" dir="ltr">{it.endpoint}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}