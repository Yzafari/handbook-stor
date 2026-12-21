import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Check, CreditCard, RefreshCw } from 'lucide-react-native';
import { AppScreen, Card } from '../features/common/AppScreen';
import { useAuth } from '../core/auth/AuthContext';
import { useDesignTokens } from '../core/theme/useDesignTokens';
import { getUi } from '../core/theme/gridhandUi';
import {
  createPaymentIdempotencyKey,
  fetchMySubscription,
  fetchSubscriptionPlans,
  requestSubscriptionPayment,
} from '../features/subscription/subscription.service';
import {
  formatToman,
  isGiftSubscription,
  planDurationLabel,
  shouldResetPaymentKey,
  subscriptionDaysLeft,
  subscriptionEnd,
  subscriptionPlanName,
  toPersianNumber,
  type MySubscription,
  type SubscriptionPlan,
} from '../features/subscription/subscriptionPlans';

function errorMessage(error: any, fallback: string): string {
  return (
    error?.response?.data?.error?.message ||
    error?.response?.data?.message ||
    (typeof error?.message === 'string' ? error.message : '') ||
    fallback
  );
}

function formatExpiry(sub: MySubscription | null): string {
  const end = subscriptionEnd(sub);
  if (!end) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(end);
  } catch {
    return '';
  }
}

