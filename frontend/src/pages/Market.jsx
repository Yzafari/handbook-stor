import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PackageSearch, Search, ShoppingCart } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  getMarketCategories,
  listMarketProducts,
} from '../services/market-buyer.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';

export function formatMarketPrice(price) {
  if (!price || price.verified === false || price.amount === null || price.amount === undefined) {
    return 'استعلام قیمت';
  }
  const value = Number(price.amount);
  if (!Number.isFinite(value)) return 'استعلام قیمت';
  const formatted = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(value);
  const currency = price.currency === 'IRT' ? 'تومان' : price.currency === 'IRR' ? 'ریال' : price.currency || 'ریال';
  return `${formatted} ${currency}`;
}

const SORT_OPTIONS = [
  ['newest', 'جدیدترین'],
  ['cheapest', 'ارزان‌ترین'],
  ['expensive', 'گران‌ترین'],
  ['mostViewed', 'پربازدیدترین'],
  ['mostSellers', 'بیشترین فروشنده'],
];

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

export default function Market() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0, hasMore: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [categoryId, setCategoryId] = useState(searchParams.get('categoryId') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [inStock, setInStock] = useState(false);

  useEffect(() => {
    getMarketCategories()
      .then((items) => setCategories(items))
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 12 };
      if (query.trim()) params.q = query.trim();
      if (categoryId) params.categoryId = categoryId;
      if (sort) params.sort = sort;
      if (inStock) params.inStock = 'true';
      const data = await listMarketProducts(params);
      setProducts(data.items);
      setMeta({ page: data.meta?.page ?? page, total: data.meta?.total ?? 0, hasMore: Boolean(data.meta?.hasMore) });
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصولات فروشگاه ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [query, categoryId, sort, inStock]);

  useEffect(() => {
    const timer = setTimeout(() => {
      load(1);
      const next = {};
      if (query.trim()) next.q = query.trim();
      if (categoryId) next.categoryId = categoryId;
      if (sort && sort !== 'newest') next.sort = sort;
      setSearchParams(next, { replace: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, categoryId, sort, inStock, load, setSearchParams]);

  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / 12));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">فروشگاه تجهیزات شبکه</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">مشاهده قیمت‌ها، فروشندگان و موجودی کالا.</p>
        </div>
        <Link
          to="/market/cart"
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700"
        >
          <ShoppingCart className="size-4" /> سبد خرید
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجوی محصول، کد یا برند..."
              className={`${inputClass} pe-3 ps-10`}
            />
          </div>
          <select className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">همه دسته‌ها</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
          <select className={inputClass} value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="size-4 accent-violet-600" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
          فقط کالاهای موجود
        </label>
      </div>

      {loading ? (
        <LoadingState label="در حال دریافت محصولات..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(meta.page || 1)} />
      ) : products.length === 0 ? (
        <EmptyState icon={PackageSearch} title="محصولی یافت نشد" description="فیلترها یا عبارت جستجو را تغییر دهید." />
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400">{toPersianDigits(meta.total)} محصول یافت شد.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product) => (
              <Link
                key={product.id}
                to={`/market/products/${encodeURIComponent(product.id)}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex h-40 items-center justify-center bg-slate-50 dark:bg-slate-800/60">
                  {product.image ? (
                    <img src={product.image} alt={product.name} className="h-full w-full object-contain p-3" loading="lazy" />
                  ) : (
                    <PackageSearch className="size-10 text-slate-300 dark:text-slate-600" />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="line-clamp-2 text-sm font-bold text-slate-900 dark:text-white">{product.name}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">{product.code}</p>
                  {product.brand && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">برند: {product.brand}</p>}
                  <div className="mt-auto pt-3">
                    <p className="text-sm font-black text-violet-700 dark:text-violet-300">{formatMarketPrice(product.bestPrice)}</p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{product.sellersCount ? `${toPersianDigits(product.sellersCount)} فروشنده` : 'بدون فروشنده'}</span>
                      <span className={product.availability === 'IN_STOCK' ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                        {product.availability === 'IN_STOCK' ? 'موجود' : product.availability === 'OUT_OF_STOCK' ? 'ناموجود' : 'استعلامی'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{formatJalaliDate(product.createdAt)}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button type="button" variant="outline" disabled={meta.page <= 1 || loading} onClick={() => load(meta.page - 1)}>
                صفحه قبل
              </Button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                صفحه {toPersianDigits(meta.page)} از {toPersianDigits(totalPages)}
              </span>
              <Button type="button" variant="outline" disabled={!meta.hasMore || loading} onClick={() => load(meta.page + 1)}>
                صفحه بعد
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
