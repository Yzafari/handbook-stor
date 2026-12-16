import { useNavigate } from 'react-router-dom';
import { LogOut, Moon, Sun, User } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { ThemeToggle } from '../components/common/ThemeToggle.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useTheme } from '../hooks/useTheme.js';

export default function Settings() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { theme } = useTheme();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const displayName = user?.fullName || user?.name || 'کاربر';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">تنظیمات</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">تنظیمات نمایش و حساب کاربری.</p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-white">حساب کاربری</h2>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-full bg-violet-100 text-lg font-black text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
              {displayName.trim().charAt(0) || 'U'}
            </span>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">{displayName}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400" dir="ltr">{user?.email || user?.phone || '—'}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">نقش: {user?.role || '—'}</p>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={() => navigate('/profile')}>
            <User className="size-4" /> ویرایش پروفایل
          </Button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-white">نمایش و پوسته</h2>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            {theme === 'dark' ? <Moon className="size-4" /> : <Sun className="size-4" />}
            وضعیت فعلی: {theme === 'dark' ? 'حالت تاریک' : 'حالت روشن'}
          </p>
          <ThemeToggle />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-bold text-slate-900 dark:text-white">نشست کاربری</h2>
        <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
          با خروج، نشست شما روی این مرورگر بسته می‌شود.
        </p>
        <Button type="button" variant="outline" className="mt-3" onClick={handleLogout}>
          <LogOut className="size-4" /> خروج از حساب
        </Button>
      </section>
    </div>
  );
}
