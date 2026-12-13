import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { Heart } from 'lucide-react-native';
import { toFaDigits } from '../safetyText';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  liked: boolean;
  count: number;
  busy?: boolean;
  onPress: () => void;
};

/** دکمهٔ لایک با شمارنده؛ وضعیت را والد به‌صورت خوش‌بینانه تغییر می‌دهد. */
export function LikeButton({ liked, count, busy = false, onPress }: Props) {
  const { ui, rowDirection } = useSafetyTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const previous = useRef(liked);

  useEffect(() => {
    if (previous.current === liked) return;
    previous.current = liked;
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.25, duration: 110, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 140, useNativeDriver: true }),
    ]).start();
  }, [liked, scale]);

  const color = liked ? ui.danger : ui.muted;

  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={liked ? 'برداشتن پسند ویدیو' : 'پسندیدن ویدیو'}
      accessibilityState={{ selected: liked, busy, disabled: busy }}
      aria-pressed={liked}
      style={({ pressed }) => [
        styles.button,
        {
          flexDirection: rowDirection,
          borderColor: liked ? ui.danger : ui.border,
          backgroundColor: liked ? ui.dangerSoft : ui.surfaceAlt,
        },
        (pressed || busy) && { opacity: 0.8 },
      ]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Heart size={17} color={color} fill={liked ? ui.danger : 'transparent'} />
      </Animated.View>
      <Text style={[styles.count, { color: liked ? ui.danger : ui.text }]}>{toFaDigits(count)}</Text>
      <Text style={[styles.label, { color }]}>{liked ? 'پسندیدید' : 'پسندیدن'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  count: { fontSize: 13, fontWeight: '800' },
  label: { fontSize: 11.5, fontWeight: '700' },
});
