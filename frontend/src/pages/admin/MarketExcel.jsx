import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth.js';
import api, { getErrorMessage } from '../../utils/api.js';

export default function MarketExcel() {
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  if (user?.role !== 'SUPER_ADMIN') {
    return <div className="text-sm text-rose-600">دسترسی فقط برای مدیر ارشد است.</div>;
  }

  const run = async (fn) => {
    setLoading(true);
    setStatus('');
    try {
      const res = await fn();
      setStatus(JSON.stringify(res?.data?.data ?? res?.data ?? 'OK'));
    } catch (e) {
      setStatus(getErrorMessage(e, 'خطا'));
    } finally {
      setLoading(false);
    }
  };

  const regenerate = () => run(() => api.post('/market/admin/excel/regenerate'));
  const sync = () => run(() => api.post('/market/admin/excel/sync'));
  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    await run(() => api.put('/market/admin/excel', fd));
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black">ویرایشگر اکسل فروشندگان</h1>
      <div className="flex gap-3">
        <button disabled={loading} onClick={regenerate} className="rounded-xl bg-violet-600 px-4 py-2 text-white">بازسازی</button>
        <button disabled={loading} onClick={sync} className="rounded-xl bg-emerald-600 px-4 py-2 text-white">همگام‌سازی با فروشگاه</button>
        <label className="rounded-xl bg-slate-200 px-4 py-2 cursor-pointer">
          بارگذاری فایل
          <input type="file" accept=".xlsx" onChange={upload} className="hidden" />
        </label>
      </div>
      {status && <pre className="rounded-xl bg-slate-100 p-3 text-xs">{status}</pre>}
    </div>
  );
}