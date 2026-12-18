import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PackageSearch, Search, ShoppingCart } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  getFeaturedProducts,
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
  ['discount', 'بیشترین تخفیف'],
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
  const [featured, setFeatured] = useState([]);

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [categoryId, setCategoryId] = useState(searchParams.get('categoryId') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [inStock, setInStock] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [promotedOnly, setPromotedOnly] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [discountMin, setDiscountMin] = useState('');
  const [storeName, setStoreName] = useState('');

  useEffect(() => {
    getMarketCategories()
      .then((items) => setCategories(items))
      .catch(() => setCategories([]));
    getFeaturedProducts(8)
      .then((items) => setFeatured(Array.isArray(items) ? items : []))
      .catch(() => setFeatured([]));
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
      if (featuredOnly) params.isFeatured = 'true';
      if (promotedOnly) params.isPromoted = 'true';
      if (minPrice) params.minPrice = Number(minPrice);
      if (maxPrice) params.maxPrice = Number(maxPrice);
      if (discountMin) params.discountMin = Number(discountMin);
      if (storeName) params.storeName = storeName;
      const data = await listMarketProducts(params);
      setProducts(data.items);
      setMeta({ page: data.meta?.page ?? page, total: data.meta?.total ?? 0, hasMore: Boolean(data.meta?.hasMore) });
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصولات فروشگاه ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [query, categoryId, sort, inStock, minPrice, maxPrice, discountMin, storeName]);

  useEffect(() => {
    const timer = setTimeout(() => {
      load(1);
      const next = {};
      if (query.trim()) next.q = query.trim();
      if (categoryId) next.categoryId = categoryId;
      if (sort && sort !== 'newest') next.sort = sort;
      if (discountMin) next.discountMin = Number(discountMin);
      if (storeName) next.storeName = storeName;
      setSearchParams(next, { replace: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, categoryId, sort, inStock, minPrice, maxPrice, discountMin, storeName, featuredOnly, promotedOnly, load, setSearchParams]);

  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / 12));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">فروشگاه تجهیزات شبکه</h1>
        </div>
        <div className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          <span>تماس با پشتیبانی: 08346524465</span>
        </div>
        <Link
          to="/market/cart"
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700"
        >
          <ShoppingCart className="size-4" /> سبد خرید
        </Link>
      </div>

      {featured.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-lg font-bold text-slate-900 dark:text-white">کالاهای پیشنهادی و تبلیغاتی</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((product) => (
              <Link
                key={product.id}
                to={`/market/products/${encodeURIComponent(product.id)}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex h-32 items-center justify-center bg-slate-50 dark:bg-slate-800/60">
                  {product.image ? (
                    <img src={product.image} alt={product.name} className="h-full w-full object-contain p-2" loading="lazy" />
                  ) : (
                    <PackageSearch className="size-8 text-slate-300 dark:text-slate-600" />
                  )
                  }
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <p className="line-clamp-2 text-sm font-bold text-slate-900 dark:text-white">{product.name}</p>
                  {(product.isPromoted || product.isFeatured) && (
                    <div className="mt-1 flex gap-1">
                      {product.isPromoted && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">🔥 Promoted</span>}
                      {product.isFeatured && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-600">⭐ Featured</span>}
                    </div>
                  )}
                    {product.discountPercent > 0 && product.bestPrice ? (
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-black text-violet-700 dark:text-violet-300">{formatMarketPrice(Math.round(product.bestPrice * (1 - product.discountPercent / 100)))}</p>
                      <p className="text-xs text-slate-400 line-through">{formatMarketPrice(product.bestPrice)}</p>
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">{product.discountPercent}%</span>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs font-black text-violet-700 dark:text-violet-300">{formatMarketPrice(product.bestPrice)}</p>
                  )}
                  {product.brand && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">برند: {product.brand}</p>}                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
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
          <div className="mt-2 row-span-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">قیمت</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                min="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                type="number"
                placeholder="حداقل"
                className={inputClass}
              />
              <input
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                type="number"
                placeholder="حداکثر"
                className={inputClass}
              />
            </div>
          </div>
          <div className="mt-2 row-span-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">تخفیف حداقل</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                min="0"
                max="100"
                value={discountMin}
                onChange={(e) => setDiscountMin(e.target.value)}
                type="number"
                placeholder="حداقل %"
                className={inputClass}
              />
            </div>
          </div>
          <div className="mt-3 row-span-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">نام فروشگاه</label>
            <input
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="نام فروشگاه..."
              className={inputClass}
            />
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" className="size-4 accent-violet-600" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> فقط کالاهای موجود
          </label>
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" className="size-4 accent-violet-600" checked={featuredOnly} onChange={(e) => setFeaturedOnly(e.target.checked)} /> فقط پیشنهادی‌ها
          </label>
          <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" className="size-4 accent-violet-600" checked={promotedOnly} onChange={(e) => setPromotedOnly(e.target.checked)} /> فقط تبلیغاتی‌ها
          </label>
        </div>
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
                  )
                  }
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="line-clamp-2 text-sm font-bold text-slate-900 dark:text-white">{product.name}</p>
                  {(product.isPromoted || product.isFeatured) && (
                    <div className="mt-1 flex gap-1">
                      {product.isPromoted && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">🔥 Promoted</span>}
                      {product.isFeatured && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-600">⭐ Featured</span>}
                    </div>
                  )}
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">{product.code}</p>
                  {product.brand && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">برند: {product.brand}</p>}
                  <div className="mt-auto pt-3">
                    {product.discountPercent > 0 && product.bestPrice ? (
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-black text-violet-700 dark:text-violet-300">{formatMarketPrice(Math.round(product.bestPrice * (1 - product.discountPercent / 100)))}</p>
                        <p className="text-xs text-slate-400 line-through">{formatMarketPrice(product.bestPrice)}</p>
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">{product.discountPercent}%</span>
                      </div>
                    ) : (
                      <p className="text-sm font-black text-violet-700 dark:text-violet-300">{formatMarketPrice(product.bestPrice)}</p>
                    )}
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