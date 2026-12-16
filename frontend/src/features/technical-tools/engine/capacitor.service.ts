/**
 * Capacitor-bank sizing for power-factor correction.
 *
 * Powers are SI (W, VAR) throughout; the screens convert kW/kVAR at the UI
 * boundary. The bank is assumed to be connected in star (wye), which is how
 * distribution capacitor banks are normally installed.
 */

export type CapacitorNetwork = 'single' | 'three';

const SQRT3 = Math.sqrt(3);

export const CAPACITOR_FORMULA_VERSION = '1.0.0';

export type CapacitorBankInputs = {
  network: CapacitorNetwork;
  /** Single-phase: circuit voltage. Three-phase: line-to-line voltage. */
  voltage: number;
  frequency: number;
  /** Active power drawn by the load, in W. */
  activePower: number;
  /** Present cos φ, 0 < cos φ ≤ 1. */
  initialPowerFactor: number;
  /** Target cos φ after correction, larger than the present one. */
  targetPowerFactor: number;
};

export type CapacitorBankResult = {
  network: CapacitorNetwork;
  /** Single-phase: circuit voltage. Three-phase: line-to-neutral voltage. */
  phaseVoltage: number;
  activePower: number;
  initialPowerFactor: number;
  targetPowerFactor: number;
  /** Reactive power before correction, in VAR. */
  initialReactivePower: number;
  /** Reactive power the load keeps after correction, in VAR. */
  targetReactivePower: number;
  /** Reactive power the bank must supply, in VAR. */
  compensationReactivePower: number;
  /** Total bank capacitance (star equivalent), in F. */
  capacitance: number;
  /** Current through each capacitor branch, in A. */
  capacitorCurrent: number;
  /** Line current feeding the bank, in A. */
  bankLineCurrent: number;
};

function assertPositive(name: string, value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} باید عددی بزرگ‌تر از صفر باشد.`);
  }
}

function assertPowerFactor(name: string, value: number) {
  if (!Number.isFinite(value) || value <= 0 || value > 1) {
    throw new Error(`${name} باید عددی بزرگ‌تر از صفر و حداکثر ۱ باشد.`);
  }
}

export function calculateCapacitorBank(inputs: CapacitorBankInputs): CapacitorBankResult {
  const { network, voltage, frequency, activePower } = inputs;

  assertPositive('ولتاژ', voltage);
  assertPositive('فرکانس', frequency);
  assertPositive('توان اکتیو', activePower);
  assertPowerFactor('ضریب توان فعلی', inputs.initialPowerFactor);
  assertPowerFactor('ضریب توان هدف', inputs.targetPowerFactor);

  if (inputs.targetPowerFactor <= inputs.initialPowerFactor) {
    throw new Error(
      'ضریب توان هدف باید بزرگ‌تر از ضریب توان فعلی باشد؛ در غیر این صورت توان راکتیو جبرانی لازم نیست.'
    );
  }

  const phaseVoltage = network === 'single' ? voltage : voltage / SQRT3;
  const omega = 2 * Math.PI * frequency;

  // Q = P · tan φ for each operating point.
  const tanInitial = Math.tan(Math.acos(inputs.initialPowerFactor));
  const tanTarget = Math.tan(Math.acos(inputs.targetPowerFactor));

  const initialReactivePower = activePower * tanInitial;
  const targetReactivePower = activePower * tanTarget;
  const compensationReactivePower = initialReactivePower - targetReactivePower;

  // Star bank: Qc = 3 · V_phase² · ωC = ω · U_line² · C.
  const capacitance = compensationReactivePower / (omega * voltage * voltage);

  const capacitorCurrent = compensationReactivePower / ((network === 'single' ? 1 : 3) * phaseVoltage);
  const bankLineCurrent =
    network === 'single'
      ? compensationReactivePower / voltage
      : compensationReactivePower / (SQRT3 * voltage);

  return {
    network,
    phaseVoltage,
    activePower,
    initialPowerFactor: inputs.initialPowerFactor,
    targetPowerFactor: inputs.targetPowerFactor,
    initialReactivePower,
    targetReactivePower,
    compensationReactivePower,
    capacitance,
    capacitorCurrent,
    bankLineCurrent,
  };
}

/**
 * Present power factor implied by the "penalty" (ضریب زیان) printed on an
 * electricity bill, following the method shown in the received reference:
 *
 *   cos φ = 0.9 / (1 + penalty)
 *
 * with `penaltyPercent` entered in percent (10 → 0.9 / 1.1 ≈ 0.818).
 */
export function powerFactorFromPenalty(penaltyPercent: number): number {
  if (!Number.isFinite(penaltyPercent) || penaltyPercent < 0) {
    throw new Error('ضریب زیان قبض باید عددی صفر یا بزرگ‌تر باشد.');
  }

  if (penaltyPercent >= 100) {
    throw new Error('ضریب زیان قبض باید کوچک‌تر از ۱۰۰ درصد باشد.');
  }

  return 0.9 / (1 + penaltyPercent / 100);
}
