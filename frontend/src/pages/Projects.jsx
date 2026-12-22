import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, BriefcaseBusiness, MessageCircle, Plus } from 'lucide-react';

import Notebook from './Notebook.jsx';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { createProject, listProjects } from '../services/projects.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate } from '../utils/format.js';

const STATUS_LABELS = {
  PLANNING: 'برنامه‌ریزی',
  ACTIVE: 'در جریان',
  ON_HOLD: 'متوقف',
  COMPLETED: 'تکمیل‌شده',
  ARCHIVED: 'بایگانی‌شده',
};

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950';

const TABS = [
  { key: 'projects', label: 'پروژه‌های من', Icon: null },
  { key: 'chat', label: 'چت پروژه‌های من', Icon: MessageCircle },
  { key: 'notebook', label: 'دفترچه فنی', Icon: BookOpen },
];

function TabBar({ tab, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {TABS.map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={`inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-bold ${
            tab === key
              ? 'bg-violet-600 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {Icon && <Icon className="size-3.5" />} {label}
        </button>
      ))}
    </div>
  );
}

export default function Projects() {
  const toast = useToast();
  const [projects, setProjects] = useState([]);
  const [meta, setMeta] = useState({ hasMore: false, nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ name: '', description: '', type: 'DISTRIBUTION' });
  const [tab, setTab] = useState('projects');

  const load = useCallback(async (cursor) => {
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const data = await listProjects({ cursor, limit: 20 });
      setProjects((current) => (cursor ? [...current, ...data.items] : data.items));
      setMeta(data.meta);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت پروژه‌ها ناموفق بود.'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (event) => {
    event.preventDefault();
    setFormError('');
    if (form.name.trim().length < 2) {
      setFormError('نام پروژه باید حداقل ۲ کاراکتر باشد.');
      return;
    }
    if (form.type.trim().length < 2) {
      setFormError('نوع پروژه الزامی است.');
      return;
    }
    setSaving(true);
    try {
      await createProject({
        name: form.name.trim(),
        description: form.description.trim() || null,
        type: form.type.trim(),
      });
      toast.success('پروژه با موفقیت ثبت شد.');
      setForm({ name: '', description: '', type: 'DISTRIBUTION' });
      setShowForm(false);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err, 'ثبت پروژه ناموفق بود.'));
    } finally {
      setSaving(false);
    }
  };

  if (tab === 'notebook') {
    return (
      <div className="space-y-6">
        <TabBar tab={tab} onChange={setTab} />
        <Notebook />
      </div>
    );
  }

  if (tab === 'chat') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">چت پروژه‌های من</h1>
          <p className="mt-1 text-base leading-7 text-slate-500 dark:text-slate-400">
            گفت‌وگوی اختصاصی هر پروژه را که عضو فعال آن هستید، از همین‌جا باز کنید.
          </p>
        </div>
        <TabBar tab={tab} onChange={setTab} />
        {loading ? (
          <LoadingState label="در حال دریافت پروژه‌ها..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => load()} />
        ) : projects.length === 0 ? (
          <EmptyState
            icon={MessageCircle}
            title="هنوز عضو هیچ پروژه‌ای نیستید"
            description="پس از عضویت در پروژه، گفت‌وگوی اختصاصی آن همین‌جا در دسترس است."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {projects.map((project) => (
              <Link
                key={project.id}
                to={`/projects/${encodeURIComponent(project.id)}#project-chat`}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <MessageCircle className="size-5 text-violet-600 dark:text-violet-300" />
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-slate-900 dark:text-white">{project.name}</p>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                    {project.code}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">پروژه‌های من</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            پروژه‌هایی که عضو فعال آن‌ها هستید. دسترسی‌ها در سرور کنترل می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TabBar tab={tab} onChange={setTab} />
          <Button type="button" onClick={() => setShowForm((value) => !value)}>
            <Plus className="size-4" /> {showForm ? 'بستن فرم' : 'پروژه جدید'}
          </Button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-bold text-slate-900 dark:text-white">ثبت پروژه جدید</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نام پروژه</span>
              <input className={inputClass} value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">نوع پروژه</span>
              <input className={inputClass} value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">شرح پروژه (اختیاری)</span>
            <textarea rows={3} className={inputClass} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </label>
          {formError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{formError}</p>}
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>ثبت پروژه</Button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState label="در حال دریافت پروژه‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : projects.length === 0 ? (
        <EmptyState icon={BriefcaseBusiness} title="هنوز پروژه‌ای ثبت نشده است" description="با دکمه «پروژه جدید» اولین پروژه را بسازید." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${encodeURIComponent(project.id)}`}
              className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold text-slate-900 dark:text-white">{project.name}</p>
                <span className="whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                  {STATUS_LABELS[project.status] || project.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400" dir="ltr">{project.code}</p>
              {project.description && <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{project.description}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>نوع: {project.type}</span>
                {project._count?.members !== undefined && <span>{project._count.members} عضو</span>}
                <span>{formatJalaliDate(project.createdAt)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {meta.hasMore && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" loading={loadingMore} onClick={() => load(meta.nextCursor)}>نمایش بیشتر</Button>
        </div>
      )}
    </div>
  );
}
