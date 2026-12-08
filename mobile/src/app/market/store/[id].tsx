import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { AppScreen } from '../../../features/common/AppScreen';
import { ProductCard } from '../../../features/market/ProductCard';
import { MARKET_TEXTS } from '../../../features/market/texts';
import {
  getPublicStore,
  listMarketProducts,
  type MarketProductCard,
  type MarketStoreDetail,
} from '../../../core/network/market';
import { useDesignTokens } from '../../../core/theme/useDesignTokens';
import { getUi } from '../../../core/theme/gridhandUi';

type Status = 'loading' | 'ready' | 'error';

export default function MarketStoreScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);

  const [store, setStore] = useState<MarketStoreDetail | null>(null);
  const [products, setProducts] = useState<MarketProductCard[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!id) {
      setStatus('error');
      return;
    }

    let active = true;
    setStatus('loading');

    Promise.all([getPublicStore(id), listMarketProducts({ storeId: id })])
      .then(([storeResult, productsResult]) => {
        if (!active) return;
        setStore(storeResult);
        setProducts(productsResult.items);
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [id, reloadKey]);

  const location = [store?.city, store?.address].filter(Boolean).join(' - ') || undefined;

  return (
    <AppScreen
      title={store?.name ?? MARKET_TEXTS.title}
      subtitle={location}
      scroll={false}
      contentStyle={styles.content}
    >
      {status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={ui.accent} />
        </View>
      ) : status === 'error' ? (
        <View style={styles.centered}>
          <Text style={[styles.message, { color: ui.muted, textAlign }]}>
            {MARKET_TEXTS.loadError}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setReloadKey((key) => key + 1)}
            style={[styles.actionButton, { backgroundColor: ui.accent }]}
          >
            <Text style={styles.actionText}>{MARKET_TEXTS.retry}</Text>
          </Pressable>
        </View>
      ) : products.length === 0 ? (
        <View style={styles.centered}>
          <Text style={[styles.message, { color: ui.muted, textAlign }]}>
            {MARKET_TEXTS.noProducts}
          </Text>
        </View>
      ) : (
        <FlatList
          data={products}
          numColumns={2}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={[styles.columns, { flexDirection: rowDirection }]}
          renderItem={({ item }) => (
            <View style={styles.productCell}>
              <ProductCard
                item={item}
                onPress={() => router.push(`/market/product/${item.id}` as Href)}
              />
            </View>
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 4,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  message: {
    fontSize: 13,
    lineHeight: 21,
    marginBottom: 10,
  },
  actionButton: {
    alignSelf: 'center',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  columns: {
    gap: 10,
  },
  productCell: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 24,
  },
});
