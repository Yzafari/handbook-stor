import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
  Alert,

  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
    FileSpreadsheet,
  Mic,
  Package,
  PackageSearch,
  Phone,
  Printer,
  ShoppingCart,
  SlidersHorizontal,
  User,
} from 'lucide-react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { ContactAdminBar } from '../../features/common/ContactAdminBar';
import { MarketFilterModal } from '../../features/market/MarketFilterModal';
import { ProductCard } from '../../features/market/ProductCard';
import { MARKET_TEXTS } from '../../features/market/texts';
import { TOROB } from '../../features/market/marketTheme';
import {
  getMarketCategories,
  getDefaultCart,
  getMyStoreApplications,
  listMarketProducts,
  type MarketCategory,
  type MarketListParams,
  type MarketCart,
  type MarketProductCard,
  type StoreApplication,
} from '../../core/network/market';
import { useAuth } from '../../core/auth/AuthContext';
import { api } from '../../core/network/api';
import * as FileSystem from 'expo-file-system/legacy';
import { useDesignTokens } from '../../core/theme/useDesignTokens';

type LoadMode = 'initial' | 'refresh' | 'more';

const SORT_OPTIONS: { key: NonNullable<MarketListParams['sort']>; label: string }[] = [
  { key: 'cheapest', label: 'ارزان‌ترین' },
  { key: 'expensive', label: 'گران‌ترین' },
  { key: 'brand', label: 'برند' },
];

