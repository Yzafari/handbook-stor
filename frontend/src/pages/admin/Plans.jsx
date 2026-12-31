import { useCallback, useEffect, useState } from 'react';
import { CreditCard, RefreshCw, Save } from 'lucide-react';
import { fetchAdminPlans, updateAdminPlan } from '../../services/admin.service.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatToman, toPersianDigits } from '../../utils/format.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../../components/ui/Button.jsx';

/** SUPER_ADMIN only: edit plan prices (1-month, 6-month, 1-year). */
export default function Plans() {
  const { hasRole } = useAuth();
  const isSuperAdmin = hasRole('SUPER_ADMIN');
  const toast = useToast();
  const [plans, setPlans] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');

  const load = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoading(true);
    try {
      const items = await fetchAdminPlans();
      const list = Array.isArray(items) ? items : [];
      setPlans(list);
      setDrafts(Object.fromEntries(list.map((plan) => [plan.id, String(plan.price ?? '')])));
    } catch (error) {
      toast.error(getErrorMessage(error, 'دریافت پلن‌ها انجام نشد.'));
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, toast]);

  useEffect(() => { load(); }, [load]);

  const save = async (plan) => {
    const price = Number(drafts[plan.id]);
    if (!Number.isInteger(price) || price <= 0) {
      toast.warning('مبلغ پلن باید عدد صحیح مثبت باشد.');
      return;
    }
    setSavingId(plan.id);
    try {
      await updateAdminPlan(plan.id, { price });
      toast.success('مبلغ پلن ذخیره شد.');
      await load();
    } catch (error) {
      toast.error(getErrorMessage(error, 'ذخیره مبلغ پلن انجام نشد.'));
    } finally {
      setSavingId('');
    }
  };

  if (!isSuperAdmin) {
    return (
      <main dir="rtl" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        ویرایش مبالغ پلن‌ها فقط برای مدیر ارشد در دسترس است.
      </main>
    );
  }

  return (
    <main dir="rtl" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            <CreditCard className="size-6" /> مبالغ پلن‌های اشتراک
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            مبلغ هر پلن (یک‌ماهه، شش‌ماهه، یک‌ساله) را تغییر دهید. مبلغ جدید در فروشگاه موبایل و وب اعمال می‌شود.
          </p>
        </div>
        <Button variant="outline" loading={loading} onClick={load}>
          <RefreshCw className="size-4" /> بروزرسانی
        </Button>
      </header>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="h-40 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          پلنی ثبت نشده است.
        </p>
      ) : (
        <section className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <div key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="font-bold text-slate-900 dark:text-white">{plan.name}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                مدت: {toPersianDigits(plan.durationDays)} روز
              </p>
              <p className="mt-3 text-sm font-semibold text-violet-700 dark:text-violet-300">
                مبلغ فعلی: {formatToman(plan.price)}
              </p>
              <label className="mt-4 block text-xs text-slate-500">
                مبلغ جدید (تومان)
                <input
                  type="number"
                  min="1"
                  step="1000"
                  dir="ltr"
                  value={drafts[plan.id] ?? ''}
                  onChange={(event) => setDrafts((current) => ({ ...current, [plan.id]: event.target.value }))}
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <Button
                variant="primary"
                className="mt-3 w-full justify-center"
                loading={savingId === plan.id}
                disabled={savingId !== ''}
                onClick={() => save(plan)}
              >
                <Save className="size-4" /> ذخیره مبلغ
              </Button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
