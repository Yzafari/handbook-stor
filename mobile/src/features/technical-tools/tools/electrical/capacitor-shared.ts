import { formatNumber } from '../../utils/numberInput';
import type { CapacitorBankResult, CapacitorNetwork } from '../../services/capacitor.service';

export const CAPACITOR_NETWORK_OPTIONS: { label: string; value: CapacitorNetwork }[] = [
  { label: 'تک‌فاز', value: 'single' },
  { label: 'سه‌فاز', value: 'three' },
];

export const CAPACITOR_DEFAULT_VOLTAGE: Record<CapacitorNetwork, string> = {
  single: '230',
  three: '400',
};

export type CapacitorResultRow = {
  label: string;
  value: string;
};

/**
 * Result rows shared by the bank-sizing and bill-based screens. Each screen
 * prepends its own inputs (present power factor, bill penalty, …).
 */
export function buildCapacitorResultRows(bank: CapacitorBankResult): CapacitorResultRow[] {
  return [
    { label: 'ضریب توان هدف', value: formatNumber(bank.targetPowerFactor, 3) },
    {
      label: 'توان راکتیو جبرانی Qc',
      value: `${formatNumber(bank.compensationReactivePower / 1000)} kVAR`,
    },
    {
      label: 'ظرفیت خازن بانک C',
      value: `${formatNumber(bank.capacitance * 1e6, 2)} µF`,
    },
    {
      label: 'جریان هر خازن (اتصال ستاره)',
      value: `${formatNumber(bank.capacitorCurrent, 2)} A`,
    },
    {
      label: 'جریان خط بانک خازنی',
      value: `${formatNumber(bank.bankLineCurrent, 2)} A`,
    },
  ];
}