export default function SubscriptionScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState('');
  const [subscription, setSubscription] = useState<MySubscription | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [buyingPlanId, setBuyingPlanId] = useState<string | null>(null);
  const [buyError, setBuyError] = useState('');
  const [notice, setNotice] = useState('');
  const idempotencyRef = useRef<{ key: string; planId: string; amount: number } | null>(null);

  const loadPlans = useCallback(async () => {
    setPlansLoading(true);
    setPlansError('');
    try {
      setPlans(await fetchSubscriptionPlans());
    } catch (error: any) {
      setPlansError(errorMessage(error, 'دریافت فهرست پلن‌ها ناموفق بود.'));
    } finally {
      setPlansLoading(false);
    }
  }, []);

  const loadSubscription = useCallback(async () => {
    if (!user) {
      setSubscription(null);
      return;
    }
    setSubscriptionLoading(true);
    try {
      setSubscription(await fetchMySubscription());
    } catch {
      // The plan list stays usable even if the status call fails.
    } finally {
      setSubscriptionLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useFocusEffect(
    useCallback(() => {
      void loadSubscription();
    }, [loadSubscription])
  );

  // The bank gateway opens in the browser; reload the status when the user
  // comes back to the app after paying.
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void loadSubscription();
    });
    return () => listener.remove();
  }, [loadSubscription]);

  const paymentKeyFor = (plan: SubscriptionPlan, amount: number) => {
    const cached = idempotencyRef.current;
    if (cached && cached.planId === plan.id && cached.amount === amount) return cached.key;
    const key = createPaymentIdempotencyKey();
    idempotencyRef.current = { key, planId: plan.id, amount };
    return key;
  };

  const buyPlan = async (plan: SubscriptionPlan) => {
    if (!user) {
      router.push('/login');
      return;
    }
    if (buyingPlanId) return;

    setBuyingPlanId(plan.id);
    setBuyError('');
    setNotice('');

    const amount = Math.round(Number(plan.priceToman));

    try {
      const result = await requestSubscriptionPayment({
        planId: plan.id,
        amountToman: amount,
        idempotencyKey: paymentKeyFor(plan, amount),
      });

      if (!result?.paymentUrl) throw new Error('خطا در ایجاد درخواست پرداخت.');
      idempotencyRef.current = null;
      setNotice('در حال انتقال به درگاه پرداخت...');

      try {
        await Linking.openURL(result.paymentUrl);
      } catch {
        setNotice('');
        setBuyError('باز کردن درگاه پرداخت ناموفق بود. دوباره تلاش کنید.');
      }
    } catch (error: any) {
      if (shouldResetPaymentKey(error?.response?.status)) idempotencyRef.current = null;
      setNotice('');
      setBuyError(errorMessage(error, 'خطا در ایجاد درخواست پرداخت.'));
    } finally {
      setBuyingPlanId(null);
    }
  };

  const hasSubscription = !!subscription;
  const expiry = formatExpiry(subscription);
  const daysLeft = subscriptionDaysLeft(subscription);

  return (
    <AppScreen title="خرید اشتراک" subtitle="پلن یک‌ماهه، شش‌ماهه و یک‌ساله">
      <View style={[styles.statusCard, { backgroundColor: ui.surface, borderColor: ui.border }]}>
        <View style={[styles.statusHead, { flexDirection: rowDirection }]}>
          <CreditCard size={18} color={ui.accent} />
          <Text style={[styles.statusTitle, { color: ui.text, textAlign }]}>وضعیت اشتراک</Text>
          {!!user && (
            <Pressable
              onPress={() => void loadSubscription()}
              disabled={subscriptionLoading}
              hitSlop={8}
              style={styles.refreshBtn}
              accessibilityRole="button"
              accessibilityLabel="بروزرسانی وضعیت اشتراک"
            >
              {subscriptionLoading
                ? <ActivityIndicator size="small" color={ui.blue} />
                : <RefreshCw size={15} color={ui.blue} />}
            </Pressable>
          )}
        </View>

        {!user ? (
          <Text style={[styles.statusText, { color: ui.muted, textAlign }]}>
            برای دیدن وضعیت اشتراک و خرید پلن، وارد حساب شوید.
          </Text>
        ) : subscription ? (
          <>
            <Text style={[styles.planName, { color: ui.text, textAlign }]}>
              {subscriptionPlanName(subscription)}
              {isGiftSubscription(subscription) ? ' · اشتراک هدیه' : ''}
            </Text>
            {!!expiry && (
              <Text style={[styles.statusText, { color: ui.muted, textAlign }]}>
                پایان اشتراک: {expiry}
              </Text>
            )}
            <Text style={[styles.statusText, { color: ui.muted, textAlign }]}>
              {toPersianNumber(daysLeft)} روز باقی‌مانده
            </Text>
          </>
        ) : (
          <Text style={[styles.statusText, { color: ui.muted, textAlign }]}>
            اشتراک فعالی ندارید. یکی از پلن‌های زیر را انتخاب کنید.
          </Text>
        )}
      </View>

      <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>پلن‌های اشتراک</Text>

      {plansLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={ui.accent} />
          <Text style={[styles.statusText, { color: ui.muted, textAlign }]}>در حال دریافت پلن‌ها...</Text>
        </View>
      ) : plansError ? (
        <Card ui={ui}>
          <Text style={[styles.statusText, { color: ui.danger, textAlign }]}>{plansError}</Text>
          <Pressable
            onPress={() => void loadPlans()}
            style={[styles.retryBtn, { borderColor: ui.border }]}
            accessibilityRole="button"
            accessibilityLabel="تلاش مجدد برای دریافت پلن‌ها"
          >
            <Text style={[styles.retryText, { color: ui.blue }]}>تلاش مجدد</Text>
          </Pressable>
        </Card>
      ) : !plans.length ? (
        <Card ui={ui}>
          <Text style={[styles.statusText, { color: ui.muted, textAlign }]}>
            در حال حاضر پلنی موجود نیست.
          </Text>
        </Card>
      ) : (
        plans.map(plan => {
          const middleIndex = Math.floor(plans.length / 2);
          const popular = plans.length > 1 && plan.id === plans[middleIndex].id;
          const buying = buyingPlanId === plan.id;
          const disabled = !!buyingPlanId;

          return (
            <View
              key={plan.id}
              style={[
                styles.planCard,
                { backgroundColor: ui.surface, borderColor: popular ? ui.accent : ui.border },
              ]}
            >
              <View style={[styles.planHead, { flexDirection: rowDirection }]}>
                <Text style={[styles.planTitle, { color: ui.text, textAlign }]}>{plan.name}</Text>
                <View style={[styles.durationBadge, { backgroundColor: ui.accentSoft }]}>
                  <Text style={[styles.durationBadgeText, { color: ui.accent }]}>
                    {planDurationLabel(plan.durationDays)}
                  </Text>
                </View>
              </View>

              {popular && (
                <Text style={[styles.popularText, { color: ui.accent, textAlign }]}>محبوب‌ترین</Text>
              )}
              {!!plan.description && (
                <Text style={[styles.planDesc, { color: ui.muted, textAlign }]}>{plan.description}</Text>
              )}

              <Text style={[styles.price, { color: ui.accent }]}>{formatToman(plan.priceToman)}</Text>
              <Text style={[styles.durationHint, { color: ui.muted, textAlign }]}>
                مدت اعتبار: {toPersianNumber(plan.durationDays)} روز
              </Text>

              {plan.features.map((feature, index) => (
                <View key={`${plan.id}-feature-${index}`} style={[styles.featureRow, { flexDirection: rowDirection }]}>
                  <Check size={14} color={ui.accent} />
                  <Text style={[styles.featureText, { color: ui.text, textAlign }]}>{feature}</Text>
                </View>
              ))}

              <Pressable
                onPress={() => void buyPlan(plan)}
                disabled={disabled}
                style={[
                  styles.buyBtn,
                  { backgroundColor: ui.accent, opacity: disabled && !buying ? 0.55 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`خرید ${plan.name}`}
              >
                {buying
                  ? <ActivityIndicator color="#04140E" />
                  : (
                    <Text style={styles.buyText}>
                      {!user ? 'ورود و خرید' : hasSubscription ? 'تمدید اشتراک' : 'خرید اشتراک'}
                    </Text>
                  )}
              </Pressable>
            </View>
          );
        })
      )}

      {!!buyError && (
        <Text style={[styles.feedback, { color: ui.danger, textAlign }]}>{buyError}</Text>
      )}
      {!!notice && (
        <Text style={[styles.feedback, { color: ui.blue, textAlign }]}>{notice}</Text>
      )}

      <Text style={[styles.note, { color: ui.muted, textAlign }]}>
        پرداخت در مرورگر و از طریق درگاه امن بانکی انجام می‌شود. پس از پرداخت، اشتراک به‌صورت خودکار فعال یا تمدید می‌شود.
      </Text>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  statusCard: { borderWidth: 1, borderRadius: 18, padding: 15, marginBottom: 14 },
  statusHead: { alignItems: 'center', gap: 8, marginBottom: 8 },
  statusTitle: { flex: 1, fontSize: 15, fontWeight: '800' },
  refreshBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  statusText: { fontSize: 12, lineHeight: 20, marginTop: 4 },
  planName: { fontSize: 16, fontWeight: '800' },

  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 9 },
  center: { alignItems: 'center', paddingVertical: 24, gap: 8 },

  planCard: { borderWidth: 1, borderRadius: 18, padding: 16, marginBottom: 12 },
  planHead: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  planTitle: { flex: 1, fontSize: 16, fontWeight: '800' },
  durationBadge: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 },
  durationBadgeText: { fontSize: 11, fontWeight: '800' },
  popularText: { fontSize: 11, fontWeight: '800', marginTop: 6 },
  planDesc: { fontSize: 12, lineHeight: 20, marginTop: 6 },
  price: { fontSize: 20, fontWeight: '900', marginTop: 10, writingDirection: 'ltr', textAlign: 'center' },
  durationHint: { fontSize: 11, marginTop: 4 },
  featureRow: { alignItems: 'center', gap: 7, marginTop: 8 },
  featureText: { flex: 1, fontSize: 12, lineHeight: 20 },
  buyBtn: { minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  buyText: { color: '#04140E', fontSize: 14, fontWeight: '800' },
  retryBtn: { borderWidth: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
  retryText: { fontSize: 12, fontWeight: '800' },

  feedback: { fontSize: 12, lineHeight: 20, marginTop: 6 },
  note: { fontSize: 10, lineHeight: 18, marginTop: 14 },
});
