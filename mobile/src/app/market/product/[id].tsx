import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppScreen } from '../../../features/common/AppScreen';
import { MARKET_TEXTS } from '../../../features/market/texts';
import {
  getMarketProduct,
  getMarketProductListings,
  type MarketListing,
  type MarketProductDetail,
} from '../../../core/network/market';
import { useDesignTokens } from '../../../core/theme/useDesignTokens';
import { getUi } from '../../../core/theme/gridhandUi';

type LoadStatus = 'loading' | 'error' | 'notFound' | 'ready';

export default function MarketProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = typeof id === 'string' ? id : '';
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);

  const [product, setProduct] = useState<MarketProductDetail | null>(null);
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [retryKey, setRetryKey] = useState(0);

  const loadProduct = useCallback(async () => {
    if (!productId) {
      setStatus('notFound');
      return;
    }

    setStatus('loading');

    try {
      const [productResult, listingsResult] = await Promise.all([
        getMarketProduct(productId),
        getMarketProductListings(productId),
      ]);
      setProduct(productResult);
      setListings(listingsResult);
      setStatus('ready');
    } catch (error) {
      const responseStatus = (error as { response?: { status?: number } })?.response?.status;
      setStatus(responseStatus === 404 ? 'notFound' : 'error');
    }
  }, [productId]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!productId) {
        if (!cancelled) setStatus('notFound');
        return;
      }

      if (!cancelled) setStatus('loading');

      try {
        const [productResult, listingsResult] = await Promise.all([
          getMarketProduct(productId),
          getMarketProductListings(productId),
        ]);

        if (cancelled) return;
        setProduct(productResult);
        setListings(listingsResult);
        setStatus('ready');
      } catch (error) {
        if (cancelled) return;
        const responseStatus = (error as { response?: { status?: number } })?.response?.status;
        setStatus(responseStatus === 404 ? 'notFound' : 'error');
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [productId, retryKey]);

  const title = product?.name ?? MARKET_TEXTS.title;

  return (
    <AppScreen title={title} subtitle={undefined}>
      {status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={ui.accent} />
        </View>
      ) : status === 'error' || status === 'notFound' ? (
        <View style={styles.center}>
          <Text style={{ color: ui.muted, textAlign }}>
            {status === 'notFound' ? MARKET_TEXTS.noProducts : MARKET_TEXTS.loadError}
          </Text>
          {status === 'error' && (
            <Pressable
              onPress={() => setRetryKey((current) => current + 1)}
              style={[styles.retryButton, { backgroundColor: ui.accent }]}
            >
              <Text style={styles.retryText}>{MARKET_TEXTS.retry}</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          <View style={[styles.section, { flexDirection: rowDirection }]} />
          <View style={[styles.section, { flexDirection: rowDirection }]} />
          <View style={[styles.section, { flexDirection: rowDirection }]} />
          <View style={[styles.section, { flexDirection: rowDirection }]} />
          <View style={[styles.section, { flexDirection: rowDirection }]} />
          <View accessible={false} style={styles.hiddenData}>
            <Text>{product?.id}</Text>
            <Text>{String(listings.length)}</Text>
          </View>
        </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  retryButton: {
    marginTop: 14,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  section: {
    minHeight: 1,
  },
  hiddenData: {
    display: 'none',
  },
});
