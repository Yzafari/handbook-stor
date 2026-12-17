import { api } from '../../core/network/api';

/**
 * ارسال پیام ایمنی به بله.
 *
 * اپلیکیشن فقط فرم را به سرور می‌فرستد. سرور با ربات بله پیام را به صورت PV برای
 * اکانت مقصد می‌فرستد و توکن ربات هرگز در اپلیکیشن قرار نمی‌گیرد.
 */

export type SafetyVideoAttachment = {
  uri: string;
  name: string;
  type: string;
};

export type SendSafetyMessageInput = {
  authorName?: string;
  location?: string;
  text: string;
  video?: SafetyVideoAttachment | null;
};

export async function sendSafetyMessageToBale(input: SendSafetyMessageInput): Promise<void> {
  const form = new FormData();
  form.append('text', input.text);
  if (input.authorName) form.append('authorName', input.authorName);
  if (input.location) form.append('location', input.location);
  if (input.video) {
    // در React Native فایل با همین شکل { uri, name, type } به FormData داده می‌شود.
    form.append('video', {
      uri: input.video.uri,
      name: input.video.name,
      type: input.video.type,
    } as any);
  }

  await api.post('/safety/send-bale-pv', form, { timeout: 60000 });
}

export type MySafetyMessage = {
  id: string;
  text: string;
  recordNo?: string | null;
  location?: string | null;
  status?: string;
  authorName?: string | null;
  createdAt: string;
};

/** Records the sent message on the shared server so web and mobile show the same list. */
export async function saveSafetyMessageRecord(input: {
  text: string;
  location?: string;
}): Promise<MySafetyMessage | null> {
  const response = await api.post('/safety/messages', {
    text: input.text,
    ...(input.location ? { location: input.location } : {}),
  });
  return response.data?.data?.message ?? null;
}

/** The signed-in user's own recent safety messages from the shared API. */
export async function listMySafetyMessages(): Promise<MySafetyMessage[]> {
  const response = await api.get('/safety/messages/mine');
  const data = response.data?.data;
  return Array.isArray(data) ? data : [];
}
