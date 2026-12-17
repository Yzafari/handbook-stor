import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Power, Trash2, Search } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/PageState.jsx';
import {
  adminListServices, adminCreateService, adminUpdateService, adminToggleService, adminDeleteService,
} from '../../services/services.service.js';
import { getErrorMessage } from '../../utils/api.js';

const CATEGORIES = [
  { key: 'government', label: 'خدمات دولت، هویت و حقوقی' },
  { key: 'tenders', label: 'مناقصات و معاملات' },
  { key: 'land', label: 'زمین، املاک و اسناد' },
  { key: 'postal', label: 'خدمات پستی' },
  { key: 'education', label: 'خدمات تحصیلی و دانشگاهی' },
  { key: 'vehicle', label: 'خدمات خودرو و راهور' },
  { key: 'identity', label: 'خدمات هویت و استعلام' },
];

const emptyForm = {
  kind: 'LINK', title: '', description: '', url: '', endpoint: '', category: 'government',
  icon: '', sortOrder: 0, isActive: true, docsUrl: '',
};

export default function Services() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminListServices({ category: category || undefined, status: status || undefined, search: search.trim() || undefined });
      setItems(data);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت سرویس‌ها ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, [category, status, search]);

  useEffect(() => { load(); }, [load]);

  const startCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const startEdit = (item) => {
    setEditing(item);
    setForm({
      kind: item.kind || 'LINK',
      title: item.title || '',
      description: item.description || '',
      url: item.url || '',
      endpoint: item.endpoint || '',
      category: item.category || 'government',
      icon: item.icon || '',
      sortOrder: item.sortOrder ?? 0,
      isActive: item.isActive !== false,
      docsUrl: item.docsUrl || '',
    });
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.category.trim()) {
      toast.error('عنوان و دسته‌بندی الزامی است.');
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, sortOrder: Number(form.sortOrder) || 0 };
      if (editing) {
        await adminUpdateService(editing.id, payload);
        toast.success('سرویس به‌روزرسانی شد.');
      } else {
        await adminCreateService(payload);
        toast.success('سرویس ایجاد شد.');
      }
      setShowForm(false);
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'ذخیره سرویس ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item) => {
    try {
      await adminToggleService(item.id, !item.isActive, '');
      toast.success(item.isActive ? 'سرویس غیرفعال شد.' : 'سرویس فعال شد.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'تغییر وضعیت ناموفق بود.'));
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm('این سرویس حذف شود؟')) return;
    try {
      await adminDeleteService(item.id);
      toast.success('سرویس حذف شد.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'حذف ناموفق بود.'));
    }
  };

  const total = items.length;
  const active = items.filter((i) => i.isActive).length;
  const inactive = total - active;

  return (
    <main dir="rtl" className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">مدیریت لینک‌ها و سرویس‌ها</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">فعال/غیرفعال کردن لینک‌ها و APIها به‌صورت لحظه‌ای از دیتابیس مرکزی.</p>
        </div>
        <Button type="button" onClick={startCreate}><Plus className="size-4" /> افزودن سرویس</Button>
      </header>

      <section className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">کل لینک‌ها</p>
          <p className="mt-1 text-2xl font-black">{total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">فعال</p>
          <p className="mt-1 text-2xl font-black text-emerald-600">{active}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">غیرفعال</p>
          <p className="mt-1 text-2xl font-black text-red-600">{inactive}</p>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجو..." className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pe-10 ps-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950" />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950">
          <option value="">همه دسته‌ها</option>
          {CATEGORIES.map((c) => (<option key={c.key} value={c.key}>{c.label}</option>))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950">
          <option value="">همه وضعیت‌ها</option>
          <option value="active">فعال</option>
          <option value="inactive">غیرفعال</option>
        </select>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-bold">{editing ? 'ویرایش سرویس' : 'سرویس جدید'}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">نوع</span>
              <select className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.kind} onChange={(e) => setForm((p) => ({ ...p, kind: e.target.value }))}>
                <option value="LINK">لینک</option>
                <option value="API">API</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">دسته‌بندی</span>
              <select className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}>
                {CATEGORIES.map((c) => (<option key={c.key} value={c.key}>{c.label}</option>))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-sm font-semibold">عنوان</span>
              <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-sm font-semibold">توضیحات</span>
              <textarea rows={2} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">URL</span>
              <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.url} onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Endpoint (API)</span>
              <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.endpoint} onChange={(e) => setForm((p) => ({ ...p, endpoint: e.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">ترتیب</span>
              <input type="number" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.sortOrder} onChange={(e) => setForm((p) => ({ ...p, sortOrder: e.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Docs URL</span>
              <input className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" value={form.docsUrl} onChange={(e) => setForm((p) => ({ ...p, docsUrl: e.target.value }))} />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))} />
              <span className="text-sm">فعال</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { setShowForm(false); setEditing(null); }}>انصراف</Button>
            <Button type="submit" loading={saving}>ذخیره</Button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState label="در حال دریافت..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <EmptyState icon={Plus} title="سرویسی یافت نشد" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[700px] text-right text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">عنوان</th>
                <th className="px-4 py-3 font-semibold">دسته</th>
                <th className="px-4 py-3 font-semibold">نوع</th>
                <th className="px-4 py-3 font-semibold">وضعیت</th>
                <th className="px-4 py-3 font-semibold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-medium">{item.title}</td>
                  <td className="px-4 py-3 text-xs">{CATEGORIES.find((c) => c.key === item.category)?.label || item.category}</td>
                  <td className="px-4 py-3 text-xs">{item.kind}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${item.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {item.isActive ? 'فعال' : 'غیرفعال'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => startEdit(item)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="ویرایش"><Pencil className="size-4" /></button>
                      <button type="button" onClick={() => handleToggle(item)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="تغییر وضعیت"><Power className="size-4" /></button>
                      <button type="button" onClick={() => handleDelete(item)} className="rounded-lg p-1.5 text-red-500 hover:bg-red-50" aria-label="حذف"><Trash2 className="size-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}