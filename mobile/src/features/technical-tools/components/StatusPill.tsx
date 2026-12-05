import React from 'react';
import { Text, View } from 'react-native';

export type PillTone = 'good' | 'warn' | 'bad' | 'broken' | 'info';

const TONE_COLORS: Record<PillTone, string> = {
  good: '#16A34A',
  warn: '#F59E0B',
  bad: '#DC2626',
  broken: '#7F1D1D',
  info: '#0A6CD6',
};

type StatusPillProps = {
  label: string;
  tone: PillTone;
};

export function StatusPill({ label, tone }: StatusPillProps) {
  return (
    <View className="rounded-full px-2.5 py-1" style={{ backgroundColor: TONE_COLORS[tone] }}>
      <Text className={`text-[10px] font-bold ${tone === 'warn' ? 'text-gray-900' : 'text-white'}`}>
        {label}
      </Text>
    </View>
  );
}