import { useEffect, useState } from 'react';
import { useToast } from '../../hooks/useToast.js';
import {
  fetchAdminTaxRules,
  createAdminTaxRule,
  deleteAdminTaxRule
} from '../../services/market.service.js';

const MAX_RATE_BP = 10000;
const INITIAL_FORM = { name: '', rateBp: '' };

export default function MarketTaxRules() {
  const toast = useToast();
  const [rules, setRules] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [form, setForm] = useState(INITIAL_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  async function loadRules() {
    setIsLoading(true);
    try {
      const result = await fetchAdminTaxRules();
      setRules(Array.isArray(result) ? result : result?.items ?? []);
    } catch (error) {
      toast.error(error?.message || 'بارگذاری قوانین مالیاتی انجام نشد.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadRules();
  }, []);

  async function handleCreate(event) {
    event.preventDefault();

    const name = form.name.trim();
    const rateBp = Number(form.rateBp);

    if (!name) {
      toast.error('نام قانون مالیاتی الزامی است.');
      return;
    }
    if (form.rateBp === '' || !Number.isInteger(rateBp) || rateBp < 0 || rateBp > MAX_RATE_BP) {
      toast.error(`نرخ باید عددی صحیح بین 0 و ${MAX_RATE_BP} باشد.`);
      return;
    }

    setIsSubmitting(true);
    try {
      await createAdminTaxRule({
        name,
        rateBp,
        validFrom: new Date().toISOString(),
        isActive: true
      });
      toast.success('قانون مالیاتی ایجاد شد.');
      setForm(INITIAL_FORM);
      await loadRules();
    } catch (error) {
      toast.error(error?.message || 'ایجاد قانون مالیاتی انجام نشد.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('این قانون مالیاتی حذف شود؟')) return;

    setDeletingId(id);
    try {
      await deleteAdminTaxRule(id);
      toast.success('قانون مالیاتی حذف شد.');
      await loadRules();
    } catch (error) {
      toast.error(error?.message || 'حذف قانون مالیاتی انجام نشد.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div dir="rtl" className="space-y-6 p-6">
      <h1 className="text-2xl font-bold text-gray-800">قوانین مالیات</h1>

      <form
        onSubmit={handleCreate}
        className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-4 shadow"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm text-gray-600">نام</span>
          <input
            type="text"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            className="rounded-md border border-gray-300 px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-gray-600">نرخ (واحد پایه درصد)</span>
          <input
            type="number"
            min="0"
            max={MAX_RATE_BP}
            step="1"
            value={form.rateBp}
            onChange={(event) => setForm({ ...form, rateBp: event.target.value })}
            className="rounded-md border border-gray-300 px-3 py-2"
          />
        </label>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          افزودن قانون
        </button>
      </form>

      <div className="overflow-x-auto rounded-lg bg-white shadow">
        {isLoading ? (
          <p className="p-6 text-center text-gray-500">در حال بارگذاری...</p>
        ) : rules.length === 0 ? (
          <p className="p-6 text-center text-gray-500">قانون مالیاتی یافت نشد.</p>
        ) : (
          <table className="min-w-full text-right text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                <th className="px-4 py-3 font-medium">نام</th>
                <th className="px-4 py-3 font-medium">نرخ (BP)</th>
                <th className="px-4 py-3 font-medium">وضعیت</th>
                <th className="px-4 py-3 font-medium">تاریخ ایجاد</th>
                <th className="px-4 py-3 font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rules.map((rule) => (
                <tr key={rule.id}>
                  <td className="px-4 py-3">{rule.name}</td>
                  <td className="px-4 py-3">{rule.rateBp}</td>
                  <td className="px-4 py-3">{rule.isActive ? 'فعال' : 'غیرفعال'}</td>
                  <td className="px-4 py-3">
                    {rule.createdAt ? new Date(rule.createdAt).toLocaleDateString('fa-IR') : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleDelete(rule.id)}
                      disabled={deletingId === rule.id}
                      className="rounded-md bg-red-600 px-3 py-1 text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
