import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageSearch, Phone, Printer, ShoppingCart, SlidersHorizontal } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { getDefaultCart, listMarketProducts } from '../services/market-buyer.service.js';
import api, { getErrorMessage } from '../utils/api.js';
import { toPersianDigits } from '../utils/format.js';
import { useAuth } from '../hooks/useAuth.js';
import { PLACEHOLDER_PRODUCT_IMAGE, resolveProductImageUrl } from '../utils/productImage.js';

export function formatMarketPrice(price) {
  if (!price || price.verified === false || price.amount === null || price.amount === undefined) {
    return 'استعلام قیمت';
  }
  const value = Number(price.amount);
  if (!Number.isFinite(value)) return 'استعلام قیمت';
  // Every price is shown in Toman. IRR amounts are converted (1 Toman = 10 Rial).
  const toman = price.currency === 'IRT' ? value : Math.round(value / 10);
  const formatted = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(toman);
  return `${formatted} تومان`;
}

const SORT_OPTIONS = [
  ['cheapest', 'ارزان‌ترین'],
  ['expensive', 'گران‌ترین'],
];

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toToman(amount, currency) {
  const value = Number(amount) || 0;
  return Math.round(currency === 'IRT' ? value : value / 10);
}

/** Builds the cart invoice HTML with the diagonal watermark. */
export function buildCartInvoiceHtml(items, total, jalaliDate, time) {
  const rows = items.map((item) => `
    <tr>
      <td>${escapeHtml(item.name)}</td>
      <td>${item.quantity}</td>
      <td>${item.unitPrice.toLocaleString('fa-IR')}</td>
      <td>${item.lineTotal.toLocaleString('fa-IR')}</td>
    </tr>`).join('');
  return `
  <html dir="rtl"><head><meta charset="utf-8">
    <style>
      body { font-family: Tahoma, sans-serif; background:#f7f4ec; padding:24px; }
      .frame { border:1px solid #ddd; border-radius:12px; padding:16px; position:relative; }
      .wm { position:fixed; inset:0; display:flex; align-items:center; justify-content:center;
            font-size:64px; color:rgba(0,0,0,0.06); transform:rotate(-30deg); pointer-events:none; }
      table { width:100%; border-collapse:collapse; margin-top:16px; }
      th, td { border:1px solid #ccc; padding:8px; text-align:center; }
      .total { font-weight:bold; font-size:18px; margin-top:16px; text-align:left; }
    </style></head>
    <body>
      <div class="wm">هندبوک توزیع</div>
      <div class="frame">
        <h2 style="text-align:center">صورت‌حساب سبد خرید</h2>
        <div style="text-align:left">تاریخ: ${escapeHtml(jalaliDate)} — ساعت: ${escapeHtml(time)}</div>
        <table>
          <thead><tr><th>نام کالا</th><th>تعداد</th><th>قیمت واحد (تومان)</th><th>جمع ردیف</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="total">جمع کل خرید: ${total.toLocaleString('fa-IR')} تومان</div>
      </div>
    </body></html>`;
}

