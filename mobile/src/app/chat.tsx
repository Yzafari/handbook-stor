import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type ScrollViewInstance,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Paperclip, Send, ShieldCheck, Trash2, Users } from 'lucide-react-native';

import { AppScreen } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { useSubscriptionStatus } from '../features/subscription/SubscriptionStatusContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import { subscribeRealtime, subscribeRoom, unsubscribeRoom } from '../core/realtime';
import { getApiBaseUrl } from '../core/network/api';
import {
  chatErrorMessage,
  deletePublicMessage,
  getPublicChat,
  getPublicMembers,
  getPublicMessages,
  joinPublicChat,
  leavePublicChat,
  requestCurrentLocation,
  sendPublicMessage,
  setPublicMemberStatus,
  uploadChatFile,
} from '../core/network/chat';
import type { ChatMessage, PickedChatFile, PublicChatInfo, PublicChatMember } from '../core/network/chat';

const ALLOWED_TYPES = [
  'image/*',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const GROUP_RULES =
  'لطفا در این گروه فقط سوالات و مشکلات فنی و مهندسی جهت استفاده از تجربه همکاران در سایر نقاط کشور پرسیده شود، هرگونه سوالات غیر مرتبط باعث خروج دائمی از این گروه توسط ادمین می‌شود.';

function absoluteUrl(url: string): string {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  try {
    const base = getApiBaseUrl();
    const origin = base.replace(/\/api\/v\d+\/?$/, '');
    return `${origin}${url}`;
  } catch {
    return url;
  }
}

function ChatScreenInner() {
  const { user } = useAuth();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const insets = useSafeAreaInsets();

  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase());

  const [view, setView] = useState<'chat' | 'members'>('chat');
  const [info, setInfo] = useState<PublicChatInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);
  const [infoError, setInfoError] = useState('');
  const [joining, setJoining] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [messagesError, setMessagesError] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState<PickedChatFile[]>([]);

  const [members, setMembers] = useState<PublicChatMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState('');
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const params = useLocalSearchParams<{ highlightMessageId?: string | string[] }>();
  const highlightMessageId = Array.isArray(params.highlightMessageId) ? params.highlightMessageId[0] : params.highlightMessageId;

  const loadInfo = useCallback(async () => {
    setInfoLoading(true);
    setInfoError('');
    try {
      const result = await getPublicChat();
      setInfo(result);
    } catch (error) {
      setInfoError(chatErrorMessage(error, 'دریافت اطلاعات گفت‌وگوی عمومی ناموفق بود.'));
    } finally {
      setInfoLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async () => {
    setMessagesLoading(true);
    setMessagesError('');
    try {
      const result = await getPublicMessages({ limit: 30 });
      setMessages(result.items);
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (error) {
      setMessagesError(chatErrorMessage(error, 'دریافت پیام‌ها ناموفق بود.'));
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  const loadOlder = useCallback(async () => {
    if (!nextCursor || loadingOlderMessages) return;
    setLoadingOlderMessages(true);
    try {
      const result = await getPublicMessages({ cursor: nextCursor, limit: 30 });
      setMessages((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...result.items.filter((item) => !ids.has(item.id)), ...current];
      });
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (error) {
      setMessagesError(chatErrorMessage(error, 'دریافت پیام‌های قدیمی‌تر ناموفق بود.'));
    } finally {
      setLoadingOlderMessages(false);
    }
  }, [nextCursor, loadingOlderMessages]);

  const loadMembers = useCallback(async () => {
    setMembersLoading(true);
    setMembersError('');
    try {
      setMembers(await getPublicMembers());
    } catch (error) {
      setMembersError(chatErrorMessage(error, 'دریافت اعضای گروه عمومی ناموفق بود.'));
    } finally {
      setMembersLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    return () => {
      leaveTimerRef.current = setTimeout(() => {
        if (info?.membership?.isMember) {
          void leavePublicChat().catch(() => {});
        }
      }, 0);
    };
  }, [info?.membership?.isMember]);

  useEffect(() => {
    if (info?.canRead) void loadMessages();
    else setMessages([]);
  }, [info?.canRead, loadMessages]);

  useEffect(() => {
    if (!highlightMessageId) return;
    if (messages.some((item) => item.id === highlightMessageId)) return;
    if (!hasMore || loadingOlderMessages || messagesLoading) return;
    void loadOlder();
  }, [highlightMessageId, messages, hasMore, loadingOlderMessages, messagesLoading, loadOlder]);

  useEffect(() => {
    if (view === 'members' && isAdmin) void loadMembers();
  }, [view, isAdmin, loadMembers]);

  useEffect(() => {
    if (!info?.canRead || !info.conversationId) return undefined;
    const room = `public:${info.conversationId}`;
    subscribeRoom(room);
    const unsubscribe = subscribeRealtime((event, payload) => {
      if (event === 'realtime.reconnected') {
        void loadMessages();
        return;
      }
      if (event === 'chat.member.updated' && payload?.userId === user?.id) {
        void loadInfo();
        return;
      }
      if (payload?.conversationId !== info.conversationId) return;
      if (event === 'chat.message.created' && payload.message) {
        setMessages((current) => {
          if (current.some((item) => item.id === payload.message.id)) return current;
          return [...current, payload.message];
        });
      } else if ((event === 'chat.message.updated' || event === 'chat.message.deleted') && payload.message) {
        setMessages((current) =>
          current.map((item) => (item.id === payload.message.id ? payload.message : item))
        );
      }
    });
    return () => {
      unsubscribe();
      unsubscribeRoom(room);
    };
  }, [info?.canRead, info?.conversationId, loadMessages, loadInfo, user?.id]);

  const handleJoin = async () => {
    setJoining(true);
    try {
      await joinPublicChat();
      await loadInfo();
    } catch (error) {
      setInfoError(chatErrorMessage(error, 'ورود به گفت‌وگو ناموفق بود.'));
    } finally {
      setJoining(false);
    }
  };

  const handleMemberStatus = (member: PublicChatMember) => {
    const nextStatus = member.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    const title = nextStatus === 'DISABLED' ? 'غیرفعال‌سازی عضو' : 'فعال‌سازی عضو';
    const body =
      nextStatus === 'DISABLED'
        ? `${member.user?.name || 'این کاربر'} از گروه عمومی غیرفعال شود؟`
        : `${member.user?.name || 'این کاربر'} دوباره فعال شود؟`;
    Alert.alert(title, body, [
      { text: 'انصراف', style: 'cancel' },
      {
        text: nextStatus === 'DISABLED' ? 'غیرفعال' : 'فعال',
        style: nextStatus === 'DISABLED' ? 'destructive' : 'default',
        onPress: async () => {
          setMemberBusyId(member.userId);
          try {
            const updated = await setPublicMemberStatus(member.userId, nextStatus);
            setMembers((current) =>
              current.map((item) => (item.userId === member.userId ? { ...item, ...updated } : item))
            );
          } catch (error) {
            Alert.alert('خطا', chatErrorMessage(error, 'تغییر وضعیت عضو ناموفق بود.'));
          } finally {
            setMemberBusyId(null);
          }
        },
      },
    ]);
  };

  const pickFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ALLOWED_TYPES,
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
    } catch (error) {
      Alert.alert('خطا', chatErrorMessage(error, 'انتخاب فایل ناموفق بود.'));
    }
  };

  const deliver = useCallback(async (payload: Record<string, any>) => {
    const message = await sendPublicMessage(payload);
    setMessages((current) =>
      current.some((item) => item.id === message.id) ? current : [...current, message]
    );
    return message;
  }, []);

  const handleSend = async () => {
    if (sending || !info?.canWrite) return;
    const body = text.trim();
    if (!body && attachments.length === 0) return;
    setSending(true);
    setMessagesError('');
    try {
      const uploaded = [];
      for (const file of attachments) {
        uploaded.push(await uploadChatFile(file));
      }
      const payload: Record<string, any> = {
        content: body || undefined,
        attachments: uploaded.length ? uploaded : undefined,
        mentionedUserIds: [],
      };
      if (uploaded.length) {
        payload.type = String(uploaded[0].mimeType || '').startsWith('image/') ? 'IMAGE' : 'FILE';
      }
      await deliver(payload);
      setText('');
      setAttachments([]);
      scrollRef.current?.scrollToEnd({ animated: true });
    } catch (error) {
      setMessagesError(chatErrorMessage(error, 'ارسال پیام ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  const handleSendLocation = async () => {
    if (sending || !info?.canWrite) return;
    setSending(true);
    setMessagesError('');
    try {
      // GPS is only recorded after the user grants permission.
      const coords = await requestCurrentLocation();
      if (!coords) {
        Alert.alert('دسترسی به موقعیت', 'اجازه دسترسی به موقعیت داده نشد.');
        return;
      }
      await deliver({ type: 'LOCATION', metadata: coords });
    } catch (error) {
      setMessagesError(chatErrorMessage(error, 'ارسال موقعیت ناموفق بود.'));
    } finally {
      setSending(false);
    }
  };

  const handleDelete = (message: ChatMessage) => {
    Alert.alert('حذف پیام', 'این پیام حذف شود؟', [
      { text: 'انصراف', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          try {
            const updated = await deletePublicMessage(message.id);
            setMessages((current) => current.map((item) => (item.id === updated.id ? updated : item)));
          } catch (error) {
            Alert.alert('خطا', chatErrorMessage(error, 'حذف پیام ناموفق بود.'));
          }
        },
      },
    ]);
  };

  const renderedMessages = useMemo(() => messages, [messages]);

  return (
    <AppScreen title="گفت‌وگوی همکاران" subtitle={GROUP_RULES} scroll={false} largeText edges={['top', 'left', 'right']}>
      {isAdmin && (
        <View style={[styles.tabs, { flexDirection: rowDirection }]}>
          {[
            { key: 'chat', label: 'گفت‌وگوی عمومی' },
            { key: 'members', label: 'مدیریت اعضا' },
          ].map((item) => {
            const active = view === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setView(item.key as 'chat' | 'members')}
                style={[
                  styles.tab,
                  { backgroundColor: active ? ui.accentSoft : ui.surface, borderColor: active ? ui.accent : ui.border },
                ]}
              >
                <Text style={{ color: active ? ui.accent : ui.muted, fontSize: 14, fontWeight: '800' }}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {view === 'members' && isAdmin ? (
        <ScrollView contentContainerStyle={styles.projectsList} showsVerticalScrollIndicator={false}>
          <View style={[styles.membersHeader, { flexDirection: rowDirection }]}>
            <ShieldCheck size={18} color={ui.accent} />
            <Text style={{ color: ui.text, fontWeight: '800', fontSize: 15, flex: 1, textAlign }}>
              عضویت هر کاربر را فعال یا غیرفعال کنید. کاربر غیرفعال‌شده نمی‌تواند وارد گروه شود.
            </Text>
          </View>
          {membersLoading ? (
            <ActivityIndicator color={ui.accent} style={{ marginTop: 24 }} />
          ) : membersError ? (
            <Pressable onPress={() => void loadMembers()} style={[styles.actionWide, { backgroundColor: ui.accentSoft }]}>
              <Text style={{ color: ui.accent, fontWeight: '800', textAlign }}>{membersError} — تلاش مجدد</Text>
            </Pressable>
          ) : members.length === 0 ? (
            <Text style={{ color: ui.muted, textAlign, marginTop: 24, fontSize: 14 }}>عضوی یافت نشد.</Text>
          ) : (
            members.map((member) => {
              const active = member.status === 'ACTIVE';
              const statusLabel =
                member.status === 'ACTIVE'
                  ? 'فعال'
                  : member.status === 'DISABLED'
                    ? 'غیرفعال‌شده توسط مدیر'
                    : 'خارج‌شده';
              return (
                <View
                  key={member.id}
                  style={[styles.projectCard, { backgroundColor: ui.surface, borderColor: ui.border, flexDirection: rowDirection }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: ui.text, fontWeight: '800', fontSize: 14.5, textAlign }}>
                      {member.user?.name || 'کاربر بدون نام'}
                    </Text>
                    <Text style={{ color: ui.muted, fontSize: 12, marginTop: 3, textAlign, writingDirection: 'ltr' }}>
                      {member.user?.chatAlias ? `@${member.user.chatAlias}` : member.user?.email || member.userId}
                    </Text>
                    <Text
                      style={{
                        color: active ? ui.accent : ui.danger,
                        fontSize: 12,
                        marginTop: 4,
                        fontWeight: '800',
                        textAlign,
                      }}
                    >
                      {statusLabel}
                    </Text>
                  </View>
                  <Pressable
                    disabled={memberBusyId === member.userId}
                    onPress={() => handleMemberStatus(member)}
                    style={[styles.memberAction, { backgroundColor: active ? ui.dangerSoft : ui.accentSoft }]}
                  >
                    {memberBusyId === member.userId ? (
                      <ActivityIndicator size="small" color={active ? ui.danger : ui.accent} />
                    ) : (
                      <Text style={{ color: active ? ui.danger : ui.accent, fontWeight: '800', fontSize: 12 }}>
                        {active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                      </Text>
                    )}
                  </Pressable>
                </View>
              );
            })
          )}
        </ScrollView>
      ) : infoLoading ? (
        <ActivityIndicator color={ui.accent} style={{ marginTop: 24 }} />
      ) : infoError ? (
        <Pressable onPress={() => void loadInfo()} style={[styles.actionWide, { backgroundColor: ui.accentSoft }]}>
          <Text style={{ color: ui.accent, fontWeight: '800', textAlign }}>{infoError} — تلاش مجدد</Text>
        </Pressable>
      ) : info?.isClosed ? (
        <Text style={{ color: ui.danger, textAlign, marginTop: 20, fontSize: 14, lineHeight: 23 }}>
          گفت‌وگوی عمومی توسط مدیر غیرفعال شده است. برای فعال‌سازی با مدیر سامانه تماس بگیرید.
        </Text>
      ) : info?.membership?.disabledByAdmin ? (
        <Text style={{ color: ui.danger, textAlign, marginTop: 20, fontSize: 14, lineHeight: 23 }}>
          عضویت شما در گفت‌وگوی عمومی توسط مدیر غیرفعال شده است. برای فعال‌سازی با مدیر سامانه تماس بگیرید.
        </Text>
      ) : !info?.membership?.isMember ? (
        <View style={[styles.joinBox, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <Users size={22} color={ui.accent} />
          <Text style={{ color: ui.text, textAlign, fontWeight: '800', fontSize: 15, marginTop: 8 }}>
            هنوز عضو گفت‌وگوی عمومی همکاران نیستید.
          </Text>
          <Text style={{ color: ui.muted, textAlign, fontSize: 13, marginTop: 6, lineHeight: 22 }}>
            با عضویت می‌توانید پیام، تصویر و فایل با همکاران صنعت برق به اشتراک بگذارید.
          </Text>
          <Pressable
            disabled={joining}
            onPress={() => void handleJoin()}
            style={[styles.actionWide, { backgroundColor: ui.accent, marginTop: 12, alignSelf: 'stretch' }]}
          >
            {joining ? <ActivityIndicator size="small" color="#fff" /> : (
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>پیوستن به گفت‌وگوی عمومی</Text>
            )}
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.messages}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {messagesError ? (
              <Text style={{ color: ui.danger, textAlign, marginBottom: 8, fontSize: 13 }}>{messagesError}</Text>
            ) : null}
            {hasMore && (
              <Pressable onPress={() => void loadOlder()} style={[styles.actionWide, { backgroundColor: ui.accentSoft, marginBottom: 10 }]}>
                <Text style={{ color: ui.accent, fontWeight: '800', fontSize: 13 }}>دریافت پیام‌های قدیمی‌تر</Text>
              </Pressable>
            )}
            {highlightMessageId && !messagesLoading && !loadingOlderMessages && !hasMore && !messages.some((item) => item.id === highlightMessageId) && (
              <Text style={{ color: ui.muted, textAlign, marginBottom: 8, fontSize: 13 }}>
                پیام مورد نظر یافت نشد.
              </Text>
            )}
            {messagesLoading && renderedMessages.length === 0 ? (
              <ActivityIndicator color={ui.accent} style={{ marginTop: 20 }} />
            ) : renderedMessages.length === 0 ? (
              <Text style={{ color: ui.muted, textAlign, marginTop: 24, fontSize: 14 }}>
                هنوز پیامی نیست. اولین پیام را بنویسید.
              </Text>
            ) : (
              renderedMessages.map((message) => {
                const mine = message.sender?.id === user?.id;
                const deleted = message.isDeleted || Boolean(message.deletedAt);
                const files = Array.isArray(message.attachments) ? message.attachments : [];
                const highlighted = !!highlightMessageId && message.id === highlightMessageId;
                return (
                  <View
                    key={message.id}
                    onLayout={(event) => {
                      const y = event.nativeEvent.layout.y;
                      if (highlighted && scrollRef.current) {
                        setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 80), animated: true }), 50);
                      }
                    }}
                    style={[styles.bubbleRow, { justifyContent: mine ? 'flex-start' : 'flex-end' }, highlighted ? { backgroundColor: ui.accentSoft, borderRadius: 12, padding: 4 } : null]}
                  >
                    <View style={[styles.bubble, { backgroundColor: mine ? ui.accentSoft : ui.surface, borderColor: highlighted ? ui.accent : ui.border, borderWidth: highlighted ? 2 : 1 }]}>
                      <View style={[styles.bubbleHeader, { flexDirection: rowDirection }]}>
                        <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '800', textAlign }}>
                          {message.sender?.name || 'کاربر'}
                        </Text>
                        <Text style={{ color: ui.muted, fontSize: 11 }}>
                          {new Date(message.createdAt).toLocaleString('fa-IR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                      {!deleted && message.topic ? (
                        <Text style={{ color: ui.accent, fontSize: 11.5, marginTop: 3, fontWeight: '700' }}>موضوع: {message.topic}</Text>
                      ) : null}
                      <Text style={{ color: ui.text, fontSize: 14.5, lineHeight: 24, marginTop: 4, textAlign }}>
                        {deleted ? 'این پیام حذف شده است.' : message.content}
                      </Text>
                      {!deleted && files.map((file) =>
                        String(file.mimeType || '').startsWith('image/') ? (
                          <Pressable key={file.url} onPress={() => void Linking.openURL(absoluteUrl(file.url))}>
                            <Image source={{ uri: absoluteUrl(file.url) }} style={styles.attachmentImage} resizeMode="cover" />
                          </Pressable>
                        ) : (
                          <Pressable key={file.url} onPress={() => void Linking.openURL(absoluteUrl(file.url))}>
                            <Text style={{ color: ui.accent, fontSize: 13, marginTop: 6, fontWeight: '700' }}>
                              📎 {file.name || 'فایل پیوست'}
                            </Text>
                          </Pressable>
                        )
                      )}
                      {!deleted && message.metadata?.url ? (
                        <Pressable onPress={() => void Linking.openURL(message.metadata!.url!)}>
                          <Text style={{ color: ui.accent, fontSize: 13, marginTop: 5 }} numberOfLines={1}>
                            🔗 {message.metadata.url}
                          </Text>
                        </Pressable>
                      ) : null}
                      {!deleted && message.metadata?.latitude != null && message.metadata?.longitude != null ? (
                        <Pressable
                          onPress={() =>
                            void Linking.openURL(
                              `https://www.google.com/maps?q=${message.metadata!.latitude},${message.metadata!.longitude}`
                            )
                          }
                        >
                          <Text style={{ color: ui.accent, fontSize: 13, marginTop: 5 }}>📍 مشاهده موقعیت روی نقشه</Text>
                        </Pressable>
                      ) : null}
                      {!deleted && (mine || isAdmin) ? (
                        <Pressable onPress={() => handleDelete(message)} style={styles.deleteButton}>
                          <Trash2 size={12} color={ui.danger} />
                          <Text style={{ color: ui.danger, fontSize: 11.5 }}>حذف</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {attachments.length > 0 && (
            <View style={[styles.attachmentRow, { flexDirection: rowDirection }]}>
              {attachments.map((file, index) => (
                <Pressable
                  key={`${file.uri}-${index}`}
                  onPress={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                  style={[styles.attachmentChip, { backgroundColor: ui.surface, borderColor: ui.border }]}
                >
                  <Paperclip size={11} color={ui.muted} />
                  <Text style={{ color: ui.muted, fontSize: 11.5 }} numberOfLines={1}>{file.name} ✕</Text>
                </Pressable>
              ))}
            </View>
          )}

          {info.canWrite ? (
            <View style={[styles.composer, { flexDirection: rowDirection, borderTopColor: ui.border, backgroundColor: ui.bg, paddingBottom: insets.bottom + 12 }]}>
              <Pressable onPress={() => void pickFiles()} style={[styles.iconButton, { backgroundColor: ui.surface, borderColor: ui.border }]}>
                <Paperclip size={17} color={ui.muted} />
              </Pressable>
              <Pressable onPress={() => void handleSendLocation()} style={[styles.iconButton, { backgroundColor: ui.surface, borderColor: ui.border }]}>
                <Text style={{ fontSize: 15 }}>📍</Text>
              </Pressable>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="پیام... برای منشن @نام‌اختصاری"
                placeholderTextColor={ui.muted}
                multiline
                style={[styles.input, { color: ui.text, backgroundColor: ui.surface, borderColor: ui.border, textAlign }]}
              />
              <Pressable
                onPress={() => void handleSend()}
                disabled={sending || (!text.trim() && attachments.length === 0)}
                style={[styles.send, { backgroundColor: (text.trim() || attachments.length) ? ui.accent : ui.surfaceAlt }]}
                accessibilityLabel="ارسال پیام"
              >
                {sending ? <ActivityIndicator size="small" color="#fff" /> : (
                  <Send size={17} color={(text.trim() || attachments.length) ? '#04140E' : ui.muted} />
                )}
              </Pressable>
            </View>
          ) : (
            <Text style={{ color: ui.muted, fontSize: 12, textAlign, marginTop: 8 }}>ارسال پیام برای شما غیرفعال است.</Text>
          )}
        </KeyboardAvoidingView>
      )}
    </AppScreen>
  );
}

/** Expired users see the subscription prompt instead of the chat. */
export default function ChatScreen() {
  const { isExpired } = useSubscriptionStatus();
  const router = useRouter();
  const { isDark, textAlign } = useDesignTokens();
  const ui = getUi(isDark);

  if (isExpired) {
    return (
      <AppScreen title="گفت‌وگوی همکاران">
        <View style={{ backgroundColor: ui.surface, borderRadius: 18, borderWidth: 1, borderColor: ui.border, padding: 20, gap: 14 }}>
          <Text style={{ color: ui.text, fontSize: 15, fontWeight: '800', lineHeight: 26, textAlign }}>
            برای استفاده از گفتگوی همکاران، اشتراک تهیه کنید
          </Text>
          <Text style={{ color: ui.muted, fontSize: 13, lineHeight: 22, textAlign }}>
            دوره آزمایشی یا پلن شما به پایان رسیده است. برای دسترسی کامل به هندبوک توزیع، اشتراک تهیه کنید.
          </Text>
          <Pressable
            onPress={() => router.replace('/subscription')}
            style={{ backgroundColor: ui.accent, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}
            accessibilityRole="button"
          >
            <Text style={{ color: '#04140E', fontWeight: '800', fontSize: 14 }}>خرید / تمدید اشتراک</Text>
          </Pressable>
        </View>
      </AppScreen>
    );
  }

  return <ChatScreenInner />;
}

const styles = StyleSheet.create({
  tabs: { gap: 8, marginBottom: 10 },
  tab: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  projectsList: { paddingBottom: 20, gap: 8 },
  projectCard: { alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 8 },
  membersHeader: { alignItems: 'center', gap: 8, marginBottom: 6 },
  memberAction: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 96, alignItems: 'center' },
  joinBox: { borderWidth: 1, borderRadius: 16, padding: 18, marginTop: 16, alignItems: 'center' },
  actionWide: { borderRadius: 12, padding: 12, alignItems: 'center' },
  messages: { paddingBottom: 16, flexGrow: 1 },
  bubbleRow: { flexDirection: 'row', marginBottom: 8 },
  bubble: { maxWidth: '88%', borderWidth: 1, borderRadius: 14, padding: 10 },
  bubbleHeader: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  attachmentImage: { width: 270, height: 215, maxWidth: '100%', borderRadius: 10, marginTop: 6, backgroundColor: '#e5e7eb' },
  deleteButton: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6, alignSelf: 'flex-end' },
  attachmentRow: { flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  attachmentChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5, maxWidth: 160 },
  composer: { alignItems: 'flex-end', gap: 6, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  iconButton: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, maxHeight: 100, borderWidth: 1, borderRadius: 13, paddingHorizontal: 11, paddingVertical: 9, fontSize: 14.5 },
  send: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
