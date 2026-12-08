import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Dispatch, SetStateAction } from 'react';
import type { MarketListParams } from '../../core/network/market';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

type Props = {
  visible: boolean;
  onClose: () => void;
  filters: MarketListParams;
  setFilters: Dispatch<SetStateAction<MarketListParams>>;
};

export function MarketFilterModal({ visible, onClose, filters, setFilters }: Props) {
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);

  const [brand, setBrand] = useState('');
  const [province, setProvince] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStock, setInStock] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setBrand(filters.brand ?? '');
    setProvince(filters.province ?? '');
    setMinPrice(filters.minPrice !== undefined ? String(filters.minPrice) : '');
    setMaxPrice(filters.maxPrice !== undefined ? String(filters.maxPrice) : '');
    setInStock(filters.inStock ?? false);
  }, [visible, filters]);

  const applyFilters = () => {
    const trimmedBrand = brand.trim();
    const trimmedProvince = province.trim();
    const parsedMin = minPrice ? Number(minPrice) : undefined;
    const parsedMax = maxPrice ? Number(maxPrice) : undefined;

    setFilters((current) => ({
      ...current,
      brand: trimmedBrand || undefined,
      province: trimmedProvince || undefined,
      minPrice: parsedMin,
      maxPrice: parsedMax,
      inStock: inStock || undefined,
    }));
    onClose();
  };

  const clearFilters = () => {
    setBrand('');
    setProvince('');
    setMinPrice('');
    setMaxPrice('');
    setInStock(false);

    setFilters((current) => ({
      ...current,
      brand: undefined,
      province: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      inStock: undefined,
    }));
    onClose();
  };

  const digitsOnly = (value: string) => value.replace(/[^0-9]/g, '');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: ui.bg, borderColor: ui.border }]}>
          <Text style={[styles.heading, { color: ui.text, textAlign }]}>فیلترها</Text>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={[styles.label, { color: ui.muted, textAlign }]}>برند</Text>
            <TextInput
              value={brand}
              onChangeText={setBrand}
              placeholder="نام برند"
              placeholderTextColor={ui.muted}
              style={[styles.input, { color: ui.text, borderColor: ui.border, backgroundColor: ui.surface, textAlign }]}
            />

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>استان</Text>
            <TextInput
              value={province}
              onChangeText={setProvince}
              placeholder="نام استان"
              placeholderTextColor={ui.muted}
              style={[styles.input, { color: ui.text, borderColor: ui.border, backgroundColor: ui.surface, textAlign }]}
            />

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>حداقل قیمت</Text>
            <TextInput
              value={minPrice}
              onChangeText={(value) => setMinPrice(digitsOnly(value))}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={ui.muted}
              style={[styles.input, { color: ui.text, borderColor: ui.border, backgroundColor: ui.surface, textAlign }]}
            />

            <Text style={[styles.label, { color: ui.muted, textAlign }]}>حداکثر قیمت</Text>
            <TextInput
              value={maxPrice}
              onChangeText={(value) => setMaxPrice(digitsOnly(value))}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={ui.muted}
              style={[styles.input, { color: ui.text, borderColor: ui.border, backgroundColor: ui.surface, textAlign }]}
            />

            <View style={[styles.switchRow, { flexDirection: rowDirection }]}>
              <Text style={[styles.switchLabel, { color: ui.text }]}>فقط کالاهای موجود</Text>
              <Switch
                value={inStock}
                onValueChange={setInStock}
                trackColor={{ false: ui.border, true: ui.accent }}
              />
            </View>
          </ScrollView>

          <View style={[styles.actions, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              onPress={clearFilters}
              style={[styles.button, { borderColor: ui.border, backgroundColor: ui.surface }]}
            >
              <Text style={[styles.buttonText, { color: ui.muted }]}>پاک کردن</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={applyFilters}
              style={[styles.button, { backgroundColor: ui.accent, borderColor: ui.accent }]}
            >
              <Text style={[styles.buttonText, { color: '#FFFFFF' }]}>اعمال فیلتر</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    padding: 16,
    paddingBottom: 28,
  },
  heading: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    fontSize: 12,
  },
  switchRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  switchLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  actions: {
    gap: 10,
    marginTop: 16,
  },
  button: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 13,
  },
  buttonText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
