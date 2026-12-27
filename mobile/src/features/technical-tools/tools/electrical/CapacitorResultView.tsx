import React from 'react';
import { Text, View } from 'react-native';
import { HeroResultCard } from '../../components/HeroResultCard';
import { SummaryRow } from '../../components/SummaryRow';
import { formatNumber } from '../../utils/numberInput';
import type { CapacitorBankResult } from '../../services/capacitor.service';
import {
  buildCapacitorResultRows,
  capacitancePerPhaseLabel,
  capacitorConnectionLabel,
  commercialBankLabel,
  type CapacitorResultRow,
} from './capacitor-shared';

type CapacitorResultViewProps = {
  bank: CapacitorBankResult;
  /** Input-side rows (present power factor, bill penalty, …) shown under the hero. */
  leadingRows?: CapacitorResultRow[];
};

/**
 * Hero result + detail rows for both capacitor tools. The main answer is the
 * required compensation in kVAR, with the commercial capacitor bank and the
 * per-phase µF (star/delta) right under it.
 */
export function CapacitorResultView({ bank, leadingRows = [] }: CapacitorResultViewProps) {
  const qcKvar = formatNumber(bank.compensationReactivePower / 1000, 2);
  const detailRows = [...leadingRows, ...buildCapacitorResultRows(bank)];

  return (
    <View className="gap-3">
      <HeroResultCard
        label="توان راکتیو جبرانی موردنیاز"
        value={qcKvar}
        unit="kVAR"
        tone="blue"
        subvalues={[
          { label: 'خازن‌بندی تجاری پیشنهادی', value: commercialBankLabel(bank) },
          { label: 'توان راکتیو هر فاز', value: `${formatNumber(bank.perPhaseReactivePower / 1000, 2)} kVAR` },
          {
            label: `ظرفیت خازن هر فاز — اتصال ${capacitorConnectionLabel(bank.connection)}`,
            value: `${formatNumber(bank.capacitancePerPhase * 1e6, 1)} µF`,
          },
        ]}
        note={capacitancePerPhaseLabel(bank)}
      />

      <View className="gap-1 rounded-2xl border border-gray-300 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
        <Text className="mb-1 text-right text-base font-extrabold text-black dark:text-white">
          جزئیات محاسبه
        </Text>
        {detailRows.map((row) => (
          <SummaryRow key={row.label} label={row.label} value={row.value} />
        ))}
      </View>
    </View>
  );
}

export default CapacitorResultView;
