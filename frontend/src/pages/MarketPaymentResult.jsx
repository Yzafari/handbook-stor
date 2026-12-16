import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';

import { useAuth } from '../hooks/useAuth.js';
import { getMyOrder } from '../services/market-buyer.service.js';
import { formatMarketPrice } from './Market.jsx';

export default function MarketPaymentResult() {
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isLoading } = useAuth();
  const status = searchParams.get('status');
  const orderId = searchParams.get('orderId');
  const refId = searchParams.get('refId');

  const [order, setOrder] = useState(null);
  const [orderError, setOrderError] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !orderId) return undefined;
    let active = true;
    getMyOrder(orderId)
      .then((data) => {
        if (active) setOrder(data);
      })
      .catch(() => {
        if (active) setOrderError('جزئیات این سفارش قابل دریافت نیست. از صفحه سفارش‌های من وضعیت را بررسی کنید.');
      });
    return () => {
      active = false;
    };
  }, [isLoading, isAuthenticated, orderId]);

  const success = status === 'success';
  const review = status === 'review';

  return (
    <div dir="rtl" className="mx-auto w-full max-w-2xl px-4 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {success ? (
          <CheckCircle2 className="mx-auto size-16 text-emerald-500" />
        ) : review ? (
          <Clock className="mx-auto size-16 text-amber-500" />
        ) : (
          <XCircle className="mx-auto size-16 text-red-500" />
        )}

        <h1 className="mt-4 text-2xl font-black text-slate-900 dark:text-white">
          {success ? 'پرداخت سفارش موفق بود' : review ? 'پرداخت در حال بررسی است' : 'پرداخت سفارش ناموفق بود'}
        </h1>
        <p className="mt-2 text-sm leading-7 text-slate-500 dark:text-slate-400">
          {success
            ? 'پرداخت شما تأیید شد و سفارش وارد مراحل آماده‌سازی و ارسال شد.'
            : review
              ? 'مبلغ پرداخت شده اما وضعیت سفارش باید توسط پشتیبانی بررسی شود. مبلغ شما محفوظ است.'
              : 'پرداخت انجام نشد یا لغو شد. در صورت کسر مبلغ، طی ۷۲ ساعت آینده به حساب شما بازمی‌گردد.'}
        </p>

        <dl className="mt-6 space-y-2 rounded-xl bg-slate-50 p-4 text-right text-sm dark:bg-slate-800/60">
          {orderId && (
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">شناسه سفارش</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-100" dir="ltr">{orderId}</dd>
            </div>
          )}
          {refId && (
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500 dark:text-slate-400">شماره پیگیری درگاه</dt>
              <dd className="font-semibold text-slate-800 dark:text-slate-100" dir="ltr">{refId}</dd>
            </div>
          )}
          {order && (
            <>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">شماره سفارش</dt>
                <dd className="font-semibold text-slate-800 dark:text-slate-100" dir="ltr">{order.orderNumber}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">مبلغ سفارش</dt>
                <dd className="font-semibold text-slate-800 dark:text-slate-100">
                  {formatMarketPrice({ amount: order.grandTotal, currency: order.currency, verified: true })}
                </dd>
              </div>
            </>
          )}
        </dl>

        {orderError && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{orderError}</p>}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/market/orders" className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-700">
            سفارش‌های من
          </Link>
          <Link to="/market" className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            بازگشت به فروشگاه
          </Link>
          <Link to="/dashboard" className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            داشبورد
          </Link>
        </div>
      </div>
    </div>
  );
}
