import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  DeviceEventEmitter,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Bell, Camera, Ticket } from 'lucide-react-native';
import { AppScreen, Card, SectionTitle } from '../features/common/AppScreen';
import { ConnectionTestCard } from '../features/diagnostics/ConnectionTestCard';
import { useAuth } from '../core/auth/AuthContext';
import { api, getApiBaseUrl } from '../core/network/api';
import { apiErrorMessage } from '../core/network/errors';
import { JOB_ROLE_LABELS } from '../core/localization/jobRoles';
import { PROVINCES } from '../core/localization/provinces';
import type { ProvinceInfo } from '../core/localization/provinces';
import { useAppSettings, type AppLanguage, type AppTheme } from '../core/settings/AppSettingsContext';
import { getJobRoleAvatar, getLocalizedJobRole, getLocalizedProvince } from '../core/localization/labels';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi, type Ui } from '../core/theme/gridhandUi';
import { isGiftSubscription, subscriptionPlanName, toPersianNumber } from '../features/subscription/subscriptionPlans';
import { useSubscriptionStatus } from '../features/subscription/SubscriptionStatusContext';
import {
  canUseConnectionTest,
  isValidContactPhone,
  normalizeContactPhone,
  resolveAvatarUrl,
} from '../features/profile/profile';

type Selector = 'province' | 'jobRole' | null;

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export default function ProfileScreen() {
  const router = useRouter();
  const { user, logout, updateProfile, applyAvatar } = useAuth();
  const { t, language, theme, notificationsEnabled, setLanguage, setTheme, setNotificationsEnabled } = useAppSettings();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const subscriptionStatus = useSubscriptionStatus();
  const ui = getUi(isDark);
  const s = useMemo(() => createStyles(ui, textAlign, rowDirection), [ui, textAlign, rowDirection]);

  const [selector, setSelector] = useState<Selector>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [subscription, setSubscription] = useState<any>(null);
  const [unreadTickets, setUnreadTickets] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [contactPhone, setContactPhone] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState('');
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const apiBase = useMemo(() => {
    try { return getApiBaseUrl(); } catch { return ''; }
  }, []);

  useEffect(() => {
    setProfileName(user?.name ?? '');
    setAvatarUrl(user?.avatarUrl ?? null);
  }, [user?.id, user?.name, user?.avatarUrl]);

  // Unread badges for notifications and tickets. Reload on every focus so the
  // profile stays in sync after opening or closing a ticket.
  const loadUnread = useCallback(() => {
    if (!user) {
      setUnreadTickets(0);
      setUnreadNotifications(0);
      return undefined;
    }
    let active = true;
    api.get('/tickets/unread-count')
      .then((response) => { if (active) setUnreadTickets(Number(response.data?.data?.unread) || 0); })
      .catch(() => {});
    api.get('/users/me/dashboard')
      .then((response) => { if (active) setUnreadNotifications(Number(response.data?.data?.unreadNotifications) || 0); })
      .catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('notification-unread-changed', (count: any) => {
      if (typeof count === 'number') {
        if (count >= 0) setUnreadNotifications(count);
        else setUnreadNotifications((current) => Math.max(0, current - 1));
      }
    });
    return () => sub.remove();
  }, []);

  useFocusEffect(useCallback(() => loadUnread(), [loadUnread]));

  useEffect(() => {
    if (!user) { setSubscription(null); setContactPhone(''); return; }
    let active = true;
    api.get('/subscriptions/me')
      .then((response) => { if (active) setSubscription(response.data?.data?.subscription ?? null); })
      .catch(() => { if (active) setSubscription(null); });
    api.get('/users/me')
      .then((response) => {
        if (!active) return;
        const me = response.data?.data?.user ?? response.data?.data;
        if (!me) return;
        setProfileName(me.fullName ?? me.name ?? '');
        setContactPhone(me.phone ?? '');
        if (me.avatarUrl) setAvatarUrl(me.avatarUrl);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user?.id]);

  const province = PROVINCES.find(item => item.value === user?.province);
  const options = useMemo(() => selector === 'province'
    ? PROVINCES.map(item => ({ value: item.value, label: getLocalizedProvince(item.value, language) }))
    : Object.entries(JOB_ROLE_LABELS).map(([value]) => ({ value, label: getLocalizedJobRole(value, language) })), [selector, language]);

  const avatarSource = avatarPreview ?? resolveAvatarUrl(avatarUrl ?? user?.avatarUrl, apiBase);

  const choose = async (value: string) => {
    if (!user) { setSelector(null); router.push('/login'); return; }
    setSaving(true); setError('');
    try { await updateProfile(selector === 'province' ? { province: value } : { jobRole: value }); setSelector(null); }
    catch (e: any) { setError(apiErrorMessage(e, t('profileSaveError'))); }
    finally { setSaving(false); }
  };

  const saveAccount = async () => {
    if (!user) { router.push('/login'); return; }
    const name = profileName.trim();
    if (name.length < 2) { setError('نام و نام خانوادگی باید حداقل ۲ کاراکتر باشد.'); return; }
    if (!isValidContactPhone(contactPhone)) { setError('شماره تماس معتبر نیست. نمونه: 09121234567'); return; }
    const phone = normalizeContactPhone(contactPhone);
    const q = securityQuestion.trim();
    const a = securityAnswer.trim();
    if ((q && !a) || (!q && a)) { setError('سوال امنیتی و پاسخ آن را با هم وارد کنید.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      await updateProfile({ fullName: name, phone, ...(q && a ? { securityQuestion: q, securityAnswer: a } : {}) });
      setProfileName(name);
      setContactPhone(phone);
      if (q && a) { setSecurityQuestion(''); setSecurityAnswer(''); }
      setNotice('اطلاعات حساب ذخیره شد.');
    } catch (e: any) {
      setError(apiErrorMessage(e, t('profileSaveError')));
    } finally {
      setSaving(false);
    }
  };

  const pickAvatar = async () => {
    if (!user) { router.push('/login'); return; }
    if (avatarUploading) return;
    setError(''); setNotice('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/png', 'image/webp'],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      if (asset.size && asset.size > MAX_AVATAR_BYTES) {
        setError('حجم عکس نباید بیشتر از ۲ مگابایت باشد.');
        return;
      }
      setAvatarUploading(true);
      const prepared = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: 512 } }],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
      );
      setAvatarPreview(prepared.uri);
      const form = new FormData();
      form.append('avatar', { uri: prepared.uri, name: 'avatar.jpg', type: 'image/jpeg' } as any);
      const response = await api.post('/users/me/avatar', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl = response.data?.data?.avatarUrl ?? null;
      if (!uploadedUrl) throw new Error('پاسخ سرور برای عکس پروفایل معتبر نیست.');
      setAvatarUrl(uploadedUrl);
      await applyAvatar(uploadedUrl);
      setNotice('عکس پروفایل ذخیره شد.');
    } catch (e: any) {
      setAvatarPreview(null);
      setError(apiErrorMessage(e, 'ثبت عکس پروفایل ناموفق بود.'));
    } finally {
      setAvatarUploading(false);
    }
  };

  const toggleNotifications = async (value: boolean) => {
    setError(''); setNotice('');
    try {
      await setNotificationsEnabled(value);
      setNotice(value ? 'اعلان‌ها فعال شد.' : 'اعلان‌ها غیرفعال شد.');
    } catch {
      setError('ذخیرهٔ تنظیم اعلان‌ها ناموفق بود.');
    }
  };

  const languages: Array<{ value: AppLanguage; label: string }> = [
    { value: 'fa', label: t('persian') }, { value: 'ku', label: t('kurdish') }, { value: 'en', label: t('english') },
  ];
  const themes: Array<{ value: AppTheme; label: string }> = [
    { value: 'auto', label: t('autoTheme') }, { value: 'system', label: t('systemTheme') },
    { value: 'light', label: t('lightTheme') }, { value: 'dark', label: t('darkTheme') },
  ];

  const renderProvince = (item: ProvinceInfo) => <View key={item.value} style={[s.companyCard, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
    <Text style={[s.companyName, { color: ui.text, textAlign }]}>{item.company}</Text>
    <Pressable onPress={() => Linking.openURL(item.website)}>
      <Text style={[s.website, { textAlign }]}>{item.website}</Text>
    </Pressable>
    {!!item.note && <Text style={[s.note, { color: ui.muted, textAlign }]}>{item.note}</Text>}
    {item.alternateWebsite && (
      <Pressable onPress={() => Linking.openURL(item.alternateWebsite!)}>
        <Text style={[s.website, { textAlign }]}>{t('alternateWebsite')}: {item.alternateWebsite}</Text>
      </Pressable>
    )}
  </View>;

  return (
    <AppScreen title="پروفایل و تنظیمات" subtitle="اطلاعات حساب، تنظیمات برنامه و اعلان‌ها">
      <Card ui={ui} style={s.profileCard}>
        <Pressable
          onPress={() => void pickAvatar()}
          disabled={!user || avatarUploading}
          accessibilityRole="button"
          accessibilityLabel="انتخاب عکس پروفایل"
          style={s.avatarWrap}
        >
          {avatarSource
            ? <Image source={{ uri: avatarSource }} style={s.avatarImage} resizeMode="cover" />
            : <View style={[s.avatar, { backgroundColor: ui.accentSoft }]}><Text style={s.avatarText}>{getJobRoleAvatar(user?.jobRole)}</Text></View>}
          {user && <View style={[s.avatarBadge, { backgroundColor: ui.accent }]}><Camera size={14} color="#04140E" /></View>}
          {avatarUploading && <View style={s.avatarLoading}><ActivityIndicator color={ui.accent} /></View>}
        </Pressable>
        <View style={s.nameRow}>
          <Text style={[s.name, { color: ui.text, textAlign: 'center' }]}>{user?.name || ''}</Text>
          {subscription?.isGift && <Text style={s.giftBadge}>اشتراک هدیه</Text>}
        </View>
        <Text style={[s.meta, { color: ui.muted }]}>{contactPhone || user?.phoneNumber || user?.email || ''}</Text>
        {subscriptionStatus.isTrial && (
          <Text style={[s.subStatus, { color: ui.accent }]}>
            دوره آزمایشی فعال · {toPersianNumber(subscriptionStatus.daysRemaining)} روز باقی‌مانده
          </Text>
        )}
        {subscriptionStatus.isPlan && (
          <Text style={[s.subStatus, { color: ui.accent }]}>
            پلن فعال{subscriptionStatus.countdownLabel ? ` · ${subscriptionStatus.countdownLabel}` : ''}
          </Text>
        )}
        {subscriptionStatus.isExpired && (
          <Text style={[s.subStatus, { color: ui.danger }]}>
            {subscriptionStatus.planType === 'trial' ? 'دوره آزمایشی منقضی شده' : 'پلن منقضی شده'}
          </Text>
        )}
        {!!subscription?.expiresAt && (
          <Text style={[s.meta, { color: ui.muted }]}>
            پایان اشتراک: {new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'fa-IR', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(subscription.expiresAt))}
          </Text>
        )}
        {!!user && <Text style={[s.meta, { color: ui.muted }]}>{t('systemRole')}: {user.role}</Text>}
        {user && (
          <Pressable onPress={() => void pickAvatar()} disabled={avatarUploading} style={[s.avatarButton, { backgroundColor: ui.accentSoft, borderColor: ui.accent, opacity: avatarUploading ? 0.6 : 1 }]}>
            <Camera size={16} color={ui.accent} />
            <Text style={[s.avatarButtonText, { color: ui.accent }]}>{avatarUploading ? 'در حال ارسال عکس...' : 'انتخاب عکس پروفایل'}</Text>
          </Pressable>
        )}
        {subscriptionStatus.isExpired && (
          <Pressable style={[s.login, { marginTop: 12 }]} onPress={() => router.push('/subscription')}>
            <Text style={s.loginText}>تهیه / تمدید اشتراک</Text>
          </Pressable>
        )}
      </Card>

      {/* Same quick links as web: notifications and tickets side by side with red badges. */}
      <View style={[s.quickRow, { flexDirection: rowDirection }]}>
        <Pressable
          style={[s.quickCard, { backgroundColor: ui.surface, borderColor: ui.border }]}
          onPress={() => router.push('/notifications')}
          accessibilityRole="button"
          accessibilityLabel="اعلان‌ها"
        >
          <View style={[s.quickIconWrap, { backgroundColor: ui.accentSoft }]}>
            <Bell size={18} color={ui.accent} />
            {unreadNotifications > 0 && (
              <View style={s.ticketBadge}>
                <Text style={s.ticketBadgeText}>{unreadNotifications > 99 ? '99+' : String(unreadNotifications)}</Text>
              </View>
            )}
          </View>
          <Text style={[s.quickTitle, { color: ui.text, textAlign }]}>اعلان‌ها</Text>
          <Text style={[s.quickHint, { color: ui.muted, textAlign }]}>پیام‌ها و رویدادها</Text>
        </Pressable>
        <Pressable
          style={[s.quickCard, { backgroundColor: ui.surface, borderColor: ui.border }]}
          onPress={() => router.push('/tickets' as any)}
          accessibilityRole="button"
          accessibilityLabel="تیکت‌ها"
        >
          <View style={[s.quickIconWrap, { backgroundColor: ui.accentSoft }]}>
            <Ticket size={18} color={ui.accent} />
            {unreadTickets > 0 && (
              <View style={s.ticketBadge}>
                <Text style={s.ticketBadgeText}>{unreadTickets > 99 ? '99+' : String(unreadTickets)}</Text>
              </View>
            )}
          </View>
          <Text style={[s.quickTitle, { color: ui.text, textAlign }]}>تیکت‌ها</Text>
          <Text style={[s.quickHint, { color: ui.muted, textAlign }]}>پشتیبانی و پیگیری</Text>
        </Pressable>
      </View>

      {user && (
        <>
          <SectionTitle ui={ui} align={textAlign}>اطلاعات حساب</SectionTitle>
          <Card ui={ui}>
            <Text style={[s.fieldLabel, { color: ui.muted, textAlign }]}>نام و نام خانوادگی</Text>
            <TextInput
              value={profileName}
              onChangeText={setProfileName}
              style={[s.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign }]}
              placeholder="نام و نام خانوادگی"
              placeholderTextColor={ui.muted}
            />
            <Text style={[s.fieldLabel, { color: ui.muted, textAlign }]}>شماره تماس</Text>
            <TextInput
              value={contactPhone}
              onChangeText={setContactPhone}
              style={[s.input, s.phoneInput, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}
              placeholder="09121234567"
              placeholderTextColor={ui.muted}
              keyboardType="phone-pad"
              autoCapitalize="none"
            />
            <Text style={[s.fieldLabel, { color: ui.muted, textAlign }]}>سوال امنیتی (برای ورود بدون رمز روی دستگاه جدید)</Text>
            <Text style={[s.rowHint, { color: ui.muted, textAlign }]}>
              سوال را خودتان انتخاب کنید و پاسخ را خودتان بنویسید. این کار فقط برای بالا بردن امنیت و امکان بازیابی حساب است. برای تغییر، هر دو را وارد کنید.
            </Text>
            <TextInput
              value={securityQuestion}
              onChangeText={setSecurityQuestion}
              style={[s.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign }]}
              placeholder="سوال امنیتی"
              placeholderTextColor={ui.muted}
            />
            <TextInput
              value={securityAnswer}
              onChangeText={setSecurityAnswer}
              style={[s.input, { color: ui.text, backgroundColor: ui.surfaceAlt, borderColor: ui.border, textAlign }]}
              placeholder="پاسخ سوال امنیتی"
              placeholderTextColor={ui.muted}
              autoCapitalize="none"
            />
            <Pressable
              onPress={() => void saveAccount()}
              disabled={saving}
              accessibilityRole="button"
              style={[s.primaryButton, { backgroundColor: ui.accent, opacity: saving ? 0.6 : 1 }]}
            >
              {saving ? <ActivityIndicator color="#04140E" /> : <Text style={s.primaryButtonText}>{t('save')}</Text>}
            </Pressable>
          </Card>
        </>
      )}

      <Pressable style={[s.rowCard, { backgroundColor: ui.surface, borderColor: ui.border }]} onPress={() => router.push('/subscription')}>
        <View style={{ flex: 1 }}>
          <Text style={[s.rowTitle, { color: ui.text, textAlign }]}>اشتراک</Text>
          <Text style={[s.rowHint, { color: ui.muted, textAlign }]}>
            {subscription
              ? `${subscriptionPlanName(subscription)}${isGiftSubscription(subscription) ? ' · هدیه' : ''}`
              : subscriptionStatus.isExpired
                ? 'پلن / دوره آزمایشی منقضی شده است. برای تهیه یا تمدید اشتراک بزنید.'
                : 'خرید پلن یک‌ماهه، شش‌ماهه یا یک‌ساله'}
          </Text>
        </View>
        <Text style={[s.chevron, { color: ui.accent }]}>‹</Text>
      </Pressable>

      {user && (
        <>
          <SectionTitle ui={ui} align={textAlign}>{t('jobInfo')}</SectionTitle>
          <Pressable style={[s.selectorCard, { backgroundColor: ui.surface, borderColor: ui.border }]} onPress={() => setSelector('jobRole')}>
            <View style={{ flex: 1 }}>
              <Text style={[s.selectorLabel, { color: ui.muted, textAlign }]}>{t('jobRole')}</Text>
              <Text style={[s.selectorValue, { color: ui.text, textAlign }]}>{user.jobRole ? getLocalizedJobRole(user.jobRole, language) : t('selectJob')}</Text>
            </View>
            <Text style={[s.chevron, { color: ui.accent }]}>‹</Text>
          </Pressable>
          <Pressable style={[s.selectorCard, { backgroundColor: ui.surface, borderColor: ui.border }]} onPress={() => setSelector('province')}>
            <View style={{ flex: 1 }}>
              <Text style={[s.selectorLabel, { color: ui.muted, textAlign }]}>{t('province')}</Text>
              <Text style={[s.selectorValue, { color: ui.text, textAlign }]}>{user.province ? getLocalizedProvince(user.province, language) : t('selectProvince')}</Text>
            </View>
            <Text style={[s.chevron, { color: ui.accent }]}>‹</Text>
          </Pressable>
          {province && renderProvince(province)}
          <Text style={[s.note, { color: ui.muted, textAlign }]}>{t('provinceNote')}</Text>
        </>
      )}

      <SectionTitle ui={ui} align={textAlign}>{t('notifications')}</SectionTitle>
      <Card ui={ui}>
        <View style={s.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={[s.rowTitle, { color: ui.text, textAlign }]}>اعلان‌ها</Text>
            <Text style={[s.rowHint, { color: ui.muted, textAlign }]}>
              {notificationsEnabled ? 'اعلان‌ها فعال است و زنگ اعلان در صفحهٔ اصلی نمایش داده می‌شود.' : 'اعلان‌ها غیرفعال است.'}
            </Text>
          </View>
          <Switch
            value={notificationsEnabled}
            onValueChange={(value) => void toggleNotifications(value)}
            accessibilityLabel="فعال یا غیرفعال کردن اعلان‌ها"
            trackColor={{ false: ui.border, true: ui.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        {/* Ticket shortcut lives right next to notifications, with the red unread badge. */}
        <Pressable
          style={[s.ticketRow, { flexDirection: rowDirection, borderTopColor: ui.border }]}
          onPress={() => router.push('/tickets' as any)}
          accessibilityRole="button"
          accessibilityLabel="تیکت‌های پشتیبانی"
        >
          <View style={[s.ticketIconWrap, { backgroundColor: ui.accentSoft }]}>
            <Ticket size={18} color={ui.accent} />
            {unreadTickets > 0 && (
              <View style={s.ticketBadge}>
                <Text style={s.ticketBadgeText}>{unreadTickets > 99 ? '99+' : String(unreadTickets)}</Text>
              </View>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.rowTitle, { color: ui.text, textAlign }]}>تیکت‌های پشتیبانی</Text>
            <Text style={[s.rowHint, { color: ui.muted, textAlign }]}>
              ارسال تیکت و پیگیری پاسخ پشتیبانی
            </Text>
          </View>
          <Text style={[s.chevron, { color: ui.accent }]}>‹</Text>
        </Pressable>
      </Card>

      <SectionTitle ui={ui} align={textAlign}>{t('settings')}</SectionTitle>
      <Card ui={ui}>
        <Text style={[s.fieldLabel, { color: ui.muted, textAlign }]}>{t('language')}</Text>
        {languages.map((item, index) => (
          <Pressable
            key={item.value}
            onPress={() => void setLanguage(item.value).then(() => setNotice(t('saved'))).catch(() => setError(t('languageSaveError')))}
            style={[s.option, index < languages.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: ui.border }]}
          >
            <Text style={[s.optionText, { color: ui.text, textAlign }]}>{item.label}</Text>
            <Text style={[s.check, { color: ui.accent }]}>{language === item.value ? '✓' : ''}</Text>
          </Pressable>
        ))}
        <Text style={[s.fieldLabel, { color: ui.muted, textAlign, marginTop: 14 }]}>{t('theme')}</Text>
        {themes.map((item, index) => (
          <Pressable
            key={item.value}
            onPress={() => void setTheme(item.value).then(() => setNotice(t('saved'))).catch(() => setError(t('themeSaveError')))}
            style={[s.option, index < themes.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: ui.border }]}
          >
            <Text style={[s.optionText, { color: ui.text, textAlign }]}>{item.label}</Text>
            <Text style={[s.check, { color: ui.accent }]}>{theme === item.value ? '✓' : ''}</Text>
          </Pressable>
        ))}
      </Card>

      {downloadedNotice(notice, error, s, ui)}

      {/* Server connection test is visible to admins and super admins only. */}
      {canUseConnectionTest(user) && (
        <>
          <SectionTitle ui={ui} align={textAlign}>تست اتصال به سرور (ویژهٔ مدیران)</SectionTitle>
          <ConnectionTestCard />
        </>
      )}

      {user && (
        <Pressable
          style={s.logout}
          onPress={async () => {
            try { await logout(); } catch { /* the local session is already cleared */ }
            router.replace('/login');
          }}
        >
          <Text style={s.logoutText}>{t('logout')}</Text>
        </Pressable>
      )}

      <Modal visible={selector !== null} animationType="slide" transparent onRequestClose={() => setSelector(null)}>
        <View style={s.modalBackdrop}><View style={[s.modal, { backgroundColor: ui.bg }]}>
          <View style={[s.modalHeader, { flexDirection: rowDirection }]}>
            <Pressable onPress={() => setSelector(null)}><Text style={s.back}>{t('close')}</Text></Pressable>
            <Text style={[s.modalTitle, { color: ui.text }]}>{selector === 'province' ? t('selectProvince') : t('selectJob')}</Text>
          </View>
          <FlatList
            data={options}
            keyExtractor={(item: { value: string; label: string }) => item.value}
            renderItem={({ item }: { item: { value: string; label: string } }) => (
              <Pressable style={[s.option, { borderBottomColor: ui.border }]} onPress={() => choose(item.value)} disabled={saving}>
                <Text style={[s.optionText, { color: ui.text, textAlign }]}>{item.label}</Text>
                <Text style={[s.optionCheck, { color: ui.accent }]}>{(selector === 'province' ? user?.province : user?.jobRole) === item.value ? '✓' : ''}</Text>
              </Pressable>
            )}
          />
        </View></View>
      </Modal>
    </AppScreen>
  );
}

