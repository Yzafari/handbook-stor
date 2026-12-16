import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, Search as SearchIcon } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import { getDocumentOpenLink, searchDocuments } from '../services/standards.service.js';
import { getErrorMessage } from '../utils/api.js';
import { toPersianDigits } from '../utils/format.js';
import { SEARCH_UNAVAILABLE_MESSAGE, isSearchDegraded } from '../utils/search-status.js';

function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (!value) return '—';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Search() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = (searchParams.get('q') || '').trim();
  const [input, setInput] = useState(q);
  const [results, setResults] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchDisabled, setSearchDisabled] = useState(false);
  const [error, setError] = useState('');
  const [openingId, setOpeningId] = useState(null);

  useEffect(() => {
    setInput(q);
  }, [q]);

  const runSearch = useCallback(async (term, cursor) => {
    if (term.length < 2) {
      setResults([]);
      setHasMore(false);
      setNextCursor(null);
      setSearched(false);
      setSearchDisabled(false);
      setError('');
      return;
    }

    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const data = await searchDocuments({ q: term, cursor, limit: 20 });
      if (isSearchDegraded(data.meta)) {
        setSearchDisabled(true);
        setResults([]);
        setHasMore(false);
        setNextCursor(null);
      } else {
        setSearchDisabled(false);
        setResults((current) => (
          cursor
            ? [...current, ...data.items.filter((item) => !current.some((old) => old.id === item.id))]
            : data.items
        ));
        setNextCursor(data.meta?.nextCursor ?? null);
        setHasMore(Boolean(data.meta?.hasMore));
      }
      setSearched(true);
    } catch (err) {
      setError(getErrorMessage(err, 'جست‌وجوی اسناد ناموفق بود.'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void runSearch(q, null);
  }, [q, runSearch]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const term = input.trim();
    setSearchParams(term ? { q: term } : {}, { replace: true });
  };

  const openDocument = async (doc) => {
    if (openingId) return;
    setOpeningId(doc.id);
    try {
      const link = await getDocumentOpenLink(doc.id);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(getErrorMessage(err, 'بازکردن سند ناموفق بود یا دسترسی به این سند ندارید.'));
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">جست‌وجو در اسناد</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          عنوان یا محتوای اسناد و استانداردها را جست‌وجو کنید.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="عنوان یا محتوای سند را جست‌وجو کنید (حداقل ۲ نویسه)..."
              aria-label="عبارت جست‌وجو"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-3 ps-10 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <Button type="submit">جست‌وجو</Button>
        </div>
        {searchDisabled && (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            {SEARCH_UNAVAILABLE_MESSAGE}
          </p>
        )}
      </form>

      {loading ? (
        <LoadingState label="در حال جست‌وجو..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => runSearch(q, null)} />
      ) : q.length < 2 ? (
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">برای جست‌وجو حداقل ۲ نویسه وارد کنید.</p>
      ) : searched && results.length === 0 && !searchDisabled ? (
        <EmptyState title="نتیجه‌ای یافت نشد" description="عبارت دیگری را امتحان کنید." />
      ) : (
        <div className="space-y-3">
          {results.map((doc) => (
            <article key={`${doc.id}-${doc.pageNumber ?? ''}`} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 dark:text-white">{doc.title}</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {doc.originalName} · {formatSize(doc.sizeBytes)}
                    {doc.pageNumber ? ` · صفحه ${toPersianDigits(doc.pageNumber)}` : ''}
                  </p>
                  {doc.description && (
                    <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{doc.description}</p>
                  )}
                  {Array.isArray(doc.snippets) && doc.snippets.length > 0 && (
                    <p className="mt-2 line-clamp-3 text-xs leading-5 text-slate-500 dark:text-slate-400">{doc.snippets[0]}</p>
                  )}
                </div>
                <Button type="button" onClick={() => openDocument(doc)} loading={openingId === doc.id}>
                  <ExternalLink className="size-4" /> باز کردن PDF
                </Button>
              </div>
            </article>
          ))}
          {hasMore && (
            <div className="flex justify-center">
              <Button type="button" variant="outline" loading={loadingMore} onClick={() => runSearch(q, nextCursor)}>
                نمایش بیشتر
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
