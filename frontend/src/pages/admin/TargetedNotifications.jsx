import { useCallback, useEffect, useMemo, useState } from 'react';
import { Megaphone, Users as UsersIcon } from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import {
  fetchCampaigns,
  fetchTargetingOptions,
  targetedPreview,
  targetedSend,
} from '../../services/notification-campaign.service.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate } from '../../utils/format.js';

const PROVINCES = [
  ['EAST_AZERBAIJAN', 'آذربایجان شرقی'],
  ['WEST_AZERBAIJAN', 'آذربایجان غربی'],
  ['ARDABIL', 'اردبیل'],
  ['ISFAHAN', 'اصفهان'],
  ['ALBORZ', 'البرز'],
  ['ILAM', 'ایلام'],
  ['BUSHEHR', 'بوشهر'],
  ['CHAHARMAHAL_BAKHTIARI', 'چهارمحال و بختیاری'],
  ['SOUTH_KHORASAN', 'خراسان جنوبی'],
  ['RAZAVI_KHORASAN', 'خراسان رضوی'],
  ['NORTH_KHORASAN', 'خراسان شمالی'],
  ['KHUZESTAN', 'خوزستان'],
  ['ZANJAN', 'زنجان'],
  ['SEMNAN', 'سمنان'],
  ['SISTAN_BALUCHESTAN', 'سیستان و بلوچستان'],
  ['FARS', 'فارس'],
  ['QAZVIN', 'قزوین'],
  ['QOM', 'قم'],
  ['KURDISTAN', 'کردستان'],
  ['KERMANSHAH', 'کرمانشاه'],
  ['KERMAN', 'کرمان'],
  ['KOHGILUYEH_BOYER_AHMAD', 'کهگیلویه و بویراحمد'],
  ['GOLESTAN', 'گلستان'],
  ['GILAN', 'گیلان'],
  ['LORESTAN', 'لرستان'],
  ['MAZANDARAN', 'مازندران'],
  ['MARKAZI', 'مرکزی'],
  ['HORMOZGAN', 'هرمزگان'],
  ['HAMEDAN', 'همدان'],
  ['YAZD', 'یزد'],
  ['TEHRAN', 'تهران'],
];

const JOB_ROLES = [
  ['SIMBAN', 'سیم‌بان'],
  ['TECHNICAL_OPERATION_SPECIALIST', 'کارشناس فنی و بهره‌برداری'],
  ['NETWORK_TECHNICIAN', 'تکنسین شبکه برق'],
  ['ENGINEERING_DESIGN_SPECIALIST', 'کارشناس مهندسی و طراحی'],
  ['METER_READER', 'مأمور قرائت'],
  ['ELECTRICITY_MANAGER', 'مدیر برق'],
  ['CONNECTION_SALES_OPERATOR', 'اپراتور فروش انشعاب'],
  ['ENERGY_SALES_OPERATOR', 'اپراتور فروش انرژی'],
  ['CONTRACTOR', 'پیمانکار'],
  ['CONSULTANT_SUPERVISOR', 'ناظر مشاور'],
  ['NETWORK_DESIGNER', 'طراح شبکه'],
  ['LEGAL_SPECIALIST', 'کارشناس حقوقی'],
  ['FINANCE_ADMIN_SPECIALIST', 'کارشناس مالی و اداری'],
];

function MultiSelect({ label, options, selected, onChange, allLabel = 'همه' }) {
  const toggle = (value) => {
    if (selected.includes(value)) onChange(selected.filter((v) => v !== value));
    else onChange([...selected, value]);
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{label}</p>
      <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-700">
        <label className="flex items-center gap-2 px-2 py-1 text-sm">
          <input type="checkbox" checked={selected.length === 0} onChange={() => onChange([])} />
          {allLabel}
        </label>
        {options.map(([value, text]) => (
          <label key={value} className="flex items-center gap-2 px-2 py-1 text-sm">
            <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)} />
            {text}
          </label>
        ))}
      </div>
    </div>
  );
}

