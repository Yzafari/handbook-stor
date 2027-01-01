import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  DeviceEventEmitter,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Bell, Check, CircleDot, RefreshCw } from 'lucide-react-native';
import { AppScreen } from '../features/common/AppScreen';
import { useRouter } from 'expo-router';
import { useAppSettings } from '../core/settings/AppSettingsContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { apiErrorMessage } from '../core/network/errors';
import {
  getNotifications,
  markNotificationRead,
  type NotificationItem,
  type NotificationPagination,
} from '../core/network/notifications';

const PAGE_SIZE = 20;

function formatNotificationDate(value: string, language: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const locale =
    language === 'en' ? 'en-US' : language === 'ku' ? 'ckb-IQ' : 'fa-IR';

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export default function NotificationsScreen() {
  const { t, language, notificationsEnabled } = useAppSettings();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const router = useRouter();
  const [markingId, setMarkingId] = useState<number | null>(null);

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [pagination, setPagination] =
    useState<NotificationPagination | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [loadMoreError, setLoadMoreError] = useState('');

  const styles = useMemo(
    () => createStyles(ui, textAlign, rowDirection),
    [ui, textAlign, rowDirection]
  );

  const unreadCount = useMemo(
    () => items.filter(item => item.readAt === null).length,
    [items]
  );

  const loadFirstPage = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');
    setLoadMoreError('');

    try {
      const result = await getNotifications(1, PAGE_SIZE);

      setItems(result.items);
      setPagination(result.meta);
    } catch (requestError: unknown) {
      setError(
        apiErrorMessage(
          requestError,
          t('notificationLoadError')
        )
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void loadFirstPage();

  }, [loadFirstPage]);

  const loadMore = useCallback(async () => {
    if (
      !pagination ||
      pagination.page >= pagination.totalPages ||
      loadingMore
    ) {
      return;
    }

    const nextPage = pagination.page + 1;

    setLoadingMore(true);
    setLoadMoreError('');

    try {
      const result = await getNotifications(nextPage, PAGE_SIZE);

      setItems(previous => {
        const existingIds = new Set(previous.map(item => item.id));
        const newItems = result.items.filter(
          item => !existingIds.has(item.id)
        );

        return [...previous, ...newItems];
      });

      setPagination(result.meta);
    } catch (requestError: unknown) {
      setLoadMoreError(
        apiErrorMessage(
          requestError,
          t('notificationsLoadMoreError')
        )
      );
    } finally {
      setLoadingMore(false);
    }
  }, [pagination, loadingMore, t]);

  const resolveTargetType = (item: NotificationItem) => {
    if (item?.targetType) return item.targetType;
    const type = String(item?.type || '').toUpperCase();
    if (type.includes('CHAT') || type === 'PUBLIC_CHAT_MESSAGE' || type === 'CHAT_MESSAGE') return 'PUBLIC_CHAT';
    if (type.includes('TICKET')) return 'TICKET';
    if (type.includes('ORDER')) return 'MARKET_ORDER';
    if (type.includes('SAFETY')) return 'SAFETY_VIDEO';
    if (type.includes('PAYMENT')) return 'PAYMENT';
    if (type === 'TARGETED_ALERT' || type === 'ADMIN_BROADCAST') return 'TARGETED_ALERT';
    return 'GENERAL';
  };

  const handleOpen = useCallback(async (item: NotificationItem) => {
    if (markingId === item.id) return;
    const unread = !(item.isRead || item.readAt);
    if (unread) {
      setMarkingId(item.id);
      setItems(previous =>
        previous.map(entry =>
          entry.id === item.id ? { ...entry, isRead: true, readAt: new Date().toISOString() } : entry
        )
      );
      try {
        const updated = await markNotificationRead(item.id);
        setItems(previous =>
          previous.map(entry =>
            entry.id === item.id ? { ...entry, ...updated, isRead: true, readAt: updated?.readAt ?? entry.readAt } : entry
          )
        );
        const nextCount = Number((updated as any)?.unreadCount);
        if (Number.isFinite(nextCount)) {
          DeviceEventEmitter.emit('notification-unread-changed', nextCount);
        } else {
          DeviceEventEmitter.emit('notification-unread-changed', -1);
        }
      } catch (requestError: unknown) {
        setItems(previous =>
          previous.map(entry =>
            entry.id === item.id ? { ...entry, isRead: item.isRead, readAt: item.readAt } : entry
          )
        );
      } finally {
        setMarkingId(null);
      }
    }

    const targetType = resolveTargetType(item);
    const metadata = item.metadata || {};
    if (targetType === 'PUBLIC_CHAT') {
      router.push({ pathname: '/chat', params: item.targetId ? { highlightMessageId: item.targetId } : {} } as any);
    } else if (targetType === 'PRIVATE_CHAT') {
      router.push({ pathname: metadata?.projectId ? ('/project/' + metadata.projectId) : '/projects', params: item.targetId ? { highlightMessageId: item.targetId } : {} } as any);
    } else if (targetType === 'TICKET') {
      router.push((item.targetId ? ('/tickets/' + item.targetId) : '/tickets') as any);
    } else if (targetType === 'MARKET_ORDER') {
      router.push((item.targetId ? ('/user/orders/' + item.targetId) : '/market/orders') as any);
    } else if (targetType === 'SAFETY_VIDEO') {
      router.push('/safety');
    } else if (targetType === 'PAYMENT') {
      router.push('/profile');
    } else if (targetType === 'AD_REQUEST') {
      router.push('/opportunities');
    }
  }, [markingId, router]);

  const renderNotification = useCallback(
    ({ item }: { item: NotificationItem }) => {
      const isUnread = item.readAt === null;

      return (
        <Pressable
          onPress={() => void handleOpen(item)}
          style={[
            styles.notificationCard,
            {
              backgroundColor: isUnread
                ? ui.accentSoft
                : ui.surface,
              borderColor: isUnread
                ? ui.accent
                : ui.border,
            },
          ]}
        >
          <View style={[styles.notificationHeader, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: isUnread
                    ? ui.surface
                    : ui.surfaceAlt,
                },
              ]}
            >
              {isUnread ? (
                <CircleDot size={19} color={ui.accent} />
              ) : (
                <Check size={19} color={ui.muted} />
              )}
            </View>

            <View style={styles.notificationContent}>
              <Text
                style={[
                  styles.notificationTitle,
                  { color: ui.text, textAlign },
                ]}
              >
                {item.title}
              </Text>

              <Text
                style={[
                  styles.notificationBody,
                  { color: ui.muted, textAlign },
                ]}
              >
                {item.body}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.notificationFooter,
              { flexDirection: rowDirection },
            ]}
          >
            <Text style={[styles.date, { color: ui.muted }]}>
              {formatNotificationDate(item.createdAt, language)}
            </Text>

            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: isUnread
                    ? ui.accent
                    : ui.surfaceAlt,
                },
              ]}
            >
              <Text
                style={{
                  color: isUnread ? '#FFFFFF' : ui.muted,
                  fontSize: 10,
                  fontWeight: '800',
                }}
              >
                {isUnread
                  ? t('notificationUnread')
                  : t('notificationRead')}
              </Text>
            </View>
          </View>
      </Pressable>
      );
    },
    [styles, ui, rowDirection, textAlign, language, t, handleOpen]
  );

  const hasMore =
    !!pagination && pagination.page < pagination.totalPages;

  return (
    <AppScreen
      title={t('notifications')}
      subtitle={t('notificationsSubtitle')}
      scroll={false}
      contentStyle={styles.screenContent}
    >
      {!notificationsEnabled && (
        <View style={[styles.disabledCard, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
          <Text style={[styles.disabledText, { color: ui.muted, textAlign }]}>
            اعلان‌ها غیرفعال است. برای فعال‌سازی به «پروفایل و تنظیمات» بروید.
          </Text>
        </View>
      )}
      <View style={styles.summaryCard}>
        <View style={[styles.summaryRow, { flexDirection: rowDirection }]}>
          <View style={styles.summaryIcon}>
            <Bell size={21} color={ui.accent} />
          </View>

          <View style={styles.summaryText}>
            <Text style={[styles.summaryTitle, { color: ui.text, textAlign }]}>
              {t('notificationLoadedUnread', { count: unreadCount })}
            </Text>

            <Text style={[styles.summarySubtitle, { color: ui.muted, textAlign }]}>
              {pagination
                ? t('notificationPageInfo', {
                    page: pagination.page,
                    total: pagination.total,
                  })
                : t('notificationsSubtitle')}
            </Text>
          </View>

          <Pressable
            onPress={() => void loadFirstPage(true)}
            disabled={loading || refreshing}
            style={[
              styles.refreshButton,
              { backgroundColor: ui.surfaceAlt },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('refresh')}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={ui.accent} />
            ) : (
              <RefreshCw size={17} color={ui.accent} />
            )}
          </Pressable>
        </View>
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={ui.accent} />
        </View>
      ) : error && items.length === 0 ? (
        <View style={styles.centerState}>
          <Text style={[styles.errorText, { color: ui.danger, textAlign }]}>
            {error}
          </Text>

          <Pressable
            onPress={() => void loadFirstPage()}
            style={[styles.actionButton, { backgroundColor: ui.accent }]}
          >
            <Text style={styles.actionButtonText}>
              {t('retry')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => String(item.id)}
          renderItem={renderNotification}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.centerState}>
              <Bell size={34} color={ui.muted} />
              <Text style={[styles.emptyText, { color: ui.muted, textAlign }]}>
                {t('notificationsEmpty')}
              </Text>
            </View>
          }
          ListFooterComponent={
            <View style={styles.footer}>
              {!!error && (
                <Text style={[styles.errorText, { color: ui.danger, textAlign }]}>
                  {error}
                </Text>
              )}

              {!!loadMoreError && (
                <>
                  <Text style={[styles.errorText, { color: ui.danger, textAlign }]}>
                    {loadMoreError}
                  </Text>

                  <Pressable
                    onPress={() => void loadMore()}
                    style={[
                      styles.actionButton,
                      { backgroundColor: ui.accent },
                    ]}
                  >
                    <Text style={styles.actionButtonText}>
                      {t('retry')}
                    </Text>
                  </Pressable>
                </>
              )}

              {loadingMore ? (
                <ActivityIndicator
                  color={ui.accent}
                  style={{ paddingVertical: 18 }}
                />
              ) : hasMore ? (
                <Pressable
                  onPress={() => void loadMore()}
                  style={[
                    styles.actionButton,
                    { backgroundColor: ui.accent },
                  ]}
                >
                  <Text style={styles.actionButtonText}>
                    {t('notificationsLoadMore')}
                  </Text>
                </Pressable>
              ) : items.length > 0 ? (
                <Text style={[styles.endText, { color: ui.muted }]}>
                  {t('notificationsAllLoaded')}
                </Text>
              ) : null}
            </View>
          }
        />
      )}
    </AppScreen>
  );
}

