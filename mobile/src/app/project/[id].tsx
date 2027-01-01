import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type ScrollViewInstance,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import {
  AlertCircle,
  BriefcaseBusiness,
  MessageCircle,
  ShieldCheck,
  Users,
} from 'lucide-react-native';

import { subscribeRealtime, subscribeRoom, unsubscribeRoom } from '../../core/realtime';
import { getApiBaseUrl } from '../../core/network/api';
import {
  CHAT_TOPICS,
  requestCurrentLocation,
  uploadChatFile,
} from '../../core/network/chat';
import type { PickedChatFile } from '../../core/network/chat';

import { AppScreen, Card, SectionTitle } from '../../features/common/AppScreen';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

import {
  getProjectDetail,
  getConversationMessages,
  sendConversationMessage,
  leaveProjectConversation,
  getProjectConversationMembership,
  rejoinProjectConversation,
} from '../../core/network/projects';

import type {
  ProjectDetail,
  ProjectStatus,
  ConversationMessage,
} from '../../core/network/projects';

type ConversationStatus = 'ACTIVE' | 'LEFT';

function errorMessage(
  error: unknown,
  fallback = 'عملیات با موفقیت انجام نشد. لطفاً دوباره تلاش کنید.',
): string {
  const apiError = error as {
    response?: {
      data?: {
        message?: unknown;
      };
    };
  };

  const serverMessage = apiError?.response?.data?.message;

  if (
    typeof serverMessage === 'string' &&
    serverMessage.trim().length > 0
  ) {
    return serverMessage;
  }

  return fallback;
}

function statusLabel(status: ProjectStatus): string {
  const labels: Record<ProjectStatus, string> = {
    PLANNING: 'برنامه‌ریزی',
    ACTIVE: 'در جریان',
    ON_HOLD: 'متوقف',
    COMPLETED: 'تکمیل‌شده',
    ARCHIVED: 'بایگانی‌شده',
  };

  return labels[status] ?? 'نامشخص';
}

