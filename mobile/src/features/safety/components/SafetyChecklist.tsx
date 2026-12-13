import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Circle, RotateCcw } from 'lucide-react-native';
import { toFaDigits } from '../safetyText';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  items: string[];
  checked: string[];
  loading: boolean;
  error: string;
  onToggle: (item: string) => void;
  onReset: () => void;
};

/**
 * چک‌لیست پیش از شروع کار با وضعیت تکمیل و دکمهٔ بازنشانی.
 * وضعیت و ذخیره‌سازی در والد نگه‌داری می‌شود تا برگهٔ چاپ هم به آن دسترسی داشته باشد.
 */
export function SafetyChecklist({ items, checked, loading, error, onToggle, onReset }: Props) {
  const { ui, textAlign, rowDirection } = useSafetyTheme();
  const [confirming, setConfirming] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  const doneCount = items.filter((item) => checked.includes(item)).length;
  const ratio = items.length > 0 ? doneCount / items.length : 0;
  const complete = items.length > 0 && doneCount === items.length;

  useEffect(() => {
    Animated.timing(progress, { toValue: ratio, duration: 250, useNativeDriver: false }).start();
  }, [ratio, progress]);

  // بازنشانی دو مرحله‌ای است تا با یک لمس تصادفی، وضعیت چک‌لیست پاک نشود.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  const pressReset = () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    onReset();
  };

  if (loading) {
    return (
      <View style={[styles.card, styles.loading, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
        <ActivityIndicator color={ui.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
      <View style={[styles.statusRow, { flexDirection: rowDirection }]}>
        <Text style={[styles.status, { color: complete ? ui.accent : ui.text, textAlign }]}>
          {toFaDigits(doneCount)} از {toFaDigits(items.length)} مورد انجام شد
        </Text>
        {complete ? <CheckCircle2 size={16} color={ui.accent} /> : null}
      </View>
      <View style={[styles.track, { backgroundColor: ui.border }]}>
        <Animated.View
          style={[
            styles.fill,
            {
              backgroundColor: ui.accent,
              width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
            },
          ]}
        />
      </View>

      {items.map((item) => {
        const done = checked.includes(item);
        return (
          <Pressable
            key={item}
            onPress={() => onToggle(item)}
            accessibilityRole="checkbox"
            accessibilityLabel={item}
            accessibilityState={{ checked: done }}
            aria-checked={done}
            style={({ pressed }) => [
              styles.row,
              { flexDirection: rowDirection, borderTopColor: ui.border },
              pressed && { opacity: 0.75 },
            ]}
          >
            {done ? <CheckCircle2 size={18} color={ui.accent} /> : <Circle size={18} color={ui.muted} />}
            <Text style={[styles.rowText, { color: done ? ui.accent : ui.text, textAlign }]}>{item}</Text>
          </Pressable>
        );
      })}

      {complete ? (
        <Text style={[styles.complete, { color: ui.accent, textAlign }]} accessibilityLiveRegion="polite">
          همهٔ موارد انجام شد. کار را با رعایت اصول آغاز کنید.
        </Text>
      ) : null}

      <View style={[styles.footer, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={pressReset}
          disabled={doneCount === 0}
          accessibilityRole="button"
          accessibilityLabel={confirming ? 'تأیید بازنشانی چک‌لیست' : 'بازنشانی چک‌لیست'}
          accessibilityState={{ disabled: doneCount === 0 }}
          style={[
            styles.reset,
            { borderColor: confirming ? ui.danger : ui.border, opacity: doneCount === 0 ? 0.5 : 1 },
          ]}
        >
          <RotateCcw size={14} color={confirming ? ui.danger : ui.muted} />
          <Text style={[styles.resetText, { color: confirming ? ui.danger : ui.muted }]}>
            {confirming ? 'تأیید بازنشانی' : 'بازنشانی چک‌لیست'}
          </Text>
        </Pressable>
        <Text style={[styles.hint, { color: ui.muted, textAlign }]}>وضعیت چک‌لیست روی همین دستگاه ذخیره می‌شود.</Text>
      </View>

      {error ? (
        <Text style={[styles.error, { color: ui.danger, textAlign }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 12 },
  loading: { alignItems: 'center', justifyContent: 'center', minHeight: 120 },
  statusRow: { alignItems: 'center', gap: 7 },
  status: { flex: 1, fontSize: 12.5, fontWeight: '800' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 8, marginBottom: 4 },
  fill: { height: 6, borderRadius: 3 },
  row: { alignItems: 'center', gap: 9, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, fontSize: 12, fontWeight: '600', lineHeight: 18 },
  complete: { fontSize: 12, fontWeight: '800', lineHeight: 19, marginTop: 8 },
  footer: { alignItems: 'center', gap: 10, marginTop: 10 },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 7 },
  resetText: { fontSize: 11.5, fontWeight: '700' },
  hint: { flex: 1, fontSize: 10, lineHeight: 16 },
  error: { fontSize: 11, lineHeight: 17, marginTop: 8 },
});
