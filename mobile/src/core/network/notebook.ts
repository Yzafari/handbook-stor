import { api, getApiBaseUrl } from './api';

/** Turns a stored relative upload path into an absolute URL for Image/PDF rendering. */
export function resolveMediaUrl(url: string): string {
  if (!url) return url;
  if (/^(https?:|data:|file:|content:|blob:)/i.test(url)) return url;
  try {
    const origin = getApiBaseUrl().replace(/\/api\/v1\/?$/i, '');
    return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
  } catch {
    return url;
  }
}

type UploadInput = { uri: string; name?: string; mimeType?: string };

export async function uploadNotebookAttachment(input: UploadInput): Promise<{ url: string; name?: string; mimeType?: string; size?: number }> {
  const form = new FormData();
  const name = input.name || `notebook-${Date.now()}.jpg`;
  const mimeType = input.mimeType || 'image/jpeg';
  // React Native FormData accepts a local file descriptor.
  form.append('file', { uri: input.uri, name, type: mimeType } as any);
  const response = await api.post('/notebook/attachments', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  const data = response.data?.data;
  if (!data?.url) throw new Error('نشانی فایل از سرور دریافت نشد.');
  return data;
}
