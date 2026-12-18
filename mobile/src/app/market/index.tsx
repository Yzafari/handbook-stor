import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Search, ShoppingCart, SlidersHorizontal, Store } from 'lucide-react-native';
import { AppScreen } from '../../features/common/AppScreen';
import { ContactAdminBar } from '../../features/common/ContactAdminBar';
import { MarketFilterModal } from '../../features/market/MarketFilterModal';
import { ProductCard } from '../../features/market/ProductCard';
import { MARKET_TEXTS } from '../../features/market/texts';
import {
  getMarketCategories,
  listMarketProducts,
  type MarketCategory,
  type MarketListParams,
  type MarketProductCard,
} from '../../core/network/market';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

type LoadMode = 'initial' | 'refresh' | 'more';

export default function MarketScreen() {
  const router = useRouter();
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sort, setSort] = useState<NonNullable<MarketListParams['sort']>>('newest');
  const [items, setItems] = useState<MarketProductCard[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filters, setFilters] = useState<MarketListParams>({});
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [promotedOnly, setPromotedOnly] = useState(false);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestCounterRef = useRef(0);
  const mountedRef = useRef(false);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestCounterRef.current += 1;
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 400);

    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [query]);

  useEffect(() => {
    let active = true;

    getMarketCategories()
      .then((result) => {
        if (active && mountedRef.current) {
          setCategories(result);
        }
      })
      .catch(() => {
        if (active && mountedRef.current) {
          setCategories([]);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const loadPage = useCallback(async (requestedPage: number, mode: LoadMode) => {
    if (mode === 'more' && (!hasMoreRef.current || loadingMoreRef.current)) {
      return;
    }

    const requestId = ++requestCounterRef.current;
    const params: MarketListParams = {
      page: requestedPage,
      limit: 20,
      sort,
      ...(debouncedQuery ? { q: debouncedQuery } : {}),
      ...(categoryId ? { categoryId } : {}),
      brand: filters.brand,
      province: filters.province,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      inStock: filters.inStock,
      isFeatured: featuredOnly || undefined,
      isPromoted: promotedOnly || undefined,
    };

    if (mode === 'initial') {
      setStatus('loading');
    } else if (mode === 'refresh') {
      setRefreshing(true);
    } else {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }

    try {
      const result = await listMarketProducts(params);
      if (!mountedRef.current || requestId !== requestCounterRef.current) {
        return;
      }

      setItems((current) => (requestedPage === 1 ? result.items : [...current, ...result.items]));
      setPage(requestedPage);
      pageRef.current = requestedPage;
      setHasMore(result.hasMore);
      hasMoreRef.current = result.hasMore;
      setStatus('ready');
    } catch {
      if (!mountedRef.current || requestId !== requestCounterRef.current) {
        return;
      }

      if (mode === 'more') {
        setStatus('ready');
      } else {
        setStatus('error');
      }
    } finally {
      if (mountedRef.current && requestId === requestCounterRef.current) {
        setRefreshing(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    }
  }, [categoryId, debouncedQuery, sort, filters, featuredOnly, promotedOnly]);

  useEffect(() => {
    pageRef.current = 1;
    hasMoreRef.current = false;
    loadingMoreRef.current = false;
    setPage(1);
    setHasMore(false);
    setLoadingMore(false);
    setItems([]);
    void loadPage(1, 'initial');
  }, [loadPage]);

  const refresh = useCallback(() => {
    void loadPage(1, 'refresh');
  }, [loadPage]);

  const loadMore = useCallback(() => {
    if (hasMoreRef.current && !loadingMoreRef.current) {
      void loadPage(pageRef.current + 1, 'more');
    }
  }, [loadPage]);

  const parentCategories = categories.filter((category) => category.parentId === null);
  const sortOptions: NonNullable<MarketListParams['sort']>[] = [
    'newest',
    'cheapest',
    'expensive',
    'mostViewed',
    'mostSellers',
  ];

  const renderHeader = () => (
    <View>
      <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={MARKET_TEXTS.cartTitle}
          onPress={() => router.push('/market/cart' as Href)}
          style={[styles.cartButton, { backgroundColor: ui.surface, borderColor: ui.border }]}
        >
          <ShoppingCart size={20} color={ui.accent} />
        </Pressable>
      </View>

      <View style={[styles.searchRow, { flexDirection: rowDirection }]}>
        <View style={[styles.searchContainer, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}>
          <Search size={18} color={ui.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={MARKET_TEXTS.searchPlaceholder}
            placeholderTextColor={ui.muted}
            style={[styles.searchInput, { color: ui.text, textAlign }]}
            returnKeyType="search"
          />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsFilterOpen(true)}
          style={[styles.filterButton, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}
        >
          <SlidersHorizontal size={18} color={ui.accent} />
          <Text style={[styles.filterButtonText, { color: ui.accent }]}>فیلترها</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/market/seller' as Href)}
        style={[styles.sellerButton, { flexDirection: rowDirection, backgroundColor: ui.surface, borderColor: ui.border }]}
      >
        <Store size={18} color={ui.accent} />
        <Text style={[styles.sellerButtonText, { color: ui.accent, textAlign }]}>
          فروشنده شوید / فروشگاه من
        </Text>
      </Pressable>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <Pressable
          onPress={() => setCategoryId(null)}
          style={[styles.chip, { backgroundColor: categoryId === null ? ui.accentSoft : ui.surface, borderColor: categoryId === null ? ui.accent : ui.border }]}
        >
          <Text style={{ color: categoryId === null ? ui.accent : ui.muted, fontWeight: '700' }}>
            {MARKET_TEXTS.allCategories}
          </Text>
        </Pressable>
        {parentCategories.map((category) => {
          const selected = categoryId === category.id;
          return (
            <Pressable
              key={category.id}
              onPress={() => setCategoryId(category.id)}
              style={[styles.chip, { backgroundColor: selected ? ui.accentSoft : ui.surface, borderColor: selected ? ui.accent : ui.border }]}
            >
              <Text style={{ color: selected ? ui.accent : ui.muted, fontWeight: '700' }}>
                {category.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.chipRow, { flexDirection: rowDirection }]}> 
        {['All', 'Featured', 'Promoted'].map((label) => {
          const selected =
            label === 'All' ? !featuredOnly && !promotedOnly :
            label === 'Featured' ? featuredOnly :
            promotedOnly;
          const onPress = () => {
            if (label === 'All') { setFeaturedOnly(false); setPromotedOnly(false); }
            if (label === 'Featured') { setFeaturedOnly((v) => !v); setPromotedOnly(false); }
            if (label === 'Promoted') { setPromotedOnly((v) => !v); setFeaturedOnly(false); }
          };
          return (
            <Pressable key={label} onPress={onPress} style={[styles.chip, { backgroundColor: selected ? ui.accentSoft : ui.surface, borderColor: selected ? ui.accent : ui.border }]}>
              <Text style={{ color: selected ? ui.accent : ui.muted, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {sortOptions.map((option) => {
          const selected = sort === option;
          return (
            <Pressable
              key={option}
              onPress={() => setSort(option)}
              style={[styles.chip, { backgroundColor: selected ? ui.accentSoft : ui.surface, borderColor: selected ? ui.accent : ui.border }]}
            >
              <Text style={{ color: selected ? ui.accent : ui.muted, fontWeight: '700' }}>
                {MARKET_TEXTS.sortLabels[option]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const footer = loadingMore ? (
    <ActivityIndicator color={ui.accent} style={styles.footerLoader} />
  ) : null;

  return (
    <AppScreen
      title={MARKET_TEXTS.title}
      subtitle={MARKET_TEXTS.intro}
      scroll={false}
      contentStyle={styles.screenContent}
    >
      {status === 'loading' && items.length === 0 ? (
        <View style={styles.centered}>
          {renderHeader()}
          <ActivityIndicator size="large" color={ui.accent} />
        </View>
      ) : status === 'error' && items.length === 0 ? (
        <View style={styles.centered}>
          {renderHeader()}
          <Text style={[styles.message, { color: ui.muted, textAlign }]}>
            {MARKET_TEXTS.loadError}
          </Text>
          <Pressable onPress={refresh} style={[styles.actionButton, { backgroundColor: ui.accent }]}>
            <Text style={styles.actionText}>{MARKET_TEXTS.retry}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {renderHeader()}
          <ContactAdminBar />
          {status === 'ready' && items.length === 0 ? (
            <View style={styles.empty}>
              <Text style={[styles.message, { color: ui.muted, textAlign }]}>
                {MARKET_TEXTS.noProducts}
              </Text>
            </View>
          ) : (
            <FlatList
              data={items}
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
              ListHeaderComponent={null}
              ListFooterComponent={footer}
              onEndReachedThreshold={0.4}
              onEndReached={loadMore}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refresh}
                  tintColor={ui.accent}
                  colors={[ui.accent]}
                />
              }
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            />
          )}
        </>
      )}
      <MarketFilterModal
        visible={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        setFilters={setFilters}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    paddingTop: 4,
  },
  headerActions: {
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  cartButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRow: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  filterButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
  },
  filterButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchContainer: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 13,
    gap: 9,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    fontSize: 12,
  },
  sellerButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  sellerButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 7,
    paddingBottom: 10,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
  },
  message: {
    fontSize: 13,
    lineHeight: 21,
    marginTop: 12,
    marginBottom: 10,
  },
  actionButton: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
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
  footerLoader: {
    paddingVertical: 16,
  },
});
