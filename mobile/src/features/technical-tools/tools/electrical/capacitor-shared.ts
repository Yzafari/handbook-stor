import { formatNumber } from '../../utils/numberInput';
import type {
  CapacitorBankResult,
  CapacitorConnection,
  CapacitorNetwork,
} from '../../services/capacitor.service';

export const CAPACITOR_NETWORK_OPTIONS: { label: string; value: CapacitorNetwork }[] = [
  { label: 'تک‌فاز', value: 'single' },
  { label: 'سه‌فاز', value: 'three' },
];

export const CAPACITOR_CONNECTION_OPTIONS: { label: string; value: CapacitorConnection }[] = [
  { label: 'ستاره (Y)', value: 'star' },
  { label: 'دلتا (Δ)', value: 'delta' },
];

export const CAPACITOR_DEFAULT_VOLTAGE: Record<CapacitorNetwork, string> = {
  single: '230',
  three: '400',
};

export type CapacitorResultRow = {
  label: string;
  value: string;
};

export function capacitorConnectionLabel(connection: CapacitorConnection): string {
  return connection === 'delta' ? 'دلتا (Δ)' : 'ستاره (Y)';
}

export function commercialBankLabel(bank: CapacitorBankResult): string {
  const c = bank.commercial;
  return `${formatNumber(c.count, 0)} × ${formatNumber(c.unitKvar, 1)} kVAR (جمع ${formatNumber(
    c.totalKvar,
    1
  )} kVAR)`;
}

export function capacitancePerPhaseLabel(bank: CapacitorBankResult): string {
  return `${formatNumber(bank.capacitancePerPhase * 1e6, 1)} µF هر فاز — اتصال ${capacitorConnectionLabel(
    bank.connection
  )}`;
}

/**
 * Detail rows shared by the bank-sizing and bill-based screens. Each screen
 * prepends its own inputs (present power factor, bill penalty, …).
 */
export function buildCapacitorResultRows(bank: CapacitorBankResult): CapacitorResultRow[] {
  return [
    {
      label: 'توان راکتیو جبرانی Qc',
      value: `${formatNumber(bank.compensationReactivePower / 1000)} kVAR`,
    },
    {
      label: 'توان راکتیو هر فاز',
      value: `${formatNumber(bank.perPhaseReactivePower / 1000)} kVAR`,
    },
    {
      label: 'خازن‌بندی تجاری پیشنهادی',
      value: commercialBankLabel(bank),
    },
    {
      label: `ظرفیت هر فاز (اتصال ${capacitorConnectionLabel(bank.connection)})`,
      value: `${formatNumber(bank.capacitancePerPhase * 1e6, 1)} µF`,
    },
    {
      label: 'ظرفیت هر فاز در اتصال ستاره',
      value: `${formatNumber(bank.starCapacitancePerPhase * 1e6, 1)} µF`,
    },
    {
      label: 'ظرفیت هر فاز در اتصال دلتا',
      value: `${formatNumber(bank.deltaCapacitancePerPhase * 1e6, 1)} µF`,
    },
    {
      label: 'جریان هر شاخه خازن',
      value: `${formatNumber(bank.capacitorCurrent, 2)} A`,
    },
    {
      label: 'جریان خط بانک خازنی',
      value: `${formatNumber(bank.bankLineCurrent, 2)} A`,
    },
    {
      label: 'ولتاژ فاز',
      value: `${formatNumber(bank.phaseVoltage, 1)} V`,
    },
    {
      label: 'ضریب توان هدف',
      value: formatNumber(bank.targetPowerFactor, 3),
    },
  ];
}