export default function ProjectDetailScreen() {
  const { id, highlightMessageId: highlightParam } = useLocalSearchParams<{ id: string; highlightMessageId?: string | string[] }>();
  const highlightMessageId = Array.isArray(highlightParam) ? highlightParam[0] : highlightParam;
  const projectId = typeof id === 'string' ? id : '';

  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [conversationStatus, setConversationStatus] =
    useState<ConversationStatus | null>(null);
  const [membershipLoading, setMembershipLoading] = useState(true);
  const [rejoiningConversation, setRejoiningConversation] = useState(false);
  const [leavingConversation, setLeavingConversation] = useState(false);

  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [olderMessagesLoading, setOlderMessagesLoading] = useState(false);
  const [messageSending, setMessageSending] = useState(false);
  const [conversationError, setConversationError] = useState('');
  const [nextMessageCursor, setNextMessageCursor] = useState<string | null>(
    null,
  );
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [conversationId, setConversationId] = useState('');
  const [conversationClosed, setConversationClosed] = useState(false);
  const [canSendByRole, setCanSendByRole] = useState(true);
  const [attachments, setAttachments] = useState<PickedChatFile[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<string>('');

  const isMountedRef = useRef(true);
  const projectIdRef = useRef(projectId);
  const messagesScrollRef = useRef<ScrollViewInstance>(null);
  const shouldScrollToEndRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    projectIdRef.current = projectId;
  }, [projectId]);

  const isStale = useCallback(
    (requestedId: string) =>
      !isMountedRef.current || projectIdRef.current !== requestedId,
    [],
  );

  const trimmedDraft = messageDraft.trim();
  const canSend =
    conversationStatus === 'ACTIVE' &&
    canSendByRole &&
    !messageSending &&
    (trimmedDraft.length > 0 || attachments.length > 0);

  const loadDetail = useCallback(async () => {
    if (!projectId) {
      setError('شناسه پروژه معتبر نیست. لطفاً دوباره وارد صفحه پروژه شوید.');
      setLoading(false);
      return;
    }

    const requestedId = projectId;

    setLoading(true);
    setError('');

    try {
      const result = await getProjectDetail(requestedId);

      if (isStale(requestedId)) return;

      setProject(result);
    } catch (err) {
      if (isStale(requestedId)) return;

      setError(
        errorMessage(
          err,
          'دریافت اطلاعات پروژه ناموفق بود. اتصال اینترنت را بررسی و دوباره تلاش کنید.',
        ),
      );
    } finally {
      if (!isStale(requestedId)) {
        setLoading(false);
      }
    }
  }, [projectId, isStale]);

  const loadConversationMessages = useCallback(async () => {
    if (!projectId) return;

    const requestedId = projectId;

    if (conversationStatus !== 'ACTIVE') {
      setMessages([]);
      setNextMessageCursor(null);
      setHasMoreMessages(false);
      setMessagesLoading(false);
      return;
    }

    setMessagesLoading(true);
    setConversationError('');

    try {
      const result = await getConversationMessages(requestedId, {
        limit: 20,
      });

      if (isStale(requestedId)) return;

      shouldScrollToEndRef.current = result.items.length > 0;
      setMessages(result.items);
      setNextMessageCursor(result.nextCursor);
      setHasMoreMessages(result.hasMore);
    } catch (err) {
      if (isStale(requestedId)) return;

      setConversationError(
        errorMessage(
          err,
          'دریافت پیام‌های گفت‌وگو ناموفق بود. لطفاً دوباره تلاش کنید.',
        ),
      );
    } finally {
      if (!isStale(requestedId)) {
        setMessagesLoading(false);
      }
    }
  }, [projectId, conversationStatus, isStale]);

  const loadConversationMembership = useCallback(async () => {
    if (!projectId) {
      setMembershipLoading(false);
      setConversationError(
        'شناسه پروژه معتبر نیست. لطفاً دوباره وارد صفحه پروژه شوید.',
      );
      return;
    }

    const requestedId = projectId;

    setMembershipLoading(true);
    setConversationError('');

    try {
      const result = await getProjectConversationMembership(requestedId);

      if (isStale(requestedId)) return;

      if (result?.status !== 'ACTIVE' && result?.status !== 'LEFT') {
        throw new Error('INVALID_CONVERSATION_MEMBERSHIP_STATUS');
      }

      setConversationStatus(result.status);
      setConversationId(result.conversationId || '');
      setConversationClosed(Boolean(result.isClosed));
      setCanSendByRole(result.canSend !== false);

      if (result.status === 'LEFT') {
        setMessages([]);
        setNextMessageCursor(null);
        setHasMoreMessages(false);
        setMessagesLoading(false);
      }
    } catch (err) {
      if (isStale(requestedId)) return;

      setConversationError(
        errorMessage(
          err,
          'دریافت وضعیت عضویت در گفت‌وگو ناموفق بود. برای بررسی دوباره تلاش کنید.',
        ),
      );
    } finally {
      if (!isStale(requestedId)) {
        setMembershipLoading(false);
      }
    }
  }, [projectId, isStale]);

  const loadOlderMessages = useCallback(async () => {
    if (
      !projectId ||
      conversationStatus !== 'ACTIVE' ||
      !nextMessageCursor ||
      !hasMoreMessages ||
      olderMessagesLoading
    ) {
      return;
    }

    const requestedId = projectId;

    setOlderMessagesLoading(true);
    setConversationError('');

    try {
      const result = await getConversationMessages(requestedId, {
        cursor: nextMessageCursor,
        limit: 20,
      });

      if (isStale(requestedId)) return;

      setMessages((current) => {
        const existingIds = new Set(current.map((item) => item.id));
        const older = result.items.filter(
          (item) => !existingIds.has(item.id),
        );

        return [...older, ...current];
      });

      setNextMessageCursor(result.nextCursor);
      setHasMoreMessages(result.hasMore);
    } catch (err) {
      if (isStale(requestedId)) return;

      setConversationError(
        errorMessage(
          err,
          'دریافت پیام‌های قدیمی‌تر ناموفق بود. لطفاً دوباره تلاش کنید.',
        ),
      );
    } finally {
      if (!isStale(requestedId)) {
        setOlderMessagesLoading(false);
      }
    }
  }, [
    projectId,
    conversationStatus,
    nextMessageCursor,
    hasMoreMessages,
    olderMessagesLoading,
    isStale,
  ]);

  const handleLeaveConversation = useCallback(() => {
    if (
      !projectId ||
      conversationStatus !== 'ACTIVE' ||
      leavingConversation
    ) {
      return;
    }

    const requestedId = projectId;

    Alert.alert(
      'خروج از گفت‌وگوی پروژه',
      'آیا مطمئن هستید؟ با خروج از گفت‌وگو، دیگر پیام‌های این اتاق را دریافت نمی‌کنید و نمی‌توانید پیام ارسال کنید. عضویت و مجوزهای شما در خود پروژه باقی می‌ماند.',
      [
        {
          text: 'انصراف',
          style: 'cancel',
        },
        {
          text: 'خروج از گفت‌وگو',
          style: 'destructive',
          onPress: async () => {
            if (!isMountedRef.current) return;

            setLeavingConversation(true);
            setConversationError('');

            try {
              await leaveProjectConversation(requestedId);

              if (isStale(requestedId)) return;

              setConversationStatus('LEFT');
              setMessages([]);
              setMessageDraft('');
              setNextMessageCursor(null);
              setHasMoreMessages(false);

              Alert.alert(
                'خروج موفق',
                'از گفت‌وگوی پروژه خارج شدید. عضویت و دسترسی‌های شما در خود پروژه همچنان برقرار است.',
              );
            } catch (err) {
              if (isStale(requestedId)) return;

              setConversationError(
                errorMessage(
                  err,
                  'خروج از گفت‌وگوی پروژه ناموفق بود. لطفاً دوباره تلاش کنید.',
                ),
              );
            } finally {
              if (!isStale(requestedId)) {
                setLeavingConversation(false);
              }
            }
          },
        },
      ],
    );
  }, [projectId, conversationStatus, leavingConversation, isStale]);

  const handleRejoinConversation = useCallback(async () => {
    if (
      !projectId ||
      conversationStatus !== 'LEFT' ||
      rejoiningConversation
    ) {
      return;
    }

    const requestedId = projectId;

    setRejoiningConversation(true);
    setConversationError('');

    try {
      await rejoinProjectConversation(requestedId);

      if (isStale(requestedId)) return;

      // پس از بازگشت موفق، وضعیت عضویت دوباره از سرور خوانده می‌شود.
      const membership = await getProjectConversationMembership(requestedId);

      if (isStale(requestedId)) return;

      if (membership?.status !== 'ACTIVE') {
        throw new Error('CONVERSATION_REJOIN_NOT_CONFIRMED');
      }

      setMessages([]);
      setNextMessageCursor(null);
      setHasMoreMessages(false);
      setMessageDraft('');

      // با تغییر وضعیت به ACTIVE، هوک useEffect به صورت خودکار تاریخچه پیام‌ها را دریافت می‌کند.
      setConversationStatus('ACTIVE');

      Alert.alert(
        'بازگشت موفق',
        'عضویت شما در گفت‌وگوی پروژه دوباره فعال شد.',
      );
    } catch (err) {
      if (isStale(requestedId)) return;

      setConversationError(
        errorMessage(
          err,
          'بازگشت به گفت‌وگوی پروژه ناموفق بود. اتصال اینترنت را بررسی و دوباره تلاش کنید.',
        ),
      );
    } finally {
      if (!isStale(requestedId)) {
        setRejoiningConversation(false);
      }
    }
  }, [projectId, conversationStatus, rejoiningConversation, isStale]);

  const handleSendMessage = useCallback(async () => {
    if (!projectId) {
      setConversationError(
        'شناسه پروژه معتبر نیست. صفحه پروژه را دوباره باز کنید.',
      );
      return;
    }

    if (conversationStatus !== 'ACTIVE') {
      setConversationError(
        'برای ارسال پیام باید عضو فعال گفت‌وگوی پروژه باشید.',
      );
      return;
    }

    const content = messageDraft.trim();

    if (!content && attachments.length === 0) {
      setConversationError(
        'متن پیام خالی است. ابتدا پیام خود را بنویسید یا فایل پیوست کنید.',
      );
      return;
    }

    if (content.length > 10000) {
      setConversationError(
        'پیام بیش از ۱۰۰۰۰ کاراکتر است. متن را کوتاه‌تر کنید.',
      );
      return;
    }

    if (messageSending) return;

    const requestedId = projectId;

    setMessageSending(true);
    setConversationError('');

    try {
      const uploaded = [];
      for (const file of attachments) {
        uploaded.push(await uploadChatFile(file));
      }
      const payload: Record<string, any> = {
        content: content || undefined,
        topic: selectedTopic || undefined,
        attachments: uploaded.length ? uploaded : undefined,
      };
      if (uploaded.length) {
        payload.type = String(uploaded[0].mimeType || '').startsWith('image/')
          ? 'IMAGE'
          : 'FILE';
      }

      const message = await sendConversationMessage(requestedId, payload);

      if (isStale(requestedId)) return;

      shouldScrollToEndRef.current = true;

      setMessages((current) => {
        if (current.some((item) => item.id === message.id)) {
          return current;
        }

        return [...current, message];
      });

      setMessageDraft('');
      setAttachments([]);
    } catch (err) {
      if (isStale(requestedId)) return;

      setConversationError(
        errorMessage(
          err,
          'ارسال پیام ناموفق بود. لطفاً اتصال اینترنت را بررسی کنید.',
        ),
      );
    } finally {
      if (!isStale(requestedId)) {
        setMessageSending(false);
      }
    }
  }, [
    projectId,
    conversationStatus,
    messageDraft,
    attachments,
    selectedTopic,
    messageSending,
    isStale,
  ]);

  const handlePickProjectFiles = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'image/*',
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const picked: PickedChatFile[] = result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name || 'file',
        type: asset.mimeType || 'application/octet-stream',
        size: asset.size,
        width: (asset as any).width,
        height: (asset as any).height,
      }));
      for (const file of picked) {
        if (!String(file.type).startsWith('image/') && file.size && file.size > 2 * 1024 * 1024) {
          Alert.alert('حجم فایل زیاد است', 'حجم فایل نباید بیشتر از ۲ مگابایت باشد.');
          return;
        }
      }
      setAttachments((current) => [...current, ...picked].slice(0, 3));
    } catch (err) {
      Alert.alert('خطا', errorMessage(err, 'انتخاب فایل ناموفق بود.'));
    }
  }, []);

  const handleSendProjectLocation = useCallback(async () => {
    if (!projectId || conversationStatus !== 'ACTIVE' || !canSendByRole) return;
    setMessageSending(true);
    setConversationError('');
    try {
      // GPS is optional and recorded only after user permission.
      const coords = await requestCurrentLocation();
      if (!coords) {
        Alert.alert('دسترسی به موقعیت', 'اجازه دسترسی به موقعیت داده نشد.');
        return;
      }
      const message = await sendConversationMessage(projectId, {
        type: 'LOCATION',
        metadata: coords,
        topic: selectedTopic || undefined,
      });
      if (isStale(projectId)) return;
      shouldScrollToEndRef.current = true;
      setMessages((current) =>
        current.some((item) => item.id === message.id) ? current : [...current, message],
      );
    } catch (err) {
      setConversationError(errorMessage(err, 'ارسال موقعیت ناموفق بود.'));
    } finally {
      if (!isStale(projectId)) setMessageSending(false);
    }
  }, [projectId, conversationStatus, canSendByRole, selectedTopic, isStale]);

  const uploadUrl = useCallback((url: string) => {
    if (!url) return url;
    if (/^https?:\/\//i.test(url)) return url;
    try {
      const base = getApiBaseUrl();
      return `${base.replace(/\/api\/v\d+\/?$/, '')}${url}`;
    } catch {
      return url;
    }
  }, []);

  useEffect(() => {
    setProject(null);
    setError('');
    setLoading(true);

    setConversationStatus(null);
    setMembershipLoading(true);
    setMessages([]);
    setMessageDraft('');
    setMessagesLoading(false);
    setConversationError('');
    setNextMessageCursor(null);
    setHasMoreMessages(false);
    setMessageSending(false);
    setOlderMessagesLoading(false);
    setAttachments([]);
    setSelectedTopic('');
    setConversationId('');
    setConversationClosed(false);
    setCanSendByRole(true);

    void loadDetail();
    void loadConversationMembership();
  }, [projectId, loadDetail, loadConversationMembership]);

  // این بخش به صورت خودکار پس از فعال شدن مجدد عضویت، پیام‌ها را لود می‌کند
  useEffect(() => {
    if (conversationStatus === 'ACTIVE') {
      void loadConversationMessages();
    }
  }, [conversationStatus, loadConversationMessages]);

  useEffect(() => {
    if (!highlightMessageId) return;
    if (messages.some((item) => item.id === highlightMessageId)) return;
    if (!hasMoreMessages || messagesLoading || olderMessagesLoading) return;
    void loadOlderMessages();
  }, [highlightMessageId, messages, hasMoreMessages, messagesLoading, olderMessagesLoading, loadOlderMessages]);

  // همگام‌سازی زنده پیام‌های پروژه با WebSocket (وب و موبایل)
  useEffect(() => {
    if (!projectId || conversationStatus !== 'ACTIVE') return undefined;
    const room = `project:${projectId}`;
    subscribeRoom(room);
    const unsubscribe = subscribeRealtime((event, payload) => {
      if (event === 'realtime.reconnected') {
        void loadConversationMessages();
        return;
      }
      if (event === 'chat.conversation.updated' && payload?.projectId === projectId) {
        void loadConversationMembership();
        return;
      }
      if (event === 'chat.member.updated' && payload?.projectId === projectId) {
        void loadConversationMembership();
        return;
      }
      if (payload?.conversationId && conversationId && payload.conversationId !== conversationId) {
        return;
      }
      if (event === 'chat.message.created' && payload?.message) {
        shouldScrollToEndRef.current = true;
        setMessages((current) =>
          current.some((item) => item.id === payload.message.id)
            ? current
            : [...current, payload.message],
        );
      } else if (
        (event === 'chat.message.updated' || event === 'chat.message.deleted') &&
        payload?.message
      ) {
        setMessages((current) =>
          current.map((item) =>
            item.id === payload.message.id ? payload.message : item,
          ),
        );
      }
    });
    return () => {
      unsubscribe();
      unsubscribeRoom(room);
    };
  }, [
    projectId,
    conversationStatus,
    conversationId,
    loadConversationMessages,
    loadConversationMembership,
  ]);

  return (
    <AppScreen
      title="جزئیات پروژه"
      subtitle="اطلاعات و ساختار فضای کاری پروژه"
    >
      {loading && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={ui.accent} />
          <Text style={{ color: ui.muted, marginTop: 10 }}>
            در حال دریافت اطلاعات پروژه...
          </Text>
        </View>
      )}

      {!!error && !loading && (
        <Card ui={ui}>
          <View style={[styles.row, { flexDirection: rowDirection }]}>
            <AlertCircle size={21} color={ui.danger} />
            <Text style={{ color: ui.danger, flex: 1, textAlign }}>
              {error}
            </Text>
          </View>

          <Pressable
            onPress={() => void loadDetail()}
            style={[styles.retry, { backgroundColor: ui.accentSoft }]}
          >
            <Text style={{ color: ui.accent, fontWeight: '800' }}>
              تلاش مجدد
            </Text>
          </Pressable>
        </Card>
      )}

      {!loading && !error && project && (
        <>
          <Card ui={ui}>
            <Text style={[styles.projectName, { color: ui.text, textAlign }]}>
              {project.name}
            </Text>

            <Text style={[styles.code, { color: ui.muted, textAlign }]}>
              کد پروژه: {project.code}
            </Text>

            {!!project.description && (
              <Text
                style={[
                  styles.description,
                  { color: ui.muted, textAlign },
                ]}
              >
                {project.description}
              </Text>
            )}

            <View
              style={[
                styles.status,
                {
                  backgroundColor: ui.accentSoft,
                  alignSelf:
                    textAlign === 'right' ? 'flex-start' : 'flex-end',
                },
              ]}
            >
              <Text
                style={{
                  color: ui.accent,
                  fontWeight: '800',
                  fontSize: 11,
                }}
              >
                {statusLabel(project.status)}
              </Text>
            </View>
          </Card>

          <SectionTitle ui={ui} align={textAlign}>
            اطلاعات پایه
          </SectionTitle>

          <Card ui={ui}>
            <InfoRow
              label="نوع پروژه"
              value={project.type}
              ui={ui}
              textAlign={textAlign}
            />
            <InfoRow
              label="استان"
              value={project.province}
              ui={ui}
              textAlign={textAlign}
            />
            <InfoRow
              label="شهرستان"
              value={project.county}
              ui={ui}
              textAlign={textAlign}
            />
            <InfoRow
              label="نشانی"
              value={project.address}
              ui={ui}
              textAlign={textAlign}
            />
            <InfoRow
              label="سازمان"
              value={project.organizationName}
              ui={ui}
              textAlign={textAlign}
            />
            <InfoRow
              label="کارفرما"
              value={project.employerName}
              ui={ui}
              textAlign={textAlign}
            />
            <InfoRow
              label="پیمانکار"
              value={project.contractorName}
              ui={ui}
              textAlign={textAlign}
            />
          </Card>

          <SectionTitle ui={ui} align={textAlign}>
            اعضای پروژه ({project.members.length})
          </SectionTitle>

          <Card ui={ui}>
            {project.members.length === 0 ? (
              <Text style={{ color: ui.muted, textAlign }}>
                عضوی برای این پروژه ثبت نشده است.
              </Text>
            ) : (
              project.members.map((member) => (
                <View
                  key={member.id}
                  style={[
                    styles.member,
                    {
                      flexDirection: rowDirection,
                      borderBottomColor: ui.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: ui.text,
                        fontWeight: '800',
                        textAlign,
                      }}
                    >
                      {member.user.name || 'کاربر بدون نام'}
                    </Text>

                    {!!member.user.jobRole && (
                      <Text
                        style={{
                          color: ui.muted,
                          fontSize: 10,
                          marginTop: 3,
                          textAlign,
                        }}
                      >
                        {member.user.jobRole}
                      </Text>
                    )}
                  </View>

                  <View
                    style={[
                      styles.roleTag,
                      { backgroundColor: ui.accentSoft },
                    ]}
                  >
                    <Text
                      style={{
                        color: ui.accent,
                        fontSize: 10,
                        fontWeight: '800',
                      }}
                    >
                      {member.projectRole.name}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </Card>

          <SectionTitle ui={ui} align={textAlign}>
            نقش‌ها و مجوزها
          </SectionTitle>

          <Card ui={ui}>
            {project.roles.map((role) => (
              <View
                key={role.id}
                style={[
                  styles.roleItem,
                  { borderBottomColor: ui.border },
                ]}
              >
                <View style={[styles.row, { flexDirection: rowDirection }]}>
                  <ShieldCheck size={17} color={ui.accent} />
                  <Text style={{ color: ui.text, fontWeight: '800' }}>
                    {role.name}
                  </Text>
                </View>

                <Text
                  style={{
                    color: ui.muted,
                    fontSize: 10,
                    marginTop: 5,
                    textAlign,
                  }}
                >
                  {role.permissions.length} مجوز تعریف‌شده
                </Text>
              </View>
            ))}
          </Card>

          <SectionTitle ui={ui} align={textAlign}>
            زیرساخت پروژه
          </SectionTitle>

          <Card ui={ui}>
            <View
              style={[
                styles.infrastructure,
                { flexDirection: rowDirection },
              ]}
            >
              <BriefcaseBusiness size={20} color={ui.accent} />
              <View style={{ flex: 1 }}>
                <Text
                  style={{ color: ui.text, fontWeight: '800', textAlign }}
                >
                  فضای کاری اختصاصی
                </Text>
                <Text
                  style={{
                    color: ui.muted,
                    fontSize: 10,
                    marginTop: 4,
                    textAlign,
                  }}
                >
                  {project.workspace?.id || 'فضای کاری ثبت نشده است'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.infrastructure,
                { flexDirection: rowDirection },
              ]}
            >
              <MessageCircle size={20} color={ui.accent} />
              <View style={{ flex: 1 }}>
                <Text
                  style={{ color: ui.text, fontWeight: '800', textAlign }}
                >
                  اتاق گفت‌وگوی پروژه
                </Text>
                <Text
                  style={{
                    color: ui.muted,
                    fontSize: 10,
                    marginTop: 4,
                    textAlign,
                  }}
                >
                  {project.conversation?.title ||
                    'اتاق گفت‌وگو ثبت نشده است'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.infrastructure,
                { flexDirection: rowDirection },
              ]}
            >
              <Users size={20} color={ui.accent} />
              <View style={{ flex: 1 }}>
                <Text
                  style={{ color: ui.text, fontWeight: '800', textAlign }}
                >
                  سازنده پروژه
                </Text>
                <Text
                  style={{
                    color: ui.muted,
                    fontSize: 10,
                    marginTop: 4,
                    textAlign,
                  }}
                >
                  {project.createdBy?.name || 'نامشخص'}
                </Text>
              </View>
            </View>
          </Card>

          <SectionTitle ui={ui} align={textAlign}>
            گفت‌وگوی پروژه
          </SectionTitle>

          <Card ui={ui}>
            {membershipLoading ? (
              <View style={styles.center}>
                <ActivityIndicator size="small" color={ui.accent} />
                <Text style={{ color: ui.muted, marginTop: 8 }}>
                  در حال بررسی وضعیت عضویت در گفت‌وگو...
                </Text>
              </View>
            ) : (
              <>
                {!!conversationError && (
                  <View
                    style={[
                      styles.conversationError,
                      { backgroundColor: ui.accentSoft },
                    ]}
                  >
                    <Text
                      style={{
                        color: ui.danger,
                        textAlign,
                        fontSize: 12,
                      }}
                    >
                      {conversationError}
                    </Text>
                  </View>
                )}

                {conversationStatus === 'LEFT' ? (
                  <View
                    style={[
                      styles.conversationError,
                      { backgroundColor: ui.accentSoft },
                    ]}
                  >
                    <Text
                      style={{
                        color: ui.text,
                        textAlign,
                        fontWeight: '800',
                      }}
                    >
                      شما از گفت‌وگوی این پروژه خارج شده‌اید.
                    </Text>

                    <Text
                      style={{
                        color: ui.muted,
                        textAlign,
                        marginTop: 5,
                        fontSize: 11,
                        lineHeight: 20,
                      }}
                    >
                      عضویت و مجوزهای شما در پروژه همچنان برقرار است.
                      برای دسترسی مجدد می‌توانید به گفت‌وگو بازگردید.
                    </Text>

                    <Pressable
                      disabled={rejoiningConversation}
                      onPress={() => void handleRejoinConversation()}
                      style={[
                        styles.actionButton,
                        {
                          backgroundColor: ui.accent,
                          opacity: rejoiningConversation ? 0.5 : 1,
                        },
                      ]}
                    >
                      {rejoiningConversation ? (
                        <ActivityIndicator
                          size="small"
                          color="#FFFFFF"
                        />
                      ) : (
                        <Text
                          style={{
                            color: '#FFFFFF',
                            fontWeight: '800',
                          }}
                        >
                          بازگشت به گفت‌وگو
                        </Text>
                      )}
                    </Pressable>
                  </View>
                ) : conversationStatus === 'ACTIVE' ? (
                  <>
                    {conversationClosed && (
                      <View style={[styles.conversationError, { backgroundColor: ui.accentSoft }]}>
                        <Text style={{ color: ui.text, textAlign, fontWeight: '800', fontSize: 12 }}>
                          {canSendByRole
                            ? 'گفت‌وگوی این پروژه بسته است. شما به عنوان مدیر می‌توانید پیام بفرستید.'
                            : 'گفت‌وگوی این پروژه توسط مدیر بسته شده است. شما فقط می‌توانید پیام‌ها را ببینید.'}
                        </Text>
                      </View>
                    )}
                    {messagesLoading ? (
                      <View style={styles.center}>
                        <ActivityIndicator
                          size="small"
                          color={ui.accent}
                        />
                        <Text style={{ color: ui.muted, marginTop: 8 }}>
                          در حال دریافت پیام‌ها...
                        </Text>
                      </View>
                    ) : (
                      <>
                        {!!conversationError && (
                          <Pressable
                            onPress={() => void loadConversationMessages()}
                            style={[
                              styles.retry,
                              { backgroundColor: ui.accentSoft },
                            ]}
                          >
                            <Text
                              style={{
                                color: ui.accent,
                                fontWeight: '800',
                              }}
                            >
                              دریافت مجدد پیام‌ها
                            </Text>
                          </Pressable>
                        )}

                        {hasMoreMessages && (
                          <Pressable
                            disabled={olderMessagesLoading}
                            onPress={() => void loadOlderMessages()}
                            style={[
                              styles.loadOlder,
                              { backgroundColor: ui.accentSoft },
                            ]}
                          >
                            {olderMessagesLoading ? (
                              <ActivityIndicator
                                size="small"
                                color={ui.accent}
                              />
                            ) : (
                              <Text
                                style={{
                                  color: ui.accent,
                                  fontWeight: '800',
                                }}
                              >
                                دریافت پیام‌های قدیمی‌تر
                              </Text>
                            )}
                          </Pressable>
                        )}

                        {highlightMessageId && !messagesLoading && !olderMessagesLoading && !hasMoreMessages && !messages.some((item) => item.id === highlightMessageId) && (
                          <Text
                            style={{
                              color: ui.muted,
                              textAlign: 'center',
                              paddingVertical: 8,
                            }}
                          >
                            پیام مورد نظر یافت نشد.
                          </Text>
                        )}

                        {messages.length === 0 && !conversationError ? (
                          <Text
                            style={{
                              color: ui.muted,
                              textAlign: 'center',
                              paddingVertical: 20,
                            }}
                          >
                            هنوز پیامی در گفت‌وگوی این پروژه ثبت نشده است.
                            اولین پیام را ارسال کنید.
                          </Text>
                        ) : (
                          <ScrollView
                            ref={messagesScrollRef}
                            nestedScrollEnabled
                            keyboardShouldPersistTaps="handled"
                            showsVerticalScrollIndicator
                            style={styles.messagesScroll}
                            onContentSizeChange={() => {
                              if (shouldScrollToEndRef.current) {
                                shouldScrollToEndRef.current = false;
                                messagesScrollRef.current?.scrollToEnd({
                                  animated: false,
                                });
                              }
                            }}
                          >
                            {messages.map((message) => {
                              const highlighted = !!highlightMessageId && message.id === highlightMessageId;
                              return (
                              <View
                                key={message.id}
                                onLayout={(event) => {
                                  const y = event.nativeEvent.layout.y;
                                  if (highlighted && messagesScrollRef.current) {
                                    setTimeout(() => messagesScrollRef.current?.scrollTo({ y: Math.max(0, y - 80), animated: true }), 50);
                                  }
                                }}
                                style={[
                                  styles.messageItem,
                                  { borderBottomColor: ui.border },
                                  highlighted ? { backgroundColor: ui.accentSoft, borderRadius: 12, borderWidth: 1, borderColor: ui.accent, padding: 8 } : null,
                                ]}
                              >
                                <View
                                  style={[
                                    styles.messageHeader,
                                    { flexDirection: rowDirection },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color: ui.text,
                                      fontWeight: '800',
                                      flex: 1,
                                      textAlign,
                                    }}
                                  >
                                    {message.sender?.name ||
                                      'کاربر بدون نام'}
                                  </Text>

                                  <Text
                                    style={{
                                      color: ui.muted,
                                      fontSize: 10,
                                    }}
                                  >
                                    {new Date(
                                      message.createdAt,
                                    ).toLocaleString('fa-IR')}
                                  </Text>
                                </View>

                                <Text
                                  style={{
                                    color: ui.text,
                                    textAlign,
                                    lineHeight: 23,
                                    marginTop: 7,
                                  }}
                                >
                                  {message.isDeleted || message.deletedAt
                                    ? 'این پیام حذف شده است.'
                                    : message.content || ''}
                                </Text>

                                {!message.isDeleted && !message.deletedAt && message.topic ? (
                                  <Text style={{ color: ui.accent, fontSize: 10, marginTop: 4, textAlign, fontWeight: '700' }}>
                                    موضوع: {CHAT_TOPICS.find((item) => item.value === message.topic)?.label || message.topic}
                                  </Text>
                                ) : null}

                                {!message.isDeleted && !message.deletedAt && Array.isArray(message.attachments)
                                  ? message.attachments.map((file) =>
                                      String(file.mimeType || '').startsWith('image/') ? (
                                        <Pressable
                                          key={file.url}
                                          onPress={() => void Linking.openURL(uploadUrl(file.url))}
                                        >
                                          <Image
                                            source={{ uri: uploadUrl(file.url) }}
                                            style={styles.messageImage}
                                            resizeMode="cover"
                                          />
                                        </Pressable>
                                      ) : (
                                        <Pressable
                                          key={file.url}
                                          onPress={() => void Linking.openURL(uploadUrl(file.url))}
                                        >
                                          <Text style={{ color: ui.accent, fontSize: 11, marginTop: 6, fontWeight: '700', textAlign }}>
                                            📎 {file.name || 'فایل پیوست'}
                                          </Text>
                                        </Pressable>
                                      ),
                                    )
                                  : null}

                                {!message.isDeleted &&
                                !message.deletedAt &&
                                message.metadata?.latitude != null &&
                                message.metadata?.longitude != null ? (
                                  <Pressable
                                    onPress={() =>
                                      void Linking.openURL(
                                        `https://www.google.com/maps?q=${message.metadata!.latitude},${message.metadata!.longitude}`,
                                      )
                                    }
                                  >
                                    <Text style={{ color: ui.accent, fontSize: 11, marginTop: 6 }}>
                                      📍 مشاهده موقعیت روی نقشه
                                    </Text>
                                  </Pressable>
                                ) : null}

                                {!!message.editedAt && (
                                  <Text
                                    style={{
                                      color: ui.muted,
                                      fontSize: 9,
                                      textAlign,
                                      marginTop: 4,
                                    }}
                                  >
                                    ویرایش‌شده
                                  </Text>
                                )}
                              </View>
                            );
                          })}
                          </ScrollView>
                        )}
                      </>
                    )}

                    <View
                      style={[
                        styles.leaveConversationContainer,
                        { borderTopColor: ui.border },
                      ]}
                    >
                      <Pressable
                        disabled={leavingConversation}
                        onPress={handleLeaveConversation}
                        style={[
                          styles.loadOlder,
                          {
                            backgroundColor: ui.accentSoft,
                            marginTop: 12,
                            marginBottom: 0,
                            opacity: leavingConversation ? 0.5 : 1,
                          },
                        ]}
                      >
                        {leavingConversation ? (
                          <ActivityIndicator
                            size="small"
                            color={ui.accent}
                          />
                        ) : (
                          <Text
                            style={{
                              color: ui.danger,
                              fontWeight: '800',
                            }}
                          >
                            خروج از گفت‌وگو
                          </Text>
                        )}
                      </Pressable>
                    </View>

                    {canSendByRole && (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                        <View style={[styles.topicRow, { flexDirection: rowDirection }]}>
                          {CHAT_TOPICS.map((item) => {
                            const active = selectedTopic === item.value;
                            return (
                              <Pressable
                                key={item.value}
                                onPress={() => setSelectedTopic(active ? '' : item.value)}
                                style={[
                                  styles.topicChip,
                                  { backgroundColor: active ? ui.accentSoft : ui.surface, borderColor: active ? ui.accent : ui.border },
                                ]}
                              >
                                <Text style={{ color: active ? ui.accent : ui.muted, fontSize: 10, fontWeight: '700' }}>
                                  {item.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </ScrollView>
                    )}

                    {attachments.length > 0 && (
                      <View style={[styles.topicRow, { flexDirection: rowDirection, marginTop: 8 }]}>
                        {attachments.map((file, index) => (
                          <Pressable
                            key={`${file.uri}-${index}`}
                            onPress={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                            style={[styles.topicChip, { backgroundColor: ui.surface, borderColor: ui.border }]}
                          >
                            <Text style={{ color: ui.muted, fontSize: 9.5 }} numberOfLines={1}>
                              📎 {file.name} ✕
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}

                    <View
                      style={[
                        styles.messageComposer,
                        {
                          borderTopColor: ui.border,
                          flexDirection: rowDirection,
                        },
                      ]}
                    >
                      {canSendByRole && (
                        <Pressable
                          onPress={() => void handlePickProjectFiles()}
                          style={[styles.topicChip, { backgroundColor: ui.surface, borderColor: ui.border, paddingVertical: 9 }]}
                        >
                          <Text style={{ fontSize: 14 }}>📎</Text>
                        </Pressable>
                      )}
                      {canSendByRole && (
                        <Pressable
                          onPress={() => void handleSendProjectLocation()}
                          style={[styles.topicChip, { backgroundColor: ui.surface, borderColor: ui.border, paddingVertical: 9 }]}
                        >
                          <Text style={{ fontSize: 14 }}>📍</Text>
                        </Pressable>
                      )}
                      <TextInput
                        value={messageDraft}
                        onChangeText={setMessageDraft}
                        placeholder={canSendByRole ? 'پیام خود را بنویسید... برای منشن @نام‌اختصاری' : 'گفت‌وگو بسته است'}
                        placeholderTextColor={ui.muted}
                        multiline
                        maxLength={10000}
                        editable={!messageSending && canSendByRole}
                        textAlign={textAlign}
                        style={[
                          styles.messageInput,
                          {
                            color: ui.text,
                            backgroundColor: ui.bg,
                            borderColor: ui.border,
                          },
                        ]}
                      />

                      <Pressable
                        disabled={!canSend}
                        onPress={() => void handleSendMessage()}
                        style={[
                          styles.sendButton,
                          {
                            backgroundColor: ui.accent,
                            opacity: canSend ? 1 : 0.5,
                          },
                        ]}
                      >
                        {messageSending ? (
                          <ActivityIndicator
                            size="small"
                            color="#FFFFFF"
                          />
                        ) : (
                          <Text
                            style={{
                              color: '#FFFFFF',
                              fontWeight: '800',
                            }}
                          >
                            ارسال
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <View style={styles.center}>
                    <Text style={{ color: ui.muted, textAlign }}>
                      وضعیت عضویت در گفت‌وگو مشخص نیست.
                    </Text>

                    <Pressable
                      onPress={() => void loadConversationMembership()}
                      style={[
                        styles.retry,
                        { backgroundColor: ui.accentSoft },
                      ]}
                    >
                      <Text
                        style={{
                          color: ui.accent,
                          fontWeight: '800',
                        }}
                      >
                        بررسی مجدد وضعیت عضویت
                      </Text>
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </AppScreen>
  );
}

function InfoRow({
  label,
  value,
  ui,
  textAlign,
}: {
  label: string;
  value?: string | null;
  ui: ReturnType<typeof getUi>;
  textAlign: 'left' | 'right';
}) {
  if (!value) return null;

  return (
    <View style={styles.infoRow}>
      <Text style={{ color: ui.muted, fontSize: 11, textAlign }}>
        {label}
      </Text>
      <Text
        style={{
          color: ui.text,
          fontSize: 12,
          fontWeight: '700',
          textAlign,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    padding: 30,
  },
  row: {
    alignItems: 'center',
    gap: 9,
  },
  projectName: {
    fontSize: 18,
    fontWeight: '900',
  },
  code: {
    fontSize: 10,
    marginTop: 7,
  },
  description: {
    fontSize: 12,
    lineHeight: 21,
    marginTop: 12,
  },
  status: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  infoRow: {
    paddingVertical: 9,
    gap: 5,
  },
  member: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  roleTag: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  roleItem: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  infrastructure: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  retry: {
    marginTop: 14,
    borderRadius: 10,
    padding: 11,
    alignItems: 'center',
  },
  note: {
    fontSize: 10,
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 15,
  },
  conversationError: {
    borderRadius: 10,
    padding: 11,
    marginBottom: 12,
  },
  loadOlder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 11,
    borderRadius: 10,
    marginBottom: 12,
  },
  actionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 14,
  },
  leaveConversationContainer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
    paddingTop: 2,
  },
  messagesScroll: {
    maxHeight: 360,
  },
  messageItem: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  messageHeader: {
    alignItems: 'center',
    gap: 10,
  },
  messageComposer: {
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 14,
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  messageInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 12,
  },
  sendButton: {
    minWidth: 62,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  messageImage: {
    width: 180,
    height: 140,
    borderRadius: 10,
    marginTop: 6,
    backgroundColor: '#e5e7eb',
  },
  topicRow: {
    flexWrap: 'nowrap',
    gap: 6,
  },
  topicChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
