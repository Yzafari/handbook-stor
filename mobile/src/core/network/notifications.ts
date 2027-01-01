
import { api } from './api';

export type NotificationItem = {
  id: number;
  userId: string;
  title: string;
  body: string;
  type: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: any;
  isRead?: boolean;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type NotificationListResult = {
  items: NotificationItem[];
  meta: NotificationPagination;
};

function readNotification(data: any): NotificationItem {
  if (
    !data ||
    !Number.isSafeInteger(data.id) ||
    data.id <= 0 ||
    typeof data.userId !== 'string' ||
    typeof data.title !== 'string' ||
    typeof data.body !== 'string' ||
    typeof data.type !== 'string' ||
    !(data.readAt === null || typeof data.readAt === 'string') ||
    typeof data.createdAt !== 'string'
  ) {
    throw new Error(
      'ساختار اعلان دریافتی از سرور معتبر نیست. لطفاً دوباره تلاش کنید.'
    );
  }

  return data as NotificationItem;
}

function readPagination(data: any): NotificationPagination {
  if (
    !data ||
    !Number.isInteger(data.page) ||
    !Number.isInteger(data.limit) ||
    !Number.isInteger(data.total) ||
    !Number.isInteger(data.totalPages)
  ) {
    throw new Error(
      'اطلاعات صفحه‌بندی اعلان‌ها از سرور معتبر نیست.'
    );
  }

  return data as NotificationPagination;
}

export async function getNotifications(
  page = 1,
  limit = 20
): Promise<NotificationListResult> {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new Error(
      'شماره صفحه یا تعداد اعلان‌های درخواستی معتبر نیست.'
    );
  }

  const response = await api.get('/users/me/notifications', {
    params: {
      page,
      limit,
    },
  });

  const data = response.data?.data;
  const meta = response.data?.meta;

  if (!Array.isArray(data)) {
    throw new Error(
      'فهرست اعلان‌های دریافتی از سرور معتبر نیست.'
    );
  }

  return {
    items: data.map(readNotification),
    meta: readPagination(meta),
  };
}

export async function markNotificationRead(
  notificationId: number
): Promise<NotificationItem> {
  if (
    !Number.isSafeInteger(notificationId) ||
    notificationId <= 0
  ) {
    throw new Error('شناسه اعلان معتبر نیست.');
  }

  const response = await api.patch(
    `/users/me/notifications/${encodeURIComponent(String(notificationId))}/read`
  );

  return readNotification(response.data?.data);
}