export default function MarketScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isRTL } = useDesignTokens();
  const insets = useSafeAreaInsets();
  const navBottom = Math.max(insets.bottom, 12);
  const listBottomPadding = navBottom + 84;

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sort, setSort] = useState<NonNullable<MarketListParams['sort']>>('newest');
  const [items, setItems] = useState<MarketProductCard[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filters, setFilters] = useState<MarketListParams>({});
  const [activeTab, setActiveTab] = useState<'search' | 'me'>('search');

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
      if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => setDebouncedQuery(query.trim()), 400);
    return () => {
      if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current);
    };
  }, [query]);

  useEffect(() => {
    let active = true;
    getMarketCategories()
      .then((result) => {
        if (active && mountedRef.current) setCategories(result);
      })
      .catch(() => {
        if (active && mountedRef.current) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadPage = useCallback(async (requestedPage: number, mode: LoadMode) => {
    if (mode === 'more' && (!hasMoreRef.current || loadingMoreRef.current)) return;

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
    };

    if (mode === 'initial') setStatus('loading');
    else if (mode === 'refresh') setRefreshing(true);
    else {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }

    try {
      const result = await listMarketProducts(params);
      if (!mountedRef.current || requestId !== requestCounterRef.current) return;
      setItems((current) => (requestedPage === 1 ? result.items : [...current, ...result.items]));
      pageRef.current = requestedPage;
      setHasMore(result.hasMore);
      hasMoreRef.current = result.hasMore;
      setStatus('ready');
    } catch {
      if (!mountedRef.current || requestId !== requestCounterRef.current) return;
      if (mode === 'more') setStatus('ready');
      else setStatus('error');
    } finally {
      if (mountedRef.current && requestId === requestCounterRef.current) {
        setRefreshing(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    }
  }, [categoryId, debouncedQuery, sort, filters]);

  useEffect(() => {
    pageRef.current = 1;
    hasMoreRef.current = false;
    loadingMoreRef.current = false;
    setHasMore(false);
    setLoadingMore(false);
    setItems([]);
    void loadPage(1, 'initial');
  }, [loadPage, activeTab]);

  const downloadExcel = async () => {
    try {
      const response = await api.get('/market/admin/stores/export', { responseType: 'blob' });
      const blob = response.data;
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = (reader.result as string).split(',')[1];
        const target = `${FileSystem.cacheDirectory}market-export.xlsx`;
        await FileSystem.writeAsStringAsync(target, base64, { encoding: FileSystem.EncodingType.Base64 });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(target);
      };
      reader.readAsDataURL(blob);
    } catch {
      Alert.alert('دانلود اکسل', 'دانلود ناموفق بود');
    }
  };

  const printCart = async () => {
    try {
      const cart: any = await getDefaultCart();
      const groups = Array.isArray(cart?.groups) ? cart.groups : [];
      const items = groups.flatMap((g: any) => Array.isArray(g?.lines) ? g.lines : []);
      if (items.length === 0 && Array.isArray(cart?.items)) items.push(...cart.items);
      if (items.length === 0) {
        Alert.alert('سبد خرید', 'سبد خرید شما خالی است');
        return;
      }
      const now = new Date();
      const dateStr = now.toLocaleDateString('fa-IR');
      const timeStr = now.toLocaleTimeString('fa-IR');
      const rows = items.map((it: any) => {
        const price = Number(it.unitPrice ?? it.listing?.price?.amount ?? 0);
        const total = price * it.quantity;
        const name = it.productName ?? it.listing?.store?.name ?? 'کالا';
        return `<tr><td>${name}</td><td>${it.quantity}</td><td>${price.toLocaleString('fa-IR')}</td><td>${total.toLocaleString('fa-IR')}</td></tr>`;
      }).join('');
      const grand = items.reduce((s: any, it: any) => s + Number(it.unitPrice ?? it.listing?.price?.amount ?? 0) * it.quantity, 0);
      const html = `<html dir="rtl"><head><meta charset="utf-8"/><style>body{font-family:sans-serif;direction:rtl}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px} .wm{position:fixed;top:40%;left:10%;font-size:40px;color:rgba(0,0,0,0.08);transform:rotate(-30deg)}</style></head><body><div class="wm">هندبوک توزیع</div><h2>صورت‌حساب سبد خرید</h2><p>تاریخ: ${dateStr} ساعت: ${timeStr}</p><table><thead><tr><th>کالا</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>${rows}</tbody></table><p>جمع کل: ${grand.toLocaleString('fa-IR')} تومان</p></body></html>`;
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
    } catch {
      Alert.alert('پرینت', 'تولید PDF ناموفق بود');
    }
  };

  const refresh = useCallback(() => {
    void loadPage(1, 'refresh');
  }, [loadPage, activeTab]);

  const loadMore = useCallback(() => {
    if (hasMoreRef.current && !loadingMoreRef.current) {
      void loadPage(pageRef.current + 1, 'more');
    }
  }, [loadPage]);

  const clearAllFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setCategoryId(null);
    setFilters({});
    setSort('cheapest');
    setActiveTab('search');
  };

  const hasActiveFilters = Boolean(
    query.trim() || categoryId || filters.brand || filters.province
    || filters.minPrice !== undefined || filters.maxPrice !== undefined || filters.inStock
  );

  const parentCategories = useMemo(
    () => categories.filter((category) => category.parentId === null),
    [categories]
  );

  const selectTab = (tab: 'search' | 'me') => {
    setActiveTab(tab);
  };

  const renderHeader = () => (
    <View>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="نام کالا، برند، کد تجهیزات یا فروشگاه..."
            placeholderTextColor={TOROB.textSecondary}
            style={styles.searchInput}
            returnKeyType="search"
            textAlign="right"
          />
          <Mic size={18} color={TOROB.textSecondary} />
          <Camera size={18} color={TOROB.link} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="فیلترها"
          onPress={() => setIsFilterOpen(true)}
          style={styles.filterButton}
        >
          <SlidersHorizontal size={18} color={TOROB.accent} />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="پرینت"
        onPress={() => void printCart()}
        style={styles.filterButton}
      >
        <Printer size={18} color={TOROB.accent} />
      </Pressable>
    </View>
  );

  const renderFilters = () => (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
        style={styles.chipScroll}
      >
        {SORT_OPTIONS.map((option) => {
          const selected = sort === option.key;
          return (
            <Pressable
              key={option.key}
              onPress={() => setSort(option.key)}
              style={[styles.chip, selected && styles.chipActive]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.cartRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={MARKET_TEXTS.cartTitle}
          onPress={() => router.push('/market/cart' as Href)}
          style={styles.cartButton}
        >
          <ShoppingCart size={18} color={TOROB.accent} />
          <Text style={styles.cartButtonText}>{MARKET_TEXTS.cartTitle}</Text>
        </Pressable>
        <View style={styles.cartRowSpacer} />
        <ContactAdminBar />
      </View>
    </View>
  );

  const renderCategories = () => (
    <ScrollView contentContainerStyle={[styles.categoriesList, { paddingBottom: listBottomPadding }]} showsVerticalScrollIndicator={false}>
      <Text style={styles.categoriesHeading}>{MARKET_TEXTS.sectionsTitle}</Text>
      {parentCategories.map((category) => {
        const selected = categoryId === category.id;
        return (
          <Pressable
            key={category.id}
            onPress={() => {
                            setCategoryId(category.id);
              setActiveTab('search');
            }}
            style={[styles.categoryCard, selected && { borderColor: TOROB.accent }]}
          >
            <Text style={styles.categoryName}>{category.name}</Text>
            <ChevronLeft size={18} color={TOROB.textSecondary} />
          </Pressable>
        );
      })}
      {parentCategories.length === 0 && (
        <Text style={styles.emptyText}>دسته‌بندی‌ای ثبت نشده است.</Text>
      )}
    </ScrollView>
  );

  const renderEmpty = () => (
    <View style={styles.empty}>
      <PackageSearch size={56} color={TOROB.textSecondary} />
      <Text style={styles.emptyTitle}>{MARKET_TEXTS.noProducts}</Text>
      <Pressable onPress={clearAllFilters} style={styles.emptyButton} accessibilityRole="button">
        <Text style={styles.emptyButtonText}>{MARKET_TEXTS.clearFilters}</Text>
      </Pressable>
    </View>
  );

  const footer = loadingMore ? (
    <ActivityIndicator color={TOROB.accent} style={styles.footerLoader} />
  ) : null;

  const SectionChevron = isRTL ? ChevronLeft : ChevronRight;

  const renderListHeader = () => (
    <View>
      {renderFilters()}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {categoryId
            ? (parentCategories.find((c) => c.id === categoryId)?.name ?? MARKET_TEXTS.title)
            : MARKET_TEXTS.sectionsTitle}
        </Text>
        <Pressable onPress={() => setCategoryId(null)} style={styles.seeAll} accessibilityRole="button">
          <Text style={styles.seeAllText}>{MARKET_TEXTS.seeAll}</Text>
          <SectionChevron size={16} color={TOROB.link} />
        </Pressable>
      </View>
    </View>
  );

  const renderNavItem = (tab: 'search' | 'me', icon: React.ReactNode, label: string) => {
    const active = tab !== 'me' && activeTab === tab;
    return (
      <Pressable
        key={tab}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          if (tab === 'me') {
            router.push('/profile' as Href);
            return;
          }
          selectTab(tab);
        }}
        style={styles.navItem}
      >
        {icon}
        <Text style={[styles.navLabel, active && styles.navLabelActive]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))}
          style={styles.backButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
        >
          {isRTL ? <ChevronRight size={20} color={TOROB.textPrimary} /> : <ChevronLeft size={20} color={TOROB.textPrimary} />}
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>{MARKET_TEXTS.title}</Text>
      </View>

      {renderHeader()}

      {status === 'loading' && items.length === 0 ? (
        <ScrollView>
          {renderListHeader()}
          <ActivityIndicator size="large" color={TOROB.accent} style={styles.loader} />
        </ScrollView>
      ) : status === 'error' && items.length === 0 ? (
        <ScrollView>
          {renderListHeader()}
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{MARKET_TEXTS.loadError}</Text>
            <Pressable onPress={refresh} style={styles.emptyButton}>
              <Text style={styles.emptyButtonText}>{MARKET_TEXTS.retry}</Text>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={items}
          numColumns={2}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={styles.columns}
          renderItem={({ item }) => (
            <View style={styles.productCell}>
              <ProductCard item={item} onPress={() => router.push(`/market/product/${item.id}` as Href)} />
            </View>
          )}
          ListHeaderComponent={renderListHeader}
          ListEmptyComponent={status === 'ready' && !hasActiveFilters ? (
            <View style={styles.empty}>
              <PackageSearch size={56} color={TOROB.textSecondary} />
              <Text style={styles.emptyTitle}>{MARKET_TEXTS.noProducts}</Text>
            </View>
          ) : renderEmpty}
          ListFooterComponent={footer}
          onEndReachedThreshold={0.4}
          onEndReached={loadMore}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={TOROB.accent} colors={[TOROB.accent]} />
          }
          contentContainerStyle={[styles.listContent, { paddingBottom: listBottomPadding }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <View style={[styles.bottomNav, { bottom: navBottom }]}>
        {renderNavItem('search', <PackageSearch size={20} color={activeTab === 'search' ? TOROB.accent : TOROB.textSecondary} />, MARKET_TEXTS.navSearch)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={MARKET_TEXTS.cartTitle}
          onPress={() => router.push('/market/cart' as Href)}
          style={styles.navItem}
        >
          <ShoppingCart size={20} color={TOROB.textSecondary} />
          <Text style={styles.navLabel}>{MARKET_TEXTS.cartTitle}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="پشتیبانی فروش"
          onPress={() => Linking.openURL('tel:08346524465')}
          style={styles.navItem}
        >
          <Phone size={20} color={TOROB.textSecondary} />
          <Text style={styles.navLabel}>پشتیبانی فروش</Text>
        </Pressable>
                {(user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="دانلود اکسل"
            onPress={() => void downloadExcel()}
            style={styles.navItem}
          >
            <FileSpreadsheet size={20} color={TOROB.textSecondary} />
            <Text style={styles.navLabel}>دانلود اکسل</Text>
          </Pressable>
        )}
        {renderNavItem('me', <User size={20} color={TOROB.textSecondary} />, MARKET_TEXTS.navMe)}
      </View>

      <MarketFilterModal
        visible={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        setFilters={setFilters}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: TOROB.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: TOROB.card,
    borderWidth: 1,
    borderColor: TOROB.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, color: TOROB.textPrimary, fontSize: 16, fontWeight: '800', textAlign: 'right' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: TOROB.searchBar,
    borderRadius: 24,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  searchInput: { flex: 1, color: TOROB.textPrimary, fontSize: 13, minHeight: 44 },
  filterButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: TOROB.card,
    borderWidth: 1,
    borderColor: TOROB.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vendorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: TOROB.card,
    borderWidth: 1,
    borderColor: TOROB.border,
  },
  vendorText: { fontSize: 13, fontWeight: '800' },
  chipScroll: { marginTop: 10 },
  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  chip: {
    borderWidth: 1,
    borderColor: TOROB.border,
    backgroundColor: TOROB.card,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: TOROB.selectedBg, borderColor: TOROB.success },
  chipText: { color: TOROB.textSecondary, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: TOROB.success },
  cartRow: { paddingHorizontal: 16, marginTop: 12 },
  cartButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: TOROB.border,
    backgroundColor: TOROB.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cartButtonText: { color: TOROB.textPrimary, fontSize: 12, fontWeight: '700' },
  cartRowSpacer: { height: 8 },
  categoriesList: { paddingHorizontal: 16, paddingBottom: 120, gap: 10 },
  categoriesHeading: { color: TOROB.textPrimary, fontSize: 16, fontWeight: '800', textAlign: 'right', marginVertical: 10 },
  categoryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: TOROB.card,
    borderWidth: 1,
    borderColor: TOROB.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  categoryName: { color: TOROB.textPrimary, fontSize: 14, fontWeight: '700', textAlign: 'right', flex: 1 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  sectionTitle: { color: TOROB.textPrimary, fontSize: 17, fontWeight: '800', flex: 1, textAlign: 'right' },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { color: TOROB.link, fontSize: 13, fontWeight: '700' },
  columns: { paddingHorizontal: 16, gap: 12 },
  productCell: { flex: 1 },
  listContent: { paddingBottom: 120 },
  footerLoader: { paddingVertical: 16 },
  loader: { marginTop: 40 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 12 },
  emptyTitle: { color: TOROB.textSecondary, fontSize: 14, textAlign: 'center' },
  emptyText: { color: TOROB.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 20 },
  emptyButton: {
    backgroundColor: TOROB.accent,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  emptyButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  bottomNav: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: TOROB.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: TOROB.border,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  navItem: { alignItems: 'center', gap: 4, paddingHorizontal: 10 },
  navLabel: { color: TOROB.textSecondary, fontSize: 11 },
  navLabelActive: { color: TOROB.accent, fontWeight: '800' },
});
