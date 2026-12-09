import { useState, useEffect } from 'react';
import { useToast } from '../../hooks/useToast.js';
import { fetchAdminSettings, updateAdminSetting } from '../../services/market.service.js';

const TRIAL_DAYS_KEY = 'trial.days';

export default function MarketSettings() {
  const toast = useToast();
  const [trialDays, setTrialDays] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    fetchAdminSettings()
      .then((settings) => {
        if (active) setTrialDays(String(settings?.[TRIAL_DAYS_KEY] ?? 0));
      })
      .catch(() => {
        if (active) setError('خطا در بارگذاری تنظیمات.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();

    const value = Number(trialDays);
    if (!Number.isInteger(value) || value < 0 || value > 365) {
      setError('عدد وارد شده باید بین ۰ تا ۳۶۵ باشد.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await updateAdminSetting(TRIAL_DAYS_KEY, value);
      toast.success('تنظیمات با موفقیت ذخیره شد.');
    } catch {
      setError('خطا در ذخیره تنظیمات.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="p-6 text-right" dir="rtl">
        <p>در حال بارگذاری...</p>
      </div>
    );
  }

  return (
    <div className="p-6 text-right" dir="rtl">
      <h1 className="mb-6 text-2xl font-bold">تنظیمات بازار</h1>

      <form onSubmit={handleSubmit} className="max-w-md space-y-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="trial-days" className="font-medium">
            روزهای دوره آزمایشی
          </label>
          <input
            id="trial-days"
            type="number"
            min={0}
            max={365}
            step={1}
            value={trialDays}
            onChange={(e) => setTrialDays(e.target.value)}
            className="rounded border border-gray-300 px-3 py-2 text-right"
            required
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? 'در حال ذخیره...' : 'ذخیره'}
        </button>
      </form>
    </div>
  );
}