export default function Market() {
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0, hasMore: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sort, setSort] = useState('cheapest');
  const [brand, setBrand] = useState('');
  const [brandInput, setBrandInput] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [printError, setPrintError] = useState('');
  const { user } = useAuth();
  const canDownloadExcel = ['ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase());

  const handleDownloadExcel = async () => {
    setPrintError('');
    try {
      const response = await api.get('/v1/market/admin/stores/export', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'market-sellers.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      setPrintError(getErrorMessage(err, 'دریافت فایل اکسل ناموفق بود.'));
    }
  };

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 12, sort };
      if (brand.trim()) params.brand = brand.trim();
      const data = await listMarketProducts(params);
      setProducts(data.items);
      setMeta({ page: data.meta?.page ?? page, total: data.meta?.total ?? 0, hasMore: Boolean(data.meta?.hasMore) });
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت محصولات فروشگاه ناموفق بود. لطفاً دوباره تلاش کنید.'));
    } finally {
      setLoading(false);
    }
  }, [sort, brand]);

  useEffect(() => {
    load(1);
  }, [load]);

  const applyBrand = (event) => {
    event.preventDefault();
    setBrand(brandInput.trim());
    setFilterOpen(false);
  };

  const clearBrand = () => {
    setBrand('');
    setBrandInput('');
    setFilterOpen(false);
  };

  const handlePrintCart = async () => {
    setPrintError('');
    try {
      const cart = await getDefaultCart();
      const lines = (cart?.groups || []).flatMap((group) => (group.lines || []));
      if (lines.length === 0) {
        setPrintError('سبد خرید شما خالی است. ابتدا کالا به سبد اضافه کنید.');
        return;
      }
      const items = lines.map((line) => {
        const currency = line.currency || cart.currency || 'IRR';
        const unitPrice = toToman(line.unitPrice, currency);
        const quantity = Number(line.quantity) || 1;
        const lineTotal = line.lineSubtotal !== undefined
          ? toToman(line.lineSubtotal, currency)
          : unitPrice * quantity;
        return { name: line.productName || 'کالا', quantity, unitPrice, lineTotal };
      });
      const total = items.reduce((sum, item) => sum + item.lineTotal, 0);
      const now = new Date();
      const jalaliDate = now.toLocaleDateString('fa-IR');
      const time = now.toLocaleTimeString('fa-IR');
      const html = buildCartInvoiceHtml(items, total, jalaliDate, time);
      const printWindow = window.open('', '_blank', 'width=800,height=900');
      if (!printWindow) {
        setPrintError('باز کردن پنجره پرینت ممکن نشد. لطفاً دوباره تلاش کنید.');
        return;
      }
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      printWindow.print();
    } catch (err) {
      setPrintError(getErrorMessage(err, 'تولید صورت‌حساب ناموفق بود. لطفاً دوباره تلاش کنید.'));
    }
  };

  const totalPages = Math.max(1, Math.ceil((meta.total || 0) / 12));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          بازگشت
        </Link>
        <h1 className="text-xl font-black text-slate-900 dark:text-white">بازار تخصصی تجهیزات شبکه برق</h1>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => handlePrintCart()}>
          <Printer className="size-4" /> پرینت
        </Button>
        <Button type="button" variant="outline" onClick={() => { setBrandInput(brand); setFilterOpen((open) => !open); }}>
          <SlidersHorizontal className="size-4" /> فیلتر
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {SORT_OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setSort(value)}
            className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
              sort === value
                ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-200'
                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => { setBrandInput(brand); setFilterOpen((open) => !open); }}
          className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
            brand
              ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-200'
              : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          {brand ? `برند: ${brand}` : 'برند'}
        </button>
      </div>

      {filterOpen && (
        <form
          onSubmit={applyBrand}
          className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <label className="min-w-48 flex-1">
            <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">برند</span>
            <input
              value={brandInput}
              onChange={(event) => setBrandInput(event.target.value)}
              placeholder="نام برند"
              className={inputClass}
            />
          </label>
          <Button type="submit">اعمال فیلتر</Button>
          <Button type="button" variant="outline" onClick={clearBrand}>پاک کردن</Button>
        </form>
      )}

      {printError && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {printError}
        </p>
      )}

      {loading ? (
        <LoadingState label="در حال دریافت محصولات..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(meta.page || 1)} />
      ) : products.length === 0 ? (
        <EmptyState icon={PackageSearch} title="محصولی یافت نشد" description="فیلترها را تغییر دهید." />
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400">{toPersianDigits(meta.total)} محصول یافت شد.</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {products.map((product) => (
              <Link
                key={product.id}
                to={`/market/products/${encodeURIComponent(product.id)}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex h-36 items-center justify-center bg-slate-50 dark:bg-slate-800/60">
                  <img
                    src={resolveProductImageUrl(product.image)}
                    alt={product.name}
                    loading="lazy"
                    onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = PLACEHOLDER_PRODUCT_IMAGE; }}
                    className="h-full w-full object-contain p-3"
                  />
                </div>
                <div className="flex flex-1 flex-col p-3">
                  {product.brand && (
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{product.brand}</p>
                  )}
                  <p className="mt-1 line-clamp-1 text-sm font-bold text-slate-900 dark:text-white">{product.name}</p>
                  <p className="mt-auto pt-2 text-sm font-black text-violet-700 dark:text-violet-300">
                    {product.minPriceToman != null && product.maxPriceToman != null && product.minPriceToman !== product.maxPriceToman
                      ? `از ${formatMarketPrice({ amount: product.minPriceToman, currency: 'IRR', verified: true })}`
                      : formatMarketPrice(product.bestPrice)}
                  </p>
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

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <Link
          to="/market/cart"
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-700"
        >
          <ShoppingCart className="size-4" /> سبد خرید
        </Link>
        <a
          href="tel:08346524465"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-violet-600 dark:border-slate-700"
        >
          <Phone className="size-4" /> پشتیبانی فروش
        </a>
        {canDownloadExcel && (
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-emerald-700 dark:border-slate-700 dark:text-emerald-300"
          >
            دانلود اکسل فروشندگان
          </button>
        )}
      </div>
    </div>
  );
}
