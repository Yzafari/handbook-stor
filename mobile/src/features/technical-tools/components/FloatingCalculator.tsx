import React, { useState } from 'react';
import { Modal, Pressable, Text } from 'react-native';
import { Calculator } from 'lucide-react-native';
import CalculatorScreen from '../../../app/calculator';
import { useTheme } from '../../../core/theme/ThemeContext';

/**
 * Floating shortcut to the exact same calculator screen as the app's
 * calculator route. It opens as a full-screen modal so every tool page,
 * the tools list and the history page keep the mobile calculator one tap away.
 */
export function FloatingCalculator() {
  const { isDark } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="ماشین‌حساب"
        style={{
          position: 'absolute',
          bottom: 24,
          left: 16,
          zIndex: 50,
          elevation: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          borderRadius: 999,
          paddingHorizontal: 16,
          paddingVertical: 14,
          backgroundColor: isDark ? '#1D4ED8' : '#2563EB',
        }}
      >
        <Calculator size={22} color="#FFFFFF" />
        <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>ماشین‌حساب</Text>
      </Pressable>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setOpen(false)}
      >
        <CalculatorScreen onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export default FloatingCalculator;
