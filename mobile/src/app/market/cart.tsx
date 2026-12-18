import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppScreen, Card } from '../../features/common/AppScreen';
import { ContactAdminBar } from '../../features/common/ContactAdminBar';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi, type Ui } from '../../core/theme/gridhandUi';
import { MARKET_TEXTS } from '../../features/market/texts';
import {
  formatMarketPrice,
  getDefaultCart,
  removeCartItem,
  updateCartItem,
  type MarketCart,
  type MarketCartItem,
} from '../../core/network/market';

export default function CartScreen() {
  const router = useRouter();
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const s = React.useMemo(
    () => createStyles(ui, rowDirection, textAlign),
    [ui, rowDirection, textAlign]
  );

  const [cart, setCart] = React.useState<MarketCart | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [busyItemId, setBusyItemId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(false);
    try {
      setCart(await getDefaultCart());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      load();
    }, [load])
  );

  const changeQuantity = async (item: MarketCartItem, quantity: number) => {
    if (!cart) return;
    setBusyItemId(item.id);
    try {
      if (quantity < 1) {
        await removeCartItem(cart.id, item.id);
      } else {
        await updateCartItem(cart.id, item.id, quantity);
      }
      await load();
    } catch {
      setError(true);
    } finally {
      setBusyItemId(null);
    }
  };

  const items = cart?.items ?? [];
  const currency = items[0]?.listing.price.currency;
  const canSum =
    items.length > 0 &&
    items.every(
      (item) =>
        item.listing.price.verified &&
        item.listing.price.amount !== null &&
        item.listing.price.currency === currency
    );
  const total = canSum
    ? items.reduce(
        (sum, item) =>
          sum + Number(item.listing.price.amount) * item.quantity,
        0
      )
    : null;

  return (
    <AppScreen title={MARKET_TEXTS.cartTitle}>
      {loading ? (
        <ActivityIndicator color={ui.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <Card ui={ui}>
          <Text style={s.text}>{MARKET_TEXTS.loadError}</Text>
          <Pressable onPress={load} style={s.button}>
            <Text style={s.buttonText}>{MARKET_TEXTS.retry}</Text>
          </Pressable>
        </Card>
      ) : items.length === 0 ? (
        <Card ui={ui}>
          <Text style={s.text}>{MARKET_TEXTS.emptyCart}</Text>
        </Card>
      ) : (
        <>
          {ContactAdminBar}
          {items.map((item) => {
            const busy = busyItemId === item.id;
            return (
              <Card ui={ui} key={item.id}>
                <Text style={s.storeName} numberOfLines={1}>
                  {item.listing.store.name}
                </Text>
                <Text style={s.price}>
                  {formatMarketPrice(item.listing.price)}
                </Text>
                <View style={s.qtyRow}>
                  <Pressable
                    disabled={busy}
                    onPress={() => changeQuantity(item, item.quantity - 1)}
                    style={s.qtyBtn}
                    accessibilityRole="button"
                  >
                    <Text style={s.qtyBtnText}>−</Text>
                  </Pressable>
                  <Text style={s.qtyValue}>{item.quantity}</Text>
                  <Pressable
                    disabled={busy}
                    onPress={() => changeQuantity(item, item.quantity + 1)}
                    style={s.qtyBtn}
                    accessibilityRole="button"
                  >
                    <Text style={s.qtyBtnText}>+</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}

          <Card ui={ui}>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>{MARKET_TEXTS.checkout}</Text>
              <Text style={s.totalValue}>
                {total === null
                  ? MARKET_TEXTS.priceInquiry
                  : formatMarketPrice({
                      amount: String(total),
                      currency: currency ?? 'IRR',
                      verified: true,
                    })}
              </Text>
            </View>
            <Text style={s.notice}>{MARKET_TEXTS.shippingNotice}</Text>
            <Pressable
              onPress={() => router.push('/market/checkout')}
              style={s.button}
              accessibilityRole="button"
            >
              <Text style={s.buttonText}>{MARKET_TEXTS.checkout}</Text>
            </Pressable>
          </Card>
        </>
      )}
    </AppScreen>
  );
}

const createStyles = (
  ui: Ui,
  row: 'row' | 'row-reverse',
  align: 'left' | 'right'
) =>
  StyleSheet.create({
    text: { color: ui.text, fontSize: 14, lineHeight: 22, textAlign: align },
    storeName: { color: ui.text, fontSize: 14, fontWeight: '700', textAlign: align },
    price: { color: ui.accent, fontSize: 13, fontWeight: '700', marginTop: 4, textAlign: align },
    qtyRow: { flexDirection: row, alignItems: 'center', gap: 12, marginTop: 12 },
    qtyBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: ui.surfaceAlt,
      borderWidth: 1,
      borderColor: ui.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qtyBtnText: { color: ui.text, fontSize: 18, fontWeight: '800' },
    qtyValue: { color: ui.text, fontSize: 14, fontWeight: '700', minWidth: 24, textAlign: 'center' },
    totalRow: { flexDirection: row, justifyContent: 'space-between', alignItems: 'center' },
    totalLabel: { color: ui.muted, fontSize: 13, textAlign: align },
    totalValue: { color: ui.text, fontSize: 15, fontWeight: '800', textAlign: align },
    notice: { color: ui.muted, fontSize: 11, lineHeight: 17, marginTop: 8, textAlign: align },
    button: {
      marginTop: 12,
      height: 46,
      borderRadius: 14,
      backgroundColor: ui.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  });
