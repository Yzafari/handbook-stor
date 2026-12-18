import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Paperclip,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../hooks/useToast.js';
import { getErrorMessage } from '../../utils/api.js';
import { formatJalaliDate } from '../../utils/format.js';
import {
  createOperationId,
  uploadNotebookAttachment,
} from '../../services/notebook.service.js';
import { DEFAULT_CATEGORY, NOTEBOOK_CATEGORIES } from './categories.js';

const fieldClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

function isImage(item) {
  return item.kind === 'image' || (typeof item.mimeType === 'string' && item.mimeType.startsWith('image/'));
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خواندن فایل ناموفق بود.'));
    reader.readAsDataURL(file);
  });
}

/** Keeps the editor aligned with the visual viewport so the save bar stays above the phone keyboard. */
function useVisualViewport() {
  const [viewport, setViewport] = useState(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return undefined;
    const update = () => {
      const vv = window.visualViewport;
      setViewport({ height: vv.height, top: vv.offsetTop });
    };
    update();
    window.visualViewport.addEventListener('resize', update);
    window.visualViewport.addEventListener('scroll', update);
    return () => {
      window.visualViewport.removeEventListener('resize', update);
      window.visualViewport.removeEventListener('scroll', update);
    };
  }, []);
  return viewport;
}

