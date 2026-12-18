import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AppScreen, Card } from '../../features/common/AppScreen';
import { ContactAdminBar } from '../../features/common/ContactAdminBar';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi, type Ui } from '../../core/theme/gridhandUi';
import { MARKET_TEXTS } from '../../features/market/texts';
import {
  cancelOrder,
  formatMarketDate,
  formatMarketPrice,
  getMyOrders,
  type MarketOrder,
} from '../../core/network/market';

export default function OrdersScreen() {
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const s = React.useMemo(
    () => createStyles(ui, rowDirection, textAlign),
    [ui, rowDirection, textAlign]
  );

  const [orders, setOrders] = React.useState<MarketOrder[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [selected, setSelected] = React.useState<MarketOrder | null>(null);
  const [cancelling, setCancelling] = React.useState(false);

  const load = React.useCallback(async () => {
    setError(false);
    try {
      setOrders(await getMyOrders('buyer'));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleCancel = (order: MarketOrder) => {
    Alert.alert('لغو سفارش', 'این سفارش لغو شود؟ موجودی رزروشده آزاد می‌شود.', [
      { text: 'انصراف', style: 'cancel' },
      {
        text: 'لغو سفارش',
        style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            await cancelOrder(order.id);
            setSelected(null);
            await load();
          } catch {
            Alert.alert('خطا', 'لغو سفارش انجام نشد. وضعیت سفارش را بررسی کنید.');
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);
  };

  useFocusEffect(
    React.useCallback(() => {
      load();
    }, [load])
  );

  const renderBody = () => {
    if (loading) {
      return <ActivityIndicator color={ui.accent} style={{ marginTop: 40 }} />;
    }

    if (error) {
      return (
        <Card ui={ui}>
          <Text style={s.text}>{MARKET_TEXTS.loadError}</Text>
          <Pressable onPress={load} style={s.button} accessibilityRole="button">
            <Text style={s.buttonText}>{MARKET_TEXTS.retry}</Text>
          </Pressable>
        </Card>
      );
    }

    if (orders.length === 0) {
      return (
        <Card ui={ui}>
          <Text style={s.text}>سفارشی ثبت نشده است</Text>
        </Card>
      );
    }

    return orders.map((order) => (
      <Card ui={ui} key={order.id}>
        <View style={s.headerRow}>
          <Text style={s.code}>{order.code}</Text>
          <Text style={s.status}>{order.status}</Text>
        </View>
        <Text style={s.meta}>{formatMarketDate(order.createdAt)}</Text>
        <View style={s.totalRow}>
          <Text style={s.totalLabel}>جمع کل</Text>
          <Text style={s.totalValue}>{formatMarketPrice(order.total)}</Text>
        </View>
        <Pressable
          onPress={() => setSelected(order)}
          style={s.button}
          accessibilityRole="button"
        >
          <Text style={s.buttonText}>جزئیات</Text>
        </Pressable>
      </Card>
    ));
  };

      return (
    <AppScreen title={MARKET_TEXTS.myOrders}>
      {renderBody()}

      <ContactAdminBar />

      <Modal
        visible={selected !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <View style={s.overlay}>
          <View style={s.modal}>
            {selected && (
              <>
                <Text style={s.modalTitle}>{selected.code}</Text>
                <Text style={s.meta}>{formatMarketDate(selected.createdAt)}</Text>
                <Text style={s.meta}>{selected.status}</Text>
                {selected.store && (
                  <Text style={s.meta}>{selected.store.name}</Text>
                )}
                <ScrollView style={s.itemsList}>
                  {selected.items.map((item) => (
                    <View key={item.id} style={s.itemRow}>
                      <Text style={s.itemName} numberOfLines={2}>
                        {item.productName}
                      </Text>
                      <Text style={s.meta}>
                        {item.quantity} × {formatMarketPrice(item.unitPrice)}
                      </Text>
                      <Text style={s.itemTotal}>
                        {formatMarketPrice(item.totalPrice)}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
                <View style={s.totalRow}>
                  <Text style={s.totalLabel}>جمع کل</Text>
                  <Text style={s.totalValue}>{formatMarketPrice(selected.total)}</Text>
                </View>
                {selected.status === 'AWAITING_SUPPORT' && (
                  <Pressable
                    onPress={() => handleCancel(selected)}
                    disabled={cancelling}
                    style={[s.button, s.dangerButton]}
                    accessibilityRole="button"
                  >
                    <Text style={s.buttonText}>
                      {cancelling ? 'در حال لغو...' : 'لغو سفارش'}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setSelected(null)}
                  style={s.button}
                  accessibilityRole="button"
                >
                  <Text style={s.buttonText}>بستن</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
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
    headerRow: { flexDirection: row, justifyContent: 'space-between', alignItems: 'center' },
    code: { color: ui.text, fontSize: 14, fontWeight: '800', textAlign: align },
    status: { color: ui.accent, fontSize: 12, fontWeight: '700', textAlign: align },
    meta: { color: ui.muted, fontSize: 12, marginTop: 4, textAlign: align },
    totalRow: {
      flexDirection: row,
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 10,
    },
    totalLabel: { color: ui.muted, fontSize: 13, textAlign: align },
    totalValue: { color: ui.text, fontSize: 14, fontWeight: '800', textAlign: align },
    button: {
      marginTop: 12,
      height: 42,
      borderRadius: 14,
      backgroundColor: ui.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
    dangerButton: { backgroundColor: '#B3261E' },
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      padding: 20,
    },
    modal: {
      backgroundColor: ui.surface,
      borderWidth: 1,
      borderColor: ui.border,
      borderRadius: 18,
      padding: 16,
      maxHeight: '80%',
    },
    modalTitle: { color: ui.text, fontSize: 16, fontWeight: '800', textAlign: align },
    itemsList: { marginTop: 12 },
    itemRow: {
      borderBottomWidth: 1,
      borderBottomColor: ui.border,
      paddingVertical: 8,
    },
    itemName: { color: ui.text, fontSize: 13, fontWeight: '700', textAlign: align },
    itemTotal: { color: ui.text, fontSize: 12, fontWeight: '700', marginTop: 2, textAlign: align },
  });