function downloadedNotice(notice: string, error: string, s: ReturnType<typeof createStyles>, ui: Ui) {
  if (!notice && !error) return null;
  return (
    <Text style={[s.feedback, { color: error ? ui.danger : ui.accent, textAlign: 'center' }]}>
      {error || notice}
    </Text>
  );
}

const createStyles = (ui: Ui, align: 'left' | 'right', row: 'row' | 'row-reverse') => StyleSheet.create({
  profileCard: { alignItems: 'center', paddingVertical: 20 },
  avatarWrap: { marginBottom: 12 },
  avatar: { width: 86, height: 86, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: 86, height: 86, borderRadius: 32, backgroundColor: ui.surfaceAlt },
  avatarText: { fontSize: 36, fontWeight: '800', color: ui.accent },
  avatarBadge: { position: 'absolute', bottom: -2, right: -2, width: 30, height: 30, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: ui.surface },
  avatarLoading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 32 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  name: { fontSize: 19, fontWeight: '800' },
  meta: { fontSize: 12, marginTop: 7, textAlign: 'center' },
  subStatus: { fontSize: 12, fontWeight: '800', marginTop: 7, textAlign: 'center' },
  avatarButton: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, marginTop: 14 },
  avatarButtonText: { fontSize: 13, fontWeight: '800' },
  giftBadge: { backgroundColor: '#FEF3C7', color: '#92400E', fontSize: 11, fontWeight: '800', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15, marginBottom: 8 },
  phoneInput: { textAlign: 'left', writingDirection: 'ltr' },
  primaryButton: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  primaryButtonText: { color: '#04140E', fontSize: 14, fontWeight: '800' },
  rowCard: { flexDirection: row, alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 16, padding: 15, marginTop: 14 },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  rowHint: { fontSize: 11, lineHeight: 18, marginTop: 4 },
  chevron: { fontSize: 28, fontWeight: '700' },
  selectorCard: { flexDirection: row, alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 8 },
  selectorLabel: { fontSize: 11 },
  selectorValue: { fontSize: 14, fontWeight: '800', marginTop: 5 },
  companyCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginTop: 8 },
  companyName: { fontWeight: '800', lineHeight: 21 },
  website: { color: '#0077C8', textDecorationLine: 'underline', marginTop: 8, fontSize: 12 },
  note: { fontSize: 10, lineHeight: 17, marginTop: 9 },
  switchRow: { flexDirection: row, alignItems: 'center', gap: 12 },
  quickRow: { gap: 10, marginTop: 4 },
  quickCard: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 13, gap: 7 },
  quickIconWrap: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickTitle: { fontSize: 14, fontWeight: '800' },
  quickHint: { fontSize: 11, lineHeight: 18 },
  ticketRow: { alignItems: 'center', gap: 12, marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  ticketIconWrap: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  ticketBadge: { position: 'absolute', top: -5, left: -5, minWidth: 19, height: 19, borderRadius: 10, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  ticketBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  option: { minHeight: 50, flexDirection: row, alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  optionText: { fontSize: 14, fontWeight: '700', flex: 1 },
  check: { fontSize: 20, fontWeight: '900' },
  feedback: { fontSize: 12, fontWeight: '700', marginTop: 12 },
  logout: { marginTop: 18, backgroundColor: '#FDECEC', borderRadius: 14, padding: 15, alignItems: 'center' },
  logoutText: { color: '#C62828', fontWeight: '800' },
  login: { marginTop: 14, backgroundColor: '#00A86B', borderRadius: 14, paddingHorizontal: 24, paddingVertical: 12, alignItems: 'center' },
  loginText: { color: '#fff', fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  modal: { borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '82%', paddingHorizontal: 18, paddingBottom: 20 },
  modalHeader: { justifyContent: 'space-between', alignItems: 'center', paddingVertical: 18 },
  modalTitle: { fontSize: 18, fontWeight: '900' },
  back: { color: '#0077C8', fontWeight: '700' },
  optionCheck: { fontWeight: '900', fontSize: 18 },
});
