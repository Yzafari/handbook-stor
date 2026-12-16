export type VoltageDropPhase = 'single' | 'three';

export type VoltageDropMaterial = 'copper' | 'aluminum';

export type VoltageDropMethod = 'cable' | 'overhead';

export type VoltageDropInputs = {
  /** Load current I_B (A). */
  current: number;
  /** One-way route length (m). */
  length: number;
  /** Conductor cross-section S (mm²). */
  crossSection: number;
  /** Phase-to-neutral voltage for single-phase, line-to-line voltage for three-phase (V). */
  voltage: number;
  /** cos φ of the load; defaults to 1 when omitted. */
  powerFactor?: number;
  phase: VoltageDropPhase;
  material: VoltageDropMaterial;
  method: VoltageDropMethod;
  /** Optional measured/catalogue reactance (Ω/km); defaults per installation method. */
  reactancePerKm?: number;
  /** Optional allowed drop (%); defaults to MAX_ALLOWED_PERCENT. */
  maxAllowedPercent?: number;
};

export type VoltageDropStatus = 'مجاز' | 'غیرمجاز';

export type VoltageDropResult = {
  deltaV: number;
  percent: number;
  status: VoltageDropStatus;
  resistancePerKm: number;
  reactancePerKm: number;
  maxAllowedPercent: number;
};

export const VOLTAGE_DROP_FORMULA_VERSION = '1.0.0';

/**
 * Resistivity at normal service temperature (Ω·mm²/km), IEC 60364-5-52 Annex G
 * (1.25 × the 20 °C value): copper 22.5, aluminium 36.
 */
const RESISTIVITY_OHM_MM2_PER_KM: Record<VoltageDropMaterial, number> = {
  copper: 22.5,
  aluminum: 36,
};

/** Typical reactance (Ω/km) when no catalogue value is given. */
const DEFAULT_REACTANCE_OHM_PER_KM: Record<VoltageDropMethod, number> = {
  cable: 0.08,
  overhead: 0.3,
};

/** Default maximum allowed voltage drop percentage. */
export const MAX_ALLOWED_PERCENT = 5;

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function assertPositive(value: number, message: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new Error(message);
}

/**
 * ΔV = b · I · L · (R·cosφ + X·sinφ)
 *   b = 2 for single-phase (go + return conductor), √3 for balanced three-phase
 *   R = ρ / S (Ω/km), X (Ω/km), L (km)
 * ΔV% = ΔV / V × 100, with V = U0 for single-phase and U (line-to-line) for three-phase.
 */
export function calculateVoltageDrop(inputs: VoltageDropInputs): VoltageDropResult {
  const { current, length, crossSection, voltage, phase, material, method } = inputs;
  const powerFactor = inputs.powerFactor ?? 1;

  assertPositive(current, 'جریان عبوری باید عددی بزرگ‌تر از صفر باشد.');
  assertPositive(length, 'طول مسیر باید عددی بزرگ‌تر از صفر باشد.');
  assertPositive(crossSection, 'سطح مقطع هادی باید عددی بزرگ‌تر از صفر باشد.');
  assertPositive(voltage, 'ولتاژ باید عددی بزرگ‌تر از صفر باشد.');

  if (!Number.isFinite(powerFactor) || powerFactor <= 0 || powerFactor > 1) {
    throw new Error('ضریب توان باید عددی بین ۰ و ۱ باشد.');
  }

  const reactancePerKm = inputs.reactancePerKm ?? DEFAULT_REACTANCE_OHM_PER_KM[method];
  if (!Number.isFinite(reactancePerKm) || reactancePerKm < 0) {
    throw new Error('راکتانس باید عددی بزرگ‌تر یا مساوی صفر باشد.');
  }

  const maxAllowedPercent = inputs.maxAllowedPercent ?? MAX_ALLOWED_PERCENT;
  assertPositive(maxAllowedPercent, 'حد مجاز افت ولتاژ باید بزرگ‌تر از صفر باشد.');

  const resistancePerKm = RESISTIVITY_OHM_MM2_PER_KM[material] / crossSection;
  const lengthKm = length / 1000;

  const cosPhi = powerFactor;
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));

  const b = phase === 'single' ? 2 : Math.sqrt(3);

  const deltaV = b * current * lengthKm * (resistancePerKm * cosPhi + reactancePerKm * sinPhi);
  const percent = (deltaV / voltage) * 100;

  return {
    deltaV: roundTo(deltaV, 2),
    percent: roundTo(percent, 2),
    status: percent <= maxAllowedPercent ? 'مجاز' : 'غیرمجاز',
    resistancePerKm: roundTo(resistancePerKm, 4),
    reactancePerKm,
    maxAllowedPercent,
  };
}
