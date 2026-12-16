import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  createOperationId,
  pullAllNotebookEntries,
  pushSyncOperations,
} from '../services/notebook.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate } from '../utils/format.js';

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950';

export default function Notebook() {
  const toast = useToast();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [editing, setEditing] = useState(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const records = await pullAllNotebookEntries();
      setEntries(records);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت یادداشت‌ها از سرور ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setSyncing(true);
    try {
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const startEdit = (entry) => {
    setEditing(entry);
    setTitle(entry.title);
    setBody(entry.body);
    setFormError('');
  };

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setBody('');
    setFormError('');
  };

  const push = async (operation) => {
    const result = await pushSyncOperations([operation]);
    const conflict = result?.conflicts?.find((item) => item.operationId === operation.operationId);
    if (conflict) {
      throw new Error('این یادداشت روی دستگاه یا نسخه دیگری تغییر کرده است. فهرست تازه‌سازی شد؛ لطفاً تغییرات را دوباره اعمال کنید.');
    }
    return result;
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!title.trim() || !body.trim()) {
      setFormError('عنوان و متن یادداشت الزامی است.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await push({
          operationId: createOperationId(),
          moduleName: 'notebook',
          entityType: 'NotebookEntry',
          entityId: editing.entityId,
          operation: 'UPDATE',
          baseVersion: editing.version,
          payload: { entryId: editing.entityId, title: title.trim(), body },
        });
        toast.success('یادداشت به‌روزرسانی شد.');
      } else {
        const entityId = createOperationId();
        await push({
          operationId: createOperationId(),
          moduleName: 'notebook',
          entityType: 'NotebookEntry',
          entityId,
          operation: 'CREATE',
          payload: { entryId: entityId, title: title.trim(), body },
        });
        toast.success('یادداشت ثبت و همگام‌سازی شد.');
      }
      resetForm();
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err, 'ذخیره یادداشت ناموفق بود.'));
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry) => {
    if (!window.confirm('این یادداشت حذف شود؟ این حذف روی سرور ثبت می‌شود.')) return;
    setFormError('');
    try {
      await push({
        operationId: createOperationId(),
        moduleName: 'notebook',
        entityType: 'NotebookEntry',
        entityId: entry.entityId,
        operation: 'DELETE',
        baseVersion: entry.version,
      });
      toast.success('یادداشت حذف شد.');
      if (editing?.entityId === entry.entityId) resetForm();
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'حذف یادداشت ناموفق بود.'));
      await load();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">دفترچه فنی</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            یادداشت‌های مهندسی شما روی سرور و با قرارداد همگام‌سازی <span dir="ltr">/sync</span>. هر یادداشت وب شناسه یکتای خود را دارد و با داده موبایل تداخلی پیدا نمی‌کند.
          </p>
        </div>
        <Button type="button" variant="outline" loading={syncing} onClick={refresh}>
          <RefreshCw className="size-4" /> همگام‌سازی مجدد
        </Button>
      </div>

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <BookOpen className="size-4" /> {editing ? 'ویرایش یادداشت' : 'یادداشت جدید'}
          </h2>
          {editing && (
            <Button type="button" variant="outline" className="text-xs" onClick={resetForm}>انصراف</Button>
          )}
        </div>
        <input className={inputClass} placeholder="عنوان یادداشت" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea rows={6} className={inputClass} placeholder="متن یادداشت مهندسی..." maxLength={100000} value={body} onChange={(e) => setBody(e.target.value)} />
        {formError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{formError}</p>}
        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            <Plus className="size-4" /> {editing ? 'ذخیره تغییرات' : 'ثبت یادداشت'}
          </Button>
        </div>
      </form>

      {loading ? (
        <LoadingState label="در حال دریافت یادداشت‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : entries.length === 0 ? (
        <EmptyState icon={BookOpen} title="هنوز یادداشتی ثبت نشده است" description="اولین یادداشت فنی خود را بنویسید." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {entries.map((entry) => (
            <article key={entry.entityId} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => startEdit(entry)} className="min-w-0 flex-1 text-right">
                  <p className="font-bold text-slate-900 dark:text-white">{entry.title}</p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-slate-600 dark:text-slate-300">{entry.body}</p>
                </button>
                <Button type="button" variant="outline" className="text-xs" onClick={() => handleDelete(entry)} aria-label="حذف یادداشت">
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                {formatJalaliDate(entry.updatedAt)} · نسخه {entry.version}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
