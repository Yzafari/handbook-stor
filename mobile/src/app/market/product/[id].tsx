import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, Package, ShoppingCart, X } from 'lucide-react-native';
import { AppScreen } from '../../../features/common/AppScreen';
import { MARKET_TEXTS } from '../../../features/market/texts';
import {
  addToCart,
  getMarketProduct,
  getMarketProductListings,
  getMyCarts,
  formatMarketDate,
  formatMarketPrice,
  resolveMarketImageUrl,
  type MarketListing,
  type MarketProductDetail,
} from '../../../core/network/market';
import { useDesignTokens } from '../../../core/theme/useDesignTokens';
import { getUi } from '../../../core/theme/gridhandUi';

type LoadStatus = 'loading' | 'error' | 'notFound' | 'ready';

function toTomanAmount(amount: string | number | null, currency?: string) {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return 0;
  return Math.round(currency === 'IRT' ? value : value / 10);
}

export default function MarketProductDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = typeof id === 'string' ? id : '';
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);

  const [product, setProduct] = useState<MarketProductDetail | null>(null);
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [retryKey, setRetryKey] = useState(0);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [addingListingId, setAddingListingId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [toast, setToast] = useState<string | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const galleryWidth = Math.max(0, screenWidth - 32);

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
  const primaryPrice = listings.find((listing) => listing.price.amount !== null)?.price ?? null;
  const unitPriceToman = primaryPrice ? toTomanAmount(primaryPrice.amount, primaryPrice.currency) : null;
  const totalPriceToman = unitPriceToman !== null ? unitPriceToman * quantity : null;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleAddToCart = async (listing: MarketListing) => {
    if (addingListingId) return;
    const qty = quantity > 0 ? quantity : 1;
    setAddingListingId(listing.id);
    try {
      const carts = await getMyCarts();
      const cart = carts.find((c) => c.isDefault) ?? carts[0];
      if (!cart) {
        setToast('افزودن به سبد ناموفق بود');
        return;
      }
      await addToCart(cart.id, listing.id, qty);
      setToast('به سبد خرید اضافه شد');
    } catch {
      setToast('افزودن به سبد ناموفق بود');
    } finally {
      setAddingListingId(null);
    }
  };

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
          <View style={styles.gallery}>
            {product?.images.length ? (
              <>
                <FlatList
                  data={product.images.map((image) => resolveMarketImageUrl(image))}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(image, index) => `${image}-${index}`}
                  getItemLayout={(_, index) => ({
                    length: galleryWidth,
                    offset: galleryWidth * index,
                    index,
                  })}
                  onMomentumScrollEnd={(event) => {
                    const nextIndex = Math.round(
                      event.nativeEvent.contentOffset.x / galleryWidth,
                    );
                    setActiveImageIndex(
                      Math.min(Math.max(nextIndex, 0), product.images.length - 1),
                    );
                  }}
                  renderItem={({ item: image }) => (
                    <Pressable onPress={() => setSelectedImage(image)}>
                      <Image
                        source={{ uri: image }}
                        resizeMode="cover"
                        style={[styles.galleryImage, { width: galleryWidth }]}
                      />
                    </Pressable>
                  )}
                />
                <View style={[styles.imageCountBadge, { flexDirection: rowDirection }]}>
                  <Camera size={14} color="#FFFFFF" />
                  <Text style={styles.imageCountText}>
                    {product.images.length}
                  </Text>
                </View>
                <View style={[styles.pagination, { flexDirection: rowDirection }]}>
                  {product.images.map((image, index) => (
                    <View
                      key={`${image}-dot-${index}`}
                      style={[
                        styles.dot,
                        {
                          backgroundColor:
                            index === activeImageIndex ? ui.accent : ui.border,
                        },
                      ]}
                    />
                  ))}
                </View>
              </>
            ) : (
              <View
                style={[
                  styles.galleryImage,
                  styles.galleryPlaceholder,
                  { width: galleryWidth, backgroundColor: ui.surfaceAlt },
                ]}
              >
                <Package size={42} color={ui.muted} />
              </View>
            )}
          </View>

          <Modal
            visible={selectedImage !== null}
            transparent
            animationType="fade"
            onRequestClose={() => setSelectedImage(null)}
          >
            <View style={styles.modalContainer}>
              {selectedImage && (
                <Image
                  source={{ uri: selectedImage }}
                  resizeMode="contain"
                  style={styles.fullscreenImage}
                />
              )}
              <Pressable
                onPress={() => setSelectedImage(null)}
                accessibilityRole="button"
                accessibilityLabel="بستن"
                style={styles.closeButton}
              >
                <X size={25} color="#FFFFFF" />
              </Pressable>
            </View>
          </Modal>

          <View style={styles.infoCard}>
            <Text style={[styles.productName, { color: ui.text, textAlign }]}>
              {product.name}
            </Text>
            <Text style={[styles.metaText, { color: ui.muted, textAlign }]}>
              {MARKET_TEXTS.productCode}: {product.code}
            </Text>
            {!!product.brand && (
              <Text style={[styles.metaText, { color: ui.muted, textAlign }]}>
                برند: {product.brand}
              </Text>
            )}
            {!!product.manufacturer && (
              <Text style={[styles.metaText, { color: ui.muted, textAlign }]}>
                تولیدکننده: {product.manufacturer.name}
              </Text>
            )}
            <Text style={[styles.metaText, { color: ui.muted, textAlign }]}>
              دسته‌بندی: {product.category.name}
            </Text>
            <Text style={[styles.metaText, { color: ui.muted, textAlign }]}>
              {MARKET_TEXTS.guarantee}
            </Text>
          </View>

          {!!product.description && (
            <View style={styles.detailSection}>
              <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>
                {MARKET_TEXTS.descriptionTitle}
              </Text>
              <Text style={[styles.description, { color: ui.muted, textAlign }]}>
                {product.description}
              </Text>
            </View>
          )}

          {product.specs !== null &&
            typeof product.specs === 'object' &&
            !Array.isArray(product.specs) && (
              <View style={styles.detailSection}>
                <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>
                  {MARKET_TEXTS.specsTitle}
                </Text>
                <View style={[styles.specsTable, { borderColor: ui.border }]}>
                  {Object.entries(product.specs).map(([key, value]) => (
                    <View
                      key={key}
                      style={[
                        styles.specRow,
                        { flexDirection: rowDirection, borderBottomColor: ui.border },
                      ]}
                    >
                      <Text style={[styles.specCell, { color: ui.muted, textAlign }]}>
                        {key}
                      </Text>
                      <Text style={[styles.specCell, { color: ui.text, textAlign }]}>
                        {value !== null && typeof value === 'object'
                          ? JSON.stringify(value)
                          : String(value)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

          {Array.isArray(product.documents) &&
            product.documents.every(
              (document) =>
                document !== null &&
                typeof document === 'object' &&
                typeof document.title === 'string' &&
                typeof document.url === 'string',
            ) && (
              <View style={styles.detailSection}>
                <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>
                  {MARKET_TEXTS.documentsTitle}
                </Text>
                {product.documents.map((document, index) => (
                  <Pressable
                    key={`${document.url}-${index}`}
                    disabled={!document.url.startsWith('https://')}
                    onPress={() => {
                      if (document.url.startsWith('https://')) {
                        void Linking.openURL(document.url);
                      }
                    }}
                    style={[styles.documentRow, { flexDirection: rowDirection }]}
                  >
                    <Text style={[styles.documentTitle, { color: ui.accent, textAlign }]}>
                      {document.title}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

          <View style={styles.detailSection}>
            <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>
              تعداد
            </Text>
            {unitPriceToman !== null && (
              <Text style={[styles.metaText, { color: ui.muted, textAlign }]}>
                قیمت واحد: {unitPriceToman.toLocaleString('fa-IR')} تومان
              </Text>
            )}
            <View style={{ flexDirection: rowDirection, alignItems: 'center', gap: 12 }}>
              <Pressable onPress={() => setQuantity((q) => Math.max(1, q - 1))} style={styles.qtyBtn}>
                <Text style={styles.qtyBtnText}>−</Text>
              </Pressable>
              <Text style={[styles.qtyValue, { color: ui.text }]}>{quantity.toLocaleString('fa-IR')}</Text>
              <Pressable onPress={() => setQuantity((q) => q + 1)} style={styles.qtyBtn}>
                <Text style={styles.qtyBtnText}>+</Text>
              </Pressable>
            </View>
            {totalPriceToman !== null && (
              <Text style={[styles.sellerPrice, { color: ui.accent, textAlign }]}>
                قیمت کل: {totalPriceToman.toLocaleString('fa-IR')} تومان
              </Text>
            )}
            <Pressable
              onPress={() => router.push('/market/cart' as any)}
              accessibilityRole="button"
              accessibilityLabel={MARKET_TEXTS.cartTitle}
              style={[styles.addToCartButton, { backgroundColor: ui.accent, marginTop: 12 }]}
            >
              <ShoppingCart size={14} color="#FFFFFF" />
              <Text style={styles.addToCartText}>{MARKET_TEXTS.cartTitle}</Text>
            </Pressable>
          </View>

          {product.available === false ? (
            <View
              style={[
                styles.unavailableCard,
                { backgroundColor: ui.dangerSoft, borderColor: ui.danger },
              ]}
            >
              <Text style={[styles.unavailableText, { color: ui.danger, textAlign }]}>
                {MARKET_TEXTS.unavailable}
              </Text>
            </View>
          ) : (
          <View style={styles.detailSection}>
            <Text style={[styles.sectionTitle, { color: ui.text, textAlign }]}>
              {MARKET_TEXTS.sellersTitle}
            </Text>
            {listings.map((listing, index) => {
              const availabilityLabel =
                listing.availability === 'IN_STOCK'
                  ? MARKET_TEXTS.inStock
                  : listing.availability === 'OUT_OF_STOCK'
                    ? MARKET_TEXTS.outOfStock
                    : MARKET_TEXTS.onRequest;

              return (
                <View
                  key={listing.id}
                  style={[
                    styles.sellerCard,
                    { backgroundColor: ui.surface, borderColor: ui.border },
                  ]}
                >
                  <View style={[styles.sellerHeader, { flexDirection: rowDirection }]}>
                    <View style={styles.sellerStoreInfo}>
                      <Text style={[styles.sellerName, { color: ui.text, textAlign }]}>
                        {listing.store.name}
                      </Text>
                      <Text style={[styles.sellerMeta, { color: ui.muted, textAlign }]}>
                        {MARKET_TEXTS.storeCode}: {listing.store.code}
                      </Text>
                    </View>
                    {index === 0 && listing.price.verified && (
                      <View style={[styles.cheapestBadge, { backgroundColor: ui.accentSoft }]}>
                        <Text style={[styles.cheapestText, { color: ui.accent }]}>
                          {MARKET_TEXTS.cheapestBadge}
                        </Text>
                      </View>
                    )}
                  </View>

                  {!!(listing.store.province || listing.store.city) && (
                    <Text style={[styles.sellerMeta, { color: ui.muted, textAlign }]}>
                      {[listing.store.province, listing.store.city].filter(Boolean).join('، ')}
                    </Text>
                  )}
                  {!!listing.store.address && (
                    <Text style={[styles.sellerMeta, { color: ui.muted, textAlign }]}>
                      {listing.store.address}
                    </Text>
                  )}

                  <Text
                    style={[
                      styles.sellerPrice,
                      { color: listing.price.verified ? ui.accent : ui.muted, textAlign },
                    ]}
                  >
                    {formatMarketPrice(listing.price)}
                  </Text>

                  <View style={[styles.sellerDetails, { flexDirection: rowDirection }]}>
                    <Text style={[styles.sellerMeta, { color: ui.muted, textAlign }]}>
                      {MARKET_TEXTS.minOrder}: {listing.minOrderQuantity}
                    </Text>
                    <View style={[styles.availabilityBadge, { backgroundColor: ui.accentSoft }]}>
                      <Text style={[styles.availabilityText, { color: ui.accent }]}>
                        {availabilityLabel}
                      </Text>
                    </View>
                  </View>

                  {!!listing.lastPriceUpdate && (
                    <Text style={[styles.sellerMeta, { color: ui.muted, textAlign }]}>
                      {MARKET_TEXTS.lastUpdate}: {formatMarketDate(listing.lastPriceUpdate)}
                    </Text>
                  )}

                  <Text style={[styles.sellerMeta, { color: ui.muted, textAlign }]}>
                    {MARKET_TEXTS.guarantee}
                  </Text>

                  <Pressable
                    onPress={() => void handleAddToCart(listing)}
                    disabled={addingListingId !== null}
                    accessibilityRole="button"
                    style={[
                      styles.addToCartButton,
                      { backgroundColor: ui.accent, opacity: addingListingId !== null ? 0.6 : 1 },
                    ]}
                  >
                    <ShoppingCart size={14} color="#FFFFFF" />
                    <Text style={styles.addToCartText}>افزودن به سبد</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          )}

          {toast !== null && (
            <View style={styles.toast}>
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          )}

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
  gallery: {
    marginBottom: 12,
  },
  galleryImage: {
    aspectRatio: 4 / 3,
    borderRadius: 14,
  },
  galleryPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageCountBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    alignItems: 'center',
    gap: 5,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  imageCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  pagination: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  modalContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
  },
  fullscreenImage: {
    width: '100%',
    height: '100%',
  },
  closeButton: {
    position: 'absolute',
    top: 55,
    right: 20,
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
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
  infoCard: {
    paddingVertical: 12,
  },
  productName: {
    fontSize: 18,
    fontWeight: '800',
  },
  metaText: {
    fontSize: 11,
    marginTop: 6,
  },
  detailSection: {
    marginTop: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  description: {
    fontSize: 12,
    lineHeight: 21,
  },
  specsTable: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  specRow: {
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  specCell: {
    flex: 1,
    fontSize: 11,
  },
  documentRow: {
    paddingVertical: 10,
  },
  documentTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  sellerCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  sellerHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  sellerStoreInfo: {
    flex: 1,
  },
  sellerName: {
    fontSize: 13,
    fontWeight: '800',
  },
  sellerMeta: {
    fontSize: 10,
    lineHeight: 17,
    marginTop: 4,
  },
  sellerPrice: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 9,
  },
  sellerDetails: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
  },
  availabilityBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  availabilityText: {
    fontSize: 10,
    fontWeight: '700',
  },
  cheapestBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  cheapestText: {
    fontSize: 10,
    fontWeight: '800',
  },
  unavailableCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  unavailableText: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 22,
  },
  qtyBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { fontSize: 18, fontWeight: '800' },
  qtyValue: { fontSize: 16, fontWeight: '800', minWidth: 24, textAlign: 'center' },
  hiddenData: {
    display: 'none',
  },
  addToCartButton: {
    marginTop: 10,
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addToCartText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  toast: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
});
