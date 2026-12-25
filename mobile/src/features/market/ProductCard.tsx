import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell, Heart, Package } from 'lucide-react-native';
import type { MarketProductCard as MarketProductCardType } from '../../core/network/market';
import { InputNormalizer } from '../../core/utils/inputNormalizer';
import { TOROB } from './marketTheme';
import { MARKET_TEXTS } from './texts';

type Props = {
  item: MarketProductCardType;
  onPress: () => void;
};

function formatCardPrice(item: MarketProductCardType): string {
  const price = item.bestPrice;
  if (!price || !price.verified || price.amount === null) return MARKET_TEXTS.priceInquiry;
  const amount = Number(price.amount);
  if (!Number.isFinite(amount)) return MARKET_TEXTS.priceInquiry;
  const toman = price.currency === 'IRT' ? amount : Math.round(amount / 10);
  return InputNormalizer.formatToman(toman);
}

export function ProductCard({ item, onPress }: Props) {
  const [favorite, setFavorite] = useState(false);
  const [priceAlert, setPriceAlert] = useState(false);
  const price = formatCardPrice(item);
  const storeCount = item.sellersCount ?? 1;
  const storeLine = storeCount > 1
    ? `در ${InputNormalizer.toPersianDigits(storeCount)} فروشگاه`
    : `در ${item.cheapestStore?.name || MARKET_TEXTS.sellersLabel}`;
  const accessibilityLabel = item.available
    ? `${item.name}, ${price}`
    : `${item.name}, ${MARKET_TEXTS.unavailable}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.card}
    >
      <View style={styles.imageWrap}>
        {item.image ? (
          <Image source={{ uri: item.image }} resizeMode="contain" style={styles.image} />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Package size={40} color={TOROB.textSecondary} />
          </View>
        )}
        {item.isPromoted && (
          <View style={styles.adBadge}>
            <Text style={styles.adBadgeText}>آگهی</Text>
          </View>
        )}
        {!item.isPromoted && item.isFeatured && (
          <View style={styles.featuredBadge}>
            <Text style={styles.featuredBadgeText}>ویژه</Text>
          </View>
        )}
      </View>

      <Text numberOfLines={2} style={styles.name}>{item.name}</Text>

      {item.available ? (
        <>
          <Text numberOfLines={1} style={[styles.price, !item.bestPrice?.verified && styles.priceMuted]}>
            {price}
          </Text>
          <View style={styles.footer}>
            <Text numberOfLines={1} style={styles.store}>{storeLine}</Text>
            <Pressable
              onPress={() => setPriceAlert((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="هشدار قیمت"
            >
              <Bell size={17} color={priceAlert ? TOROB.adBadge : TOROB.textSecondary} fill={priceAlert ? TOROB.adBadge : 'transparent'} />
            </Pressable>
            <Pressable
              onPress={() => setFavorite((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="علاقه‌مندی"
            >
              <Heart size={17} color={favorite ? TOROB.accent : TOROB.textSecondary} fill={favorite ? TOROB.accent : 'transparent'} />
            </Pressable>
          </View>
        </>
      ) : (
        <Text numberOfLines={1} style={styles.unavailable}>{MARKET_TEXTS.unavailable}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: TOROB.card,
    borderRadius: 16,
    padding: 10,
    marginBottom: 12,
  },
  imageWrap: {
    height: 150,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    marginBottom: 10,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: TOROB.adBadge,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  adBadgeText: { color: '#000000', fontSize: 11, fontWeight: '800' },
  featuredBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: TOROB.success,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  featuredBadgeText: { color: '#04140E', fontSize: 11, fontWeight: '800' },
  name: {
    color: TOROB.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 21,
    textAlign: 'right',
    minHeight: 42,
  },
  price: {
    color: TOROB.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 8,
    textAlign: 'right',
  },
  priceMuted: { color: TOROB.textSecondary },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  store: {
    flex: 1,
    color: TOROB.textSecondary,
    fontSize: 11,
    textAlign: 'right',
  },
  unavailable: {
    color: TOROB.danger,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'right',
    marginTop: 10,
  },
});
