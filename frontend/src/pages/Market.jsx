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
import '../styles/market-theme.css';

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

/** Builds the proforma invoice HTML with diagonal watermarks. */
export function buildProformaInvoiceHtml(items, total, jalaliDate, time) {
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
      .frame { border:1.5px dashed #b8a97a; border-radius:14px; padding:20px; position:relative; overflow:hidden; }
      .wm-brand { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; font-size:64px; color:rgba(0,0,0,0.04); transform:rotate(-28deg); pointer-events:none; }
      .wm-proforma { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; font-size:120px; font-weight:900; color:rgba(180,30,30,0.10); transform:rotate(-28deg); pointer-events:none; }
      table { width:100%; border-collapse:collapse; margin-top:16px; }
      th, td { border:1px solid #c8bd9b; padding:8px; text-align:center; }
      th { background:#efe6cb; font-weight:700; }
      .total { font-weight:800; font-size:18px; margin-top:16px; }
      .notice { background:#fff3cd; border:1px solid #e0c36d; border-radius:10px; padding:10px; font-size:13px; margin:12px 0; color:#5a4500; }
    </style></head>
    <body>
      <div class="wm-brand">هندبوک توزیع</div>
      <div class="wm-proforma">پیش‌فاکتور</div>
      <div class="frame">
        <h2 style="text-align:center; color:#7a1010">پیش‌فاکتور فروش (غیررسمی)</h2>
        <div class="notice">
          این سند پیش‌فاکتور است و فاکتور رسمی فروش محسوب نمی‌شود. مبالغ درج‌شده صرفاً در تاریخ
          <b>${escapeHtml(jalaliDate)} — ساعت ${escapeHtml(time)}</b> معتبر است و پس از پایان همین روز نیاز به صدور پیش‌فاکتور جدید دارد.
        </div>
        <div style="text-align:left">تاریخ صدور: ${escapeHtml(jalaliDate)} — ساعت: ${escapeHtml(time)}</div>
        <table>
          <thead><tr><th>نام کالا</th><th>تعداد</th><th>قیمت واحد (تومان)</th><th>جمع ردیف</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="total">جمع کل پیش‌فاکتور: ${total.toLocaleString('fa-IR')} تومان</div>
        <div style="margin-top:12px; font-size:13px; line-height:1.9; border-top:1px dashed #c8bd9b; padding-top:12px;">
          ۱) این پیش‌فاکتور تضمین موجودی کالا نیست.<br/>
          ۲) برای تبدیل به فاکتور رسمی، سفارش را ثبت و پرداخت را تکمیل کنید.<br/>
          ۳) شرایط بازگشت کالا طبق ضوابط فروش هندبوک توزیع است.
        </div>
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
      const html = buildProformaInvoiceHtml(items, total, jalaliDate, time);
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

  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))];

  return (
    <div className="market-shell px-4 py-4 pb-24">
      <div className="flex items-center gap-3 mb-4">
        <Link
          to="/"
          className="market-btn-ghost inline-flex items-center gap-2 text-sm"
        >
          بازگشت
        </Link>
        <div>
          <h1 className="text-[22px] font-black text-[#E8EDF5]">بازار تخصصی تجهیزات شبکه برق</h1>
          <p className="text-xs text-[#8A9BB0]">هندبوک توزیع | نسخه صنعتی</p>
        </div>
      </div>

      <div className="relative mb-4 flex items-center gap-2">
        <button
          type="button"
          className="market-btn-ghost flex items-center gap-2"
          onClick={() => setFilterOpen((v) => !v)}
        >
          <SlidersHorizontal className="size-4" /> فیلتر
        </button>
        {filterOpen && (
          <div className="absolute z-30 mt-2 w-64 rounded-2xl border border-[#1E2A3E] bg-[#111927] p-3 shadow-2xl" style={{ top: '100%' }}>
            <div className="text-xs text-[#8A9BB0] mb-2">مرتب‌سازی</div>
            {[{ key: 'cheapest', label: 'ارزان‌ترین' }, { key: 'expensive', label: 'گران‌ترین' }].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => { setSort(opt.key); setFilterOpen(false); }}
                className={`w-full text-right px-3 py-2 rounded-xl mb-1 ${sort === opt.key ? 'bg-[#F5B700] text-[#0A0F1C] font-bold' : 'hover:bg-[#162032] text-[#E8EDF5]'}`}
              >
                {opt.label}
              </button>
            ))}
            <div className="text-xs text-[#8A9BB0] mt-3 mb-2">برند</div>
            {brands.length === 0 && <p className="text-xs text-[#8A9BB0]">برندی یافت نشد.</p>}
            {brands.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => { setBrand(b); setBrandInput(b); setFilterOpen(false); }}
                className={`w-full text-right px-3 py-2 rounded-xl mb-1 ${brand === b ? 'bg-[#F5B700] text-[#0A0F1C] font-bold' : 'hover:bg-[#162032] text-[#E8EDF5]'}`}
              >
                {b}
              </button>
            ))}
            {brand && (
              <button type="button" onClick={clearBrand} className="w-full text-right px-3 py-2 rounded-xl mb-1 text-rose-400 hover:bg-[#162032]">پاک کردن برند</button>
            )}
          </div>
        )}
      </div>

      {filterOpen && (
        <form onSubmit={applyBrand} className="hidden" />
      )}

      {printError && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">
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
          <p className="text-xs text-[#8A9BB0] mb-3">{toPersianDigits(meta.total)} محصول یافت شد.</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {products.map((product) => (
              <Link
                key={product.id}
                to={`/market/products/${encodeURIComponent(product.id)}`}
                className="market-card block cursor-pointer p-3"
              >
                <div className="aspect-square rounded-xl bg-[#0E1626] overflow-hidden mb-3">
                  <img
                    src={resolveProductImageUrl(product.image)}
                    alt={product.name}
                    loading="lazy"
                    onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = PLACEHOLDER_PRODUCT_IMAGE; }}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="market-brand">{product.brand}</div>
                <div className="text-[14px] font-semibold text-[#E8EDF5] line-clamp-2 min-h-[36px]">{product.name}</div>
                <div className="market-price mt-1.5">
                  {product.minPriceToman != null && product.maxPriceToman != null && product.minPriceToman !== product.maxPriceToman
                    ? `از ${formatMarketPrice({ amount: product.minPriceToman, currency: 'IRR', verified: true })}`
                    : formatMarketPrice(product.bestPrice)}
                </div>
              </Link>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <Button type="button" variant="outline" disabled={meta.page <= 1 || loading} onClick={() => load(meta.page - 1)}>
                صفحه قبل
              </Button>
              <span className="text-xs text-[#8A9BB0]">
                صفحه {toPersianDigits(meta.page)} از {toPersianDigits(totalPages)}
              </span>
              <Button type="button" variant="outline" disabled={!meta.hasMore || loading} onClick={() => load(meta.page + 1)}>
                صفحه بعد
              </Button>
            </div>
          )}
        </>
      )}

      <div className="fixed bottom-0 inset-x-0 border-t border-[#1E2A3E] bg-[#0A0F1C]/95 backdrop-blur px-4 py-3 flex items-center justify-between z-40">
        <button className="market-btn-ghost flex items-center gap-2" onClick={() => void handlePrintCart()}>
          <Printer className="size-4" /> پیش‌فاکتور
        </button>
        <Link to="/market/cart" className="market-btn-primary flex items-center gap-2">
          <ShoppingCart className="size-4" /> سبد خرید
        </Link>
      </div>
    </div>
  );
}
