import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

const PHONE = '08346524465';

export function ContactAdminBar() {
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  return (
    <View style={[styles.wrap, { backgroundColor: ui.surfaceAlt }]}>
      <Text style={[styles.label, { color: ui.muted, textAlign }]}>{'تماس با پشتیبانی: '}</Text>
      <Pressable onPress={() => Linking.openURL(`tel:${PHONE}`)}>
        <Text style={[styles.phone, { color: ui.accent }]}>{PHONE}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    gap: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  phone: {
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});