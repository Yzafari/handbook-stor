import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Phone } from 'lucide-react-native';
import { InputNormalizer } from '../../core/utils/inputNormalizer';

// English digits for the tel: URL; Persian digits for display.
const PHONE = '08346524465';

/** Clickable support phone bar. One line, no wrapping or broken text. */
export function ContactAdminBar() {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label} numberOfLines={1}>تماس با پشتیبانی:</Text>
      <Pressable
        onPress={() => Linking.openURL(`tel:${PHONE}`)}
        accessibilityRole="link"
        accessibilityLabel={`تماس با پشتیبانی ${PHONE}`}
        style={styles.phoneRow}
      >
        <Phone size={14} color="#34D399" />
        <Text style={styles.phone} numberOfLines={1}>{InputNormalizer.toPersianDigits(PHONE)}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'nowrap',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#1B2026',
    borderWidth: 1,
    borderColor: '#2E3640',
  },
  label: {
    color: '#9AA4B2',
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 0,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  phone: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
});
