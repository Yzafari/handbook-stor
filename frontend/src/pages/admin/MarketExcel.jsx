import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth.js';
import api, { getErrorMessage } from '../../utils/api.js';
import { formatMarketPrice } from '../Market.jsx';

export default function MarketExcel() {
  const { user } = useAuth();
  const role = String(user?.role || '').toUpperCase();
  const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [password, setPassword] = useState('');

  const loadPreview = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await api.get('/v1/market/admin/excel/preview');
      setPreview(res?.data?.data ?? null);
    } catch (e) {
      setStatus(getErrorMessage(e, 'دریافت داده‌های اکسل ناموفق بود.'));
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  if (!isAdmin) {
    return <div className="text-sm text-rose-600">دسترسی غیرمجاز است.</div>;
  }

  const run = async (fn, okMessage) => {
    setLoading(true);
    setStatus('');
    try {
      await fn();
      setStatus(okMessage);
    } catch (e) {
      setStatus(getErrorMessage(e, 'عملیات انجام نشد.'));
    } finally {
      setLoading(false);
    }
  };

  const download = async () => {
    setStatus('');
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
    } catch (e) {
      setStatus(getErrorMessage(e, 'دریافت فایل اکسل ناموفق بود.'));
    }
  };

  const regenerate = () => run(() => api.post('/v1/market/admin/excel/regenerate'), 'فایل اکسل بازسازی شد.').then(loadPreview);
  const sync = () => run(() => api.post('/v1/market/admin/excel/sync'), 'داده‌های اکسل با فروشگاه همگام شد.').then(loadPreview);
  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    await run(() => api.put('/v1/market/admin/excel', fd), 'فایل اکسل بارگذاری و با فروشگاه همگام شد.');
    await loadPreview();
  };
  const savePassword = async (e) => {
    e.preventDefault();
    if (password.trim().length < 4) {
      setStatus('پسورد باید حداقل ۴ نویسه باشد.');
      return;
    }
    await run(
      () => api.put('/v1/market/admin/settings', { key: 'excel.sheet.password', value: password.trim() }),
      'پسورد محافظت شیت‌ها تغییر کرد.',
    );
    setPassword('');
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">اکسل فروشندگان</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        هر شیت برای یک فروشنده فعال است و ۶ ستون دارد: نام کالا، برند، توضیحات تکمیلی، قیمت، عکس کالا، تعداد موجود.
      </p>
      <div className="flex flex-wrap gap-3">
        <button disabled={loading} onClick={download} className="rounded-xl bg-slate-800 px-4 py-2 text-white">دانلود فایل اکسل</button>
        {isSuperAdmin && (
          <>
            <button disabled={loading} onClick={regenerate} className="rounded-xl bg-violet-600 px-4 py-2 text-white">بازسازی</button>
            <button disabled={loading} onClick={sync} className="rounded-xl bg-emerald-600 px-4 py-2 text-white">همگام‌سازی با فروشگاه</button>
            <label className="cursor-pointer rounded-xl bg-slate-200 px-4 py-2 text-slate-800 dark:bg-slate-700 dark:text-slate-100">
              بارگذاری فایل
              <input type="file" accept=".xlsx" onChange={upload} className="hidden" />
            </label>
          </>
        )}
      </div>
      {status && <p className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">{status}</p>}
      {isSuperAdmin && (
        <form onSubmit={savePassword} className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <label className="min-w-56 flex-1">
            <span className="mb-1 block text-xs font-semibold">پسورد محافظت شیت‌ها (فقط مدیر ارشد)</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="پسورد جدید"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <button type="submit" disabled={loading} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white">تغییر پسورد</button>
        </form>
      )}
      {isSuperAdmin && preview && (
        <div className="space-y-4">
          {(preview.sellers || []).map((seller) => (
            <section key={seller.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-bold">{seller.name} <span className="text-xs text-slate-500">({seller.code})</span></h2>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70">
                    <tr><th className="p-2">نام کالا</th><th className="p-2">برند</th><th className="p-2">توضیحات تکمیلی</th><th className="p-2">قیمت</th><th className="p-2">عکس کالا</th><th className="p-2">تعداد موجود</th></tr>
                  </thead>
                  <tbody>
                    {(seller.products || []).map((p) => (
                      <tr key={p.code} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="p-2 font-semibold">{p.name}</td>
                        <td className="p-2">{p.brand || '—'}</td>
                        <td className="p-2">{p.description || '—'}</td>
                        <td className="p-2 font-bold">{formatMarketPrice({ amount: p.price, currency: 'IRR', verified: true })}</td>
                        <td className="p-2" dir="ltr">{p.image || '—'}</td>
                        <td className="p-2">{p.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}