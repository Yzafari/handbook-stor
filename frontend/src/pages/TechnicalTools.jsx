import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Search } from 'lucide-react';

import { CATEGORY_LABELS, TOOLS, TOOL_CATEGORIES } from '../features/technical-tools/registry.js';
import FloatingCalculator from '../features/technical-tools/FloatingCalculator.tsx';

export default function TechnicalTools() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('electrical');

  const categoryTools = useMemo(() => TOOLS.filter((tool) => tool.category === category), [category]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categoryTools.filter((tool) => {
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.id.toLowerCase().includes(q)
      );
    });
  }, [query, categoryTools]);

  return (
    <div className="tools-scale space-y-6 pb-28">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-3 flex items-center gap-2 border-b-2 border-violet-600 pb-3">
            <span className="text-2xl font-black text-slate-950 dark:text-white">نرم افزار هندبوک توزیع</span>
          </div>
          <h1 className="text-2xl font-black text-slate-950 dark:text-white">ابزارها و محاسبات فنی</h1>
          <p className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-200">
            محاسبات مهندسی، فنی و مالی با همان موتور محاسباتی نسخه موبایل.
          </p>
        </div>
        <Link
          to="/tools/history"
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <History className="size-4" /> تاریخچه محاسبات
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`جستجو در ابزارهای ${CATEGORY_LABELS[category]}...`}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-3 ps-10 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {TOOL_CATEGORIES.map((item) => {
            const count = TOOLS.filter((tool) => tool.category === item.key).length;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setCategory(item.key)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${
                  category === item.key
                    ? 'bg-violet-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {item.label} ({new Intl.NumberFormat('fa-IR').format(count)})
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((tool) => {
          const Icon = tool.icon;
          return (
            <Link
              key={tool.id}
              to={`/tools/${encodeURIComponent(tool.id)}`}
              className="group rounded-2xl border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-300">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 dark:text-white">{tool.name}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{tool.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {CATEGORY_LABELS[tool.category]}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-bold ${
                        tool.web
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {tool.web ? 'فعال در وب' : 'در وب فعال نیست'}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
          ابزاری با این مشخصات یافت نشد.
        </p>
      )}

      <FloatingCalculator />
    </div>
  );
}