export default function NotebookEditor({ entry, projects = [], saving, onSave, onCancel }) {
  const toast = useToast();
  const isNew = !entry;
  const [title, setTitle] = useState(entry?.title || '');
  const [body, setBody] = useState(entry?.body || '');
  const [category, setCategory] = useState(entry?.category || DEFAULT_CATEGORY);
  const [projectId, setProjectId] = useState(entry?.projectId || '');
  const [createdAt, setCreatedAt] = useState(entry?.createdAt || new Date().toISOString());
  const [attachments, setAttachments] = useState(Array.isArray(entry?.attachments) ? entry.attachments : []);
  const [pinned, setPinned] = useState(Boolean(entry?.pinned));
  const [formError, setFormError] = useState('');
  const [uploading, setUploading] = useState(false);
  const bodyRef = useRef(null);
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);
  const fileRef = useRef(null);
  const viewport = useVisualViewport();

  // Grow the textarea with its content so long notes scroll inside the page, not inside a small box.
  useEffect(() => {
    const node = bodyRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.max(320, node.scrollHeight)}px`;
  }, [body]);

  const createdDateValue = useMemo(() => {
    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  }, [createdAt]);

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setUploading(true);
    setFormError('');
    try {
      for (const file of files) {
        const isImageFile = typeof file.type === 'string' && file.type.startsWith('image/');
        const allowed = isImageFile || file.type === 'application/pdf';
        if (!allowed) {
          toast.error(`فایل «${file.name}» پشتیبانی نمی‌شود. تصویر یا PDF انتخاب کنید.`);
          continue;
        }
        let uploaded;
        try {
          uploaded = await uploadNotebookAttachment(file);
        } catch (error) {
          if (error?.response) throw error;
          // Offline: keep a local preview so the user does not lose the attachment.
          const localUrl = await readFileAsDataUrl(file);
          uploaded = {
            url: localUrl,
            name: file.name,
            mimeType: file.type,
            size: file.size,
          };
          toast.error('اتصال اینترنت قطع است؛ فایل به‌صورت محلی نگه داشته شد و برای همگام‌سازی باید دوباره اضافه شود.');
        }
        setAttachments((current) => [
          ...current,
          {
            id: createOperationId(),
            kind: isImageFile ? 'image' : 'file',
            url: uploaded.url,
            name: uploaded.name || file.name,
            mimeType: uploaded.mimeType || file.type,
            size: Number(uploaded.size) || file.size || 0,
            caption: '',
          },
        ]);
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'بارگذاری فایل ناموفق بود.'));
    } finally {
      setUploading(false);
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const updateCaption = (id, caption) => {
    setAttachments((current) => current.map((item) => (item.id === id ? { ...item, caption } : item)));
  };

  const removeAttachment = (id) => {
    setAttachments((current) => current.filter((item) => item.id !== id));
  };

  const submit = async (event) => {
    event?.preventDefault?.();
    if (saving) return;
    if (!title.trim() || !body.trim()) {
      setFormError('عنوان و متن یادداشت الزامی است.');
      return;
    }
    setFormError('');
    await onSave({
      title: title.trim(),
      body,
      category,
      pinned,
      projectId: projectId || '',
      createdAt,
      attachments,
    });
  };

  const overlayStyle = viewport
    ? { position: 'fixed', left: 0, right: 0, top: viewport.top, height: viewport.height, margin: 0 }
    : { position: 'fixed', inset: 0, height: '100dvh', margin: 0 };

  return (
    <div
      className="z-50 flex flex-col overflow-hidden bg-slate-50 shadow-2xl dark:bg-slate-950 sm:rounded-3xl sm:border sm:border-slate-200 sm:dark:border-slate-800"
      style={overlayStyle}
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'یادداشت جدید' : 'ویرایش یادداشت'}
    >
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-l from-[#06152B] via-[#0B2F63] to-[#0E4A6E] px-4 py-3 text-white">
          <div className="min-w-0">
            <p className="text-[10px] text-cyan-200">دفترچه فنی مهندسی</p>
            <h2 className="truncate text-base font-black">{isNew ? 'ثبت یادداشت جدید' : 'ویرایش یادداشت'}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex size-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
            aria-label="بستن"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-4 pb-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">عنوان یادداشت</span>
              <input
                className={fieldClass}
                placeholder="مثلاً: بررسی پایه بتنی ۱۲ متری مسیر ۲۰ کیلوولت"
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">دسته‌بندی</span>
                <select className={fieldClass} value={category} onChange={(event) => setCategory(event.target.value)}>
                  {NOTEBOOK_CATEGORIES.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">پروژه مرتبط (اختیاری)</span>
                <select className={fieldClass} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                  <option value="">بدون پروژه</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">تاریخ ثبت</span>
                <input
                  type="date"
                  dir="ltr"
                  className={fieldClass}
                  value={createdDateValue}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value) return;
                    setCreatedAt(new Date(`${value}T12:00:00`).toISOString());
                  }}
                />
                <span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{formatJalaliDate(createdAt)}</span>
              </label>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">متن یادداشت</span>
              <textarea
                ref={bodyRef}
                className={`${fieldClass} min-h-[320px] resize-none overflow-hidden leading-8`}
                placeholder="شرح کامل، نتایج بازدید، محاسبات یا نکات اجرایی را اینجا بنویسید..."
                maxLength={100000}
                value={body}
                onChange={(event) => setBody(event.target.value)}
              />
            </label>

            <section className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <Paperclip className="size-4 text-cyan-600" /> پیوست‌ها و تصاویر
                </p>
                {uploading && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-cyan-700 dark:text-cyan-300">
                    <LoaderCircle className="size-3.5 animate-spin" /> در حال بارگذاری...
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => galleryRef.current?.click()}
                  className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-[11px] font-bold text-slate-700 hover:border-cyan-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ImageIcon className="size-4 text-cyan-600" /> عکس از گالری
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => cameraRef.current?.click()}
                  className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-[11px] font-bold text-slate-700 hover:border-cyan-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Camera className="size-4 text-amber-600" /> عکس با دوربین
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-[11px] font-bold text-slate-700 hover:border-cyan-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileText className="size-4 text-blue-600" /> فایل و مستند
                </button>
              </div>
              <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => uploadFiles(event.target.files)} />
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => uploadFiles(event.target.files)} />
              <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(event) => uploadFiles(event.target.files)} />

              {attachments.length > 0 && (
                <div className="mt-3 space-y-3">
                  {attachments.map((item, index) => (
                    <figure
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {isImage(item) ? `تصویر ${index + 1}` : `فایل ${index + 1}`}: {item.name || 'بدون نام'}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeAttachment(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[10px] font-bold text-red-600 dark:bg-red-950/40 dark:text-red-300"
                        >
                          <Trash2 className="size-3" /> حذف
                        </button>
                      </div>
                      {isImage(item) ? (
                        <img
                          src={item.url}
                          alt={item.name || `تصویر ${index + 1}`}
                          className="mx-auto mt-2 max-h-72 w-auto max-w-full rounded-lg object-contain"
                        />
                      ) : (
                        <div className="mt-2 flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          <FileText className="size-4 text-blue-600" />
                          <a href={item.url} target="_blank" rel="noreferrer" className="truncate underline">{item.name || 'مشاهده فایل'}</a>
                        </div>
                      )}
                      <figcaption className="mt-2">
                        <textarea
                          rows={2}
                          className={`${fieldClass} text-xs leading-6`}
                          placeholder="توضیحات این تصویر یا فایل..."
                          maxLength={2000}
                          value={item.caption}
                          onChange={(event) => updateCaption(item.id, event.target.value)}
                        />
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </section>

            {formError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
                {formError}
              </p>
            )}
          </div>
        </div>

        <footer
          className="shrink-0 border-t border-slate-200 bg-white/95 px-4 pt-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:px-6"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}
        >
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={onCancel}>
              انصراف
            </Button>
            <Button
              type="submit"
              loading={saving}
              disabled={saving || uploading}
              className="flex-1 !bg-cyan-600 hover:!bg-cyan-700 sm:flex-none"
            >
              <Plus className="size-4" /> {isNew ? 'ثبت یادداشت' : 'ذخیره تغییرات'}
            </Button>
          </div>
        </footer>
      </form>
    </div>
  );
}
