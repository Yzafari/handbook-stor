import { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gavel,
  GraduationCap,
  RefreshCw,
  UserPlus,
} from 'lucide-react';

import { createJobAd, fetchJobs, fetchMyJobAds } from '../../services/market-opportunities.service.js';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage } from '../../utils/api.js';
import { formatToman } from '../../utils/format.js';

const AUCTION_LINKS = [
  { label: 'سامانه تدارکات الکترونیکی دولت (ستاد)', url: 'https://setadiran.ir' },
  { label: 'سامانه مزایده الکترونیک دولت', url: 'https://eauc.setadiran.ir' },
  { label: 'آریا تندر', url: 'https://ariatender.net' },
  { label: 'پارس نماد (پایگاه مزایدات)', url: 'https://www.parsnamaddata.com' },
  { label: 'ای‌تندر', url: 'https://etender.ir' },
  { label: 'سامانه شفافیت قراردادها', url: 'https://opendata.inso.gov.ir' },
];

const JOB_AD_ACTIONS = [
  { kind: 'JOB_SEEKER', label: 'درخواست کار', icon: UserPlus },
  { kind: 'CREDENTIAL_RENT', label: 'اجاره مدرک و سابقه کار', icon: GraduationCap },
];

const JOB_AD_STATUS_LABELS = {
  PENDING: 'در انتظار تأیید',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
};

const JOB_AD_STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  APPROVED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  REJECTED: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
};

const INITIAL_VALUES = {
  fullName: '',
  age: '',
  city: '',
  education: '',
  technicalCert: '',
  workExperience: '',
  description: '',
  amount: '',
  phone: '',
};

function toAsciiDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));
}

