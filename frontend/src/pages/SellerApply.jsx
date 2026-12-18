import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, Store, Upload } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  getMyStoreApplications,
  isStoreApplicationBlocking,
  submitStoreApplication,
  uploadStoreApplicationDocument,
} from '../services/market-buyer.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate } from '../utils/format.js';

const STATUS_LABELS = {
  PENDING: 'در انتظار بررسی',
  UNDER_REVIEW: 'در حال بررسی',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
  SUSPENDED: 'معلق',
  RESTRICTED: 'محدود',
  CLOSED: 'بسته',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

const EMPTY_FORM = {
  name: '',
  managerName: '',
  phone: '',
  province: '',
  city: '',
  address: '',
  description: '',
  licenseNumber: '',
};

export default function SellerApply() {
  const toast = useToast();
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [documents, setDocuments] = useState([]);
  const [docTitle, setDocTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const items = await getMyStoreApplications();
      setApps(items);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت وضعیت درخواست فروشگاه ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (documents.length >= 5) {
      toast.error('حداکثر ۵ مدرک قابل بارگذاری است.');
      return;
    }
    setUploading(true);
    try {
      const result = await uploadStoreApplicationDocument(file);
      if (!result?.path) throw new Error('مسیر فایل از سرور دریافت نشد.');
      setDocuments((current) => [...current, { title: docTitle.trim() || file.name, url: result.path }]);
      setDocTitle('');
      toast.success('مدرک بارگذاری شد.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'بارگذاری مدرک ناموفق بود.'));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (form.name.trim().length < 2) return setFormError('نام فروشگاه باید حداقل ۲ نویسه باشد.');
    if (form.managerName.trim().length < 2) return setFormError('نام مدیر الزامی است.');
    if (!/^[0-9+\-\s]{7,20}$/.test(form.phone.trim())) return setFormError('شماره تماس معتبر وارد کنید.');
    if (form.province.trim().length < 2 || form.city.trim().length < 2) return setFormError('استان و شهر الزامی است.');
    if (form.address.trim().length < 5) return setFormError('نشانی باید حداقل ۵ نویسه باشد.');
    setSaving(true);
    try {
      await submitStoreApplication({
        name: form.name.trim(),
        managerName: form.managerName.trim(),
        phone: form.phone.trim(),
        province: form.province.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
        description: form.description.trim() || undefined,
        licenseNumber: form.licenseNumber.trim() || undefined,
        documents: documents.length > 0 ? documents : undefined,
      });
      toast.success('درخواست فروشگاه ثبت شد.');
      setForm(EMPTY_FORM);
      setDocuments([]);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err, 'ثبت درخواست فروشگاه ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  const blocking = isStoreApplicationBlocking(apps);
  const canApply = !blocking;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">فروشگاه من و درخواست فروشندگی</h1>
        <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          <span>تماس با پشتیبانی: 08346524465</span>
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">وضعیت درخواست فروشگاه و مدیریت فایل محصولات و سفارش‌های فروشنده.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link to="/store" className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <FileSpreadsheet className="mt-0.5 size-5 text-emerald-600" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">فایل محصولات فروشگاه</p>
            <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">دریافت فایل اکسل، بارگذاری محصولات و مشاهده تاریخچه ایمپورت.</p>
          </div>
        </Link>
        <Link to="/seller/orders" className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <Store className="mt-0.5 size-5 text-violet-600" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">سفارش‌های فروشنده</p>
            <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">مشاهده سفارش‌های فروشگاه و ثبت کد رهگیری ارسال.</p>
          </div>
        </Link>
      </div>

      {loading ? (
        <LoadingState label="در حال دریافت درخواست‌های فروشگاه..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          {apps.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-bold text-slate-900 dark:text-white">درخواست‌های من</h2>
              <div className="mt-3 space-y-3">
                {apps.map((app) => (
                  <div key={app.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-800 dark:text-slate-100">{app.name}</p>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {STATUS_LABELS[app.status] || app.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      کد: {app.code || '—'} · {formatJalaliDate(app.createdAt)}
                    </p>
                    {app.reviewNote && (
                      <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs leading-5 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        پیام بررسی: {app.reviewNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {!canApply ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              برای حساب شما درخواست فروشگاه فعال یا در حال بررسی وجود دارد؛ امکان ثبت درخواست جدید نیست.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-bold text-slate-900 dark:text-white">ثبت درخواست فروشگاه</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نام فروشگاه</span>
                  <input className={inputClass} value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نام مدیر</span>
                  <input className={inputClass} value={form.managerName} onChange={(e) => setForm((p) => ({ ...p, managerName: e.target.value }))} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">شماره تماس</span>
                  <input className={inputClass} dir="ltr" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">شماره مجوز (اختیاری)</span>
                  <input className={inputClass} value={form.licenseNumber} onChange={(e) => setForm((p) => ({ ...p, licenseNumber: e.target.value }))} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">استان</span>
                  <input className={inputClass} value={form.province} onChange={(e) => setForm((p) => ({ ...p, province: e.target.value }))} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">شهر</span>
                  <input className={inputClass} value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نشانی</span>
                <textarea rows={2} className={inputClass} value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">توضیحات (اختیاری)</span>
                <textarea rows={3} className={inputClass} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
              </label>

              <div className="rounded-xl border border-dashed border-slate-300 p-4 dark:border-slate-700">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">مدارک (اختیاری، حداکثر ۵ فایل JPG/PNG/PDF تا ۵ مگابایت)</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input className={inputClass} placeholder="عنوان مدرک" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    <Upload className="size-4" /> {uploading ? 'در حال بارگذاری...' : 'انتخاب و بارگذاری فایل'}
                    <input type="file" accept="image/jpeg,image/png,application/pdf" className="hidden" disabled={uploading} onChange={handleUpload} />
                  </label>
                </div>
                {documents.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {documents.map((doc, index) => (
                      <li key={`${doc.url}-${index}`} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                        <span className="truncate text-slate-700 dark:text-slate-200">{doc.title}</span>
                        <button type="button" className="text-red-600 dark:text-red-300" onClick={() => setDocuments((current) => current.filter((_, i) => i !== index))}>
                          حذف
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {formError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{formError}</p>}
              <div className="flex justify-end">
                <Button type="submit" loading={saving}>ثبت درخواست</Button>
              </div>
            </form>
          )}

          {apps.length === 0 && !canApply && <EmptyState title="درخواستی ثبت نشده است" />}
        </>
      )}
    </div>
  );
}
