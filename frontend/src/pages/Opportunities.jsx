// TODO(api): connect when backend endpoint is ready — currently uses existing
// GET /v1/market/auctions and GET /v1/market/jobs.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Gavel, MapPin, RefreshCw } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { fetchAuctions, fetchJobs } from '../services/market-opportunities.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, formatToman } from '../utils/format.js';

export default function Opportunities() {
  const [auctions, setAuctions] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [auctionItems, jobItems] = await Promise.all([fetchAuctions(), fetchJobs()]);
      setAuctions(Array.isArray(auctionItems) ? auctionItems : []);
      setJobs(Array.isArray(jobItems) ? jobItems : []);
    } catch (err) {
      setError(getErrorMessage(err, 'دریافت فرصت‌ها و مزایده‌ها ناموفق بود.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div dir="rtl" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">فرصت‌های شغلی / مزایده</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            آگهی‌های شغلی و مزایده‌های فعال بازار.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" loading={loading} onClick={load}>
            <RefreshCw className="size-4" /> بروزرسانی
          </Button>
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            بازگشت به داشبورد
          </Link>
        </div>
      </div>

      {loading ? (
        <LoadingState label="در حال دریافت فرصت‌ها..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
              <Gavel className="size-5 text-violet-600" /> مزایده‌های فعال
            </h2>
            {auctions.length === 0 ? (
              <EmptyState title="مزایده فعالی وجود ندارد" description="به‌زودی مزایده‌های جدید اعلام می‌شود." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {auctions.map((auction) => (
                  <article key={auction.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <p className="font-bold text-slate-900 dark:text-white">{auction.title}</p>
                    {auction.description && (
                      <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{auction.description}</p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                      {auction.currentPrice != null && <span>قیمت فعلی: {formatToman(auction.currentPrice)}</span>}
                      <span>پایان: {formatJalaliDate(auction.endsAt)}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
              <Briefcase className="size-5 text-violet-600" /> فرصت‌های شغلی
            </h2>
            {jobs.length === 0 ? (
              <EmptyState title="فرصت شغلی فعالی وجود ندارد" description="به‌زودی فرصت‌های جدید اعلام می‌شود." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {jobs.map((job) => {
                  const isJobAd = job.kind === 'JOB_SEEKER' || job.kind === 'CREDENTIAL_RENT';
                  const kindLabel = job.kind === 'JOB_SEEKER' ? 'درخواست کار' : 'اجاره مدرک و سابقه کار';
                  return (
                  <article key={job.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    {isJobAd ? (
                      <>
                        <span className="inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">{kindLabel}</span>
                        <p className="mt-2 font-bold text-slate-900 dark:text-white">{job.fullName} · {job.age} سال · {job.city}</p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{job.education}{job.technicalCert ? ` · ${job.technicalCert}` : ''}</p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">سابقه شغلی: {job.workExperience}</p>
                        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                          {job.minSalary != null && <span>حداقل حقوق: {formatToman(job.minSalary)}</span>}
                          {job.minPrice != null && <span>حداقل قیمت: {formatToman(job.minPrice)}</span>}
                          <span>انتشار: {formatJalaliDate(job.createdAt)}</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="font-bold text-slate-900 dark:text-white">{job.title}</p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{job.organization}</p>
                        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">
                          {job.location && (
                            <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> {job.location}</span>
                          )}
                          <span>انتشار: {formatJalaliDate(job.createdAt)}</span>
                        </div>
                      </>
                    )}
                  </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
