import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { approvePendingLogin, rejectPendingLogin } from '../../core/network/deviceAuth';
import { apiErrorMessage } from '../../core/network/errors';
import { getLocalAuthCapability, requireLocalAuth, type LocalAuthCapability } from '../../core/security/localAuth';
import { ACTION_COOLDOWN_MS } from '../../core/push/pollingPolicy';

export type PendingLoginApprovalResult = 'approved' | 'rejected' | 'expired';

export type PendingLoginApprovalProps = {
  pendingLoginId: string;
  deviceName?: string | null;
  deviceType?: string | null;
  platform?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt?: string | null;
  expiresAt?: string | null;
  onResolved?: (result: PendingLoginApprovalResult) => void;
  onDismiss?: () => void;
  allowDismiss?: boolean;
};

function errorCode(error: any): string {
  return String(
    error?.response?.data?.error?.code ||
    error?.response?.data?.code ||
    error?.code ||
    '',
  ).toUpperCase();
}

export function pendingLoginErrorMessage(error: any): string {
  const code = errorCode(error);
  const status = error?.response?.status;
  if (code === 'EXPIRED' || code === 'CHALLENGE_EXPIRED' || code === 'INVALID_PENDING_LOGIN') {
    return 'این درخواست ورود منقضی یا نامعتبر شده است. از دستگاه جدید دوباره تلاش کنید.';
  }
  if (code === 'REPLAY_DETECTED' || code === 'CONSUMED') {
    return 'این درخواست قبلاً استفاده یا تأیید شده است.';
  }
  if (code === 'CHALLENGE_LOCKED' || code === 'CODE_LOCKED' || code === 'RECOVERY_CODE_LOCKED' || status === 423) {
    return 'به دلیل تلاش‌های زیاد، تأیید موقتاً قفل شده است. کمی بعد دوباره تلاش کنید.';
  }
  if (code === 'RATE_LIMITED' || status === 429) {
    return 'تعداد درخواست‌ها بیش از حد مجاز است. چند لحظه صبر کنید و دوباره تلاش کنید.';
  }
  if (code === 'INVALID_CHALLENGE' || code === 'UNBOUND_CHALLENGE' || code === 'UNAUTHORIZED' || status === 401) {
    return 'امضای چالش معتبر نبود. کلید این دستگاه را بررسی و دوباره تلاش کنید.';
  }
  if (status === 404) {
    return 'درخواست ورود پیدا نشد یا قبلاً پردازش شده است.';
  }
  return apiErrorMessage(error, 'تأیید ورود انجام نشد. دوباره تلاش کنید.');
}

export function isTerminalPendingLoginError(error: any): boolean {
  const code = errorCode(error);
  const status = error?.response?.status;
  return (
    code === 'EXPIRED' ||
    code === 'INVALID_PENDING_LOGIN' ||
    code === 'REPLAY_DETECTED' ||
    code === 'CONSUMED' ||
    code === 'CHALLENGE_EXPIRED' ||
    code === 'CHALLENGE_LOCKED' ||
    code === 'CODE_LOCKED' ||
    status === 404 ||
    status === 423
  );
}

function formatFaDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  } catch {
    return date.toLocaleString('fa-IR');
  }
}

function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function platformLabel(platform?: string | null): string {
  const value = String(platform || '').toLowerCase();
  if (value === 'web') return 'مرورگر وب';
  if (value === 'ios') return 'iOS';
  if (value === 'android') return 'Android';
  if (value === 'mobile') return 'دستگاه همراه';
  return platform || 'نامشخص';
}

/**
 * Shared pending-login approval UI used on native and web.
 * Never approves automatically: the user must press approve, confirm in the
 * modal, and pass local authentication (biometric on native, explicit
 * confirmation with a clear degraded notice on web).
 */
