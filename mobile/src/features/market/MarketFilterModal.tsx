import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

type Props = {
  visible: boolean;
  onClose: () => void;
  brand: string;
  onApply: (brand: string) => void;
};

/** Store filter sheet. Only the three store filters exist: cheapest, most expensive, brand. */
export function MarketFilterModal({ visible, onClose, brand, onApply }: Props) {
  const { isDark, rowDirection, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const [value, setValue] = useState('');

  useEffect(() => {
    if (visible) setValue(brand);
  }, [visible, brand]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: ui.bg, borderColor: ui.border }]}>
          <Text style={[styles.heading, { color: ui.text, textAlign }]}>فیلتر برند</Text>

          <Text style={[styles.label, { color: ui.muted, textAlign }]}>برند</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="نام برند"
            placeholderTextColor={ui.muted}
            style={[styles.input, { color: ui.text, borderColor: ui.border, backgroundColor: ui.surface, textAlign }]}
          />

          <View style={[styles.actions, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => { onApply(''); onClose(); }}
              style={[styles.button, { borderColor: ui.border, backgroundColor: ui.surface }]}
            >
              <Text style={[styles.buttonText, { color: ui.muted }]}>پاک کردن</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => { onApply(value.trim()); onClose(); }}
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