const createStyles = (
  ui: ReturnType<typeof getUi>,
  textAlign: 'left' | 'right',
  rowDirection: 'row' | 'row-reverse'
) =>
  StyleSheet.create({
    screenContent: {
      flex: 1,
      paddingBottom: 8,
    },
    disabledCard: {
      borderWidth: 1,
      borderRadius: 14,
      padding: 12,
      marginBottom: 10,
    },
    disabledText: {
      fontSize: 11,
      lineHeight: 19,
    },
    summaryCard: {
      backgroundColor: ui.surface,
      borderColor: ui.border,
      borderWidth: 1,
      borderRadius: 18,
      padding: 14,
      marginBottom: 14,
    },
    summaryRow: {
      alignItems: 'center',
      gap: 11,
    },
    summaryIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: ui.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summaryText: {
      flex: 1,
    },
    summaryTitle: {
      fontSize: 13,
      fontWeight: '800',
    },
    summarySubtitle: {
      fontSize: 10,
      marginTop: 4,
    },
    refreshButton: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listContent: {
      paddingBottom: 24,
      flexGrow: 1,
    },
    notificationCard: {
      borderWidth: 1,
      borderRadius: 16,
      padding: 13,
      marginBottom: 10,
    },
    notificationHeader: {
      alignItems: 'flex-start',
      gap: 10,
    },
    iconBox: {
      width: 36,
      height: 36,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
    },
    notificationContent: {
      flex: 1,
    },
    notificationTitle: {
      fontSize: 13,
      lineHeight: 21,
      fontWeight: '800',
    },
    notificationBody: {
      fontSize: 12,
      lineHeight: 21,
      marginTop: 5,
    },
    notificationFooter: {
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
      paddingTop: 9,
      borderTopWidth: 1,
      borderTopColor: ui.border,
    },
    date: {
      fontSize: 10,
    },
    statusBadge: {
      borderRadius: 10,
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    centerState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      gap: 13,
    },
    emptyText: {
      fontSize: 13,
      lineHeight: 22,
    },
    errorText: {
      fontSize: 12,
      lineHeight: 21,
    },
    actionButton: {
      minHeight: 42,
      borderRadius: 12,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 10,
    },
    actionButtonText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '800',
    },
    footer: {
      paddingVertical: 10,
      alignItems: 'stretch',
    },
    endText: {
      textAlign: 'center',
      fontSize: 11,
      paddingVertical: 14,
    },
  });
