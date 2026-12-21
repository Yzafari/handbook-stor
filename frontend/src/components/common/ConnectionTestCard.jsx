import { useCallback, useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Wifi, XCircle } from 'lucide-react';

import Button from '../ui/Button.jsx';

const API_BASE = (import.meta.env?.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

function safeJson(value) {
  try {
    return JSON.stringify(value, null, 2).slice(0, 900);
  } catch {
    return String(value);
  }
}

/** Shows the API address and the `/api/v1/health` response. Admins only. */
export default function ConnectionTestCard() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const apiUrl = useMemo(() => {
    if (typeof window === 'undefined') return API_BASE;
    return /^https?:/i.test(API_BASE) ? API_BASE : `${window.location.origin}${API_BASE}`;
  }, []);

  const run = useCallback(async () => {
    setLoading(true);
    const healthUrl = `${API_BASE}/v1/health`;
    const startedAt = Date.now();
    try {
      const response = await fetch(healthUrl, { headers: { Accept: 'application/json' } });
      const latencyMs = Date.now() - startedAt;
      let body = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const health = body?.data ?? body;
      const ok = response.ok && body?.success !== false;
      setResult({
        ok,
        status: response.status,
        latencyMs,
        health: body,
        message: ok
          ? `سرور پاسخ داد (${response.status}) · وضعیت: ${health?.status ?? '—'}`
          : `سرور پاسخ داد ولی سلامت را تأیید نکرد (${response.status})`,
      });
    } catch (error) {
      setResult({
        ok: false,
        status: null,
        latencyMs: Date.now() - startedAt,
        health: null,
        message: error?.message || 'خطای شبکه',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 space-y-4" dir="rtl">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <Wifi className="size-5" />
        </span>
        <div>
          <h3 className="font-bold text-gray-900">تست اتصال به سرور</h3>
          <p className="mt-1 text-xs leading-5 text-gray-500">آدرس واقعی API و پاسخ /api/v1/health را نشان می‌دهد.</p>
        </div>
      </div>

      <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
        <p className="font-bold text-gray-500">آدرس API</p>
        <p className="mt-1 break-all font-mono" dir="ltr">{apiUrl}</p>
        {result && (
          <>
            <div className="mt-3 flex items-center gap-1.5">
              {result.ok ? <CheckCircle2 className="size-4 text-emerald-600" /> : <XCircle className="size-4 text-red-600" />}
              <span className={result.ok ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
                {result.ok ? 'اتصال و سلامت سرور برقرار است' : 'اتصال یا سلامت سرور برقرار نیست'} · {result.status ?? '—'} · {result.latencyMs} ms
              </span>
            </div>
            <p className="mt-1 text-gray-500">{result.message}</p>
            {result.health != null && (
              <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-white p-2 text-[10px] leading-4 text-gray-700" dir="ltr">
                {safeJson(result.health)}
              </pre>
            )}
          </>
        )}
      </div>

      <Button type="button" onClick={run} loading={loading}>
        <RefreshCw className="size-4" /> {result ? 'تلاش مجدد' : 'تست اتصال'}
      </Button>
    </section>
  );
}
