import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, PackageSearch, ShoppingCart, Store } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  addToCart,
  getDefaultCart,
  getMarketProduct,
  getMarketProductListings,
} from '../services/market-buyer.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';
import { formatMarketPrice } from './Market.jsx';
import { PLACEHOLDER_PRODUCT_IMAGE, resolveProductImageUrl } from '../utils/productImage.js';

const AVAILABILITY_LABELS = {
  IN_STOCK: 'موجود',
  OUT_OF_STOCK: 'ناموجود',
  ON_REQUEST: 'استعلامی',
};

export default function MarketProduct() {
  const { id } = useParams();
  const toast = useToast();
  const [product, setProduct] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addingId, setAddingId] = useState(null);
  const [quantities, setQuantities] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detail, listingItems] = await Promise.all([
        getMarketProduct(id),
        getMarketProductListings(id),
      ]);
      setProduct(detail);
      setListings(listingItems);
      const initialQuantities = {};
      listingItems.forEach((listing, index) => {
        initialQuantities[listing.id || `idx-${index}`] = Number(listing.minOrderQuantity) || 1;
      });
      setQuantities(initialQuantities);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت جزئیات محصول ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (listing, key) => {
    if (!listing.id) {
      toast.error('سرور شناسه آگهی فروشنده را برنگردانده است؛ افزودن به سبد تا اصلاح API ممکن نیست.');
      return;
    }
    const quantity = Number(quantities[key]) || 1;
    setAddingId(key);
    try {
      const cart = await getDefaultCart();
      await addToCart(cart.id, listing.id, quantity);
      toast.success('کالا به سبد خرید اضافه شد.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'افزودن به سبد خرید ناموفق بود.'));
    } finally {
      setAddingId(null);
    }
  };

  if (loading) return <LoadingState label="در حال دریافت محصول..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!product) return <EmptyState title="محصول یافت نشد" />;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/market" className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600">
          <ArrowRight className="size-4" /> فروشگاه
        </Link>
        <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">{product.name}</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400" dir="ltr">{product.code}</p>
      </div>

      <div className="text-sm text-slate-600 dark:text-slate-300">
        <a href="tel:08346524465" className="font-bold text-violet-600">پشتیبانی فروش</a>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="flex h-56 items-center justify-center overflow-hidden rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <img
              src={resolveProductImageUrl(product.image)}
              alt={product.name}
              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = PLACEHOLDER_PRODUCT_IMAGE; }}
              className="h-full w-full object-contain p-4"
            />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">برند</dt>
              <dd className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{product.brand || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">سازنده</dt>
              <dd className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{product.manufacturer?.name || '—'}</dd>
            </div>
          </dl>
          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h2 className="font-bold text-slate-900 dark:text-white">توضیحات</h2>
            <p className="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-300">
              {product.description || 'توضیحی برای این محصول ثبت نشده است.'}
            </p>
            <p className="mt-3 text-xs text-slate-400">تاریخ ثبت محصول: {formatJalaliDate(product.createdAt)}</p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Store className="size-4" /> فروشندگان ({toPersianDigits(listings.length)})
          </h2>
          {listings.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">فروشنده‌ای برای این کالا ثبت نشده است.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {listings.map((listing, index) => {
                const key = listing.id || `idx-${index}`;
                const unavailable = listing.availability && listing.availability !== 'IN_STOCK';
                return (
                  <div key={key} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                    <p className="font-bold text-slate-800 dark:text-slate-100">{listing.store?.name || 'فروشگاه'}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      کد فروشگاه: {listing.store?.code || '—'}
                      {(listing.store?.province || listing.store?.city) && ` · ${[listing.store?.province, listing.store?.city].filter(Boolean).join('، ')}`}
                    </p>
                    <p className="mt-2 font-black text-violet-700 dark:text-violet-300">{formatMarketPrice(listing.price)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{AVAILABILITY_LABELS[listing.availability] || 'نامشخص'}</span>
                      {listing.minOrderQuantity ? <span>حداقل سفارش: {toPersianDigits(listing.minOrderQuantity)}</span> : null}
                      {listing.inventoryQuantity !== undefined && listing.inventoryQuantity !== null ? (
                        <span>موجودی: {toPersianDigits(listing.inventoryQuantity)}</span>
                      ) : null}
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="number"
                        min={Number(listing.minOrderQuantity) || 1}
                        value={quantities[key] ?? 1}
                        onChange={(e) => setQuantities((current) => ({ ...current, [key]: e.target.value }))}
                        className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        قیمت واحد: {formatMarketPrice(listing.price)}
                      </span>
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        قیمت کل: {formatMarketPrice({
                          amount: String(Number(listing.price?.amount ?? 0) * (Number(quantities[key]) || 1)),
                          currency: listing.price?.currency || 'IRR',
                          verified: listing.price?.verified !== false,
                        })}
                      </span>
                      <Button
                        type="button"
                        className="flex-1 text-xs"
                        loading={addingId === key}
                        disabled={unavailable || Boolean(addingId)}
                        onClick={() => handleAdd(listing, key)}
                      >
                        <ShoppingCart className="size-3.5" /> افزودن به سبد
                      </Button>
                    </div>
                    {!listing.id && (
                      <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] leading-5 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        این پاسخ API شناسه آگهی (listing.id) را برنمی‌گرداند؛ افزودن این فروشنده به سبد نیازمند اصلاح API است.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <Link to="/market/cart" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-violet-600">
            <ShoppingCart className="size-4" /> مشاهده سبد خرید
          </Link>
        </section>
      </div>
    </div>
  );
}