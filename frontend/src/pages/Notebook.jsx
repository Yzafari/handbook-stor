import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  CheckSquare,
  Download,
  FileText,
  Image as ImageIcon,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import NotebookEditor from '../features/notebook/NotebookEditor.jsx';
import { CATEGORY_BADGE_CLASS, NOTEBOOK_CATEGORIES, getCategory } from '../features/notebook/categories.js';
import { buildNotebookHtml, printNotebookHtml } from '../features/notebook/notebookPdf.js';
import {
  deleteNotebookEntry,
  loadNotebookEntries,
  saveNotebookEntry,
  uploadNotebookAttachment,
} from '../services/notebook.service.js';
import { listProjects } from '../services/projects.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate } from '../utils/format.js';

const DATE_FILTERS = [
  { value: 'ALL', label: 'همه تاریخ‌ها' },
  { value: 'TODAY', label: 'امروز' },
  { value: 'WEEK', label: '۷ روز گذشته' },
  { value: 'MONTH', label: '۳۰ روز گذشته' },
];

const SORT_OPTIONS = [
  { value: 'updated_desc', label: 'آخرین ویرایش (جدیدترین)' },
  { value: 'updated_asc', label: 'آخرین ویرایش (قدیمی‌ترین)' },
  { value: 'created_desc', label: 'تاریخ ثبت (جدیدترین)' },
  { value: 'created_asc', label: 'تاریخ ثبت (قدیمی‌ترین)' },
];

const fieldClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function isImage(item) {
  return item.kind === 'image' || item.mimeType?.startsWith('image/');
}

