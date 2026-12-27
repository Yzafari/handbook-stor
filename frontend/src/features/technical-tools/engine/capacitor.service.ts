/**
 * Capacitor-bank sizing for power-factor correction.
 *
 * Powers are SI (W, VAR) throughout; the screens convert kW/kVAR at the UI
 * boundary. The bank is assumed to be connected in star (wye), which is how
 * distribution capacitor banks are normally installed.
 */

export type CapacitorNetwork = 'single' | 'three';
export type CapacitorConnection = 'star' | 'delta';

const SQRT3 = Math.sqrt(3);

/** Standard LV capacitor can sizes on the market, kVAR. */
export const STANDARD_CAPACITOR_UNITS_KVAR = [5, 10, 15, 20, 25, 30, 50];

export const CAPACITOR_FORMULA_VERSION = '1.1.0';

export type CommercialCapacitorBank = {
  unitKvar: number;
  count: number;
  totalKvar: number;
  perPhaseKvar: number;
  /** Over-compensation of the selected standard bank, kVAR. */
  errorKvar: number;
  standardUnitsKvar: number[];
};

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
  /** Winding connection of the three-phase bank. Default star (wye). */
  connection?: CapacitorConnection;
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
  /** Reactive power of each phase, in VAR. */
  perPhaseReactivePower: number;
  /** Bank connection used for the capacitance and current. */
  connection: CapacitorConnection;
  phaseCount: number;
  /** Star (wye) bank capacitance, per phase, in F. */
  capacitance: number;
  /** Selected-connection capacitance per phase, in F. */
  capacitancePerPhase: number;
  /** Star connection capacitance per phase, in F. */
  starCapacitancePerPhase: number;
  /** Delta connection capacitance per phase, in F. */
  deltaCapacitancePerPhase: number;
  /** Current through each capacitor branch, in A. */
  capacitorCurrent: number;
  /** Line current feeding the bank, in A. */
  bankLineCurrent: number;
  /** Closest standard commercial bank with total kVAR ≥ Qc. */
  commercial: CommercialCapacitorBank;
};

function pickCommercialBank(neededKvar: number, phaseCount: number): CommercialCapacitorBank {
  let best: CommercialCapacitorBank | null = null;
  for (const unit of STANDARD_CAPACITOR_UNITS_KVAR) {
    const count = Math.max(1, Math.ceil(neededKvar / unit - 1e-9));
    const totalKvar = count * unit;
    const errorKvar = totalKvar - neededKvar;
    if (
      !best ||
      errorKvar < best.errorKvar - 1e-9 ||
      (Math.abs(errorKvar - best.errorKvar) <= 1e-9 && unit > best.unitKvar)
    ) {
      best = {
        unitKvar: unit,
        count,
        totalKvar,
        perPhaseKvar: totalKvar / phaseCount,
        errorKvar,
        standardUnitsKvar: [...STANDARD_CAPACITOR_UNITS_KVAR],
      };
    }
  }
  return best as CommercialCapacitorBank;
}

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

  const connection: CapacitorConnection = inputs.connection === 'delta' ? 'delta' : 'star';
  const phaseCount = network === 'single' ? 1 : 3;
  const phaseVoltage = network === 'single' ? voltage : voltage / SQRT3;
  const omega = 2 * Math.PI * frequency;

  // Q = P · tan φ for each operating point.
  const tanInitial = Math.tan(Math.acos(inputs.initialPowerFactor));
  const tanTarget = Math.tan(Math.acos(inputs.targetPowerFactor));

  const initialReactivePower = activePower * tanInitial;
  const targetReactivePower = activePower * tanTarget;
  const compensationReactivePower = initialReactivePower - targetReactivePower;
  const perPhaseReactivePower = compensationReactivePower / phaseCount;

  // Per-phase capacitor for the two common bank connections:
  // star:  C = (Qc/3) / (ω · V_phase²)
  // delta: C = (Qc/3) / (ω · V_line²)
  const starCapacitancePerPhase =
    network === 'single'
      ? compensationReactivePower / (omega * voltage * voltage)
      : perPhaseReactivePower / (omega * phaseVoltage * phaseVoltage);
  const deltaCapacitancePerPhase =
    network === 'single'
      ? starCapacitancePerPhase
      : perPhaseReactivePower / (omega * voltage * voltage);
  const capacitancePerPhase = connection === 'delta' ? deltaCapacitancePerPhase : starCapacitancePerPhase;

  // Star bank per-phase capacitance equals Qc / (ω · U_line²).
  const capacitance = starCapacitancePerPhase;

  // Branch current: star branch sees V_phase, delta branch sees V_line.
  const capacitorCurrent =
    network === 'single'
      ? compensationReactivePower / voltage
      : connection === 'delta'
        ? compensationReactivePower / (3 * voltage)
        : compensationReactivePower / (3 * phaseVoltage);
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
    perPhaseReactivePower,
    connection,
    phaseCount,
    capacitance,
    capacitancePerPhase,
    starCapacitancePerPhase,
    deltaCapacitancePerPhase,
    capacitorCurrent,
    bankLineCurrent,
    commercial: pickCommercialBank(compensationReactivePower / 1000, phaseCount),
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
