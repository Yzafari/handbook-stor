import { useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import {
  fetchAdminCompanySettings,
  updateAdminCompanySettings
} from '../../services/market.service.js';

const EMPTY = {
  companyName: '', address: '', phone: '', email: '', website: '',
  nationalId: '', economicCode: '', supportPhone: '', vatRate: 0, defaultTerms: ''
};

export default function SettingsCompany() {
  const { user } = useAuth();
  const toast = useToast();
  const isSuperAdmin = String(user?.role || '').toUpperCase() === 'SUPER_ADMIN';
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAdminCompanySettings()
      .then((data) => { if (active) setForm({ ...EMPTY, ...(data || {}) }); })
      .catch(() => { if (active) setError('خطا در بارگذاری تنظیمات شرکت.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save() {
    setError(''); setSaved(false);
    if (!form.companyName?.trim()) { setError('نام شرکت الزامی است.'); return; }
    const vatRate = Number(form.vatRate);
    if (!Number.isInteger(vatRate) || vatRate < 0 || vatRate > 25) { setError('نرخ مالیات باید بین ۰ تا ۲۵ باشد.'); return; }
    setSaving(true);
    try {
      await updateAdminCompanySettings({ ...form, vatRate });
      setSaved(true);
      toast.success('تنظیمات ذخیره شد.');
    } catch (e) {
      setError(e?.message || 'خطا در ذخیره تنظیمات');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-6 text-right" dir="rtl">در حال بارگذاری...</div>;
  if (!form) return <div className="p-6 text-right" dir="rtl">تنظیمات یافت نشد.</div>;

  const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-4" dir="rtl">
      <h1 className="text-white text-xl font-bold">تنظیمات شرکت</h1>
      {error && <div className="text-rose-400">{error}</div>}
      {saved && <div className="text-emerald-400">تنظیمات ذخیره شد.</div>}
      <input className={inputClass} disabled={!isSuperAdmin} value={form.companyName || ''} onChange={e => setForm({...form, companyName: e.target.value})} placeholder="نام شرکت" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.address || ''} onChange={e => setForm({...form, address: e.target.value})} placeholder="آدرس" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.phone || ''} onChange={e => setForm({...form, phone: e.target.value})} placeholder="تلفن" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.email || ''} onChange={e => setForm({...form, email: e.target.value})} placeholder="ایمیل" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.website || ''} onChange={e => setForm({...form, website: e.target.value})} placeholder="وب‌سایت" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.nationalId || ''} onChange={e => setForm({...form, nationalId: e.target.value})} placeholder="شناسه ملی" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.economicCode || ''} onChange={e => setForm({...form, economicCode: e.target.value})} placeholder="کد اقتصادی" />
      <input className={inputClass} disabled={!isSuperAdmin} value={form.supportPhone || ''} onChange={e => setForm({...form, supportPhone: e.target.value})} placeholder="شماره پشتیبانی" />
      <input className={inputClass} type="number" disabled={!isSuperAdmin} value={form.vatRate ?? 0} onChange={e => setForm({...form, vatRate: e.target.value})} placeholder="نرخ مالیات (٪)" />
      <textarea className={inputClass} rows={6} disabled={!isSuperAdmin} value={form.defaultTerms || ''} onChange={e => setForm({...form, defaultTerms: e.target.value})} placeholder="متن تعهدات پیش‌فرض" />
      {isSuperAdmin && <button onClick={save} disabled={saving} className="rounded-xl bg-violet-600 px-4 py-2 text-white">{saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}</button>}
    </div>
  );
}