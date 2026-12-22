import React from 'react';
import { Pressable } from 'react-native';
import { FileDown } from 'lucide-react-native';

/** Header PDF button shared by the tool screens that do not have a custom one. */
export function ToolPdfButton({ onPress, busy = false }: { onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="دریافت PDF"
      onPress={onPress}
      disabled={busy}
      className="h-10 w-10 items-center justify-center rounded-full bg-violet-600"
      style={{ opacity: busy ? 0.6 : 1 }}
    >
      <FileDown size={19} color="#FFFFFF" />
    </Pressable>
  );
}

export default ToolPdfButton;
