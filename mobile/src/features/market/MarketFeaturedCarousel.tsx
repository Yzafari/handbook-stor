import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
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
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const [items, setItems] = useState<MarketProductCard[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const { index, goTo, setHolding } = useRotatingIndex(items.length, 5000);
  const selectedItem = items[index];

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
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          {selectedItem.image ? (
            <Image
              source={{ uri: selectedItem.image }}
              resizeMode="cover"
              style={styles.image}
            />
          ) : (
            <View style={[styles.image, { backgroundColor: ui.surfaceAlt }]} />
          )}
          <View style={styles.textColumn}>
            <Text
              numberOfLines={2}
              style={[styles.name, { color: ui.text, textAlign }]}
            >
              {selectedItem.name}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.price, { color: ui.accent, textAlign }]}
            >
              {formatMarketPrice(selectedItem.bestPrice)}
            </Text>
          </View>
        </View>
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
  textColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  name: {
    fontSize: 14,
    fontWeight: '800',
  },
  price: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 8,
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
