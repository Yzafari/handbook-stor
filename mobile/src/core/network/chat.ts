import * as ImageManipulator from 'expo-image-manipulator';
import * as Location from 'expo-location';
import { api } from './api';

export type ChatAttachment = {
  url: string;
  name?: string;
  mimeType?: string;
  size?: number;
  width?: number;
  height?: number;
};

export type ChatSender = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  jobRole: string | null;
  chatAlias?: string | null;
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  content: string | null;
  type?: string;
  topic?: string | null;
  attachments?: ChatAttachment[] | null;
  mentions?: string[];
  metadata?: { url?: string; latitude?: number; longitude?: number; address?: string } | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  isDeleted?: boolean;
  sender: ChatSender;
};

export type PublicChatInfo = {
  conversationId: string;
  title: string;
  isClosed: boolean;
  membership: {
    status: 'ACTIVE' | 'LEFT' | 'DISABLED' | null;
    isMember: boolean;
    disabledByAdmin: boolean;
    joinedAt: string | null;
    leftAt: string | null;
  };
  canRead: boolean;
  canWrite: boolean;
};

export type ChatParticipant = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  jobRole: string | null;
  chatAlias: string | null;
};

export function chatErrorMessage(error: unknown, fallback: string): string {
  const err = error as any;
  const serverMessage =
    err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    err?.message;
  if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage;
  return fallback;
}

function unwrap<T>(payload: any): T {
  return payload?.data as T;
}

export async function getPublicChat(): Promise<PublicChatInfo> {
  const response = await api.get('/chat/public');
  return unwrap<PublicChatInfo>(response.data);
}

export async function joinPublicChat() {
  const response = await api.post('/chat/public/join');
  return unwrap<any>(response.data);
}

export async function leavePublicChat() {
  const response = await api.post('/chat/public/leave');
  return unwrap<any>(response.data);
}

export type PublicChatMember = {
  id: string;
  userId: string;
  status: 'ACTIVE' | 'LEFT' | 'DISABLED';
  joinedAt: string | null;
  leftAt: string | null;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    phoneNumber: string | null;
    avatarUrl: string | null;
    jobRole: string | null;
    chatAlias: string | null;
  } | null;
};

/** Admin-only: list the members of the public group. */
export async function getPublicMembers(): Promise<PublicChatMember[]> {
  const response = await api.get('/chat/public/members');
  return unwrap<PublicChatMember[]>(response.data) ?? [];
}

/** Admin-only: enable or disable a member of the public group. */
export async function setPublicMemberStatus(
  userId: string,
  status: 'ACTIVE' | 'LEFT' | 'DISABLED'
): Promise<PublicChatMember> {
  const response = await api.post(`/chat/public/members/${encodeURIComponent(userId)}/status`, { status });
  return unwrap<PublicChatMember>(response.data);
}

export async function getPublicParticipants(): Promise<ChatParticipant[]> {
  const response = await api.get('/chat/public/participants');
  return unwrap<ChatParticipant[]>(response.data) ?? [];
}

export async function getPublicMessages(options?: { cursor?: string; limit?: number }) {
  const response = await api.get('/chat/public/messages', {
    params: {
      ...(options?.cursor ? { cursor: options.cursor } : {}),
      limit: options?.limit ?? 30,
    },
  });
  const data = unwrap<ChatMessage[]>(response.data) ?? [];
  const meta = response.data?.meta ?? {};
  return {
    items: data,
    nextCursor: (meta.nextCursor as string | null) ?? null,
    hasMore: Boolean(meta.hasMore),
  };
}

export async function sendPublicMessage(payload: Record<string, any>): Promise<ChatMessage> {
  const response = await api.post('/chat/public/messages', payload);
  return unwrap<ChatMessage>(response.data);
}

export async function editPublicMessage(messageId: string, content: string): Promise<ChatMessage> {
  const response = await api.patch(`/chat/public/messages/${encodeURIComponent(messageId)}`, { content });
  return unwrap<ChatMessage>(response.data);
}

export async function deletePublicMessage(messageId: string): Promise<ChatMessage> {
  const response = await api.delete(`/chat/public/messages/${encodeURIComponent(messageId)}`);
  return unwrap<ChatMessage>(response.data);
}

export type PickedChatFile = {
  uri: string;
  name: string;
  type: string;
  size?: number;
  width?: number;
  height?: number;
};

/** Downsample to at most 1600px and re-encode as JPEG quality 80 on the device. */
export async function compressChatImage(file: PickedChatFile): Promise<PickedChatFile> {
  const width = file.width || 0;
  const height = file.height || 0;
  const actions: ImageManipulator.Action[] = [];
  if (Math.max(width, height) > 1600) {
    if (width >= height) actions.push({ resize: { width: 1600 } });
    else actions.push({ resize: { height: 1600 } });
  }
  const result = await ImageManipulator.manipulateAsync(file.uri, actions, {
    compress: 0.8,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
  return {
    uri: result.uri,
    name: `${baseName}.jpg`,
    type: 'image/jpeg',
    size: undefined,
  };
}

export async function uploadChatFile(file: PickedChatFile): Promise<ChatAttachment> {
  let prepared = file;
  if (String(file.type || '').startsWith('image/')) {
    prepared = await compressChatImage(file);
  }
  const form = new FormData();
  form.append('file', {
    uri: prepared.uri,
    name: prepared.name,
    type: prepared.type,
  } as any);
  const response = await api.post('/chat/uploads', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return unwrap<ChatAttachment>(response.data);
}

/** GPS is optional: only called after the user taps the location button and grants permission. */
export async function requestCurrentLocation(): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return null;
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch {
    return null;
  }
}

export const CHAT_TOPICS: { value: string; label: string }[] = [
  { value: 'NETWORK_BASE_EQUIPMENT', label: 'پایه و تجهیزات شبکه' },
  { value: 'TRANSFORMER', label: 'ترانسفورماتور' },
  { value: 'FEEDER', label: 'فیدر' },
  { value: 'LINE_ROUTE', label: 'مسیر خط' },
  { value: 'TECHNICAL_CALCULATIONS', label: 'محاسبات فنی' },
  { value: 'REPORTS_DOCUMENTS', label: 'گزارش‌ها و اسناد پروژه' },
];
