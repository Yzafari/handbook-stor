import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Package } from 'lucide-react-native';
import type { MarketProductCard as MarketProductCardType } from '../../core/network/market';
import { formatMarketPrice } from '../../core/network/market';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';
import { MARKET_TEXTS } from './texts';

type Props = {
  item: MarketProductCardType;
  onPress: () => void;
};

function toPersianDigits(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) + 1728)
  );
}

export function ProductCard({ item, onPress }: Props) {
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const price = formatMarketPrice(item.bestPrice);
  const availabilityText = item.availability === 'IN_STOCK'
    ? MARKET_TEXTS.inStock
    : item.availability === 'OUT_OF_STOCK'
      ? MARKET_TEXTS.outOfStock
      : MARKET_TEXTS.onRequest;
  const availabilityColor = item.availability === 'IN_STOCK' ? ui.accent : ui.muted;
  const brandName = item.brand || item.manufacturer?.name;
  const description = item.description?.trim();
  const accessibilityLabel = item.available
    ? `${item.name}, ${price}`
    : `${item.name}, ${MARKET_TEXTS.unavailable}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.card,
        {
          backgroundColor: ui.surface,
          borderColor: ui.border,
          shadowColor: ui.text,
        },
      ]}
    >
      {item.image ? (
        <Image source={{ uri: item.image }} resizeMode="cover" style={styles.image} />
      ) : (
        <View style={[styles.image, styles.imagePlaceholder, { backgroundColor: ui.surfaceAlt }]}>
          <Package size={32} color={ui.muted} />
        </View>
      )}

      <View style={styles.content}>
        <Text numberOfLines={2} style={[styles.name, { color: ui.text, textAlign }]}>
          {item.name}
        </Text>
        {(item.isPromoted || item.isFeatured) && (
          <View style={{ flexDirection: rowDirection, gap: 6, marginTop: 4 }}>
            {item.isPromoted && <Text style={{ fontSize: 10, color: ui.danger }}>🔥 Promoted</Text>}
            {item.isFeatured && <Text style={{ fontSize: 10, color: ui.accent }}>⭐ Featured</Text>}
          </View>
        )}
        {!!description && (
          <Text numberOfLines={2} style={[styles.description, { color: ui.muted, textAlign }]}>
            {description}
          </Text>
        )}
        {!!brandName && (
          <Text numberOfLines={1} style={[styles.brand, { color: ui.muted, textAlign }]}>
            {brandName}
          </Text>
        )}
        <Text numberOfLines={1} style={[styles.code, { color: ui.muted, textAlign }]}>
          {MARKET_TEXTS.productCode}: {item.code}
        </Text>

        {item.available ? (
          <>
            <Text
              numberOfLines={1}
              style={[
                styles.price,
                { color: item.bestPrice.verified ? ui.accent : ui.muted, textAlign },
              ]}
            >
              {price}
            </Text>

            {!!item.cheapestStore && (
              <Text numberOfLines={1} style={[styles.store, { color: ui.muted, textAlign }]}>
                {item.cheapestStore.name}
              </Text>
            )}

            <View style={[styles.footer, { flexDirection: rowDirection }]}>
              <Text style={[styles.sellers, { color: ui.muted, textAlign }]}>
                {toPersianDigits(item.sellersCount)} {MARKET_TEXTS.sellersLabel}
              </Text>
              <View style={[styles.badge, { backgroundColor: ui.surfaceAlt }]}>
                <Text style={[styles.badgeText, { color: availabilityColor }]}>
                  {availabilityText}
                </Text>
              </View>
            </View>
          </>
        ) : (
          <Text numberOfLines={1} style={[styles.unavailable, { color: ui.danger }]}>
            {MARKET_TEXTS.unavailable}
          </Text>
        )}

        <Text numberOfLines={2} style={[styles.guarantee, { color: ui.muted }]}>
          {MARKET_TEXTS.guarantee}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  image: {
    width: '100%',
    aspectRatio: 4 / 3,
  },
  imagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 12,
  },
  name: {
    fontSize: 14,
    fontWeight: '800',
  },
  description: {
    fontSize: 11,
    lineHeight: 17,
    marginTop: 4,
  },
  brand: {
    fontSize: 11,
    marginTop: 4,
  },
  code: {
    fontSize: 10,
    marginTop: 5,
  },
  price: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 8,
  },
  store: {
    fontSize: 10,
    marginTop: 4,
  },
  footer: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
  },
  sellers: {
    fontSize: 10,
  },
  badge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  unavailable: {
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 10,
  },
  guarantee: {
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
  },
});