function validate(values, isSeeker) {
  const errors = {};
  if (values.fullName.trim().length < 3) errors.fullName = 'نام و نام خانوادگی را کامل وارد کنید.';
  const age = Number(toAsciiDigits(values.age));
  if (!Number.isInteger(age) || age < 15 || age > 85) errors.age = 'سن باید عددی بین ۱۵ تا ۸۵ باشد.';
  if (values.city.trim().length < 2) errors.city = 'شهر محل اقامت را وارد کنید.';
  if (values.education.trim().length < 2) errors.education = 'مدرک تحصیلی را وارد کنید.';
  if (values.workExperience.trim().length < 2) errors.workExperience = 'سابقه شغلی را وارد کنید.';
  const amount = Number(toAsciiDigits(values.amount).replace(/[,\s]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.amount = isSeeker
      ? 'حداقل حقوق درخواستی را به تومان و به عدد وارد کنید.'
      : 'حداقل قیمت درخواستی را به تومان و به عدد وارد کنید.';
  }
  const phone = toAsciiDigits(values.phone).replace(/[\s\-()]/g, '');
  if (!/^(\+?98|0)?9\d{9}$/.test(phone)) errors.phone = 'شماره تماس معتبر وارد کنید.';
  return errors;
}

function jobAdTitle(job) {
  if (job.kind === 'JOB_SEEKER') return 'درخواست کار';
  if (job.kind === 'CREDENTIAL_RENT') return 'اجاره مدرک و سابقه کار';
  return job.title ?? '';
}

export function OpportunitiesSection() {
  const { isAuthenticated } = useAuth();
  const [jobs, setJobs] = useState([]);
  const [myAds, setMyAds] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState('');
  const [showAuctionLinks, setShowAuctionLinks] = useState(false);
  const [showJobActions, setShowJobActions] = useState(false);
  const [activeKind, setActiveKind] = useState(null);
  const [values, setValues] = useState(INITIAL_VALUES);
  const [errors, setErrors] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formMessage, setFormMessage] = useState(null);

  const loadJobs = useCallback(async () => {
    setJobsLoading(true);
    setJobsError('');
    try {
      const [items, mine] = await Promise.all([
        fetchJobs(),
        isAuthenticated ? fetchMyJobAds().catch(() => []) : Promise.resolve([]),
      ]);
      setJobs(Array.isArray(items) ? items : []);
      setMyAds(Array.isArray(mine) ? mine : []);
    } catch (err) {
      setJobsError(getErrorMessage(err, 'دریافت آگهی‌های کاری ناموفق بود.'));
      setJobs([]);
    } finally {
      setJobsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const openForm = (kind) => {
    setActiveKind((current) => (current === kind ? null : kind));
    setErrors({});
    setAttempted(false);
    setFormMessage(null);
  };

  const updateField = (name, value) => {
    setValues((current) => {
      const next = { ...current, [name]: value };
      if (attempted) setErrors(validate(next, activeKind === 'JOB_SEEKER'));
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!activeKind || saving) return;
    const isSeeker = activeKind === 'JOB_SEEKER';
    setAttempted(true);
    const nextErrors = validate(values, isSeeker);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setFormMessage(null);
    try {
      await createJobAd({
        kind: activeKind,
        fullName: values.fullName.trim(),
        age: Number(toAsciiDigits(values.age)),
        city: values.city.trim(),
        education: values.education.trim(),
        ...(values.technicalCert.trim() ? { technicalCert: values.technicalCert.trim() } : {}),
        workExperience: values.workExperience.trim(),
        ...(values.description.trim() ? { description: values.description.trim() } : {}),
        ...(isSeeker
          ? { minSalary: Number(toAsciiDigits(values.amount).replace(/[,\s]/g, '')) }
          : { minPrice: Number(toAsciiDigits(values.amount).replace(/[,\s]/g, '')) }),
        phone: toAsciiDigits(values.phone).replace(/[\s\-()]/g, ''),
      });
      setValues(INITIAL_VALUES);
      setErrors({});
      setAttempted(false);
      setFormMessage({
        type: 'success',
        text: 'آگهی شما ثبت شد. پس از تأیید ادمین یا سوپر ادمین در بخش آگهی های کاری نمایش داده می‌شود. شماره تماس شما در آگهی نمایش داده نمی‌شود و فقط برای مدیر قابل دیدن است.',
      });
      await loadJobs();
    } catch (err) {
      setFormMessage({
        type: 'error',
        text: getErrorMessage(err, 'ثبت آگهی ناموفق بود. دوباره تلاش کنید.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const isSeeker = activeKind === 'JOB_SEEKER';
  const fields = [
    { name: 'fullName', label: 'نام و نام خانوادگی', type: 'text' },
    { name: 'age', label: 'سن', type: 'text', inputMode: 'numeric' },
    { name: 'city', label: 'شهر محل اقامت', type: 'text' },
    { name: 'education', label: 'مدرک تحصیلی', type: 'text' },
    { name: 'technicalCert', label: 'مدرک فنی (اختیاری)', type: 'text' },
    { name: 'workExperience', label: 'سابقه شغلی', type: 'textarea' },
    { name: 'description', label: 'توضیحات (اختیاری)', type: 'textarea' },
    {
      name: 'amount',
      label: isSeeker ? 'حداقل حقوق درخواستی (تومان)' : 'حداقل قیمت درخواستی (تومان)',
      type: 'text',
      inputMode: 'numeric',
    },
    { name: 'phone', label: 'شماره تماس', type: 'text', inputMode: 'tel' },
  ];

  return (
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
        مزایده ها و آگهی های کاری
      </h2>

      {/* Auctions */}
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setShowAuctionLinks((value) => !value)}
          aria-expanded={showAuctionLinks}
          className="flex w-full items-center gap-2 rounded-xl px-1 py-2 text-right text-sm font-bold text-amber-700 dark:text-amber-300"
        >
          <Gavel className="size-4" />
          <span className="flex-1">مزایده ها</span>
          {showAuctionLinks ? <ChevronUp className="size-4 text-slate-400" /> : <ChevronDown className="size-4 text-slate-400" />}
        </button>
        {showAuctionLinks && (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50 px-3 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/50">
            {AUCTION_LINKS.map((link) => (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 py-3 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                >
                  <ExternalLink className="size-4 shrink-0" />
                  <span>{link.label}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Jobs */}
      <div className="mt-4">
        <button
          type="button"
          onClick={() => setShowJobActions((value) => !value)}
          aria-expanded={showJobActions}
          className="flex w-full items-center gap-2 rounded-xl px-1 py-2 text-right text-sm font-bold text-amber-700 dark:text-amber-300"
        >
          <Briefcase className="size-4" />
          <span className="flex-1">آگهی های کاری</span>
          {showJobActions ? <ChevronUp className="size-4 text-slate-400" /> : <ChevronDown className="size-4 text-slate-400" />}
        </button>

        {showJobActions && (
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {JOB_AD_ACTIONS.map((action) => {
              const Icon = action.icon;
              const active = activeKind === action.kind;
              return (
                <button
                  key={action.kind}
                  type="button"
                  onClick={() => openForm(action.kind)}
                  aria-expanded={active}
                  className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-extrabold transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-600 text-white'
                      : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-300'
                  }`}
                >
                  <Icon className="size-4" />
                  {action.label}
                </button>
              );
            })}
          </div>
        )}

        {activeKind && (
          <form onSubmit={submit} noValidate className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
            <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
              فرم {isSeeker ? 'درخواست کار' : 'اجاره مدرک و سابقه کار'}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {fields.map((field) => (
                <div key={field.name} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
                  <label htmlFor={`job-ad-${field.name}`} className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                    {field.label}
                  </label>
                  {field.type === 'textarea' ? (
                    <textarea
                      id={`job-ad-${field.name}`}
                      rows={2}
                      value={values[field.name]}
                      onChange={(event) => updateField(field.name, event.target.value)}
                      disabled={saving}
                      maxLength={500}
                      className={`w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 dark:bg-slate-900 dark:text-white ${
                        errors[field.name] ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  ) : (
                    <input
                      id={`job-ad-${field.name}`}
                      type={field.type}
                      inputMode={field.inputMode}
                      value={values[field.name]}
                      onChange={(event) => updateField(field.name, event.target.value)}
                      disabled={saving}
                      maxLength={field.name === 'workExperience' ? 500 : 200}
                      className={`w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 dark:bg-slate-900 dark:text-white ${
                        errors[field.name] ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  )}
                  {field.name === 'phone' && (
                    <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                      شماره تماس در آگهی نمایش داده نمی‌شود و فقط برای ادمین و سوپر ادمین قابل دیدن است.
                    </p>
                  )}
                  {errors[field.name] && (
                    <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[field.name]}</p>
                  )}
                </div>
              ))}
            </div>

            {formMessage && (
              <p
                role={formMessage.type === 'error' ? 'alert' : 'status'}
                className={`rounded-xl px-3 py-2 text-xs font-semibold leading-6 ${
                  formMessage.type === 'success'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                }`}
              >
                {formMessage.text}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? 'در حال ثبت...' : 'ثبت آگهی'}
            </button>
          </form>
        )}

        {/* My submitted ads with status */}
        {isAuthenticated && myAds.length > 0 && (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
            <p className="mb-1 text-xs font-bold text-slate-500 dark:text-slate-400">آگهی های ارسالی من</p>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {myAds.map((ad) => {
                const status = ad.status ?? 'PENDING';
                return (
                  <li key={ad.id} className="py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                        {jobAdTitle(ad)}
                      </span>
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${JOB_AD_STATUS_STYLES[status] ?? JOB_AD_STATUS_STYLES.PENDING}`}>
                        {JOB_AD_STATUS_LABELS[status] ?? status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                      {[ad.fullName, ad.age ? `${ad.age} سال` : null, ad.city].filter(Boolean).join(' · ')}
                    </p>
                    {ad.kind === 'JOB_SEEKER' && ad.minSalary != null && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">حداقل حقوق: {formatToman(ad.minSalary)}</p>
                    )}
                    {ad.kind === 'CREDENTIAL_RENT' && ad.minPrice != null && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">حداقل قیمت: {formatToman(ad.minPrice)}</p>
                    )}
                    {status === 'REJECTED' && ad.reviewNote && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">یادداشت مدیر: {ad.reviewNote}</p>
                    )}
                    {ad.phone && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">شماره تماس: {ad.phone}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Approved ads */}
        <div className="mt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">آگهی های تأییدشده</p>
            <button
              type="button"
              onClick={() => void loadJobs()}
              disabled={jobsLoading}
              className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-60 dark:text-indigo-300"
            >
              <RefreshCw className={`size-3.5 ${jobsLoading ? 'animate-spin' : ''}`} />
              بروزرسانی
            </button>
          </div>

          {jobsLoading ? (
            <p className="py-3 text-xs text-slate-500 dark:text-slate-400">در حال دریافت آگهی ها...</p>
          ) : jobsError ? (
            <p role="alert" className="py-3 text-xs text-red-600 dark:text-red-400">{jobsError}</p>
          ) : jobs.length === 0 ? (
            <p className="py-3 text-xs text-slate-500 dark:text-slate-400">در حال حاضر آگهی کاری فعالی ثبت نشده است</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobs.map((job) => {
                const isJobAd = job.kind === 'JOB_SEEKER' || job.kind === 'CREDENTIAL_RENT';
                if (!isJobAd) {
                  return (
                    <li key={job.id} className="py-3">
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{job.title}</p>
                      {(job.organization || job.location) && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {[job.organization, job.location].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </li>
                  );
                }

                return (
                  <li key={job.id} className="py-3">
                    <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">
                      {jobAdTitle(job)}
                    </span>
                    <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                      {[job.fullName, job.age ? `${job.age} سال` : null, job.city].filter(Boolean).join(' · ')}
                    </p>
                    {(job.education || job.technicalCert) && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {[job.education, job.technicalCert].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {job.workExperience && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">سابقه شغلی: {job.workExperience}</p>
                    )}
                    {job.description && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">توضیحات: {job.description}</p>
                    )}
                    {job.kind === 'JOB_SEEKER' && job.minSalary != null && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">حداقل حقوق: {formatToman(job.minSalary)}</p>
                    )}
                    {job.kind === 'CREDENTIAL_RENT' && job.minPrice != null && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">حداقل قیمت: {formatToman(job.minPrice)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
