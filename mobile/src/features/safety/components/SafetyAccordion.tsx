import React, { useId, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  title: string;
  subtitle?: string;
  /** حالت اولیه؛ پیش‌فرض بسته. */
  defaultOpen?: boolean;
  /** عنوان و زیرعنوان وسط‌چین شوند. */
  centered?: boolean;
  /** حاشیهٔ تأکیدی برای تب ارسال پیام. */
  accent?: boolean;
  children: React.ReactNode;
};

/**
 * آکاردئون باز/بسته‌شونده با انیمیشن ارتفاع.
 *
 * هدر یک دکمهٔ دسترس‌پذیر است (aria-expanded و aria-controls) و پنل نقش region دارد.
 * پس از بسته‌شدن، محتوا از چیدمان خارج می‌شود (display: none) تا با Tab به آن نرسیم،
 * ولی state آن حفظ می‌شود.
 */
export function SafetyAccordion({ title, subtitle, defaultOpen = false, centered = false, accent = false, children }: Props) {
  const { ui, textAlign, rowDirection } = useSafetyTheme();
  const [expanded, setExpanded] = useState(defaultOpen);
  const [visible, setVisible] = useState(defaultOpen);
  const [contentHeight, setContentHeight] = useState(0);
  const progress = useRef(new Animated.Value(defaultOpen ? 1 : 0)).current;
  const reactId = useId();
  const headerId = `safety-accordion-header-${reactId}`;
  const panelId = `safety-accordion-panel-${reactId}`;

  const animate = (toValue: number, onDone?: () => void) => {
    Animated.timing(progress, { toValue, duration: 220, useNativeDriver: false }).start(({ finished }) => {
      if (finished) onDone?.();
    });
  };

  const toggle = () => {
    if (expanded) {
      setExpanded(false);
      animate(0, () => setVisible(false));
      return;
    }
    setExpanded(true);
    setVisible(true);
    animate(1);
  };

  const onContentLayout = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setContentHeight((current) => (current === height ? current : height));
  };

  const height = progress.interpolate({ inputRange: [0, 1], outputRange: [0, contentHeight] });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const align = centered ? 'center' : textAlign;

  return (
    <View style={[styles.wrapper, { backgroundColor: ui.surface, borderColor: accent ? ui.accent : ui.border }]}>
      <Pressable
        onPress={toggle}
        nativeID={headerId}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={expanded ? 'برای بستن ضربه بزنید' : 'برای باز کردن ضربه بزنید'}
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        aria-controls={panelId}
        style={({ pressed }) => [styles.header, { flexDirection: rowDirection }, pressed && { opacity: 0.8 }]}
      >
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: ui.text, textAlign: align }]}>{title}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: ui.muted, textAlign: align }]}>{subtitle}</Text> : null}
        </View>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <ChevronDown size={20} color={ui.muted} />
        </Animated.View>
      </Pressable>

      <Animated.View
        nativeID={panelId}
        role="region"
        aria-labelledby={headerId}
        aria-hidden={!expanded}
        accessibilityElementsHidden={!expanded}
        importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
        style={[styles.panel, { height, opacity: progress, display: visible ? 'flex' : 'none' }]}
      >
        <View onLayout={onContentLayout} style={styles.content}>
          {children}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  header: { alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13 },
  headerText: { flex: 1 },
  title: { fontSize: 14, fontWeight: '800', lineHeight: 21 },
  subtitle: { fontSize: 11, lineHeight: 17, marginTop: 2 },
  panel: { overflow: 'hidden' },
  content: { paddingHorizontal: 14, paddingBottom: 14 },
});
