import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { Package } from 'lucide-react-native';
import {
  getFeaturedMarketProducts,
  formatMarketPrice,
  type MarketProductCard,
} from '../../core/network/market';
import { getUi } from '../../core/theme/gridhandUi';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { MARKET_TEXTS } from './texts';
import { useRotatingIndex } from './useRotatingIndex';

type Status = 'loading' | 'ready' | 'error';

export function MarketFeaturedCarousel() {
  const router = useRouter();
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const [items, setItems] = useState<MarketProductCard[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [shownIndex, setShownIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const { index, goTo, setHolding } = useRotatingIndex(items.length, 5000);
  const selectedItem = items[shownIndex];
  const opacity = useRef(new Animated.Value(1)).current;
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;

    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && mountedRef.current) {
        setReduceMotion(enabled);
      }
    });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        if (mountedRef.current) {
          setReduceMotion(enabled);
        }
      },
    );

    return () => {
      active = false;
      mountedRef.current = false;
      subscription.remove();
      opacity.stopAnimation();
    };
  }, [opacity]);

  useEffect(() => {
    if (reduceMotion === null) return undefined;

    if (reduceMotion) {
      opacity.stopAnimation();
      opacity.setValue(1);
      setShownIndex(index);
      return undefined;
    }

    const fadeOut = Animated.timing(opacity, {
      toValue: 0,
      duration: 140,
      useNativeDriver: true,
    });

    fadeOut.start(({ finished }) => {
      if (!finished || !mountedRef.current) return;

      setShownIndex(index);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });

    return () => {
      fadeOut.stop();
      opacity.stopAnimation();
    };
  }, [index, opacity, reduceMotion]);

  const loadFeatured = useCallback(async (cancelled: () => boolean) => {
    setStatus('loading');

    try {
      const result = await getFeaturedMarketProducts(8);
      if (cancelled()) return;

      setItems(
        result.filter(
          (item) =>
            Boolean(item.id) &&
            Boolean(item.name) &&
            item.bestPrice !== null &&
            typeof item.bestPrice === 'object',
        ),
      );
      setStatus('ready');
    } catch {
      if (!cancelled()) {
        setStatus('error');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void loadFeatured(() => cancelled);

      return () => {
        cancelled = true;
      };
    }, [loadFeatured]),
  );

  const retry = useCallback(() => {
    goTo(0);
    let cancelled = false;
    void loadFeatured(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [goTo, loadFeatured]);

  return (
    <View
      onTouchStart={() => setHolding(true)}
      onTouchEnd={() => setHolding(false)}
      style={[
        styles.container,
        { backgroundColor: ui.surface, borderColor: ui.border },
      ]}
    >
      {status === 'loading' ? (
        <ActivityIndicator color={ui.accent} />
      ) : status === 'error' ? (
        <View style={styles.messageContainer}>
          <Text style={[styles.message, { color: ui.muted, textAlign }]}>
            {MARKET_TEXTS.loadError}
          </Text>
          <Pressable onPress={retry} accessibilityRole="button">
            <Text style={[styles.retry, { color: ui.accent }]}>
              {MARKET_TEXTS.retry}
            </Text>
          </Pressable>
        </View>
      ) : selectedItem ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={selectedItem.name}
          onPress={() => router.push(`/market/product/${selectedItem.id}` as Href)}
          onPressIn={() => setHolding(true)}
          onPressOut={() => setHolding(false)}
          onTouchCancel={() => setHolding(false)}
        >
          <Animated.View style={{ opacity }}>
          <View style={[styles.row, { flexDirection: rowDirection }]}>
            {selectedItem.image ? (
              <Image
                source={{ uri: selectedItem.image }}
                resizeMode="cover"
                style={styles.image}
              />
            ) : (
              <View
                style={[
                  styles.image,
                  styles.imagePlaceholder,
                  { backgroundColor: ui.surfaceAlt },
                ]}
              >
                <Package size={28} color={ui.muted} />
              </View>
            )}
            <View style={styles.textColumn} accessibilityLiveRegion="polite">
              <Text
                numberOfLines={2}
                style={[styles.name, { color: ui.text, textAlign }]}
              >
                {selectedItem.name}
              </Text>
              {!!(selectedItem.brand || selectedItem.manufacturer?.name) && (
                <Text
                  numberOfLines={1}
                  style={[styles.brand, { color: ui.muted, textAlign }]}
                >
                  {selectedItem.brand || selectedItem.manufacturer?.name}
                </Text>
              )}
              <Text
                numberOfLines={1}
                style={[
                  styles.price,
                  {
                    color: selectedItem.bestPrice.verified ? ui.accent : ui.muted,
                    textAlign,
                  },
                ]}
              >
                {formatMarketPrice(selectedItem.bestPrice)}
              </Text>
              {!!selectedItem.cheapestStore && (
                <Text
                  numberOfLines={1}
                  style={[styles.store, { color: ui.muted, textAlign }]}
                >
                  {selectedItem.cheapestStore.name}
                </Text>
              )}
              <Text
                numberOfLines={2}
                style={[styles.guarantee, { color: ui.muted, textAlign }]}
              >
                {MARKET_TEXTS.guarantee}
              </Text>
            </View>
          </View>
          <View style={[styles.dots, { flexDirection: rowDirection }]}>
            {items.map((item, dotIndex) => (
              <Pressable
                key={item.id}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`آگهی شماره ${dotIndex + 1}`}
                onPress={() => goTo(dotIndex)}
                onPressIn={() => setHolding(true)}
                onPressOut={() => setHolding(false)}
                style={[
                  styles.dot,
                  {
                    width: dotIndex === shownIndex ? 18 : 7,
                    backgroundColor: dotIndex === shownIndex ? ui.accent : ui.border,
                  },
                ]}
              />
            ))}
          </View>
          </Animated.View>
        </Pressable>
      ) : (
        <Text style={[styles.message, { color: ui.muted, textAlign }]}>
          {MARKET_TEXTS.noFeatured}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 120,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  row: {
    alignItems: 'center',
    gap: 12,
  },
  image: {
    width: 96,
    height: 96,
    borderRadius: 12,
  },
  imagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  textColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  name: {
    fontSize: 14,
    fontWeight: '800',
  },
  brand: {
    fontSize: 11,
    marginTop: 4,
  },
  price: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 6,
  },
  store: {
    fontSize: 10,
    marginTop: 4,
  },
  guarantee: {
    fontSize: 10,
    marginTop: 4,
  },
  dots: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  dot: {
    height: 7,
    borderRadius: 4,
  },
  messageContainer: {
    alignItems: 'center',
    gap: 8,
  },
  message: {
    fontSize: 12,
    lineHeight: 20,
  },
  retry: {
    fontSize: 12,
    fontWeight: '700',
  },
});