function syncChip(entry) {
  if (entry.syncStatus === 'pending') {
    return { label: 'در انتظار همگام‌سازی سرور', className: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' };
  }
  if (entry.syncStatus === 'conflict') {
    return { label: 'تعارض همگام‌سازی', className: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' };
  }
  if (entry.syncStatus === 'synced') {
    return { label: 'همگام با سرور', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' };
  }
  return { label: 'ذخیره محلی', className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' };
}

export default function Notebook() {
  const toast = useToast();
  const [entries, setEntries] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('updated_desc');
  const [selectedIds, setSelectedIds] = useState([]);
  const [viewerEntry, setViewerEntry] = useState(null);
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await loadNotebookEntries();
      setEntries(result.entries);
      setOffline(result.offline);
      setPendingCount(result.pendingCount || 0);
      if (result.offline && result.error && !result.entries.length) {
        setError(getErrorMessage(result.error, 'دریافت یادداشت‌ها از سرور ناموفق بود.'));
      }
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت یادداشت‌ها از سرور ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let active = true;
    listProjects({ limit: 50 })
      .then((data) => { if (active) setProjects(data.items || []); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onOnline = () => { void load(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [load]);

  // Keep the open viewer entry in sync after a refresh.
  useEffect(() => {
    if (!viewerEntry) return;
    const fresh = entries.find((item) => item.entityId === viewerEntry.entityId);
    if (fresh && fresh !== viewerEntry) setViewerEntry(fresh);
    if (!fresh) setViewerEntry(null);
  }, [entries, viewerEntry]);

  const refresh = async () => {
    setSyncing(true);
    try {
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const filteredEntries = useMemo(() => {
    const term = search.trim().toLowerCase();
    const now = Date.now();
    const limits = { TODAY: 24 * 60 * 60 * 1000, WEEK: 7 * 24 * 60 * 60 * 1000, MONTH: 30 * 24 * 60 * 60 * 1000 };
    const filtered = entries.filter((entry) => {
      if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) return false;
      if (term) {
        const haystack = `${entry.title}\n${entry.body}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (dateFilter !== 'ALL') {
        const stamp = new Date(entry.updatedAt || entry.createdAt).getTime();
        if (!Number.isFinite(stamp) || now - stamp > limits[dateFilter]) return false;
      }
      return true;
    });
    const compare = (a, b) => {
      if (sortBy.startsWith('created')) return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      return new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime();
    };
    const sorted = [...filtered].sort(compare);
    if (sortBy.endsWith('desc')) sorted.reverse();
    return sorted;
  }, [entries, search, categoryFilter, dateFilter, sortBy]);

  const pinnedEntries = filteredEntries.filter((entry) => entry.pinned);
  const otherEntries = filteredEntries.filter((entry) => !entry.pinned);

  const toggleSelect = (entityId) => {
    setSelectedIds((current) => (current.includes(entityId) ? current.filter((id) => id !== entityId) : [...current, entityId]));
  };

  const handleSave = async (payload) => {
    if (saving) return;
    setSaving(true);
    try {
      const existing = editor?.entry || null;
      // Upload any attachment that was kept locally while the device was offline.
      const attachments = [];
      for (const item of payload.attachments || []) {
        if (item.url?.startsWith('data:')) {
          try {
            const blob = await (await fetch(item.url)).blob();
            const file = new File([blob], item.name || 'attachment', { type: item.mimeType || blob.type || 'application/octet-stream' });
            const uploaded = await uploadNotebookAttachment(file);
            attachments.push({ ...item, url: uploaded.url, name: uploaded.name || item.name, mimeType: uploaded.mimeType || item.mimeType, size: Number(uploaded.size) || item.size });
          } catch (error) {
            if (error?.response) throw error;
            throw new Error('برای ذخیره پیوست‌ها اتصال اینترنت لازم است. اتصال را بررسی کنید و دوباره تلاش کنید.');
          }
        } else {
          attachments.push(item);
        }
      }
      const result = await saveNotebookEntry({ ...payload, attachments }, existing);
      toast.success(result.pending ? 'یادداشت روی این دستگاه ذخیره شد و پس از اتصال همگام می‌شود.' : existing ? 'یادداشت به‌روزرسانی و همگام‌سازی شد.' : 'یادداشت ثبت و همگام‌سازی شد.');
      setEditor(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'ذخیره یادداشت ناموفق بود.'));
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry) => {
    if (!window.confirm(`یادداشت «${entry.title}» حذف شود؟ این حذف روی سرور ثبت می‌شود.`)) return;
    try {
      const result = await deleteNotebookEntry(entry);
      toast.success(result.pending ? 'یادداشت از این دستگاه حذف شد؛ حذف پس از اتصال همگام می‌شود.' : 'یادداشت حذف شد.');
      if (viewerEntry?.entityId === entry.entityId) setViewerEntry(null);
      if (editor?.entry?.entityId === entry.entityId) setEditor(null);
      setSelectedIds((current) => current.filter((id) => id !== entry.entityId));
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'حذف یادداشت ناموفق بود.'));
      await load();
    }
  };

  const handleTogglePin = async (entry) => {
    try {
      await saveNotebookEntry({ ...entry, pinned: !entry.pinned }, entry);
      toast.success(entry.pinned ? 'سنجاق یادداشت برداشته شد.' : 'یادداشت سنجاق شد.');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'تغییر وضعیت سنجاق ناموفق بود.'));
      await load();
    }
  };

  const exportPdf = async (list, label) => {
    if (!list.length) {
      toast.error('یادداشتی برای خروجی PDF انتخاب نشده است.');
      return;
    }
    setExporting(true);
    try {
      const ordered = [...list].sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
      const html = buildNotebookHtml({ entries: ordered, generatedAt: new Date(), title: label });
      await printNotebookHtml(html, label);
      toast.success('پنجرهٔ چاپ باز شد؛ گزینه «Save as PDF» را انتخاب کنید.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'تهیه خروجی PDF ناموفق بود.'));
    } finally {
      setExporting(false);
    }
  };

  const selectedEntries = entries.filter((entry) => selectedIds.includes(entry.entityId));

  const card = (entry) => {
    const synced = syncChip(entry);
    const attachments = entry.attachments || [];
    const imageCount = attachments.filter(isImage).length;
    const fileCount = attachments.length - imageCount;
    const category = getCategory(entry.category);
    const selected = selectedIds.includes(entry.entityId);
    return (
      <article
        key={entry.entityId}
        className={`group relative flex flex-col rounded-2xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg dark:bg-slate-900 ${
          selected ? 'border-cyan-500 ring-2 ring-cyan-500/25' : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => toggleSelect(entry.entityId)}
            className="mt-0.5 shrink-0 text-slate-400 hover:text-cyan-600"
            aria-label={selected ? 'برداشتن انتخاب' : 'انتخاب برای خروجی PDF'}
            aria-pressed={selected}
          >
            {selected ? <CheckSquare className="size-4 text-cyan-600" /> : <Square className="size-4" />}
          </button>
          <button type="button" onClick={() => setViewerEntry(entry)} className="min-w-0 flex-1 text-right">
            <div className="flex flex-wrap items-center gap-1.5">
              {entry.pinned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                  <Pin className="size-3" /> سنجاق‌شده
                </span>
              )}
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${CATEGORY_BADGE_CLASS[category.tone]}`}>
                {category.label}
              </span>
            </div>
            <h3 className="mt-1.5 truncate text-sm font-black text-slate-900 dark:text-white">{entry.title}</h3>
            <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-xs leading-6 text-slate-600 dark:text-slate-300">
              {entry.body}
            </p>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1"><CalendarClock className="size-3" /> ثبت: {formatJalaliDate(entry.createdAt || entry.updatedAt)}</span>
          <span>ویرایش: {formatJalaliDate(entry.updatedAt)}</span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
          {imageCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-0.5 font-bold text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300">
              <ImageIcon className="size-3" /> {imageCount} تصویر
            </span>
          )}
          {fileCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
              <FileText className="size-3" /> {fileCount} فایل
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
            ذخیره محلی
          </span>
          <span className={`inline-flex rounded-full px-2 py-0.5 font-bold ${synced.className}`}>{synced.label}</span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
          <button type="button" onClick={() => setViewerEntry(entry)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
            مشاهده
          </button>
          <button type="button" onClick={() => setEditor({ entry })} className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2.5 py-1 text-[11px] font-bold text-cyan-700 hover:bg-cyan-100 dark:bg-cyan-950/40 dark:text-cyan-300">
            <Pencil className="size-3" /> ویرایش
          </button>
          <button type="button" onClick={() => handleTogglePin(entry)} className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300">
            {entry.pinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
            {entry.pinned ? 'برداشتن سنجاق' : 'سنجاق'}
          </button>
          <button type="button" onClick={() => exportPdf([entry], `یادداشت ${entry.title}`)} disabled={exporting} className="inline-flex items-center gap-1 rounded-lg bg-[#0B2F63] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0E4A6E] disabled:opacity-60">
            <Download className="size-3" /> PDF
          </button>
          <button type="button" onClick={() => handleDelete(entry)} className="ms-auto inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300" aria-label="حذف یادداشت">
            <Trash2 className="size-3" /> حذف
          </button>
        </div>
      </article>
    );
  };

  return (
    <>
    <div dir="rtl" className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-[#123e63] bg-gradient-to-l from-[#06152B] via-[#0B2F63] to-[#0E4A6E] p-5 text-white shadow-xl">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(rgba(0,210,196,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(0,210,196,0.18) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold text-cyan-200">
              <BookOpen className="size-3.5" /> مرکز فرمان یادداشت‌های مهندسی برق
            </p>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">دفترچه فنی</h1>
            <p className="mt-1 max-w-2xl text-xs leading-6 text-slate-200 sm:text-sm">
              گزارش‌های فنی، محاسبات، تجربیات اجرایی، نکات ایمنی و ایده‌ها را با تصویر و توضیحات ثبت کنید؛ روی همه دستگاه‌ها همگام و قابل خروجی PDF حرفه‌ای است.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" className="!border-white/30 !bg-white/10 !text-white hover:!bg-white/20" loading={syncing} onClick={refresh}>
              <RefreshCw className="size-4" /> همگام‌سازی مجدد
            </Button>
            <Button type="button" className="!bg-amber-400 !text-[#06152B] hover:!bg-amber-300" onClick={() => setEditor({ entry: null })}>
              <Plus className="size-4" /> یادداشت جدید
            </Button>
          </div>
        </div>
        <div className="relative mt-4 flex flex-wrap gap-2 text-[10px]">
          <span className="rounded-full bg-white/10 px-2.5 py-1 font-bold text-cyan-100">{entries.length} یادداشت</span>
          {pendingCount > 0 && (
            <span className="rounded-full bg-amber-400/20 px-2.5 py-1 font-bold text-amber-200">{pendingCount} عملیات در انتظار همگام‌سازی</span>
          )}
          {offline && (
            <span className="rounded-full bg-red-400/20 px-2.5 py-1 font-bold text-red-100">اینترنت قطع است؛ نمایش از ذخیره محلی</span>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${fieldClass} pr-9`}
              placeholder="جست‌وجو در عنوان و متن یادداشت‌ها"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <select className={fieldClass} value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="مرتب‌سازی">
            {SORT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <select className={fieldClass} value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} aria-label="فیلتر تاریخ">
            {DATE_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exporting || !selectedEntries.length}
              onClick={() => exportPdf(selectedEntries, 'یادداشت‌های انتخاب‌شده دفترچه فنی')}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B2F63] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#0E4A6E] disabled:opacity-50"
            >
              <Download className="size-3.5" /> PDF انتخاب‌شده‌ها ({selectedEntries.length})
            </button>
            <button
              type="button"
              disabled={exporting || !entries.length}
              onClick={() => exportPdf(entries, 'دفترچه فنی')}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-700 hover:border-cyan-400 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="size-3.5" /> PDF کل دفترچه
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`rounded-full px-3 py-1 text-[11px] font-bold ${categoryFilter === 'ALL' ? 'bg-[#0B2F63] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'}`}
          >
            همه
          </button>
          {NOTEBOOK_CATEGORIES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setCategoryFilter(item.value)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold ${categoryFilter === item.value ? 'bg-cyan-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <LoadingState label="در حال دریافت یادداشت‌ها..." />
      ) : error && !entries.length ? (
        <ErrorState message={error} onRetry={load} />
      ) : entries.length === 0 ? (
        <EmptyState icon={BookOpen} title="هنوز یادداشتی ثبت نشده است" description="اولین یادداشت فنی خود را با دکمه «یادداشت جدید» بنویسید." />
      ) : filteredEntries.length === 0 ? (
        <EmptyState icon={Search} title="یادداشتی با این فیلتر پیدا نشد" description="عبارت جست‌وجو یا فیلترها را تغییر دهید." />
      ) : (
        <div className="space-y-5">
          {pinnedEntries.length > 0 && (
            <section>
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-black text-slate-900 dark:text-white">
                <Pin className="size-4 text-amber-500" /> یادداشت‌های سنجاق‌شده
              </h2>
              <div className="grid gap-3 md:grid-cols-2">{pinnedEntries.map(card)}</div>
            </section>
          )}
          {otherEntries.length > 0 && (
            <section>
              {pinnedEntries.length > 0 && (
                <h2 className="mb-2 text-sm font-black text-slate-900 dark:text-white">سایر یادداشت‌ها</h2>
              )}
              <div className="grid gap-3 md:grid-cols-2">{otherEntries.map(card)}</div>
            </section>
          )}
        </div>
      )}
    </div>

      {viewerEntry && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" style={{ margin: 0 }}>
          <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-3xl">
            <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-l from-[#06152B] via-[#0B2F63] to-[#0E4A6E] px-4 py-3 text-white sm:px-5">
              <div className="min-w-0">
                <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-100">{getCategory(viewerEntry.category).label}</span>
                <h2 className="mt-1 text-lg font-black">{viewerEntry.title}</h2>
                <p className="mt-0.5 text-[10px] text-slate-200">
                  تاریخ ثبت: {formatJalaliDate(viewerEntry.createdAt || viewerEntry.updatedAt)} · آخرین ویرایش: {formatJalaliDate(viewerEntry.updatedAt)}
                </p>
              </div>
              <button type="button" onClick={() => setViewerEntry(null)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20" aria-label="بستن">
                <X className="size-5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              <div className="whitespace-pre-wrap break-words text-sm leading-8 text-slate-700 dark:text-slate-200">{viewerEntry.body}</div>
              {(viewerEntry.attachments || []).length > 0 && (
                <div className="mt-5 space-y-4">
                  {viewerEntry.attachments.map((item, index) => (
                    <figure key={item.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
                      {isImage(item) ? (
                        <img src={item.url} alt={item.name || `تصویر ${index + 1}`} className="mx-auto max-h-[420px] w-auto max-w-full rounded-xl object-contain" />
                      ) : (
                        <div className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          <FileText className="size-4 text-blue-600" />
                          <a href={item.url} target="_blank" rel="noreferrer" className="truncate underline">{item.name || 'فایل پیوست'}</a>
                        </div>
                      )}
                      {item.caption && (
                        <figcaption className="mt-2 border-t border-dashed border-slate-200 pt-2 text-xs leading-7 text-slate-600 dark:border-slate-700 dark:text-slate-300">
                          {item.caption}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              )}
            </div>
            <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 sm:px-5" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}>
              <Button type="button" loading={exporting} onClick={() => exportPdf([viewerEntry], `یادداشت ${viewerEntry.title}`)} className="!bg-[#0B2F63] hover:!bg-[#0E4A6E]">
                <Download className="size-4" /> دریافت خروجی PDF
              </Button>
              <Button type="button" variant="outline" onClick={() => { setEditor({ entry: viewerEntry }); setViewerEntry(null); }}>
                <Pencil className="size-4" /> ویرایش
              </Button>
              <Button type="button" variant="outline" className="ms-auto text-xs" onClick={() => handleDelete(viewerEntry)}>
                <Trash2 className="size-4" /> حذف
              </Button>
            </footer>
          </div>
        </div>
      )}

      {editor && (
        <NotebookEditor
          key={editor.entry?.entityId || 'new-note'}
          entry={editor.entry}
          projects={projects}
          saving={saving}
          onSave={handleSave}
          onCancel={() => setEditor(null)}
        />
      )}
    </>
  );
}
