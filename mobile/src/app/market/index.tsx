import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  FileSpreadsheet,
  PackageSearch,
  Phone,
  Printer,
  ShoppingCart,
  SlidersHorizontal,
  User,
} from 'lucide-react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { MarketFilterModal } from '../../features/market/MarketFilterModal';
import { ProductCard } from '../../features/market/ProductCard';
import { MARKET_TEXTS } from '../../features/market/texts';
import { TOROB } from '../../features/market/marketTheme';
import {
  getDefaultCart,
  listMarketProducts,
  type MarketListParams,
  type MarketProductCard,
} from '../../core/network/market';
import { useAuth } from '../../core/auth/AuthContext';
import { api } from '../../core/network/api';
import { useDesignTokens } from '../../core/theme/useDesignTokens';

type LoadMode = 'initial' | 'refresh' | 'more';
type StoreSort = 'cheapest' | 'expensive';

const SORT_OPTIONS: { key: StoreSort; label: string }[] = [
  { key: 'cheapest', label: 'ارزان‌ترین' },
  { key: 'expensive', label: 'گران‌ترین' },
];

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toToman(amount: number, currency?: string) {
  const value = Number(amount) || 0;
  return Math.round(currency === 'IRT' ? value : value / 10);
}

function buildProformaInvoiceHtml(
  items: Array<{ name: string; quantity: number; unitPrice: number; lineTotal: number }>,
  total: number,
  jalaliDate: string,
  time: string,
) {
  const rows = items.map((item) => `
    <tr>
      <td>${escapeHtml(item.name)}</td>
      <td>${item.quantity}</td>
      <td>${item.unitPrice.toLocaleString('fa-IR')}</td>
      <td>${item.lineTotal.toLocaleString('fa-IR')}</td>
    </tr>`).join('');
  return `
  <html dir="rtl"><head><meta charset="utf-8">
    <style>
      body { font-family: Tahoma, sans-serif; background:#f7f4ec; padding:24px; }
      .frame { border:1.5px dashed #b8a97a; border-radius:14px; padding:20px; position:relative; overflow:hidden; }
      .wm-brand { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; font-size:64px; color:rgba(0,0,0,0.04); transform:rotate(-28deg); pointer-events:none; }
      .wm-proforma { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; font-size:120px; font-weight:900; color:rgba(180,30,30,0.10); transform:rotate(-28deg); pointer-events:none; }
      table { width:100%; border-collapse:collapse; margin-top:16px; }
      th, td { border:1px solid #c8bd9b; padding:8px; text-align:center; }
      th { background:#efe6cb; font-weight:700; }
      .total { font-weight:800; font-size:18px; margin-top:16px; }
      .notice { background:#fff3cd; border:1px solid #e0c36d; border-radius:10px; padding:10px; font-size:13px; margin:12px 0; color:#5a4500; }
    </style></head>
    <body>
      <div class="wm-brand">هندبوک توزیع</div>
      <div class="wm-proforma">پیش‌فاکتور</div>
      <div class="frame">
        <h2 style="text-align:center; color:#7a1010">پیش‌فاکتور فروش (غیررسمی)</h2>
        <div class="notice">این سند پیش‌فاکتور است و فاکتور رسمی فروش محسوب نمی‌شود. مبالغ درج‌شده صرفاً در تاریخ <b>${jalaliDate} — ساعت ${time}</b> معتبر است.</div>
        <div style="text-align:left">تاریخ صدور: ${jalaliDate} — ساعت: ${time}</div>
        <table>
          <thead><tr><th>نام کالا</th><th>تعداد</th><th>قیمت واحد (تومان)</th><th>جمع ردیف</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="total">جمع کل پیش‌فاکتور: ${total.toLocaleString('fa-IR')} تومان</div>
      </div>
    </body></html>`;
}

