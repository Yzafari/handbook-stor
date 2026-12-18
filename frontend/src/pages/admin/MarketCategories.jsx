import { useEffect, useState } from 'react';
import { CheckCircle2, FolderTree, Pencil, Save, Trash2, X, XCircle } from 'lucide-react';
import { useToast } from '../../hooks/useToast.js';
import Button from '../../components/ui/Button';
import {
  fetchAdminCategories,
  createAdminCategory,
  updateAdminCategory,
  deleteAdminCategory
} from '../../services/market.service.js';

const EMPTY_FORM = {
  name: '',
  slug: '',
  parentId: '',
  sortOrder: 0
};

const INPUT_CLASS =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

export default function MarketCategories() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadCategories = async () => {
    setLoading(true);
    try {
      const items = await fetchAdminCategories();
      setCategories(Array.isArray(items) ? items : []);
    } catch (error) {
      toast.error(error?.message || 'بارگذاری دسته‌بندی‌ها انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categoryNameById = (id) =>
    categories.find((category) => category.id === id)?.name || '—';

  const parentOptions = categories.filter(
    (category) => category.id !== editingId && category.isActive
  );

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleEdit = (category) => {
    setEditingId(category.id);
    setForm({
      name: category.name ?? '',
      slug: category.slug ?? '',
      parentId: category.parentId ?? '',
      sortOrder: category.sortOrder ?? 0
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim() || undefined,
      parentId: form.parentId || null,
      sortOrder: Number(form.sortOrder) || 0
    };

    if (!payload.name) {
      toast.error('نام دسته‌بندی الزامی است.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateAdminCategory(editingId, payload);
        toast.success('دسته‌بندی به‌روزرسانی شد.');
      } else {
        await createAdminCategory(payload);
        toast.success('دسته‌بندی ایجاد شد.');
      }
      resetForm();
      await loadCategories();
    } catch (error) {
      toast.error(error?.message || 'ذخیره دسته‌بندی انجام نشد.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (category) => {
    if (saving) return;
    if (!window.confirm(`دسته‌بندی «${category.name}» حذف شود؟`)) return;

    setSaving(true);
    try {
      await deleteAdminCategory(category.id);
      toast.success('دسته‌بندی حذف شد.');
      if (editingId === category.id) resetForm();
      await loadCategories();
    } catch (error) {
      toast.error(error?.message || 'حذف دسته‌بندی انجام نشد.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (category) => {
    if (saving) return;

    const nextActive = !category.isActive;

    setSaving(true);
    try {
      await updateAdminCategory(category.id, { isActive: nextActive });

      // Verify the change was actually persisted by the server.
      const refreshed = await fetchAdminCategories();
      const items = Array.isArray(refreshed) ? refreshed : [];
      const saved = items.find((item) => item.id === category.id);

      if (!saved || Boolean(saved.isActive) !== nextActive) {
        throw new Error('تغییر وضعیت دسته‌بندی در سرور ذخیره نشد.');
      }

      setCategories(items);
      toast.success(nextActive ? 'دسته‌بندی فعال شد.' : 'دسته‌بندی غیرفعال شد.');
    } catch (error) {
      toast.error(error?.message || 'تغییر وضعیت دسته‌بندی انجام نشد.');
      await loadCategories();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <FolderTree className="size-6 text-violet-600 dark:text-violet-300" aria-hidden="true" />
        <h1 className="text-xl font-black text-slate-900 dark:text-white">
          دسته‌بندی‌های فروشگاه
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-4"
      >
        <div className="md:col-span-2">
          <label htmlFor="category-name" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
            نام
          </label>
          <input
            id="category-name"
            name="name"
            type="text"
            value={form.name}
            onChange={handleChange}
            maxLength={120}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="category-slug" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
            اسلاگ
          </label>
          <input
            id="category-slug"
            name="slug"
            type="text"
            value={form.slug}
            onChange={handleChange}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="category-parent" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
            دسته‌بندی والد
          </label>
          <select
            id="category-parent"
            name="parentId"
            value={form.parentId}
            onChange={handleChange}
            className={INPUT_CLASS}
          >
            <option value="">بدون والد</option>
            {parentOptions.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="category-sort" className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
            ترتیب نمایش
          </label>
          <input
            id="category-sort"
            name="sortOrder"
            type="number"
            min={0}
            step={1}
            value={form.sortOrder}
            onChange={handleChange}
            className={INPUT_CLASS}
          />
        </div>

        <div className="flex items-center gap-2 md:col-span-4">
          <Button type="submit" loading={saving}>
            <Save className="size-4" />
            {editingId ? 'ذخیره تغییرات' : 'افزودن دسته‌بندی'}
          </Button>
          {editingId && (
            <Button type="button" variant="secondary" onClick={resetForm} disabled={saving}>
              <X className="size-4" />
              انصراف
            </Button>
          )}
        </div>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="min-w-full text-right text-sm">
          <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            <tr>
              <th className="px-4 py-3 font-semibold">نام</th>
              <th className="px-4 py-3 font-semibold">اسلاگ</th>
              <th className="px-4 py-3 font-semibold">والد</th>
              <th className="px-4 py-3 font-semibold">ترتیب</th>
              <th className="px-4 py-3 font-semibold">وضعیت</th>
              <th className="px-4 py-3 font-semibold">عملیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  در حال بارگذاری...
                </td>
              </tr>
            )}

            {!loading && categories.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  دسته‌بندی‌ای ثبت نشده است.
                </td>
              </tr>
            )}

            {!loading &&
              categories.map((category) => (
                <tr
                  key={category.id}
                  className={[
                    editingId === category.id ? 'bg-violet-50 dark:bg-violet-950/30' : '',
                    category.isActive ? '' : 'opacity-50'
                  ].join(' ')}
                >
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                    {category.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {category.slug}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {category.parentId ? categoryNameById(category.parentId) : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {category.sortOrder}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(category)}
                      disabled={saving}
                      aria-pressed={Boolean(category.isActive)}
                      className={
                        category.isActive
                          ? 'inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-200 disabled:opacity-50 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900'
                          : 'inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700 hover:bg-rose-200 disabled:opacity-50 dark:bg-rose-950 dark:text-rose-300 dark:hover:bg-rose-900'
                      }
                    >
                      {category.isActive ? (
                        <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                      ) : (
                        <XCircle className="size-4 text-rose-600 dark:text-rose-300" aria-hidden="true" />
                      )}
                      {category.isActive ? 'فعال' : 'غیرفعال'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEdit(category)}
                        disabled={saving}
                        aria-label={`ویرایش ${category.name}`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(category)}
                        disabled={saving}
                        aria-label={`حذف ${category.name}`}
                        className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
