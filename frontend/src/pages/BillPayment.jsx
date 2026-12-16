import { useMemo, useState } from 'react';
import { CreditCard, ExternalLink, Info, Receipt } from 'lucide-react';

const DEFAULT_TIERS = [
  { upTo: 100, label: 'پله اول (۰ تا ۱۰۰)', rate: '500' },
  { upTo: 200, label: 'پله دوم (۱۰۱ تا ۲۰۰)', rate: '1200' },
  { upTo: 300, label: 'پله سوم (۲۰۱ تا ۳۰۰)', rate: '2200' },
  { upTo: Number.POSITIVE_INFINITY, label: 'پله چهارم (بیش از ۳۰۰)', rate: '3200' },
];

const PAYMENT_STEPS = [
  'شماره اشتراک (۱۳ رقمی) را از روی قبض یا اپلیکیشن شرکت توزیع بردارید.',
  'مبلغ قابل پرداخت را با همین محاسبه تقریبی مقایسه کنید؛ مبلغ قطعی روی قبض رسمی است.',
  'پرداخت را فقط از درگاه بانکی یا اپلیکیشن رسمی شرکت توزیع انجام دهید.',
  'رسید پرداخت را تا تسویه قبض نگه دارید و در صورت کسر نشدن، کد رهگیری را پیگیری کنید.',
];

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 text-left';

function formatNumber(value) {
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(value);
}
function formatMoney(value) {
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(Math.round(value));
}

export default function BillPayment() {
  const [consumption, setConsumption] = useState('250');
  const [tiers, setTiers] = useState(DEFAULT_TIERS);
  const [fixedFee, setFixedFee] = useState('45000');
  const [taxPercent, setTaxPercent] = useState('10');

  const result = useMemo(() => {
    const total = Number(consumption.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(total) || total < 0) return null;
    let previous = 0;
    const rows = tiers.map((tier) => {
      const span = Math.max(0, Math.min(total, tier.upTo) - previous);
      previous = tier.upTo;
      const rate = Number(tier.rate) || 0;
      return { label: tier.label, kwh: span, rate, cost: span * rate };
    });
    const energy = rows.reduce((sum, row) => sum + row.cost, 0);
    const fixed = Number(fixedFee) || 0;
    const tax = ((energy + fixed) * (Number(taxPercent) || 0)) / 100;
    return { rows, energy, fixed, tax, payable: energy + fixed + tax };
  }, [consumption, tiers, fixedFee, taxPercent]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">محاسبه و پرداخت قبض</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">برآورد پله‌ای هزینه برق و راهنمای پرداخت.</p>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
        <Info className="mt-0.5 size-5 shrink-0" />
        <p>
          این ابزار فقط <strong>محاسبه تقریبی</strong> است و پرداخت واقعی قبض نیست. درگاه بانکی جدیدی در این صفحه وجود ندارد. نرخ‌های پیش‌فرض نمونه‌اند؛ نرخ رسمی سال را از بخشنامه شرکت توزیع وارد کنید. مبلغ نهایی همیشه مبلغ قبض رسمی است.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <CreditCard className="size-5 text-violet-600" /> مراحل پرداخت
        </h2>
        <ol className="mt-3 space-y-2">
          {PAYMENT_STEPS.map((step, index) => (
            <li key={step} className="text-sm leading-6 text-slate-600 dark:text-slate-300">
              {index + 1}. {step}
            </li>
          ))}
        </ol>
        <a
          href="https://bargheman.com/bill-inquiry-without-id"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
        >
          <ExternalLink className="size-4" /> استعلام و پرداخت آنلاین قبض برق
        </a>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">مصرف ماه (کیلووات‌ساعت)</span>
            <input className={inputClass} value={consumption} onChange={(e) => setConsumption(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">آبونمان ثابت (تومان)</span>
            <input className={inputClass} value={fixedFee} onChange={(e) => setFixedFee(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">مالیات و عوارض (٪)</span>
            <input className={inputClass} value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} />
          </label>
        </div>

        <p className="mt-5 mb-2 text-sm font-bold text-slate-700 dark:text-slate-200">نرخ هر پله (تومان بر کیلووات‌ساعت)</p>
        <div className="space-y-2">
          {tiers.map((tier, index) => (
            <div key={tier.label} className="flex flex-wrap items-center gap-3">
              <span className="flex-1 text-xs text-slate-600 dark:text-slate-300">{tier.label}</span>
              <input
                className="w-32 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left text-sm dark:border-slate-700 dark:bg-slate-950"
                value={tier.rate}
                onChange={(e) => setTiers((current) => current.map((row, i) => (i === index ? { ...row, rate: e.target.value } : row)))}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <Receipt className="size-5 text-violet-600" /> برآورد هزینه
        </h2>
        {!result ? (
          <p className="mt-3 text-sm text-red-600 dark:text-red-300">مقدار مصرف معتبر نیست.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {result.rows.filter((row) => row.kwh > 0).map((row) => (
              <div key={row.label} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-slate-500 dark:text-slate-400">{row.label} · {formatNumber(row.kwh)} kWh</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">{formatMoney(row.cost)} تومان</span>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">آبونمان + مالیات</span>
              <span className="font-semibold text-slate-800 dark:text-slate-100">{formatMoney(result.fixed + result.tax)} تومان</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="font-bold text-slate-900 dark:text-white">مبلغ تقریبی قابل پرداخت</span>
              <span className="text-lg font-black text-violet-700 dark:text-violet-300">{formatMoney(result.payable)} تومان</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