export default function MarketScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isRTL } = useDesignTokens();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const navBottom = Math.max(insets.bottom, 12);
  const listBottomPadding = navBottom + 84;

  const [sort, setSort] = useState<StoreSort>('cheapest');
  const [brand, setBrand] = useState('');
  const [items, setItems] = useState<MarketProductCard[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const requestCounterRef = useRef(0);
  const mountedRef = useRef(false);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);

  // Size the card so two rows (four cards) fit in one viewport.
  const imageHeight = Math.max(110, Math.min(190, Math.round((windowHeight - 260) / 2 - 96)));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestCounterRef.current += 1;
    };
  }, []);

  const loadPage = useCallback(async (requestedPage: number, mode: LoadMode) => {
    if (mode === 'more' && (!hasMoreRef.current || loadingMoreRef.current)) return;

    const requestId = ++requestCounterRef.current;
    const params: MarketListParams = {
      page: requestedPage,
      limit: 20,
      sort,
      ...(brand.trim() ? { brand: brand.trim() } : {}),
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
  }, [sort, brand]);

  useEffect(() => {
    pageRef.current = 1;
    hasMoreRef.current = false;
    loadingMoreRef.current = false;
    setHasMore(false);
    setLoadingMore(false);
    setItems([]);
    void loadPage(1, 'initial');
  }, [loadPage]);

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
      const rawLines: any[] = (Array.isArray(cart?.groups) ? cart.groups : [])
        .flatMap((group: any) => (Array.isArray(group?.lines) ? group.lines : []));
      if (rawLines.length === 0 && Array.isArray(cart?.items)) rawLines.push(...cart.items);
      if (rawLines.length === 0) {
        Alert.alert('سبد خرید', 'سبد خرید شما خالی است. ابتدا کالا به سبد اضافه کنید.');
        return;
      }
      const itemsForPrint = rawLines.map((it: any) => {
        const currency = it.currency ?? it.listing?.price?.currency ?? 'IRR';
        const unitPrice = toToman(Number(it.unitPrice ?? it.listing?.price?.amount ?? 0), currency);
        const quantity = Number(it.quantity ?? 1) || 1;
        const lineTotal = it.lineSubtotal !== undefined
          ? toToman(Number(it.lineSubtotal), currency)
          : unitPrice * quantity;
        const name = it.productName ?? it.listing?.product?.name ?? 'کالا';
        return { name: String(name), quantity, unitPrice, lineTotal };
      });
      const grand = itemsForPrint.reduce((sum, item) => sum + item.lineTotal, 0);
      const now = new Date();
      const jalaliDate = now.toLocaleDateString('fa-IR');
      const time = now.toLocaleTimeString('fa-IR');
      const html = buildProformaInvoiceHtml(itemsForPrint, grand, jalaliDate, time);
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
    } catch {
      Alert.alert('پرینت', 'تولید صورت‌حساب ناموفق بود. لطفاً دوباره تلاش کنید.');
    }
  };

  const refresh = useCallback(() => {
    void loadPage(1, 'refresh');
  }, [loadPage]);

  const loadMore = useCallback(() => {
    if (hasMoreRef.current && !loadingMoreRef.current) {
      void loadPage(pageRef.current + 1, 'more');
    }
  }, [loadPage]);

  const clearBrand = () => setBrand('');

  const hasActiveFilters = Boolean(brand.trim());

  const renderToolbar = () => (
    <View>
      <View style={styles.toolbarRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="پیش‌فاکتور"
          onPress={() => void printCart()}
          style={styles.toolButton}
        >
          <FileText size={18} color={TOROB.accent} />
          <Text style={styles.toolButtonText}>پیش‌فاکتور</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="فیلتر"
          onPress={() => setIsFilterOpen(true)}
          style={styles.toolButton}
        >
          <SlidersHorizontal size={18} color={TOROB.accent} />
          <Text style={styles.toolButtonText}>فیلتر</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderEmpty = () => (
    <View style={styles.empty}>
      <PackageSearch size={56} color={TOROB.textSecondary} />
      <Text style={styles.emptyTitle}>{MARKET_TEXTS.noProducts}</Text>
      {hasActiveFilters && (
        <Pressable onPress={clearBrand} style={styles.emptyButton} accessibilityRole="button">
          <Text style={styles.emptyButtonText}>{MARKET_TEXTS.clearFilters}</Text>
        </Pressable>
      )}
    </View>
  );

  const footer = loadingMore ? (
    <ActivityIndicator color={TOROB.accent} style={styles.footerLoader} />
  ) : null;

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

      {status === 'loading' && items.length === 0 ? (
        <View>
          {renderToolbar()}
          <ActivityIndicator size="large" color={TOROB.accent} style={styles.loader} />
        </View>
      ) : status === 'error' && items.length === 0 ? (
        <View>
          {renderToolbar()}
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{MARKET_TEXTS.loadError}</Text>
            <Pressable onPress={refresh} style={styles.emptyButton}>
              <Text style={styles.emptyButtonText}>{MARKET_TEXTS.retry}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={2}
          keyExtractor={(item) => item.id}
          columnWrapperStyle={styles.columns}
          renderItem={({ item }) => (
            <View style={styles.productCell}>
              <ProductCard
                item={item}
                imageHeight={imageHeight}
                onPress={() => router.push(`/market/product/${item.id}` as Href)}
              />
            </View>
          )}
          ListHeaderComponent={renderToolbar}
          ListEmptyComponent={renderEmpty}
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="پیش‌فاکتور"
          onPress={() => void printCart()}
          style={styles.navItem}
        >
          <FileText size={20} color={TOROB.accent} />
          <Text style={styles.navLabel}>پیش‌فاکتور</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={MARKET_TEXTS.cartTitle}
          onPress={() => router.push('/market/cart' as Href)}
          style={styles.navItem}
        >
          <ShoppingCart size={20} color={TOROB.accent} />
          <Text style={styles.navLabel}>{MARKET_TEXTS.cartTitle}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="پشتیبانی فروش"
          onPress={() => void Linking.openURL('tel:08346524465')}
          style={styles.navItem}
        >
          <Phone size={20} color={TOROB.textSecondary} />
          <Text style={styles.navLabel}>پشتیبانی فروش</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={MARKET_TEXTS.navMe}
          onPress={() => router.push('/profile' as Href)}
          style={styles.navItem}
        >
          <User size={20} color={TOROB.textSecondary} />
          <Text style={styles.navLabel}>{MARKET_TEXTS.navMe}</Text>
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
      </View>

      <MarketFilterModal
        visible={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        brand={brand}
        sort={sort}
        onApply={setBrand}
        onSortChange={setSort}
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
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  toolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: TOROB.card,
    borderWidth: 1,
    borderColor: TOROB.border,
  },
  toolButtonText: { color: TOROB.textPrimary, fontSize: 13, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginTop: 10 },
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
  sectionHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  columns: { paddingHorizontal: 16, gap: 12 },
  productCell: { flex: 1 },
  listContent: { paddingBottom: 120 },
  footerLoader: { paddingVertical: 16 },
  loader: { marginTop: 40 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 12 },
  emptyTitle: { color: TOROB.textSecondary, fontSize: 14, textAlign: 'center' },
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
});
