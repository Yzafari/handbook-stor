import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ShoppingCart, Trash2 } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  createPurchaseRequest,
  getDefaultCart,
  getMarketTerms,
  listMyOrders,
  removeCartItem,
  updateCartItem,
} from '../services/market-buyer.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatMarketPrice } from './Market.jsx';

const ISSUE_LABELS = {
  UNAVAILABLE: 'این کالا در حال حاضر قابل سفارش نیست.',
  INVALID_QUANTITY: 'تعداد نامعتبر است.',
  BELOW_MIN_ORDER: 'تعداد کمتر از حداقل سفارش است.',
  EXCEEDS_STOCK: 'تعداد بیش از موجودی است.',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

export default function MarketCart() {
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [cart, setCart] = useState(null);
  const [terms, setTerms] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyLine, setBusyLine] = useState(null);

  const [form, setForm] = useState({
    phone: user?.phone || '',
    shipProvince: '',
    shipCity: '',
    shipAddress: '',
    companyName: '',
    buyerNote: '',
    acceptTerms: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);
  const [lastOrder, setLastOrder] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cartData, termsData] = await Promise.all([
        getDefaultCart(),
        getMarketTerms().catch(() => null),
      ]);
      setCart(cartData);
      setTerms(termsData);
      try {
        const orders = await listMyOrders('active', 1, 5);
        const first = (orders.items || [])[0];
        setLastOrder(first || null);
      } catch {
        setLastOrder(null);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت سبد خرید ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleQuantity = async (itemId, quantity) => {
    if (!cart || busyLine) return;
    if (!Number.isInteger(quantity) || quantity < 1) {
      toast.error('تعداد باید عدد صحیح مثبت باشد.');
      return;
    }
    setBusyLine(itemId);
    try {
      const updated = await updateCartItem(cart.id, itemId, quantity);
      setCart(updated);
    } catch (err) {
      toast.error(getErrorMessage(err, 'تغییر تعداد ناموفق بود.'));
    } finally {
      setBusyLine(null);
    }
  };

  const handleRemove = async (itemId) => {
    if (!cart || busyLine) return;
    setBusyLine(itemId);
    try {
      const updated = await removeCartItem(cart.id, itemId);
      setCart(updated);
      toast.success('قلم از سبد حذف شد.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'حذف قلم ناموفق بود.'));
    } finally {
      setBusyLine(null);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setOrderError('');
    if (!cart) return;
    if (cart.hasIssues) {
      setOrderError('ابتدا اقلام دارای مشکل را اصلاح یا حذف کنید.');
      return;
    }
    if (!/^09\d{9}$/.test(form.phone.trim())) {
      setOrderError('شماره موبایل باید با ۰۹ شروع شود و ۱۱ رقم داشته باشد.');
      return;
    }
    if (form.shipProvince.trim().length < 2 || form.shipCity.trim().length < 2) {
      setOrderError('استان و شهر را وارد کنید.');
      return;
    }
    if (form.shipAddress.trim().length < 10) {
      setOrderError('نشانی ارسال باید حداقل ۱۰ نویسه باشد.');
      return;
    }
    if (!form.acceptTerms) {
      setOrderError('پذیرش شرایط معامله الزامی است.');
      return;
    }
    setSubmitting(true);
    try {
      const order = await createPurchaseRequest({
        acceptTerms: true,
        phone: form.phone.trim(),
        cartId: cart.id,
        shipProvince: form.shipProvince.trim(),
        shipCity: form.shipCity.trim(),
        shipAddress: form.shipAddress.trim(),
        companyName: form.companyName.trim() || undefined,
        buyerNote: form.buyerNote.trim() || undefined,
      });
      setCreatedOrder(order);
      toast.success('درخواست خرید ثبت شد و در انتظار بررسی پشتیبانی است.');
      await load();
    } catch (err) {
      setOrderError(getErrorMessage(err, 'ثبت سفارش ناموفق بود.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState label="در حال دریافت سبد خرید..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!cart) return <EmptyState title="سبد خریدی یافت نشد" />;

  const lineCount = cart.groups?.reduce((sum, group) => sum + group.lines.length, 0) || 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">سبد خرید</h1>
          <div className="mt-2 text-sm text-slate-600 dark:text-slate-300"><a href="tel:08346524465" className="font-bold text-violet-600">پشتیبانی فروش</a></div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">قیمت‌ها و نحوه ارسال پس از بررسی پشتیبانی نهایی می‌شود.</p>
        </div>
        <Link to="/market" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-violet-600 dark:border-slate-800 dark:bg-slate-900">
          ادامه خرید
        </Link>
      </div>

      {createdOrder && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <p className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="size-5" /> درخواست خرید {createdOrder.orderNumber} با موفقیت ثبت شد.
          </p>
          <Button type="button" className="text-xs" onClick={() => navigate('/market/orders')}>مشاهده سفارش‌های من</Button>
        </div>
      )}

      {lastOrder && (
        <div className="market-card p-4 mt-4 border border-slate-200 rounded-2xl">
          <div className="text-sm text-slate-600 dark:text-slate-300">آخرین سفارش: {lastOrder.code} — {lastOrder.status === 'PAID' ? 'پرداخت‌شده' : 'در انتظار پرداخت'}</div>
          {lastOrder.status === 'PAID' ? (
            <Button className="mt-2" onClick={() => navigate(`/market/orders/${lastOrder.id}/invoice`)}>دریافت فاکتور رسمی</Button>
          ) : (
            <Button className="mt-2" onClick={() => navigate(`/market/orders/${lastOrder.id}/pay`)}>پرداخت سفارش</Button>
          )}
        </div>
      )}

      {lineCount === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="سبد خرید خالی است"
          description="از فروشگاه محصول به سبد خرید اضافه کنید."
          action={<Link to="/market" className="text-sm font-bold text-violet-600">رفتن به فروشگاه</Link>}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            {cart.groups.map((group, groupIndex) => (
              <section key={group.store?.id || groupIndex} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-bold text-slate-900 dark:text-white">{group.store?.name || 'فروشگاه'}</h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">کد فروشگاه: {group.store?.code || '—'}</p>
                <div className="mt-3 space-y-3">
                  {group.lines.map((line) => (
                    <div key={line.id} className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-100">{line.productName || 'کالا'}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">{line.productCode}</p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="text-xs"
                          disabled={busyLine === line.id}
                          onClick={() => handleRemove(line.id)}
                          aria-label="حذف از سبد"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="size-8 rounded-lg border border-slate-200 font-bold dark:border-slate-700"
                            disabled={busyLine === line.id || line.quantity <= 1}
                            onClick={() => handleQuantity(line.id, line.quantity - 1)}
                          >
                            −
                          </button>
                          <span className="w-10 text-center text-sm font-bold">{line.quantity}</span>
                          <button
                            type="button"
                            className="size-8 rounded-lg border border-slate-200 font-bold dark:border-slate-700"
                            disabled={busyLine === line.id}
                            onClick={() => handleQuantity(line.id, line.quantity + 1)}
                          >
                            +
                          </button>
                        </div>
                        <div className="text-left">
                          <p className="text-sm font-black text-violet-700 dark:text-violet-300">
                            {formatMarketPrice({ amount: line.lineSubtotal, currency: line.currency, verified: true })}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">قیمت واحد: {formatMarketPrice({ amount: line.unitPrice, currency: line.currency, verified: true })}</p>
                        </div>
                      </div>
                      {line.issue && (
                        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          {ISSUE_LABELS[line.issue] || line.issue}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}

            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-bold text-slate-900 dark:text-white">جمع سبد</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">جمع کالاها</dt>
                  <dd className="font-bold text-slate-800 dark:text-slate-100">
                    {formatMarketPrice({ amount: cart.itemsSubtotal, currency: cart.currency, verified: true })}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">مالیات</dt>
                  <dd className="font-bold text-slate-800 dark:text-slate-100">
                    {formatMarketPrice({ amount: cart.taxTotal, currency: cart.currency, verified: true })}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">هزینه ارسال</dt>
                  <dd className="text-xs text-slate-500 dark:text-slate-400">{cart.shippingMessage || 'پس از ثبت سفارش محاسبه می‌شود'}</dd>
                </div>
              </dl>
              {cart.taxNote && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{cart.taxNote}</p>}
            </section>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 self-start rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <h2 className="font-bold text-slate-900 dark:text-white">ثبت درخواست خرید</h2>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">شماره موبایل خریدار</span>
              <input className={inputClass} dir="ltr" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} placeholder="09xxxxxxxxx" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">استان</span>
                <input className={inputClass} value={form.shipProvince} onChange={(e) => setForm((p) => ({ ...p, shipProvince: e.target.value }))} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">شهر</span>
                <input className={inputClass} value={form.shipCity} onChange={(e) => setForm((p) => ({ ...p, shipCity: e.target.value }))} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">نشانی ارسال</span>
              <textarea rows={3} className={inputClass} value={form.shipAddress} onChange={(e) => setForm((p) => ({ ...p, shipAddress: e.target.value }))} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">نام شرکت (اختیاری)</span>
                <input className={inputClass} value={form.companyName} onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">توضیح خریدار (اختیاری)</span>
                <input className={inputClass} value={form.buyerNote} onChange={(e) => setForm((p) => ({ ...p, buyerNote: e.target.value }))} />
              </label>
            </div>

            {terms && (
              <div className="rounded-xl bg-slate-50 p-3 text-xs leading-6 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <p className="font-bold text-slate-700 dark:text-slate-200">{terms.title || 'شرایط معامله'}</p>
                <p className="mt-1">{terms.text}</p>
              </div>
            )}
            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" className="mt-1 size-4 accent-violet-600" checked={form.acceptTerms} onChange={(e) => setForm((p) => ({ ...p, acceptTerms: e.target.checked }))} />
              <span>شرایط معامله را می‌پذیرم.</span>
            </label>

            {orderError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{orderError}</p>}
            <Button type="submit" loading={submitting} disabled={cart.hasIssues} className="w-full">
              ثبت درخواست خرید
            </Button>
            <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
              پس از ثبت، پشتیبانی هزینه ارسال را اعلام می‌کند و سپس دکمه پرداخت در صفحه «سفارش‌های من» فعال می‌شود.
            </p>
          </form>
        </div>
      )}
    </div>
  );
}
