import { AlertCircle, Inbox, LoaderCircle } from 'lucide-react';
import Button from '../ui/Button.jsx';

export function LoadingState({ label = 'در حال بارگذاری...' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
    >
      <LoaderCircle className="size-5 animate-spin text-violet-600" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry, retryLabel = 'تلاش مجدد' }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
    >
      <AlertCircle className="mx-auto mb-3 size-8" aria-hidden="true" />
      <p className="leading-6">{message || 'خطایی رخ داد.'}</p>
      {onRetry && (
        <Button type="button" variant="outline" className="mt-4" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <Icon className="mx-auto mb-3 size-8 text-slate-400" aria-hidden="true" />
      <p className="font-bold text-slate-700 dark:text-slate-200">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