export default function TargetedNotifications() {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [provinces, setProvinces] = useState([]);
  const [jobRoles, setJobRoles] = useState([]);
  const [excludeProvinces, setExcludeProvinces] = useState([]);
  const [excludeJobRoles, setExcludeJobRoles] = useState([]);
  const [previewCount, setPreviewCount] = useState(null);
  const [previewSample, setPreviewSample] = useState([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [campaigns, setCampaigns] = useState([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(true);
  const [provinceOptions, setProvinceOptions] = useState([]);
  const [jobRoleOptions, setJobRoleOptions] = useState([]);

  const loadCampaigns = useCallback(async () => {
    setLoadingCampaigns(true);
    try {
      const result = await fetchCampaigns({ page: 1, limit: 20 });
      setCampaigns(result.items || []);
    } catch (error) {
      toast.error(getErrorMessage(error, 'دریافت تاریخچه اعلان‌ها ناموفق بود.'));
    } finally {
      setLoadingCampaigns(false);
    }
  }, [toast]);

  useEffect(() => { loadCampaigns(); }, [loadCampaigns]);

  useEffect(() => {
    let active = true;
    fetchTargetingOptions()
      .then((result) => {
        if (!active) return;
        setProvinceOptions((result?.provinces || []).map((p) => [p.value, p.label]));
        setJobRoleOptions((result?.jobRoles || []).map((r) => [r.value, r.label]));
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const audiencePayload = useMemo(() => ({
    mode: 'FILTER',
    provinces,
    jobRoles,
    excludeProvinces,
    excludeJobRoles,
    userIds: [],
  }), [provinces, jobRoles, excludeProvinces, excludeJobRoles]);

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const result = await targetedPreview({
        provinces,
        jobRoles,
        excludeProvinces,
        excludeJobRoles,
      });
      setPreviewCount(result?.matchedCount ?? 0);
      setPreviewSample(result?.sample || []);
    } catch (error) {
      toast.error(getErrorMessage(error, 'پیش‌نمایش گیرندگان ناموفق بود.'));
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) {
      toast.error('عنوان و متن اعلان الزامی است.');
      return;
    }
    setSending(true);
    try {
      const result = await targetedSend({
        title: title.trim(),
        body: body.trim(),
        severity: priority,
        provinces,
        jobRoles,
        excludeProvinces,
        excludeJobRoles,
      });
      toast.success(`اعلان برای ${result?.createdCount ?? previewCount ?? 'کاربران هدف'} کاربر ارسال شد.`);
      setTitle('');
      setBody('');
      setPreviewCount(null);
      setPreviewSample([]);
      await loadCampaigns();
    } catch (error) {
      toast.error(getErrorMessage(error, 'ارسال اعلان ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <main dir="rtl" className="space-y-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">اعلان هدفمند</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          ارسال پیام/اعلان بر اساس استان و سمت شغلی با امکان استثنا کردن سمت‌ها
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-bold text-slate-700 dark:text-slate-200">عنوان اعلان</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-bold text-slate-700 dark:text-slate-200">متن پیام</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-bold text-slate-700 dark:text-slate-200">سطح اهمیت</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
              <option value="NORMAL">عادی</option>
              <option value="IMPORTANT">مهم</option>
              <option value="WARNING">هشدار</option>
              <option value="CRITICAL">بحرانی</option>
            </select>
          </label>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MultiSelect label="استان‌های هدف" options={provinceOptions} selected={provinces} onChange={setProvinces} />
            <MultiSelect label="سمت‌های هدف" options={jobRoleOptions} selected={jobRoles} onChange={setJobRoles} />
            <MultiSelect label="استان‌های مستثنی" options={provinceOptions} selected={excludeProvinces} onChange={setExcludeProvinces} />
            <MultiSelect label="سمت‌های مستثنی" options={jobRoleOptions} selected={excludeJobRoles} onChange={setExcludeJobRoles} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" loading={previewLoading} onClick={handlePreview}>
              <UsersIcon className="size-4" /> پیش‌نمایش گیرندگان
            </Button>
            {previewCount !== null && (
              <span className="text-sm text-slate-600 dark:text-slate-300">
                تعداد گیرندگان: {previewCount}
              </span>
            )}
            <Button variant="primary" loading={sending} onClick={handleSend}>
              <Megaphone className="size-4" /> ارسال اعلان
            </Button>
          </div>

          {previewSample.length > 0 && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <p className="mb-2 font-bold">نمونه گیرندگان:</p>
              <ul className="space-y-1">
                {previewSample.map((u) => (
                  <li key={u.id}>{u.name || u.id} — {u.province} — {u.jobRole}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 font-bold text-slate-900 dark:text-white">تاریخچه ارسال‌ها</h2>
        {loadingCampaigns ? (
          <p className="text-sm text-slate-500">در حال بارگذاری...</p>
        ) : campaigns.length === 0 ? (
          <p className="text-sm text-slate-500">موردی وجود ندارد.</p>
        ) : (
          <div className="space-y-2">
            {campaigns.map((c) => (
              <div key={c.id} className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                <p className="font-bold text-slate-800 dark:text-slate-100">{c.title}</p>
                <p className="text-xs text-slate-500">
                  {formatJalaliDate(c.createdAt)} · {c.status} · گیرندگان: {c.recipientCount ?? 0} · خوانده‌شده: {c.readCount ?? 0}
                </p>
                <p className="text-xs text-slate-400">
                  استان‌ها: {(c.audience?.provinces || []).join(', ') || 'همه'} · سمت‌ها: {(c.audience?.jobRoles || []).join(', ') || 'همه'}
                </p>
                {c.createdBy && (
                  <p className="text-xs text-slate-400">فرستنده: {c.createdBy.name || c.createdBy.email}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
PY