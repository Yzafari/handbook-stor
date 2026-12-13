import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { AlertCircle, CheckCircle2 } from 'lucide-react-native';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  message: string;
  tone?: 'success' | 'error';
};

/** پیام کوتاه وضعیت (موفقیت یا خطا) که خودش بعد از چند ثانیه محو می‌شود. */
export function SafetyToast({ message, tone = 'success' }: Props) {
  const { ui, rowDirection } = useSafetyTheme();
  const [shown, setShown] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setShown(true);
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();

    const timer = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setShown(false);
      });
    }, 3200);

    return () => clearTimeout(timer);
  }, [fade]);

  if (!shown) return null;

  const isError = tone === 'error';
  const color = isError ? ui.danger : ui.accent;

  return (
    <Animated.View
      role="status"
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        {
          flexDirection: rowDirection,
          backgroundColor: isError ? ui.dangerSoft : ui.accentSoft,
          borderColor: color,
          opacity: fade,
          transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
        },
      ]}
    >
      {isError ? <AlertCircle size={16} color={color} /> : <CheckCircle2 size={16} color={color} />}
      <Text style={[styles.text, { color }]}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginTop: 10 },
  text: { flex: 1, fontSize: 12, fontWeight: '700', lineHeight: 18 },
});
