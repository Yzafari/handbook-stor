import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, ExternalLink, FileText, RefreshCw, Search } from 'lucide-react';

import Button from '../components/ui/Button.jsx';
import { useToast } from '../hooks/useToast.js';
import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';
import {
  getDocumentOpenLink,
  getStandards,
  listDocuments,
  searchDocuments,
} from '../services/standards.service.js';
import { getErrorMessage } from '../utils/api.js';
import { formatJalaliDate, toPersianDigits } from '../utils/format.js';
import { SEARCH_UNAVAILABLE_MESSAGE, isSearchDegraded } from '../utils/search-status.js';

// The bucket only returns file names. Categories are inferred from keywords in
// the real file name; no title or metadata is invented for unknown files.
function categoryOf(fileName) {
  const name = String(fileName || '').toLowerCase();
  if (/(safety|arc|ppe|ground|earth)/.test(name)) return 'ایمنی';
  if (/(transformer|cable|iec|equipment|motor|breaker|fuse)/.test(name)) return 'تجهیزات';
  if (/(tavanir|design|regulation|clearance|protection|standard)/.test(name)) return 'طراحی و استاندارد';
  return 'سایر';
}

function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (!value) return '—';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function normalize(value) {
  return String(value || '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export default function Standards() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [tab, setTab] = useState(initialQuery ? 'search' : 'files');

  // Standards bucket
  const [files, setFiles] = useState([]);
  const [storageConfigured, setStorageConfigured] = useState(true);
  const [filesLoading, setFilesLoading] = useState(true);
  const [filesError, setFilesError] = useState('');
  const [fileQuery, setFileQuery] = useState('');
  const [fileCategory, setFileCategory] = useState('all');

  // Document search
  const [query, setQuery] = useState(initialQuery);
  const [searchType, setSearchType] = useState('');
  const [results, setResults] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchDisabled, setSearchDisabled] = useState(false);
  const [searched, setSearched] = useState(false);

  // Browsing documents
  const [documents, setDocuments] = useState([]);
  const [docCursor, setDocCursor] = useState(null);
  const [docHistory, setDocHistory] = useState([]);
  const [docHasMore, setDocHasMore] = useState(false);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState('');

  const [openingId, setOpeningId] = useState(null);
  const searchSeq = useRef(0);

  const loadFiles = useCallback(async () => {
    setFilesLoading(true);
    setFilesError('');
    try {
      const data = await getStandards();
      setFiles(data.items);
      setStorageConfigured(data.storageConfigured);
    } catch (err) {
      setFilesError(getErrorMessage(err, 'دریافت فهرست استانداردها از سرور ناموفق بود.'));
    } finally {
      setFilesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const loadDocuments = useCallback(async (cursor) => {
    setDocsLoading(true);
    setDocsError('');
    try {
      const data = await listDocuments({ cursor, limit: 12 });
      setDocuments(data.items);
      setDocCursor(data.meta?.nextCursor ?? null);
      setDocHasMore(Boolean(data.meta?.hasMore));
    } catch (err) {
      setDocsError(getErrorMessage(err, 'دریافت فهرست اسناد ناموفق بود.'));
    } finally {
      setDocsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'documents' && documents.length === 0 && !docsLoading && !docsError) {
      loadDocuments();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const runSearch = useCallback(async (value, type, cursor) => {
    const q = value.trim();
    if (q.length < 2) {
      setResults([]);
      setNextCursor(null);
      setHasMore(false);
      setSearchError('');
      setSearched(false);
      return;
    }
    const seq = ++searchSeq.current;
    if (cursor) setLoadingMore(true);
    else setSearching(true);
    setSearchError('');
    try {
      const data = await searchDocuments({ q, type: type || undefined, cursor, limit: 12 });
      if (seq !== searchSeq.current) return;
      setSearched(true);
      if (isSearchDegraded(data.meta)) {
        setSearchDisabled(true);
        if (!cursor) setResults([]);
        setHasMore(false);
        setNextCursor(null);
        return;
      }
      setSearchDisabled(false);
      setResults((current) => (cursor ? [...current, ...data.items.filter((item) => !current.some((old) => old.id === item.id))] : data.items));
      setNextCursor(data.meta?.nextCursor ?? null);
      setHasMore(Boolean(data.meta?.hasMore));
    } catch (err) {
      if (seq !== searchSeq.current) return;
      setSearchError(getErrorMessage(err, 'جست‌وجوی اسناد ناموفق بود.'));
    } finally {
      if (seq === searchSeq.current) {
        setSearching(false);
        setLoadingMore(false);
      }
    }
  }, []);

  // Debounced search when the query is edited.
  useEffect(() => {
    if (tab !== 'search') return undefined;
    const timer = setTimeout(() => {
      runSearch(query, searchType, null);
      if (query.trim().length >= 2) {
        setSearchParams({ q: query.trim() }, { replace: true });
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [query, searchType, tab, runSearch, setSearchParams]);

  const openFile = (item) => {
    if (!item?.downloadUrl) {
      toast.error('لینک دانلود این فایل در دسترس نیست.');
      return;
    }
    // Signed URL generated by the server; opened directly, never stored.
    window.open(item.downloadUrl, '_blank', 'noopener,noreferrer');
  };

  const downloadFile = (item) => {
    if (!item?.downloadUrl) {
      toast.error('لینک دانلود این فایل در دسترس نیست.');
      return;
    }
    const link = document.createElement('a');
    link.href = item.downloadUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.download = item.fileName || 'standard.pdf';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const openDocument = async (doc) => {
    if (openingId) return;
    setOpeningId(doc.id);
    try {
      const link = await getDocumentOpenLink(doc.id);
      // The server returns a short-lived signed link or a tokenised proxy URL.
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(getErrorMessage(err, 'بازکردن سند ناموفق بود یا دسترسی به این سند ندارید.'));
    } finally {
      setOpeningId(null);
    }
  };

  const categories = useMemo(() => {
    const set = new Set(files.map((file) => categoryOf(file.fileName)));
    return ['all', ...Array.from(set)];
  }, [files]);

  const visibleFiles = useMemo(() => {
    const q = normalize(fileQuery);
    return files.filter((file) => {
      const category = categoryOf(file.fileName);
      if (fileCategory !== 'all' && category !== fileCategory) return false;
      if (!q) return true;
      return normalize(file.fileName).includes(q);
    });
  }, [files, fileQuery, fileCategory]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">استانداردها و دستورالعمل‌ها</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          فایل‌های PDF باکت موجود و جست‌وجو در اسناد دیتاسنتر.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['files', 'فایل‌های استاندارد'],
          ['search', 'جست‌وجوی محتوا'],
          ['documents', 'فهرست اسناد'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
              tab === key
                ? 'bg-violet-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'files' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={fileQuery}
                  onChange={(event) => setFileQuery(event.target.value)}
                  placeholder="جستجوی نام فایل استاندارد..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-3 ps-10 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <select
                value={fileCategory}
                onChange={(event) => setFileCategory(event.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {categories.map((category) => (
                  <option key={category} value={category}>{category === 'all' ? 'همه دسته‌ها' : category}</option>
                ))}
              </select>
              <Button type="button" variant="outline" onClick={loadFiles} loading={filesLoading}>
                <RefreshCw className="size-4" /> بروزرسانی
              </Button>
            </div>
          </div>

          {filesLoading ? (
            <LoadingState label="در حال دریافت فهرست استانداردها از سرور..." />
          ) : filesError ? (
            <ErrorState message={filesError} onRetry={loadFiles} />
          ) : !storageConfigured ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              اتصال فضای ذخیره‌سازی روی سرور تنظیم نشده است.
            </p>
          ) : visibleFiles.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="فایلی یافت نشد"
              description={files.length === 0 ? 'هنوز فایلی در باکت ثبت نشده است.' : 'موردی با این مشخصات پیدا نشد.'}
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {visibleFiles.map((file) => {
                const category = categoryOf(file.fileName);
                return (
                  <article key={file.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-start gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300">
                        <FileText className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-all font-bold text-slate-900 dark:text-white" dir="ltr">{file.fileName.replace(/\.pdf$/i, '')}</p>
                        {file.lastModified && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">آخرین تغییر: {formatJalaliDate(file.lastModified)}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">{category}</span>
                          <span>{formatSize(file.size)}</span>
                          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">PDF</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button type="button" onClick={() => openFile(file)}>
                        <ExternalLink className="size-4" /> مشاهده فایل
                      </Button>
                      <Button type="button" variant="outline" onClick={() => downloadFile(file)}>
                        <Download className="size-4" /> دانلود
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'search' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="عنوان یا محتوای سند را جست‌وجو کنید (حداقل ۲ نویسه)..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pe-3 ps-10 text-sm outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <select
                value={searchType}
                onChange={(event) => setSearchType(event.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">همه انواع</option>
                <option value="pdf">PDF</option>
                <option value="image">تصویر</option>
                <option value="text">متن</option>
              </select>
            </div>
            {searchDisabled && (
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {SEARCH_UNAVAILABLE_MESSAGE}
              </p>
            )}
          </div>

          {searching ? (
            <LoadingState label="در حال جست‌وجو..." />
          ) : searchError ? (
            <ErrorState message={searchError} onRetry={() => runSearch(query, searchType, null)} />
          ) : query.trim().length < 2 ? (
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
                        {' · '}دسترسی: {doc.visibility === 'PUBLIC' ? 'عمومی' : doc.visibility === 'PRIVATE' ? 'خصوصی' : 'محدود به سمت شغلی'}
                      </p>
                      {doc.description && <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{doc.description}</p>}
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
                  <Button type="button" variant="outline" loading={loadingMore} onClick={() => runSearch(query, searchType, nextCursor)}>
                    نمایش بیشتر
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'documents' && (
        <section className="space-y-4">
          {docsLoading ? (
            <LoadingState label="در حال دریافت اسناد..." />
          ) : docsError ? (
            <ErrorState message={docsError} onRetry={() => loadDocuments()} />
          ) : documents.length === 0 ? (
            <EmptyState icon={FileText} title="سندی یافت نشد" description="هنوز سندی برای نمایش ثبت نشده است." />
          ) : (
            <>
              <div className="space-y-3">
                {documents.map((doc) => (
                  <article key={doc.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 dark:text-white">{doc.title}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {doc.originalName} · {formatSize(doc.sizeBytes)} · {formatJalaliDate(doc.createdAt)}
                        </p>
                        {doc.description && <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{doc.description}</p>}
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          وضعیت ایندکس: {doc.indexStatus || '—'} · {doc.visibility === 'PUBLIC' ? 'دسترسی عمومی' : doc.visibility === 'PRIVATE' ? 'خصوصی' : 'محدود به سمت شغلی'}
                        </p>
                      </div>
                      <Button type="button" onClick={() => openDocument(doc)} loading={openingId === doc.id}>
                        <ExternalLink className="size-4" /> باز کردن PDF
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
              <div className="flex justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={docHistory.length === 0}
                  onClick={() => {
                    const previous = [...docHistory];
                    const cursor = previous.pop();
                    setDocHistory(previous);
                    loadDocuments(cursor);
                  }}
                >
                  صفحه قبل
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!docHasMore}
                  onClick={() => {
                    setDocHistory((current) => [...current, docCursor]);
                    loadDocuments(docCursor);
                  }}
                >
                  صفحه بعد
                </Button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