export default function PendingLoginApproval({
  pendingLoginId,
  deviceName,
  deviceType,
  platform,
  ipAddress,
  userAgent,
  createdAt,
  expiresAt,
  onResolved,
  onDismiss,
  allowDismiss = false,
}: PendingLoginApprovalProps) {
  const [confirmMode, setConfirmMode] = useState<'approve' | 'reject' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resolved, setResolved] = useState<PendingLoginApprovalResult | null>(null);
  const [capability, setCapability] = useState<LocalAuthCapability | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const expiredNotified = useRef(false);
  const cooldownMs = Number(ACTION_COOLDOWN_MS) || 30000;

  const expiresAtMs = useMemo(() => {
    if (!expiresAt) return null;
    const parsed = new Date(expiresAt).getTime();
    return Number.isFinite(parsed) ? parsed : null;
  }, [expiresAt]);
  const hasExpiry = expiresAtMs != null;
  const isExpired = hasExpiry && now >= (expiresAtMs as number);

  const cooldownRemaining = Math.max(0, cooldownUntil - now);
  const cooldownSeconds = Math.ceil(cooldownRemaining / 1000);

  useEffect(() => {
    let active = true;
    getLocalAuthCapability()
      .then((state) => { if (active) setCapability(state); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isExpired || resolved || expiredNotified.current) return;
    expiredNotified.current = true;
    setResolved('expired');
    onResolved?.('expired');
  }, [isExpired, resolved, onResolved]);

  const startCooldown = () => setCooldownUntil(Date.now() + cooldownMs);

  const performApprove = async () => {
    if (busy || resolved || isExpired || cooldownRemaining > 0) return;
    setConfirmMode(null);
    setBusy(true);
    setError('');
    try {
      const authenticated = await requireLocalAuth('تأیید ورود دستگاه جدید', { explicitConfirmation: true });
      if (!authenticated) {
        setError('تأیید محلی انجام نشد. دوباره تلاش کنید.');
        return;
      }
      await approvePendingLogin(pendingLoginId);
      setResolved('approved');
      startCooldown();
      onResolved?.('approved');
    } catch (caught) {
      setError(pendingLoginErrorMessage(caught));
      if (isTerminalPendingLoginError(caught)) {
        startCooldown();
        const expired = errorCode(caught) === 'EXPIRED' || errorCode(caught) === 'INVALID_PENDING_LOGIN' || errorCode(caught) === 'CHALLENGE_EXPIRED';
        if (expired) {
          setResolved('expired');
          onResolved?.('expired');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const performReject = async () => {
    if (busy || resolved || isExpired || cooldownRemaining > 0) return;
    setConfirmMode(null);
    setBusy(true);
    setError('');
    try {
      await rejectPendingLogin(pendingLoginId);
      setResolved('rejected');
      startCooldown();
      onResolved?.('rejected');
    } catch (caught) {
      setError(pendingLoginErrorMessage(caught));
      if (isTerminalPendingLoginError(caught)) startCooldown();
    } finally {
      setBusy(false);
    }
  };

  const disabled = busy || !!resolved || isExpired || cooldownRemaining > 0;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>تأیید درخواست ورود</Text>
      <Text style={styles.subtitle}>
        یک دستگاه تلاش می‌کند با حساب شما وارد شود. فقط اگر خودتان درخواست داده‌اید آن را تأیید کنید.
      </Text>

      <View style={styles.details}>
        <View style={styles.row}>
          <Text style={styles.label}>دستگاه</Text>
          <Text style={styles.value}>{deviceName || platformLabel(platform || deviceType)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>نوع دستگاه</Text>
          <Text style={styles.value}>{deviceType ? platformLabel(deviceType) : 'نامشخص'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>آدرس IP</Text>
          <Text style={styles.value}>{ipAddress || '—'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>زمان درخواست</Text>
          <Text style={styles.value}>{formatFaDateTime(createdAt)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>انقضا</Text>
          <Text style={styles.value}>
            {formatFaDateTime(expiresAt)}
            {hasExpiry && !isExpired ? ` (${formatRemaining(Math.floor(Math.max(0, (expiresAtMs as number) - now) / 1000))})` : ''}
          </Text>
        </View>
        {userAgent ? (
          <View style={styles.row}>
            <Text style={styles.label}>مرورگر / برنامه</Text>
            <Text style={styles.value} numberOfLines={2}>{userAgent}</Text>
          </View>
        ) : null}
      </View>

      {capability?.degraded ? (
        <Text style={styles.notice}>
          احراز هویت زیستی در این دستگاه در دسترس نیست؛ ورود فقط با تأیید دستی شما انجام می‌شود.
        </Text>
      ) : null}

      {isExpired ? (
        <Text style={styles.expired}>مهلت این درخواست تمام شده است.</Text>
      ) : null}

      {resolved === 'approved' ? (
        <Text style={styles.success}>درخواست ورود تأیید شد. دستگاه جدید اکنون وارد می‌شود.</Text>
      ) : null}
      {resolved === 'rejected' ? (
        <Text style={styles.rejected}>درخواست ورود رد شد.</Text>
      ) : null}
      {resolved === 'expired' && !isExpired ? (
        <Text style={styles.expired}>درخواست ورود منقضی یا نامعتبر است.</Text>
      ) : null}

      {cooldownRemaining > 0 && !resolved ? (
        <Text style={styles.cooldown}>تا اقدام بعدی {cooldownSeconds} ثانیه صبر کنید.</Text>
      ) : null}

      {!!error ? <Text style={styles.error}>{error}</Text> : null}

      {!resolved ? (
        <View style={styles.actions}>
          <Pressable
            style={[styles.button, styles.approveButton, disabled && styles.buttonDisabled]}
            onPress={() => setConfirmMode('approve')}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="تأیید ورود"
          >
            {busy ? <ActivityIndicator color="#04140E" /> : <Text style={styles.approveText}>تأیید ورود</Text>}
          </Pressable>
          <Pressable
            style={[styles.button, styles.rejectButton, disabled && styles.buttonDisabled]}
            onPress={performReject}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="رد درخواست"
          >
            <Text style={styles.rejectText}>رد درخواست</Text>
          </Pressable>
        </View>
      ) : null}

      {allowDismiss && onDismiss ? (
        <Pressable style={styles.dismiss} onPress={onDismiss} accessibilityRole="button">
          <Text style={styles.dismissText}>بستن</Text>
        </Pressable>
      ) : null}

      <Modal visible={confirmMode === 'approve'} transparent animationType="fade" onRequestClose={() => setConfirmMode(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>تأیید نهایی ورود</Text>
            <Text style={styles.modalBody}>
              آیا ورود دستگاه «{deviceName || platformLabel(platform || deviceType)}» با IP «{ipAddress || '—'}» را تأیید می‌کنید؟
            </Text>
            {capability?.degraded ? (
              <Text style={styles.notice}>
                این مرورگر احراز هویت زیستی ندارد؛ با زدن دکمهٔ تأیید نهایی، ورود را دستی تأیید می‌کنید.
              </Text>
            ) : null}
            {!!error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.button, styles.approveButton]}
                onPress={performApprove}
                disabled={busy}
                accessibilityRole="button"
              >
                {busy ? <ActivityIndicator color="#04140E" /> : <Text style={styles.approveText}>تأیید نهایی</Text>}
              </Pressable>
              <Pressable
                style={[styles.button, styles.cancelButton]}
                onPress={() => setConfirmMode(null)}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>انصراف</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0F1B2D',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(140,200,255,0.25)',
    padding: 18,
    gap: 10,
  },
  title: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', textAlign: 'right' },
  subtitle: { color: '#9FB3C8', fontSize: 13, lineHeight: 21, textAlign: 'right' },
  details: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  label: { color: '#9FB3C8', fontSize: 12, textAlign: 'right' },
  value: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', flex: 1, textAlign: 'left', writingDirection: 'ltr' },
  notice: { color: '#FBBF24', fontSize: 12, lineHeight: 20, textAlign: 'right' },
  expired: { color: '#F87171', fontSize: 13, fontWeight: '700', textAlign: 'right' },
  success: { color: '#18D68C', fontSize: 13, fontWeight: '700', textAlign: 'right' },
  rejected: { color: '#F87171', fontSize: 13, fontWeight: '700', textAlign: 'right' },
  cooldown: { color: '#FBBF24', fontSize: 12, textAlign: 'right' },
  error: { color: '#F87171', fontSize: 13, lineHeight: 20, textAlign: 'right' },
  actions: { flexDirection: 'row-reverse', gap: 10, marginTop: 4 },
  button: { flex: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  approveButton: { backgroundColor: '#18D68C' },
  rejectButton: { backgroundColor: 'rgba(248,113,113,0.12)', borderWidth: 1, borderColor: 'rgba(248,113,113,0.5)' },
  cancelButton: { backgroundColor: 'rgba(255,255,255,0.08)' },
  buttonDisabled: { opacity: 0.5 },
  approveText: { color: '#04140E', fontWeight: '800', fontSize: 14 },
  rejectText: { color: '#F87171', fontWeight: '800', fontSize: 14 },
  cancelText: { color: '#E5E7EB', fontWeight: '700', fontSize: 14 },
  dismiss: { alignItems: 'center', paddingVertical: 6 },
  dismissText: { color: '#8CC8FF', fontWeight: '700', fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2,8,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#0F1B2D',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(140,200,255,0.3)',
    padding: 18,
    gap: 12,
  },
  modalTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', textAlign: 'right' },
  modalBody: { color: '#CBD5E1', fontSize: 13, lineHeight: 22, textAlign: 'right' },
  modalActions: { flexDirection: 'row-reverse', gap: 10, marginTop: 4 },
});
